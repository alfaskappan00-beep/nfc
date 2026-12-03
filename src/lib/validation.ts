import { z } from 'zod';
export const googleReviewUrl = z.string().url().refine(value => {
 const u=new URL(value); return u.protocol==='https:' && !u.username && !u.password && !u.port && (
 (u.hostname==='search.google.com' && u.pathname==='/local/writereview' && !!u.searchParams.get('placeid')) ||
 (u.hostname==='g.page' && u.pathname.length>1) || (u.hostname==='maps.app.goo.gl' && u.pathname.length>1) ||
 (u.hostname==='www.google.com' && u.pathname.startsWith('/maps/')));
},'Use an official HTTPS Google review link');
export const uuid=z.string().uuid();
export const mutation=z.discriminatedUnion('action',[
 z.object({action:z.literal('shop'),id:uuid.optional(),name:z.string().min(2).max(100),slug:z.string().regex(/^[a-z0-9-]{3,80}$/),review_url:z.union([googleReviewUrl,z.literal('')]),active:z.boolean(),color:z.string().regex(/^#[a-fA-F0-9]{6}$/)}),
 z.object({action:z.literal('manager'),id:uuid.optional(),email:z.email().optional(),full_name:z.string().min(2).max(100),shop_id:uuid,active:z.boolean()}),
 z.object({action:z.literal('role'),id:uuid,role:z.enum(['manager','super_admin']),shop_id:uuid.nullable(),active:z.boolean()}),
 z.object({action:z.literal('card'),shop_id:uuid,label:z.string().min(2).max(100)}),
 z.object({action:z.literal('card-create'),label:z.string().min(2).max(100)}),
 z.object({action:z.literal('card-assign'),id:uuid,shop_id:uuid}),
 z.object({action:z.literal('card-status'),id:uuid,active:z.boolean()}),
 z.object({action:z.literal('category'),id:uuid,points:z.number().int().min(0).max(1000),active:z.boolean()}),
 z.object({action:z.literal('award'),shop_id:uuid,category_id:uuid,score:z.number().min(0).max(100),note:z.string().min(3).max(2000),request_id:uuid}),
 z.object({action:z.literal('reverse'),id:uuid,reason:z.string().min(3).max(2000)}),
 z.object({action:z.literal('snapshot'),shop_id:uuid,total_reviews:z.number().int().min(0).max(100000000),average_rating:z.number().min(1).max(5).nullable(),note:z.string().min(3).max(500)})
]);
export function dateRange(from:string|null,to:string|null){
 const day=/^\d{4}-\d{2}-\d{2}$/;
 if(!from||!to||!day.test(from)||!day.test(to)) throw new Error('Choose valid dates');
 const start=new Date(from+'T00:00:00+05:30'); const end=new Date(new Date(to+'T00:00:00+05:30').getTime()+86400000);
 if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<=start||+end-+start>367*86400000) throw new Error('Choose a date range of at most one year');
 return {from:start.toISOString(),to:end.toISOString()};
}
export function pointsFor(weight:number,score:number){if(weight<0||weight>1000||score<0||score>100) throw new Error('Invalid score');return Math.round(weight*score/100);}
