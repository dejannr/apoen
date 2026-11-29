import type { Metadata } from 'next';
import './globals.css';
import ServiceWorker from '@/components/service-worker';
export const metadata: Metadata = { title: 'apoen', description: 'Dnevna kviz igra', icons: { icon: '/icons/apoen-icon.svg', apple: '/icons/icon-192.png' } };
const themeInit = `try{const saved=localStorage.getItem('apoen-theme');const theme=saved==='light'?'light':'dark';document.documentElement.dataset.theme=theme;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='light'?'#f5f5f5':'#0a0a0a')}catch{document.documentElement.dataset.theme='dark'}`;
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="sr-Latn" suppressHydrationWarning><head><meta name="theme-color" content="#0a0a0a"/><script dangerouslySetInnerHTML={{__html:themeInit}} /></head><body><ServiceWorker />{children}</body></html>; }
