import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/server/auth';
import { adminIdentity } from '@/server/admin';

export const dynamic = 'force-dynamic';

export default async function Admin() {
  const identity = await adminIdentity();
  if ('error' in identity) {
    const session = await getServerSession(authOptions);
    if (!session?.user) redirect('/login');
    return <main><h1>Nemaš administratorska prava</h1></main>;
  }
  redirect('/admin/sets');
}
