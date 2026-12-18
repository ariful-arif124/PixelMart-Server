import { randomUUID } from "node:crypto";
import { mkdir,writeFile,unlink } from "node:fs/promises";
import path from "node:path";
import { S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./db.js";
import type { Response } from "express";
const root=path.resolve(env.PRIVATE_STORAGE_DIR||"./private-files");
const isS3=env.STORAGE_DRIVER==="s3";
const s3=isS3?new S3Client({region:env.AWS_REGION}):null;
function local(key:string){if(!/^[a-zA-Z0-9._-]+$/.test(key))throw Error("Invalid storage key");return path.join(root,key);}
export const allowedExtensions=["zip","pdf","fig","psd","ai","eps","svg","png","jpg","jpeg","webp","pptx","docx","xlsx","html","txt","epub","sketch"];
export async function storeFile(file:Express.Multer.File){
 const ext=path.extname(file.originalname).slice(1).toLowerCase();
 if(!allowedExtensions.includes(ext)||file.size===0)throw Error("Unsupported file type");
 const key=randomUUID()+"."+ext;
 if(s3)await s3.send(new PutObjectCommand({Bucket:env.AWS_BUCKET,Key:key,Body:file.buffer,ContentType:"application/octet-stream"}));
 else {await mkdir(root,{recursive:true});await writeFile(local(key),file.buffer);}
 return {storageKey:key,originalFileName:path.basename(file.originalname),fileType:ext.toUpperCase(),fileSize:file.size};
}
export async function removeFile(key:string){if(s3)await s3.send(new DeleteObjectCommand({Bucket:env.AWS_BUCKET,Key:key}));else await unlink(local(key)).catch(()=>{});}
export async function deliver(res:Response,key:string,name:string){
 res.setHeader("Cache-Control","private, no-store");
 if(s3){const url=await getSignedUrl(s3,new GetObjectCommand({Bucket:env.AWS_BUCKET,Key:key,ResponseContentDisposition:"attachment; filename=\""+name.replace(/[^a-zA-Z0-9._-]/g,"_")+"\""}),{expiresIn:60});return res.json({url});}
 return res.download(local(key),name);
}
