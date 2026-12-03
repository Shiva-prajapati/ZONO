import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST() {
  return NextResponse.json(
    {
      error:
        'Email OTP verification is mandatory for new registrations. Please verify your email using the OTP registration flow.',
    },
    { status: 400 }
  );
}
