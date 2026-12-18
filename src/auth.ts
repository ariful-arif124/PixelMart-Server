import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { fromNodeHeaders } from "better-auth/node";
import { createRemoteJWKSet,jwtVerify } from "jose";
import { db,client,env,users,userFilter,sanitizeUser } from "./db.js";
import type { Request,Response,NextFunction } from "express";
const baseURL=(env.BETTER_AUTH_URL||"http://localhost:3000").replace(/\/$/,"");
export const auth=betterAuth({
 database:mongodbAdapter(db,{client}),
 baseURL,
 secret:env.BETTER_AUTH_SECRET,
 trustedOrigins:[env.CLIENT_URL||baseURL,baseURL],
 emailAndPassword:{enabled:true,minPasswordLength:6,requireEmailVerification:false},
 socialProviders:env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET?{google:{clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET}}:{},
 user:{additionalFields:{
 role:{type:"string",required:false,defaultValue:"buyer",input:false},
 blocked:{type:"boolean",required:false,defaultValue:false,input:false}
 }},
 databaseHooks:{user:{create:{before:async(user)=>{
 return {data:{...user,role:"buyer",blocked:false}};
 }}}},
 plugins:[jwt({jwt:{issuer:baseURL,audience:baseURL,expirationTime:"15m"}})],
 hooks:{},
});
const internal=(env.INTERNAL_API_URL||"http://localhost:"+ (env.PORT||5000)).replace(/\/$/,"");
const jwks=createRemoteJWKSet(new URL(internal+"/api/auth/jwks"));
export type Authed=Request & {actor:any};
export async function verifyToken(req:Request,res:Response,next:NextFunction){
 try{
 const header=req.headers.authorization;
 if(!header?.startsWith("Bearer ")) return res.status(401).json({message:"Sign in to continue."});
 const {payload}=await jwtVerify(header.slice(7),jwks,{issuer:baseURL,audience:baseURL});
 if(!payload.sub)return res.status(401).json({message:"Invalid token."});
 const session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)});
 if(!session||String(session.user.id)!==payload.sub)return res.status(401).json({message:"Session expired."});
 const user=await users.findOne(userFilter(payload.sub));
 if(!user)return res.status(401).json({message:"Account not found."});
 if(user.blocked)return res.status(403).json({message:"Your account is blocked."});
 (req as Authed).actor=sanitizeUser(user);
 next();
 }catch{return res.status(401).json({message:"Invalid or expired session."});}
}
export const role=(...allowed:string[])=>(req:Request,res:Response,next:NextFunction)=>allowed.includes((req as Authed).actor?.role)?next():res.status(403).json({message:"You do not have permission."});
export const verifyAdmin=role("admin");
export const verifySeller=role("seller");
export const verifyBuyer=role("buyer");
export const actor=(req:Request)=>(req as Authed).actor;
