import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { changeClinicMode, readClinicInstallation } from '@/lib/clinic-modules';
import { parseInstallationModeChange, validInstallationToken } from '@/lib/operator-installations';

export const dynamic = 'force-dynamic';

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function rejectUnauthorized(request: Request) {
  const expected = process.env.BENSON_INSTALLATION_MANAGEMENT_TOKEN;
  if (!validInstallationToken(expected)) return reply({ error: 'not_found' }, 404);
  const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if (!token || !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
    return reply({ error: 'unauthorized' }, 401);
  }
  return null;
}

export async function GET(request: Request) {
  const denied = rejectUnauthorized(request);
  if (denied) return denied;
  try {
    return reply(await readClinicInstallation());
  } catch {
    return reply({ error: 'unavailable' }, 503);
  }
}

export async function PUT(request: Request) {
  const denied = rejectUnauthorized(request);
  if (denied) return denied;
  const change = parseInstallationModeChange(await request.json().catch(() => null));
  if (!change) return reply({ error: 'invalid_change' }, 400);
  try {
    const result = await changeClinicMode(change);
    return result ? reply(result) : reply({ error: 'stale_revision' }, 409);
  } catch {
    return reply({ error: 'unavailable' }, 503);
  }
}
