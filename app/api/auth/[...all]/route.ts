import { NextResponse } from 'next/server';
import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '@/lib/auth';

export const runtime = 'nodejs';

const handlers = toNextJsHandler(auth);
function configured() {
  const missing = !process.env.DATABASE_URL
    || (process.env.NODE_ENV === 'production' && (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32))
    || process.env.EMAIL_PROVIDER !== 'resend'
    || !process.env.RESEND_API_KEY
    || !process.env.EMAIL_FROM;
  return missing ? NextResponse.json({ error: 'Authentification non configurée. Vérifiez la base, le secret Better Auth et le service e-mail.' }, { status: 503 }) : null;
}

export async function GET(request: Request) {
  const response = configured();
  return response || handlers.GET(request);
}
export async function POST(request: Request) {
  const response = configured();
  return response || handlers.POST(request);
}
