"use client";
import Link from "next/link";
import {useState} from "react";
import {BedDouble,Menu,X,Search,ShoppingBag,UserRound,Sun,Moon,Heart,Globe2,ChevronDown,Truck,ShieldCheck,CreditCard,Headphones,ArrowRight,ArrowUpRight,Sparkles,Layers3,Smile,Wind,Users, Baby, Sofa} from "lucide-react";
import {useApp} from "./providers";

const categoryItems=[["Mattresses","/shop",BedDouble],["Pillows","/shop",Smile],["Mattress Covers","/shop",Layers3],["Bed Bases","/shop",Sofa],["Bedding & Accessories","/shop",Layers3]] as const;
const needItems=[["Better Sleep","/finder",Moon],["Back Pain Relief","/finder",Wind],["Temperature Control","/finder",Sparkles],["For Couples","/finder",Users],["For Kids","/finder",Baby]] as const;

export default function Header(){
 const {t,lang,setLang,dark,setDark,cart,wishlist}=useApp();
 const [open,setOpen]=useState(false),[prefs,setPrefs]=useState(false),[mega,setMega]=useState(false);
 const changeLang=(v:"en"|"hi"|"hinglish")=>{setLang(v);setPrefs(false);setOpen(false)};
 const labels=lang==="hi"?{shop:"शॉप",studio:"3D स्टूडियो",find:"अपना मैट्रेस खोजें",reviews:"समीक्षाएं",about:"हमारे बारे में",contact:"संपर्क",login:"लॉगिन / साइन अप"}:lang==="hinglish"?{shop:"Shop",studio:"3D Studio",find:"Apna mattress chunein",reviews:"Reviews",about:"About",contact:"Contact",login:"Login / Sign Up"}:{shop:"Shop",studio:"3D Studio",find:"Find Your Mattress",reviews:"Reviews",about:"About",contact:"Contact",login:"Login / Sign Up"};
 const links=[["/#reviews",labels.reviews],["/#about",labels.about],["/#contact",labels.contact]];
 return <>
  <div className="topline premium-topline">
   <span><Truck/> Free Delivery Across India</span><i/><span><ShieldCheck/> 10-Year Warranty</span><i/><span><CreditCard/> Secure Payments</span>
   <div className="topline-contact"><a href="tel:+919820012345"> <span>+91 98200 12345</span></a><a href="mailto:support@diymattress.example"><Headphones/> Support</a></div>
  </div>
  <header className="site-header premium-header">
   <Link href="/" className="brand"><span className="brand-mark"><BedDouble size={21}/></span><span><b>DIY MATTRESS<sup>®</sup></b><small>COMFORT, CRAFTED AROUND YOU</small></span></Link>
   <nav className="desktop-nav premium-nav">
    <button className={mega?"nav-shop active":"nav-shop"} onClick={()=>setMega(v=>!v)} aria-expanded={mega}>{labels.shop}<ChevronDown size={14}/></button>
    <Link href="/studio" className="studio-nav-link">{labels.studio}<span>NEW</span></Link>
    <Link href="/finder">{labels.find}<ChevronDown size={13}/></Link>
    {links.map(([href,label])=><Link key={href} href={href}>{label}</Link>)}
   </nav>
   <div className="header-actions">
    <Link aria-label="Search mattresses" href="/shop" className="icon-button"><Search/></Link>
    <Link aria-label="Wishlist" href="/wishlist" className="icon-button"><Heart/><i>{wishlist.length}</i></Link>
    <Link aria-label="Cart" href="/cart" className="icon-button"><ShoppingBag/><i>{cart.length}</i></Link>
    <Link aria-label="Account" href="/account" className="icon-button account-action"><UserRound/></Link>
    <button className="icon-button theme-toggle" onClick={()=>setDark(!dark)} aria-label={dark?"Switch to light mode":"Switch to dark mode"} aria-pressed={dark}>{dark?<Sun/>:<Moon/>}</button>
    <div className="language-wrap"><button className="language-trigger" onClick={()=>setPrefs(v=>!v)} aria-expanded={prefs}><Globe2 size={17}/><span>{lang==="hi"?"हिन्दी":lang==="hinglish"?"Hinglish":"English"}</span><ChevronDown size={13}/></button>
    {prefs&&<div className="language-pop" role="menu"><button className={lang==="en"?"selected":""} onClick={()=>changeLang("en")}><Globe2/>English <small>EN</small></button><button className={lang==="hi"?"selected":""} onClick={()=>changeLang("hi")}><Globe2/>हिन्दी <small>HI</small></button><button className={lang==="hinglish"?"selected":""} onClick={()=>changeLang("hinglish")}><Globe2/>Hinglish <small>HI-EN</small></button></div>}</div>
    <button className="mobile-menu-btn" onClick={()=>setOpen(v=>!v)} aria-label={open?"Close menu":"Open menu"}>{open?<X/>:<Menu/>}</button>
   </div>
   {mega&&<><button className="mega-dismiss" aria-label="Close shop menu" onClick={()=>setMega(false)}/><div className="mega-menu">
    <div className="mega-column"><b>Shop by Category</b>{categoryItems.map(([label,href,Icon])=><Link key={label} href={href} onClick={()=>setMega(false)}><Icon/>{label}<ArrowRight/></Link>)}</div>
    <div className="mega-column"><b>Shop by Need</b>{needItems.map(([label,href,Icon])=><Link key={label} href={href} onClick={()=>setMega(false)}><Icon/>{label}</Link>)}</div>
    <Link href="/finder" className="mega-feature" onClick={()=>setMega(false)}><div className="mega-feature-photo"/><div className="mega-feature-copy"><span>BESTSELLERS</span><strong>Our Most<br/>Loved Mattresses</strong><small>Explore now <ArrowRight/></small></div></Link>
   </div></>}
  </header>
  {open&&<><button className="drawer-backdrop" aria-label="Close menu" onClick={()=>setOpen(false)}/><aside className="mobile-drawer premium-drawer">
   <div className="mobile-drawer-brand"><span className="brand-mark"><BedDouble/></span><span><b>DIY MATTRESS<sup>®</sup></b><small>COMFORT, CRAFTED AROUND YOU</small></span><button onClick={()=>setOpen(false)} aria-label="Close menu"><X/></button></div>
   <nav className="mobile-drawer-links">
    <Link href="/shop" onClick={()=>setOpen(false)}><Layers3/> <span>{labels.shop}</span><X className="drawer-end-icon"/></Link>
    <Link href="/studio" onClick={()=>setOpen(false)}><Sparkles/><span>{labels.studio}</span><em>NEW</em><ArrowRight className="drawer-end-icon"/></Link>
    <Link href="/finder" onClick={()=>setOpen(false)}><BedDouble/><span>{labels.find}</span><ArrowRight className="drawer-end-icon"/></Link>
    {links.map(([href,label],i)=><Link key={href} href={href} onClick={()=>setOpen(false)}><span className="drawer-link-symbol">{["♡","ⓘ","✉"][i]}</span><span>{label}</span></Link>)}
   </nav>
   <div className="mobile-drawer-controls">
    <div className="drawer-language"><Globe2/><div><button className={lang==="en"?"chosen":""} onClick={()=>changeLang("en")}>English</button><button className={lang==="hi"?"chosen":""} onClick={()=>changeLang("hi")}>हिन्दी</button><button className={lang==="hinglish"?"chosen":""} onClick={()=>changeLang("hinglish")}>Hinglish</button></div></div>
    <button className="drawer-theme" onClick={()=>setDark(!dark)}>{dark?<Sun/>:<Moon/>}<span>{dark?"Light mode":"Dark mode"}</span><span className={dark?"theme-switch on":"theme-switch"}><i/></span></button>
   </div>
   <Link className="drawer-login" href="/account" onClick={()=>setOpen(false)}><UserRound/>{labels.login}</Link>
  </aside></>}
 </>;
}
