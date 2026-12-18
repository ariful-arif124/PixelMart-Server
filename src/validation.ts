import {z} from "zod";
export const httpUrl=z.url().refine(v=>/^https?:\/\//i.test(v),"Use an HTTP(S) link");
const money=z.coerce.number().finite().min(0.5).max(10000).transform(v=>Math.round(v*100)/100);
export const productInput=z.object({name:z.string().trim().min(3).max(120),category:z.string().min(1),shortDescription:z.string().trim().min(10).max(250),description:z.string().trim().min(20).max(10000),thumbnail:httpUrl,previewImages:z.array(httpUrl).max(6),price:money,discountPrice:money.optional(),tags:z.array(z.string().trim().min(1).max(40)).max(12)}).refine(v=>v.discountPrice===undefined||v.discountPrice<v.price,{message:"Discount must be less than regular price",path:["discountPrice"]});
export const reviewInput=z.object({rating:z.number().int().min(1).max(5),comment:z.string().trim().min(5).max(1000)});
export const profileInput=z.object({name:z.string().trim().min(2).max(80).optional(),image:httpUrl.optional(),phone:z.string().max(30).optional(),bio:z.string().max(500).optional()});
export const sellerInput=z.object({storeName:z.string().trim().min(2).max(80),description:z.string().trim().min(20).max(1000),portfolio:httpUrl.optional()});
