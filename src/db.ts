import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";
export const env = process.env;
if (!env.MONGODB_URI) throw new Error("Set MONGODB_URI in .env");
export const client = new MongoClient(env.MONGODB_URI);
export const db = client.db(env.MONGODB_DB || "pixelmart");
export const users = db.collection<any>("user");
export const products = db.collection<any>("products");
export const orders = db.collection<any>("orders");
export const payments = db.collection<any>("payments");
export const reviews = db.collection<any>("reviews");
export const categories = db.collection<any>("categories");
export const oid = (id:string) => ObjectId.isValid(id) && id.length === 24 ? new ObjectId(id) : null;
export const userFilter = (id:string):any => ({$or:[{_id:id}, ...(oid(id)?[{_id:oid(id)}]:[])]});
export const idOf = (doc:any) => String(doc._id || doc.id);
export const sanitizeUser = (u:any) => ({id:idOf(u),name:u.name,email:u.email,image:u.image,role:u.role||"buyer",blocked:!!u.blocked,phone:u.phone||"",bio:u.bio||"",storeName:u.storeName||"",sellerApplication:u.sellerApplication||null,verification:u.verification||null,createdAt:u.createdAt,wishlist:u.wishlist||[]});
export const publicProduct = (p:any) => {const {storageKey,originalFileName,...safe}=p; return {...safe,id:idOf(p)}};
export const publicOrder = (o:any) => ({...o,id:idOf(o),items:o.items.map(({storageKey,originalFileName,...item}:any)=>item)});
export const cents = (n:any) => Math.round(Number(n)*100);
export const priceOf = (p:any) => p.discountPrice != null ? p.discountPrice : p.price;
export async function initialize(){
 await client.connect();
 await Promise.all([
 products.createIndex({status:1,category:1,price:1}),
 products.createIndex({status:1,totalSales:-1,createdAt:-1}),
 products.createIndex({sellerId:1,status:1}),
 products.createIndex({name:"text",description:"text",tags:"text",sellerName:"text"}),
 orders.createIndex({buyerId:1,createdAt:-1}),
 orders.createIndex({"items.sellerId":1,status:1}),
 orders.createIndex({checkoutSessionId:1},{unique:true,sparse:true}),
 payments.createIndex({sessionId:1},{unique:true}),
 reviews.createIndex({buyerId:1,productId:1},{unique:true}),
 reviews.createIndex({productId:1,createdAt:-1}),
 categories.createIndex({name:1},{unique:true}),
 users.createIndex({role:1,blocked:1}),
 ]);
 for(const name of ["Website Templates","UI Kits","Source Code","Graphics","E-books","Presentations","Other"]){
 await categories.updateOne({name},{$setOnInsert:{name,active:true,createdAt:new Date()}},{upsert:true});
 }
}
