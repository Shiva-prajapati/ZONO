import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { getBaseIceServers } from '@/lib/call-config';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const servers = getBaseIceServers();

  // Optional server-only configurable free-tier TURN env vars
  const turnUrlsRaw = process.env.CALL_TURN_URLS || '';
  if (turnUrlsRaw.trim()) {
    const urls = turnUrlsRaw
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      servers.push({
        urls,
        ...(process.env.CALL_TURN_USERNAME ? { username: process.env.CALL_TURN_USERNAME } : {}),
        ...(process.env.CALL_TURN_CREDENTIAL ? { credential: process.env.CALL_TURN_CREDENTIAL } : {}),
      });
    }
  }

  return NextResponse.json({ iceServers: servers });
}
