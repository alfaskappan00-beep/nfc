import { NextResponse } from 'next/server';
import { identity,service } from '@/lib/supabase';
import { mutation } from '@/lib/validation';
import { check,failure,originCheck,rate } from '@/lib/http';
export async function POST(request:Request){try{
 originCheck(request); const {client,user}=await identity(true); await rate(request,'manage',100);
 const v=mutation.parse(await request.json());
 switch(v.action){
 case 'shop':{const {action,id,...row}=v;void action; const payload={...row,review_url:row.review_url||null};check(id?await client.from('shops').update(payload).eq('id',id):await client.from('shops').insert(payload));break;}
 case 'manager':{
 if(v.id){check(await client.from('users').update({full_name:v.full_name,shop_id:v.shop_id,active:v.active}).eq('id',v.id).eq('role','manager'));}
 else {if(!v.email) throw new Error('Email required');const admin=service();const invited=check(await admin.auth.admin.inviteUserByEmail(v.email,{redirectTo:process.env.APP_URL+'/auth/callback?next=/reset-password'}));
 if(!invited.data.user) throw new Error('Invitation failed');
 const saved=await client.from('users').insert({id:invited.data.user.id,full_name:v.full_name,role:'manager',shop_id:v.shop_id,active:v.active});
 if(saved.error){await admin.auth.admin.deleteUser(invited.data.user.id);check(saved);} } break;}
 case 'role':{if(v.id===user.id) throw new Error('Another administrator must change your permissions');if(v.role==='manager'&&!v.shop_id) throw new Error('Manager needs a shop');check(await client.from('users').update({role:v.role,shop_id:v.shop_id,active:v.active}).eq('id',v.id));break;}
 case 'card':check(await client.rpc('replace_card',{p_shop:v.shop_id,p_label:v.label}));break;
 case 'card-create':{const row=check(await client.rpc('create_qr',{p_label:v.label}));const card=Array.isArray(row.data)?row.data[0]:row.data;if(!card)throw new Error('QR code could not be created');return NextResponse.json({ok:true,card});}
 case 'card-assign':check(await client.rpc('assign_qr',{p_card:v.id,p_shop:v.shop_id}));break;
 case 'card-status':{if(v.active){const card=check(await client.from('nfc_cards').select('replaced_by').eq('id',v.id).single());if(card.data?.replaced_by) throw new Error('Replaced cards cannot be reactivated');}check(await client.from('nfc_cards').update({active:v.active}).eq('id',v.id));break;}
 case 'category':check(await client.from('performance_categories').update({points:v.points,active:v.active}).eq('id',v.id));break;
 case 'award':check(await client.rpc('award_points',{p_shop:v.shop_id,p_category:v.category_id,p_score:v.score,p_note:v.note,p_request:v.request_id}));break;
 case 'reverse':check(await client.rpc('reverse_points',{p_id:v.id,p_reason:v.reason}));break;
 case 'snapshot':check(await service().from('review_snapshots').insert({shop_id:v.shop_id,total_reviews:v.total_reviews,average_rating:v.average_rating,source:'manual',note:v.note,recorded_by:user.id}));break;
 }
 return NextResponse.json({ok:true});
}catch(e){return failure(e);}}
