'use client';

import { StrictMode, useEffect } from 'react';
import dynamic from 'next/dynamic';

const LegacyRouterApp = dynamic(() => import('../src/LegacyRouterApp.jsx'), {
  ssr: false,
  loading: () => <div className="app-boot-screen"><span className="app-boot-mark">DIY <b>MATTRESS</b></span><span className="app-boot-line" /></div>,
});

export default function LegacyApp() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  return <StrictMode><LegacyRouterApp /></StrictMode>;
}
