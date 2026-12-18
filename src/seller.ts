import {Router} from "express";
import multer from "multer";
import {products,orders,reviews,categories,users,oid,idOf,publicProduct,userFilter} from "./db.js";
import {actor,verifyToken,verifySeller} from "./auth.js";
import {productInput,httpUrl} from "./validation.js";
import {storeFile,removeFile} from "./storage.js";
import {z} from "zod";
export const seller=Router();
seller.use(verifyToken,verifySeller);
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:50*1024*1024,files:1,fields:2}});
seller.get("/products",async(req,res)=>res.json((await products.find({sellerId:actor(req).id}).sort({createdAt:-1}).limit(200).toArray()).map(publicProduct)));
seller.post("/products",upload.single("file"),async(req,res)=>{
 const input=productInput.parse(JSON.parse(req.body.data||"{}"));
 if(!await categories.findOne({name:input.category,active:true}))return res.status(400).json({message:"Invalid category"});
 if(!req.file)return res.status(400).json({message:"Digital file is required"});
 const file=await storeFile(req.file);
 try{
 const a=actor(req);const r=await products.insertOne({...input,...file,sellerId:a.id,sellerName:a.storeName||a.name,status:"pending",rating:0,reviewCount:0,totalSales:0,createdAt:new Date(),updatedAt:new Date()});
 res.status(201).json({id:String(r.insertedId),message:"Submitted for approval"});
 }catch(e){await removeFile(file.storageKey);throw e;}
});
seller.patch("/products/:id",upload.single("file"),async(req,res)=>{
 const input=productInput.parse(JSON.parse(req.body.data||"{}")),f={_id:oid(String(req.params.id)),sellerId:actor(req).id};
 if(!await categories.findOne({name:input.category,active:true}))return res.status(400).json({message:"Invalid category"});
 const old=await products.findOne(f);if(!old)return res.status(404).json({message:"Product not found"});
 const file=req.file?await storeFile(req.file):{};
 await products.updateOne(f,{$set:{...input,discountPrice:input.discountPrice??null,...file,status:"pending",updatedAt:new Date(),rejectionReason:null}});
 res.json({message:"Updated and submitted for approval"});
});
seller.delete("/products/:id",async(req,res)=>{
 const r=await products.updateOne({_id:oid(String(req.params.id)),sellerId:actor(req).id},{$set:{status:"archived",updatedAt:new Date()}});
 if(!r.matchedCount)return res.status(404).json({message:"Product not found"});
 res.json({message:"Product archived"});
});
const salesPipeline=(sellerId:string):any[]=>[{$match:{status:"paid","items.sellerId":sellerId}},{$unwind:"$items"},{$match:{"items.sellerId":sellerId}},{$project:{orderId:{$toString:"$_id"},product:"$items.name",productId:"$items.productId",date:"$paidAt",quantity:"$items.quantity",gross:{$multiply:["$items.price","$items.quantity"]},commission:{$round:[{$multiply:["$items.price","$items.quantity",0.1]},0]},net:{$subtract:[{$multiply:["$items.price","$items.quantity"]},{$round:[{$multiply:["$items.price","$items.quantity",0.1]},0]}]}}}];
seller.get("/sales",async(req,res)=>res.json(await orders.aggregate([...salesPipeline(actor(req).id),{$sort:{date:-1}},{$limit:500}]).toArray()));
seller.get("/overview",async(req,res)=>{
 const sellerId=actor(req).id;
 const [p]=await products.aggregate([{$match:{sellerId}},{$group:{_id:null,total:{$sum:1},approved:{$sum:{$cond:[{$eq:["$status","approved"]},1,0]}},pending:{$sum:{$cond:[{$eq:["$status","pending"]},1,0]}},rejected:{$sum:{$cond:[{$eq:["$status","rejected"]},1,0]}},rating:{$avg:"$rating"}}}]).toArray();
 const [s]=await orders.aggregate([...salesPipeline(sellerId),{$group:{_id:null,sales:{$sum:"$quantity"},gross:{$sum:"$gross"},commission:{$sum:"$commission"},net:{$sum:"$net"}}}]).toArray();
 const monthly=await orders.aggregate([...salesPipeline(sellerId),{$group:{_id:{$dateToString:{format:"%Y-%m",date:"$date"}},sales:{$sum:"$quantity"},gross:{$sum:"$gross"},net:{$sum:"$net"}}},{$sort:{_id:1}}]).toArray();
 const [ratingStats]=await reviews.aggregate([{$match:{sellerId,removed:{$ne:true}}},{$group:{_id:null,rating:{$avg:"$rating"}}}]).toArray(); res.json({stats:{...p,...s,rating:ratingStats?.rating||0},monthly,best:(await products.find({sellerId}).sort({totalSales:-1}).limit(5).toArray()).map(publicProduct)});
});
seller.get("/reviews",async(req,res)=>{
 const f:any={sellerId:actor(req).id,removed:{$ne:true}};
 if(req.query.product)f.productId=String(req.query.product);
 if(req.query.rating)f.rating=Number(req.query.rating);
 res.json(await reviews.find(f).sort({createdAt:-1}).limit(250).toArray());
});
seller.post("/verification",async(req,res)=>{
 const input=z.object({portfolio:httpUrl,description:z.string().min(20).max(1000)}).parse(req.body);
 const r=await users.updateOne({...userFilter(actor(req).id),"verification.status":{$nin:["pending","approved"]}},{$set:{verification:{...input,status:"pending",createdAt:new Date()}}});
 if(!r.modifiedCount)return res.status(409).json({message:"Verification already submitted or approved"});
 res.json({message:"Verification submitted"});
});
