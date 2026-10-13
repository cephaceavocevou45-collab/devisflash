import { NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { isVerifiedAdmin } from '@/lib/admin';
import type { InvoiceDocument } from '@/lib/types';

export async function GET(){
  const session=await getSupabaseServer();
  if(!session)return NextResponse.json({error:'Supabase n’est pas configuré.'},{status:503});
  const {data:{user}}=await session.auth.getUser();
  if(!user)return NextResponse.json({error:'Connectez-vous pour continuer.'},{status:401});
  if(!isVerifiedAdmin(user))return NextResponse.json({error:'Accès réservé à l’administration.'},{status:403});
  const admin=getSupabaseAdmin();
  if(!admin)return NextResponse.json({error:'Ajoutez SUPABASE_SERVICE_ROLE_KEY côté serveur pour activer les statistiques globales.'},{status:503});
  const [documents,documentCount,pendingCount,paidCount,users]=await Promise.all([
    admin.from('documents').select('id,owner_id,payload,status,is_public,updated_at').order('updated_at',{ascending:false}).limit(100),
    admin.from('documents').select('id',{count:'exact',head:true}),
    admin.from('documents').select('id',{count:'exact',head:true}).eq('status','En attente'),
    admin.from('documents').select('id',{count:'exact',head:true}).eq('status','Payé'),
    admin.auth.admin.listUsers({page:1,perPage:1000}),
  ]);
  const queryError=documents.error||documentCount.error||pendingCount.error||paidCount.error||users.error;
  if(queryError)return NextResponse.json({error:'Impossible de charger les données administratives.'},{status:500});
  const emails=new Map(users.data.users.map(item=>[item.id,item.email||'Adresse non renseignée']));
  const recent=(documents.data||[]).map(row=>{const payload=row.payload as InvoiceDocument;return{id:row.id,ownerId:row.owner_id,ownerEmail:emails.get(row.owner_id)||'Compte supprimé',businessName:payload.business?.name||'Entreprise',clientName:payload.client?.name||'Client',type:payload.type,status:row.status,isPublic:row.is_public,amount:payload.items?.reduce((sum,line)=>sum+Math.max(0,line.quantity)*Math.max(0,line.unitPrice),0)||0,updatedAt:row.updated_at};});
  return NextResponse.json({stats:{users:users.data.total,documents:documentCount.count||0,pending:pendingCount.count||0,paid:paidCount.count||0},recentUsers:users.data.users.slice(0,8).map(item=>({id:item.id,email:item.email||'Adresse non renseignée',createdAt:item.created_at,lastSignInAt:item.last_sign_in_at||null})),recentDocuments:recent});
}
