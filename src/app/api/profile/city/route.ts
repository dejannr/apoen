import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authOptions } from '@/server/auth';
import { db } from '@/server/db';
import { sameOrigin } from '@/server/http';
import { normalizeCity } from '@/domain/city';

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const body = z.object({ city: z.string().trim().min(2).max(60) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: 'Unesi važeći naziv grada ili opštine.' }, { status: 400 });
  const city = normalizeCity(body.data.city);
  if (!city) return NextResponse.json({ error: 'Unesi važeći naziv grada ili opštine.' }, { status: 400 });
  const userId = (session.user as { id: string }).id;
  const updated = await db.user.updateMany({ where: { id: userId, cityKey: null, isGuest: false }, data: { city: city.name, cityKey: city.key } });
  if (updated.count === 0) return NextResponse.json({ error: 'Grad je već podešen i ne može se menjati.' }, { status: 409 });
  return NextResponse.json({ city: city.name }, { headers: { 'Cache-Control': 'private, no-store' } });
}
