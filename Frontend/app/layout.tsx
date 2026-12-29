import type {Metadata} from "next";import "./globals.css";import {Providers} from "@/components/providers";import Header from "@/components/Header";import Footer from "@/components/Footer";
export const metadata:Metadata={title:"DIY Mattress — Rest, reimagined",description:"Discover your comfort. Explore mattresses and create your own in the 3D Studio."};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" suppressHydrationWarning><body><Providers><Header/><main>{children}</main><Footer/></Providers></body></html>}
