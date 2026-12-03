import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { identity } from '@/lib/supabase';
import { check, failure, originCheck, rate } from '@/lib/http';
import { z } from 'zod';

export async function POST(request: Request) {
  try {
    originCheck(request);
    const { client, user } = await identity(true);
    await rate(request, 'clear-data', 5);
    const input = z.object({ password: z.string().min(1).max(128), confirmation: z.literal('CLEAR DATA') }).parse(await request.json());
    if (!user.email) throw new Error('Your account has no email address for password verification');

    // Verify the current admin password with an isolated client; do not change the dashboard session.
    const verifier = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const verification = await verifier.auth.signInWithPassword({ email: user.email, password: input.password });
    if (verification.error) throw new Error('Password is incorrect');
    await verifier.auth.signOut();

    check(await client.rpc('clear_operational_data'));
    return NextResponse.json({ ok: true });
  } catch (error) { return failure(error); }
}
