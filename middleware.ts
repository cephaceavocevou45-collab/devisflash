import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { CookieOptions } from '@supabase/ssr';
export async function middleware(request:NextRequest){
  const guarded=request.nextUrl.pathname==='/dashboard'||request.nextUrl.pathname.startsWith('/admin')||request.nextUrl.pathname.startsWith('/settings');
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key){if(!guarded)return NextResponse.next({request});const login=new URL('/login',request.url);login.searchParams.set('setup','required');return NextResponse.redirect(login);}
  let response=NextResponse.next({request});const supabase=createServerClient(url,key,{cookies:{getAll:()=>request.cookies.getAll(),setAll(cookiesToSet:Array<{name:string;value:string;options:CookieOptions}>){cookiesToSet.forEach(({name,value})=>request.cookies.set(name,value));response=NextResponse.next({request});cookiesToSet.forEach(({name,value,options})=>response.cookies.set(name,value,options));}}});
  const {data:{user}}=await supabase.auth.getUser();
  if(guarded&&!user){const login=new URL('/login',request.url);login.searchParams.set('next',request.nextUrl.pathname);return NextResponse.redirect(login);}
  return response;
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico).*)']};
