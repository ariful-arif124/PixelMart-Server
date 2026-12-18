import {Router,Request,Response} from "express";
import Stripe from "stripe";
import {ObjectId} from "mongodb";
import {client,env,products,orders,payments,users,reviews,oid,idOf,priceOf,cents,publicOrder,userFilter} from "./db.js";
import {actor,verifyToken,verifyBuyer} from "./auth.js";
import {deliver} from "./storage.js";
import {reviewInput,profileInput,sellerInput} from "./validation.js";
const stripe=env.STRIPE_SECRET_KEY?new Stripe(env.STRIPE_SECRET_KEY):null;
const origin=(env.CLIENT_URL||"http://localhost:3000").replace(/\/$/,"");
export const commerce=Router();
commerce.use(verifyToken);
commerce.get("/me",async(req,res)=>res.json(actor(req)));
commerce.patch("/me",async(req,res)=>{
 const input=profileInput.parse(req.body);
 await users.updateOne(userFilter(actor(req).id),{$set:input});
 res.json({message:"Profile updated"});
});
commerce.post("/seller-application",verifyBuyer,async(req,res)=>{
 const input=sellerInput.parse(req.body);
 const result=await users.updateOne({...userFilter(actor(req).id),"sellerApplication.status":{$ne:"pending"},role:"buyer"},{$set:{sellerApplication:{...input,status:"pending",createdAt:new Date()}}});
 if(!result.modifiedCount)return res.status(409).json({message:"You already have a pending application."});
 res.status(201).json({message:"Application submitted"});
});
commerce.get("/seller-application",async(req,res)=>res.json(actor(req).sellerApplication));
commerce.post("/wishlist/:id",verifyBuyer,async(req,res)=>{
 const id=String(req.params.id);
 if(!await products.findOne({_id:oid(id),status:"approved"}))return res.status(404).json({message:"Product unavailable"});
 await users.updateOne(userFilter(actor(req).id),{$addToSet:{wishlist:id}});
 res.json({message:"Saved to wishlist"});
});
commerce.delete("/wishlist/:id",verifyBuyer,async(req,res)=>{
 await users.updateOne(userFilter(actor(req).id),{$pull:{wishlist:String(req.params.id)} as any});
 res.json({message:"Removed"});
});
commerce.get("/wishlist",verifyBuyer,async(req,res)=>{
 const ids=actor(req).wishlist.map(oid).filter(Boolean);
 res.json(await products.find({_id:{$in:ids},status:"approved"},{projection:{storageKey:0,originalFileName:0}}).toArray());
});
async function priced(ids:unknown){
 if(!Array.isArray(ids)||!ids.length||ids.length>25||ids.some(x=>typeof x!=="string"||!oid(x)))throw Error("Select 1 to 25 valid products.");
 const unique=[...new Set(ids)];
 const found=await products.find({_id:{$in:unique.map(oid)},status:"approved"}).toArray();
 if(found.length!==unique.length)throw Error("Some products are no longer available.");
 const items=found.map(p=>({productId:idOf(p),name:p.name,sellerId:p.sellerId,sellerName:p.sellerName,price:cents(priceOf(p)),regularPrice:cents(p.price),quantity:1,storageKey:p.storageKey,originalFileName:p.originalFileName}));
 return {items,subtotal:items.reduce((n,p)=>n+p.regularPrice,0),total:items.reduce((n,p)=>n+p.price,0)};
}
commerce.post("/checkout/quote",verifyBuyer,async(req,res)=>{
 const q=await priced(req.body.productIds);
 res.json({items:q.items.map(({storageKey,originalFileName,...p})=>p),subtotal:q.subtotal,total:q.total,discount:q.subtotal-q.total});
});
commerce.post("/checkout",verifyBuyer,async(req,res)=>{
 if(!stripe)return res.status(503).json({message:"Payment is not configured."});
 const q=await priced(req.body.productIds),buyer=actor(req);
 const bought=await orders.findOne({buyerId:buyer.id,status:"paid","items.productId":{$in:q.items.map(p=>p.productId)}});
 if(bought)return res.status(409).json({message:"You already own one of these products. Remove it from your cart."});
 const orderId=new ObjectId();
 await orders.insertOne({_id:orderId,buyerId:buyer.id,buyerEmail:buyer.email,buyerName:buyer.name,items:q.items,subtotal:q.subtotal,total:q.total,currency:"usd",status:"pending",createdAt:new Date()});
 try{
 const session=await stripe.checkout.sessions.create({mode:"payment",customer_email:buyer.email,metadata:{orderId:String(orderId)},client_reference_id:String(orderId),line_items:q.items.map(p=>({price_data:{currency:"usd",unit_amount:p.price,product_data:{name:p.name}},quantity:1})),success_url:origin+"/payment-success?session_id={CHECKOUT_SESSION_ID}",cancel_url:origin+"/payment-cancelled"},{idempotencyKey:String(orderId)});
 await orders.updateOne({_id:orderId},{$set:{checkoutSessionId:session.id}});
 await payments.updateOne({sessionId:session.id},{$setOnInsert:{orderId:String(orderId),buyerId:buyer.id,buyerEmail:buyer.email,transactionId:session.id,gateway:"Stripe",amount:q.total,currency:"usd",status:"pending",createdAt:new Date()}},{upsert:true});
 res.json({url:session.url});
 }catch(e){await orders.updateOne({_id:orderId},{$set:{status:"failed"}});throw e;}
});
async function fulfill(s:Stripe.Checkout.Session){
 if(s.payment_status!=="paid"||!s.metadata?.orderId)return;
 const orderId=oid(s.metadata.orderId);
 const session=client.startSession();
 try{await session.withTransaction(async()=>{
 const o=await orders.findOne({_id:orderId,checkoutSessionId:s.id},{session});
 if(!o||o.status==="paid")return;
 if(s.amount_total!==o.total||s.currency!==o.currency)throw Error("Payment amount mismatch");
 await orders.updateOne({_id:orderId,status:{$ne:"paid"}},{$set:{status:"paid",paidAt:new Date(),transactionId:String(s.payment_intent||s.id)}},{session});
 await payments.updateOne({sessionId:s.id},{$set:{orderId:String(orderId),buyerId:o.buyerId,buyerEmail:o.buyerEmail,transactionId:String(s.payment_intent||s.id),gateway:"Stripe",amount:o.total,currency:o.currency,status:"verified",validatedAt:new Date()}},{upsert:true,session});
 for(const item of o.items)await products.updateOne({_id:oid(item.productId)},{$inc:{totalSales:item.quantity}},{session});
 });}finally{await session.endSession();}
}
export async function webhook(req:Request,res:Response){
 if(!stripe||!env.STRIPE_WEBHOOK_SECRET)return res.status(503).send("Webhook not configured");
 let event:Stripe.Event;
 try{event=stripe.webhooks.constructEvent(req.body,String(req.headers["stripe-signature"]||""),env.STRIPE_WEBHOOK_SECRET);}catch{return res.status(400).send("Invalid signature");}
 if(["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type)){await fulfill(event.data.object as Stripe.Checkout.Session);}
 if(["checkout.session.expired","checkout.session.async_payment_failed"].includes(event.type)){
 const s=event.data.object as Stripe.Checkout.Session;
 const status=event.type.endsWith("expired")?"cancelled":"failed";
 await orders.updateOne({checkoutSessionId:s.id,status:"pending"},{$set:{status}});
 await payments.updateOne({sessionId:s.id,status:"pending"},{$set:{status}});
 }
 res.json({received:true});
}
commerce.get("/checkout/verify",verifyBuyer,async(req,res)=>{
 if(!stripe)return res.status(503).json({message:"Payment is not configured."});
 const id=String(req.query.session_id||"");
 const order=await orders.findOne({checkoutSessionId:id,buyerId:actor(req).id});
 if(!order)return res.status(404).json({message:"Order not found"});
 const s=await stripe.checkout.sessions.retrieve(id);
 await fulfill(s);
 const updated=await orders.findOne({_id:order._id});
 res.json(publicOrder(updated));
});
commerce.get("/purchases",verifyBuyer,async(req,res)=>{
 res.json((await orders.find({buyerId:actor(req).id}).sort({createdAt:-1}).limit(100).toArray()).map(publicOrder));
});
commerce.get("/purchases/:id",verifyBuyer,async(req,res)=>{
 const o=await orders.findOne({_id:oid(String(req.params.id)),buyerId:actor(req).id});
 if(!o)return res.status(404).json({message:"Order not found"});
 res.json({...publicOrder(o),payment:await payments.findOne({orderId:idOf(o)})});
});
commerce.get("/download/:id",verifyBuyer,async(req,res)=>{
 const id=String(req.params.id),o=await orders.findOne({buyerId:actor(req).id,status:"paid","items.productId":id});
 if(!o)return res.status(403).json({message:"Purchase required."});
 const item=o.items.find((p:any)=>p.productId===id);
 if(!item?.storageKey)return res.status(404).json({message:"File unavailable"});
 await orders.updateOne({_id:o._id},{$set:{lastDownloadAt:new Date(),lastDownloadProductId:id}});
 await deliver(res,item.storageKey,item.originalFileName);
});
async function refreshRating(productId:string){
 const [r]=await reviews.aggregate([{$match:{productId,removed:{$ne:true}}},{$group:{_id:null,rating:{$avg:"$rating"},count:{$sum:1}}}]).toArray();
 await products.updateOne({_id:oid(productId)},{$set:{rating:r?Math.round(r.rating*10)/10:0,reviewCount:r?.count||0}});
}
export {refreshRating};
commerce.get("/my-reviews",verifyBuyer,async(req,res)=>res.json(await reviews.find({buyerId:actor(req).id,removed:{$ne:true}}).sort({createdAt:-1}).toArray()));
commerce.post("/reviews/:id",verifyBuyer,async(req,res)=>{
 const productId=String(req.params.id),buyer=actor(req),input=reviewInput.parse(req.body);
 const purchase=await orders.findOne({buyerId:buyer.id,status:"paid","items.productId":productId});
 if(!purchase)return res.status(403).json({message:"Only verified purchasers may review."});
 const item=purchase.items.find((x:any)=>x.productId===productId);
 if(item.sellerId===buyer.id)return res.status(403).json({message:"Cannot review your own product."});
 try{await reviews.insertOne({productId,productName:item.name,sellerId:item.sellerId,buyerId:buyer.id,reviewerName:buyer.name,...input,createdAt:new Date()});}catch(e:any){if(e.code===11000)return res.status(409).json({message:"You already reviewed this product."});throw e;}
 await refreshRating(productId);
 res.status(201).json({message:"Review posted"});
});
commerce.patch("/reviews/:id",verifyBuyer,async(req,res)=>{
 const r=await reviews.findOneAndUpdate({_id:oid(String(req.params.id)),buyerId:actor(req).id,removed:{$ne:true}},{$set:{...reviewInput.parse(req.body),updatedAt:new Date()}},{returnDocument:"after"});
 if(!r)return res.status(404).json({message:"Review not found"});
 await refreshRating(r.productId);res.json({message:"Review updated"});
});
commerce.delete("/reviews/:id",verifyBuyer,async(req,res)=>{
 const r=await reviews.findOneAndDelete({_id:oid(String(req.params.id)),buyerId:actor(req).id,removed:{$ne:true}});
 if(!r)return res.status(404).json({message:"Review not found"});
 await refreshRating(r.productId);res.json({message:"Review removed"});
});
commerce.get("/buyer/overview",verifyBuyer,async(req,res)=>{
 const buyerId=actor(req).id;
 const [s]=await orders.aggregate([{$match:{buyerId,status:"paid"}},{$group:{_id:null,purchases:{$sum:1},spent:{$sum:"$total"},downloads:{$sum:{$size:"$items"}}}}]).toArray();
 res.json({stats:{purchases:s?.purchases||0,spent:s?.spent||0,downloads:s?.downloads||0,reviews:await reviews.countDocuments({buyerId,removed:{$ne:true}})},recent:(await orders.find({buyerId}).sort({createdAt:-1}).limit(5).toArray()).map(publicOrder),downloads:(await orders.find({buyerId,lastDownloadAt:{$exists:true}}).sort({lastDownloadAt:-1}).limit(5).toArray()).map(publicOrder)});
});
