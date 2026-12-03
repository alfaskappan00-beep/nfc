import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { z } from 'zod';
import { check, failure, originCheck, rate } from '@/lib/http';

export async function POST(request: Request) {
  try {
    originCheck(request);
    await rate(request, 'auth', 10);
    const client = await db();
    const input = z.object({
      action: z.enum(['login', 'logout', 'reset', 'password']),
      username: z.string().trim().min(1).max(100).optional(),
      email: z.email().optional(),
      password: z.string().min(1).max(128).optional()
    }).parse(await request.json());
    const adminUsername = process.env.ADMIN_LOGIN_USERNAME || 'chickbuck';
    const adminEmail = process.env.ADMIN_LOGIN_EMAIL || 'chickbuck@gmail.com';
    const email = input.username
      ? (input.username.toLowerCase() === adminUsername.toLowerCase() ? adminEmail : undefined)
      : input.email;

    if (input.action === 'login') {
      if (!email || !input.password) throw new Error('Invalid username or password');
      const result = await client.auth.signInWithPassword({ email, password: input.password });
      if (result.error) throw new Error('Invalid username or password');
    }
    if (input.action === 'logout') check(await client.auth.signOut());
    if (input.action === 'reset' && email) {
      await client.auth.resetPasswordForEmail(email, { redirectTo: process.env.APP_URL + '/auth/callback?next=/reset-password' });
    }
    if (input.action === 'password') {
      const { data: { user } } = await client.auth.getUser();
      if (!user) throw new Error('Unauthorized');
      if (!input.password || input.password.length < 12) throw new Error('Use at least 12 characters');
      check(await client.auth.updateUser({ password: input.password }));
    }
    return NextResponse.json({ ok: true });
  } catch (error) { return failure(error); }
}
