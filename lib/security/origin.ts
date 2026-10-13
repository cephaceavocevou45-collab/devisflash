import 'server-only';
import { NextResponse } from 'next/server';

/** Require a browser Origin exactly matching the configured public application origin. */
export function sameOriginError(request: Request): NextResponse | null {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!configuredUrl) return NextResponse.json({ error: 'Origine de sécurité non configurée.' }, { status: 503 });
  const requestOrigin = request.headers.get('origin');
  if (!requestOrigin) return NextResponse.json({ error: 'En-tête Origin requis.' }, { status: 403 });
  try {
    const expected = new URL(configuredUrl);
    const actual = new URL(requestOrigin);
    if (!['https:', 'http:'].includes(expected.protocol) || actual.origin !== requestOrigin || actual.origin !== expected.origin) {
      return NextResponse.json({ error: 'Origine de requête non autorisée.' }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: 'Origine de requête invalide.' }, { status: 403 });
  }
  return null;
}
