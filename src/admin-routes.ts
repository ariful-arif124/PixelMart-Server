import {Router} from "express";
import {z} from "zod";
import {users,products,orders,payments,reviews,categories,userFilter,oid,idOf,sanitizeUser,publicProduct,publicOrder} from "./db.js";
import {actor,verifyToken,verifyAdmin} from "./auth.js";
import {refreshRating} from "./commerce.js";
export const admin=Router();
admin.use(verifyToken,verifyAdmin);
admin.get("/overview",async(_,res)=>{
 const [u]=await users.aggregate([{$group:{_id:null,users:{$sum:1},buyers:{$sum:{$cond:[{$eq:["$role","buyer"]},1,0]}},sellers:{$sum:{$cond:[{$eq:["$role","seller"]},1,0]}}}}]).toArray();
 const [p]=await products.aggregate([{$group:{_id:null,products:{$sum:1},pending:{$sum:{$cond:[{$eq:["$status","pending"]},1,0]}}}}]).toArray();
 const [o]=await orders.aggregate([{$group:{_id:null,orders:{$sum:1},revenue:{$sum:{$cond:[{$eq:["$status","paid"]},"$total",0]}}}}]).toArray();
 const monthly=await orders.aggregate([{$match:{status:"paid"}},{$group:{_id:{$dateToString:{format:"%Y-%m",date:"$paidAt"}},sales:{$sum:1},revenue:{$sum:"$total"}}},{$sort:{_id:1}}]).toArray();
 const registrations=await users.aggregate([{$match:{createdAt:{$type:"date"}}},{$group:{_id:{$dateToString:{format:"%Y-%m",date:"$createdAt"}},users:{$sum:1}}},{$sort:{_id:1}}]).toArray();
 const distribution=await products.aggregate([{$group:{_id:"$category",count:{$sum:1}}}]).toArray();
 res.json({stats:{...u,...p,...o},monthly,registrations,distribution});
});
admin.get("/users",async(_,res)=>res.json((await users.find().sort({createdAt:-1}).limit(500).toArray()).map(sanitizeUser)));
let adminQueue=Promise.resolve();
admin.patch("/users/:id",async(req,res)=>{
 const input=z.object({role:z.enum(["admin","seller","buyer"]).optional(),blocked:z.boolean().optional()}).parse(req.body);
 const run=async()=>{
 const f=userFilter(String(req.params.id)),u=await users.findOne(f);
 if(!u)return res.status(404).json({message:"User not found"});
 if(idOf(u)===actor(req).id&&(input.blocked||input.role&&input.role!=="admin"))return res.status(400).json({message:"You cannot block or demote your own admin account."});
 if(u.role==="admin"&&!u.blocked&&(input.blocked||(input.role&&input.role!=="admin"))&&await users.countDocuments({role:"admin",blocked:{$ne:true}})<=1)return res.status(400).json({message:"At least one active admin is required."});
 if(input.role==="seller"&&u.role!=="seller"&&u.sellerApplication?.status!=="approved")return res.status(400).json({message:"Approve a seller application first."});
 await users.updateOne(f,{$set:input});
 if(input.blocked||input.role&&input.role!=="seller"&&u.role==="seller")await products.updateMany({sellerId:idOf(u),status:"approved"},{$set:{status:"archived"}});
 res.json({message:"Account updated"});
 };
 const task=adminQueue.then(run);adminQueue=task.then(()=>{},()=>{});await task;
});
admin.get("/sellers",async(_,res)=>res.json((await users.find({sellerApplication:{$exists:true}}).sort({"sellerApplication.createdAt":-1}).limit(500).toArray()).map(sanitizeUser)));
admin.patch("/sellers/:id",async(req,res)=>{
 const {status,reason}=z.object({status:z.enum(["approved","rejected"]),reason:z.string().max(500).optional()}).parse(req.body);
 const r=await users.updateOne({...userFilter(String(req.params.id)),role:"buyer","sellerApplication.status":"pending"},{$set:{"sellerApplication.status":status,"sellerApplication.reason":reason||"", "sellerApplication.reviewedAt":new Date(),...(status==="approved"?{role:"seller"}:{})}});
 if(!r.modifiedCount)return res.status(409).json({message:"Application no longer pending"});
 if(status==="approved"){const u=await users.findOne(userFilter(String(req.params.id)));await users.updateOne({_id:u._id},{$set:{storeName:u.sellerApplication.storeName}});}
 res.json({message:"Application "+status});
});
admin.get("/verifications",async(_,res)=>res.json((await users.find({verification:{$exists:true}}).limit(500).toArray()).map(sanitizeUser)));
admin.patch("/verifications/:id",async(req,res)=>{
 const {status}=z.object({status:z.enum(["approved","rejected"])}).parse(req.body);
 const r=await users.updateOne({...userFilter(String(req.params.id)),"verification.status":"pending"},{$set:{"verification.status":status}});
 if(!r.modifiedCount)return res.status(409).json({message:"Verification no longer pending"});
 res.json({message:"Verification "+status});
});
admin.get("/products",async(_,res)=>res.json((await products.find().sort({createdAt:-1}).limit(500).toArray()).map(publicProduct)));
admin.patch("/products/:id",async(req,res)=>{
 const {status,reason}=z.object({status:z.enum(["approved","rejected","archived"]),reason:z.string().max(500).optional()}).parse(req.body);
 if(status==="rejected"&&!reason?.trim())return res.status(400).json({message:"Rejection reason required"});
 const p=await products.findOne({_id:oid(String(req.params.id))});
 if(!p)return res.status(404).json({message:"Product not found"});
 if(status==="approved"&&!await users.findOne({...userFilter(p.sellerId),role:"seller",blocked:{$ne:true}}))return res.status(400).json({message:"Seller is not active"});
 await products.updateOne({_id:p._id},{$set:{status,rejectionReason:status==="rejected"?reason:null,updatedAt:new Date()}});
 res.json({message:"Product "+status});
});
admin.delete("/products/:id",async(req,res)=>{
 const id=String(req.params.id);
 if(await orders.findOne({"items.productId":id}))return res.status(409).json({message:"Archive products with order history instead."});
 const result=await products.deleteOne({_id:oid(id)});
 res.json({message:result.deletedCount?"Product deleted":"Product not found"});
});
admin.get("/orders",async(req,res)=>{
 const f:any={};
 if(req.query.status)f.status=String(req.query.status);
 if(req.query.q){const q=String(req.query.q).trim();f.$or=[{buyerEmail:q},...((oid(q))?[{_id:oid(q)}]:[])];}
 res.json((await orders.find(f).sort({createdAt:-1}).limit(500).toArray()).map(publicOrder));
});
admin.get("/payments",async(req,res)=>{
 const f:any={};
 if(req.query.status)f.status=String(req.query.status);
 if(req.query.q)f.transactionId=String(req.query.q);
 res.json(await payments.find(f).sort({validatedAt:-1}).limit(500).toArray());
});
admin.get("/reviews",async(_,res)=>res.json(await reviews.find().sort({createdAt:-1}).limit(500).toArray()));
admin.delete("/reviews/:id",async(req,res)=>{
 const {reason}=z.object({reason:z.string().trim().min(5).max(500)}).parse(req.body);
 const r=await reviews.findOneAndUpdate({_id:oid(String(req.params.id)),removed:{$ne:true}},{$set:{removed:true,moderationReason:reason,moderatedAt:new Date()}},{returnDocument:"after"});
 if(!r)return res.status(404).json({message:"Review not found"});
 await refreshRating(r.productId);res.json({message:"Review moderated"});
});
admin.get("/categories",async(_,res)=>res.json(await categories.find().sort({name:1}).toArray()));
admin.post("/categories",async(req,res)=>{
 const {name}=z.object({name:z.string().trim().min(2).max(60)}).parse(req.body);
 await categories.insertOne({name,active:true,createdAt:new Date()});res.status(201).json({message:"Category created"});
});
admin.patch("/categories/:id",async(req,res)=>{
 const {active}=z.object({active:z.boolean()}).parse(req.body);
 await categories.updateOne({_id:oid(String(req.params.id))},{$set:{active}});res.json({message:"Category updated"});
});
