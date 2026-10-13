import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase/server';

export async function GET(request:NextRequest){
  const code=request.nextUrl.searchParams.get('code');
  const requestedNext=request.nextUrl.searchParams.get('next')||'/dashboard';
  const target=new URL(requestedNext,request.url);
  const next=requestedNext.startsWith('/')&&target.origin===request.nextUrl.origin?target:'/dashboard';
  const supabase=await getSupabaseServer();
  if(code&&supabase){const {error}=await supabase.auth.exchangeCodeForSession(code);if(!error)return NextResponse.redirect(typeof next==='string'?new URL(next,request.url):next);}
  return NextResponse.redirect(new URL('/login?auth=error',request.url));
}
