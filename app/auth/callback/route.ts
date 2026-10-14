import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET(request:NextRequest){
  const requestedNext=request.nextUrl.searchParams.get('next')||'/dashboard';
  const target=new URL(requestedNext,request.url);
  const next=requestedNext.startsWith('/')&&target.origin===request.nextUrl.origin?target:'/dashboard';
  // Legacy email links land here during the provider transition; Better Auth owns verification URLs.
  return NextResponse.redirect(next);
}
