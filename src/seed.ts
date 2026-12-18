import {auth} from "./auth.js";
import {client,initialize,users,products,env,idOf} from "./db.js";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {storeFile} from "./storage.js";
await initialize();
try{
 if(!process.argv.includes("--demo")){console.log("Indexes and categories ready. To install original sample products, run npm run seed -- --demo.");}
 else{
 const email=env.DEMO_SELLER_EMAIL,password=env.DEMO_SELLER_PASSWORD;
 if(!email||!password||!/(?=.*[A-Z])(?=.*[a-z]).{12,}/.test(password))throw Error("Set DEMO_SELLER_EMAIL and DEMO_SELLER_PASSWORD (12+ characters).");
 let u=await users.findOne({email});
 if(!u){await auth.api.signUpEmail({body:{name:"PixelMart Sample Studio",email,password}});u=await users.findOne({email});}
 if(!u||u.role==="admin"||u.blocked)throw Error("Use a dedicated active demo seller account.");
 if(u.role!=="seller")await users.updateOne({_id:u._id},{$set:{role:"seller",storeName:"PixelMart Sample Studio",sellerApplication:{storeName:"PixelMart Sample Studio",description:"Original sample HTML templates for demonstration.",status:"approved",createdAt:new Date()}}});
 const samples=JSON.parse(await readFile("assets/samples/manifest.json","utf8")),origin=(env.CLIENT_URL||"http://localhost:3000").replace(/\/$/,"");
 for(const item of samples){
 if(await products.findOne({demoSlug:item.slug,sellerId:idOf(u)}))continue;
 const buffer=await readFile(path.join("assets/samples",item.slug+".html"));
 const file=await storeFile({originalname:item.slug+".html",buffer,size:buffer.length} as Express.Multer.File);
 const thumbnail="/samples/"+item.slug+".png";
 await products.insertOne({...item,...file,thumbnail,previewImages:[thumbnail],demoSlug:item.slug,sellerId:idOf(u),sellerName:"PixelMart Sample Studio",status:"approved",rating:0,reviewCount:0,totalSales:0,createdAt:new Date(),updatedAt:new Date()});
 }
 console.log("15 original sample resources installed. No sales, payments or reviews were fabricated.");
 }
}finally{await client.close();}
