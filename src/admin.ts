import {auth} from "./auth.js";
import {client,env,initialize,users} from "./db.js";
await initialize();
try{
 const email=env.ADMIN_EMAIL,password=env.ADMIN_PASSWORD;
 if(!email||!password||!/(?=.*[A-Z])(?=.*[a-z]).{12,}/.test(password))throw Error("Set ADMIN_EMAIL and a strong ADMIN_PASSWORD (12+ characters).");
 let user=await users.findOne({email});
 if(!user){await auth.api.signUpEmail({body:{name:"PixelMart Admin",email,password}});user=await users.findOne({email});}
 if(!user)throw Error("Admin could not be created.");
 await users.updateOne({_id:user._id},{$set:{role:"admin",blocked:false}});
 console.log("Admin account ready:",email);
}finally{await client.close();}
