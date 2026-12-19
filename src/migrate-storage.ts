import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import path from "node:path";
import { client, env, products, orders } from "./db.js";
import { gridBucket } from "./storage.js";

const root = path.resolve(
  env.PRIVATE_STORAGE_DIR || "./private-files"
);

async function checksum(stream: Readable) {
  const hash = createHash("sha256");

  for await (const chunk of stream) {
    hash.update(chunk);
  }

  return hash.digest("hex");
}

async function migrate() {
  await client.connect();

  const keys = new Set<string>();

  const addKey = (key: unknown) => {
    if (key === undefined || key === null || key === "") {
      return;
    }

    if (
      typeof key !== "string" ||
      !/^[a-zA-Z0-9._-]+$/.test(key) ||
      key === "." ||
      key === ".."
    ) {
      throw Error("Invalid storage key found.");
    }

    keys.add(key);
  };

  for await (const product of products.find(
    {},
    { projection: { storageKey: 1 } }
  )) {
    addKey(product.storageKey);
  }

  for await (const order of orders.find(
    {},
    { projection: { "items.storageKey": 1 } }
  )) {
    for (const item of order.items || []) {
      addKey(item.storageKey);
    }
  }

  if (!keys.size) {
    throw Error("No referenced digital files found.");
  }

  const entries = await readdir(root, {
    withFileTypes: true,
  });

  const localFiles = new Set(
    entries
      .filter(entry => entry.isFile())
      .map(entry => entry.name)
  );

  const missing = [...keys].filter(
    key => !localFiles.has(key)
  );

  if (missing.length) {
    throw Error(
      "Missing local files: " + missing.join(", ")
    );
  }

  let migrated = 0;
  let existing = 0;
  let totalBytes = 0;

  for (const key of keys) {
    const source = path.join(root, key);
    const info = await stat(source);

    totalBytes += info.size;

    const sourceHash = await checksum(
      createReadStream(source)
    );

    const saved = await gridBucket.find({
      filename: key,
    }).next();

    if (saved) {
      const savedHash = await checksum(
        gridBucket.openDownloadStream(saved._id)
      );

      if (savedHash !== sourceHash) {
        throw Error("File verification failed: " + key);
      }

      existing++;
      console.log("Already verified:", key);
      continue;
    }

    const upload = gridBucket.openUploadStream(key, {
      metadata: {
        migratedFrom: "local",
      },
    });

    await pipeline(
      createReadStream(source),
      upload
    );

    const uploadedHash = await checksum(
      gridBucket.openDownloadStream(upload.id)
    );

    if (uploadedHash !== sourceHash) {
      await gridBucket.delete(upload.id);
      throw Error("File verification failed: " + key);
    }

    migrated++;
    console.log("Migrated and verified:", key);
  }

  console.log("\nMigration complete.");
  console.log("Newly migrated:", migrated);
  console.log("Previously migrated:", existing);
  console.log("Total verified:", migrated + existing);
  console.log(
    "Total size:",
    (totalBytes / 1048576).toFixed(2),
    "MB"
  );
  console.log("Original local files preserved.");
}

migrate()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => client.close());