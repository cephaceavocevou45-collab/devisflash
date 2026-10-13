import { NextResponse, type NextRequest } from 'next/server';

// Session verification is performed against Better Auth from the server page/API.
// This middleware intentionally does not treat the presence of a cookie as proof of authentication.
export function middleware(_request: NextRequest) {
  return NextResponse.next();
}
