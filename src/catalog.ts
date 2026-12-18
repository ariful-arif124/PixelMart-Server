import {Router} from "express";
import {products,reviews,categories,users,publicProduct,oid,idOf,userFilter} from "./db.js";
export const catalog=Router();
const esc=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
catalog.get("/categories",async(_,res)=>res.json(await categories.find({active:true}).sort({name:1}).toArray()));
catalog.get("/products",async(req,res)=>{
 const page=Math.max(1,Math.min(10000,Math.floor(Number(req.query.page)||1)));
 const pageSize=Math.max(1,Math.min(48,Math.floor(Number(req.query.limit)||12)));
 const f:any={status:"approved"};
 const keyword=String(req.query.q||"").trim().slice(0,100);
 if(keyword){const re=new RegExp(esc(keyword),"i");f.$or=[{name:re},{description:re},{tags:re},{sellerName:re},{category:re},{fileType:re}];}
 if(req.query.category)f.category=String(req.query.category);
 if(req.query.fileType)f.fileType=String(req.query.fileType).toUpperCase();
 if(req.query.rating&&Number.isFinite(Number(req.query.rating)))f.rating={$gte:Number(req.query.rating)};
 const expr:any[]=[];
 if(req.query.min!==undefined&&Number.isFinite(Number(req.query.min)))expr.push({$gte:[{$ifNull:["$discountPrice","$price"]},Number(req.query.min)]});
 if(req.query.max!==undefined&&Number.isFinite(Number(req.query.max)))expr.push({$lte:[{$ifNull:["$discountPrice","$price"]},Number(req.query.max)]});
 if(expr.length)f.$expr={$and:expr};
 const sort:any=req.query.sort==="price-asc"?{effectivePrice:1}:req.query.sort==="price-desc"?{effectivePrice:-1}:req.query.sort==="popular"?{totalSales:-1,createdAt:-1}:{createdAt:-1};
 const [data,total]=await Promise.all([products.aggregate([{$match:f},{$addFields:{effectivePrice:{$ifNull:["$discountPrice","$price"]}}},{$sort:{...sort,_id:1}},{$skip:(page-1)*pageSize},{$limit:pageSize},{$project:{storageKey:0,originalFileName:0}}]).toArray(),products.countDocuments(f)]);
 res.json({data:data.map(publicProduct),total,page,pageSize,totalPages:Math.ceil(total/pageSize)});
});
catalog.get("/products/:id",async(req,res)=>{
 const p=await products.findOne({_id:oid(req.params.id),status:"approved"});
 if(!p)return res.status(404).json({message:"Product not found."});
 const list=await reviews.find({productId:idOf(p),removed:{$ne:true}},{projection:{buyerId:0,sellerId:0,moderationReason:0,moderatedAt:0}}).sort({createdAt:-1}).limit(100).toArray();
 res.json({...publicProduct(p),reviews:list});
});
catalog.get("/creators",async(_,res)=>{
 const data=await users.aggregate([{$match:{role:"seller",blocked:{$ne:true}}},{$addFields:{sellerId:{$toString:"$_id"}}},{$lookup:{from:"products",localField:"sellerId",foreignField:"sellerId",as:"published",pipeline:[{$match:{status:"approved"}},{$project:{_id:1}}]}},{$project:{name:1,image:1,storeName:1,verified:{$eq:["$verification.status","approved"]},productCount:{$size:"$published"}}},{$sort:{productCount:-1}},{$limit:8}]).toArray();
 res.json(data.map(d=>({...d,id:idOf(d)})));
});
catalog.get("/creators/:id",async(req,res)=>{
 const u=await users.findOne({...userFilter(req.params.id),role:"seller",blocked:{$ne:true}});
 if(!u)return res.status(404).json({message:"Creator not found."});
 res.json({id:idOf(u),name:u.name,image:u.image,bio:u.bio,storeName:u.storeName,verified:u.verification?.status==="approved",products:(await products.find({sellerId:idOf(u),status:"approved"}).toArray()).map(publicProduct)});
});
catalog.get("/reviews",async(_,res)=>res.json(await reviews.find({removed:{$ne:true}},{projection:{buyerId:0,sellerId:0,moderationReason:0,moderatedAt:0}}).sort({createdAt:-1}).limit(8).toArray()));
