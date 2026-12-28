"use client";
import React,{createContext,useContext,useEffect,useMemo,useState} from "react";
import type {Lang,CopyKey} from "@/lib/i18n";
import {copy} from "@/lib/i18n";
type Ctx={lang:Lang;setLang:(v:Lang)=>void;dark:boolean;setDark:(v:boolean)=>void;t:(k:CopyKey)=>string;cart:string[];addCart:(id:string)=>void;wishlist:string[];toggleWish:(id:string)=>void;compare:string[];toggleCompare:(id:string)=>void};
const Context=createContext<Ctx|null>(null);
export function Providers({children}:{children:React.ReactNode}){
 const [lang,setLang]=useState<Lang>("en"),[dark,setDark]=useState(false),[cart,setCart]=useState<string[]>([]),[wishlist,setWishlist]=useState<string[]>([]),[compare,setCompare]=useState<string[]>([]);
 useEffect(()=>{const l=localStorage.getItem("diy-lang") as Lang|null;const d=localStorage.getItem("diy-dark");const c=JSON.parse(localStorage.getItem("diy-cart")||"[]");const w=JSON.parse(localStorage.getItem("diy-wishlist")||"[]");if(l)setLang(l);if(d)setDark(d==="true");setCart(c);setWishlist(w)},[]);
 useEffect(()=>{localStorage.setItem("diy-lang",lang)},[lang]);useEffect(()=>{localStorage.setItem("diy-dark",String(dark));document.documentElement.dataset.theme=dark?"dark":"light"},[dark]);useEffect(()=>{localStorage.setItem("diy-cart",JSON.stringify(cart))},[cart]);useEffect(()=>{localStorage.setItem("diy-wishlist",JSON.stringify(wishlist))},[wishlist]);
 const value=useMemo(()=>({lang,setLang,dark,setDark,t:(k:CopyKey)=>copy[lang][k],cart,addCart:(id:string)=>setCart(v=>[...v,id]),wishlist,toggleWish:(id:string)=>setWishlist(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]),compare,toggleCompare:(id:string)=>setCompare(v=>v.includes(id)?v.filter(x=>x!==id):v.length<3?[...v,id]:v)}),[lang,dark,cart,wishlist,compare]);
 return <Context.Provider value={value}>{children}</Context.Provider>
}
export const useApp=()=>{const c=useContext(Context);if(!c)throw new Error("Provider missing");return c};
