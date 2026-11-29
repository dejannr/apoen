import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { adminIdentity } from '@/server/admin';

export async function GET(request: Request) {
  const admin = await adminIdentity();
  if ('error' in admin) return NextResponse.json({ error: admin.error }, { status: admin.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const query = new URL(request.url).searchParams.get('q')?.slice(0, 80) ?? '';
  const users = await db.user.findMany({
    where: { isGuest: false, ...(query ? { nickname: { contains: query, mode: 'insensitive' as const } } : {}) },
    select: {
      id: true,
      nickname: true,
      city: true,
      status: true,
      role: true,
      createdAt: true,
      _count: { select: { attempts: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return NextResponse.json(users, { headers: { 'Cache-Control': 'private, no-store' } });
}
