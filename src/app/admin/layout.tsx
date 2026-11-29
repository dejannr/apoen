import { redirect } from 'next/navigation';
import { adminIdentity } from '@/server/admin';
import AdminShell from '@/components/admin/admin-shell';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const identity = await adminIdentity();
  if ('error' in identity) {
    if (identity.error === 'UNAUTHENTICATED') redirect('/login');
    return <main><h1>Nemaš administratorska prava</h1><p>Administracija je dostupna samo administratorima.</p></main>;
  }

  return <AdminShell>{children}</AdminShell>;
}
