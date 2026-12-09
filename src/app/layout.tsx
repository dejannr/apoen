import type { Metadata } from 'next';
import './globals.css';
import './daily-map.css';
import ServiceWorker from '@/components/service-worker';
export const metadata: Metadata = { title: 'Teritorija', description: 'Dnevni kviz na mapi Srbije', icons: { icon: '/icons/teritorija-icon.svg', apple: '/icons/icon-192.png' } };
const themeInit = `try{const saved=localStorage.getItem('apoen-theme');document.documentElement.dataset.theme=saved==='light'?'light':'dark'}catch{document.documentElement.dataset.theme='dark'}`;
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="sr-Latn" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeInit}} /></head><body><ServiceWorker />{children}</body></html>; }
