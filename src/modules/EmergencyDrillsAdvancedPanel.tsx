import React, { useEffect, useState } from 'react';
import { useHse } from '../context/HseContext';
import { getSupabaseClient } from '../services/supabaseClient';
import { readJson, writeJson } from '../utils/safeStorage';
import { UI_BTN_PRIMARY, UI_BTN_SECONDARY, UI_CARD, UI_INPUT_CLASS, UI_LABEL_CLASS } from '../components/ui/styles';

type DrillRef = { id: string; organization_id: string; report_status?: string; approved_by?: string | null; approved_at?: string | null; recurrence_group_id?: string | null };
type Msel = { id:string; inject_number:number; planned_offset_minutes:number; inject_title:string; inject_description:string; delivery_method:string; expected_action:string; controller_notes:string; status:'planned'|'delivered'|'skipped'; delivered_at?:string|null };
type RoleRow = { id:string; profile_id:string; assignment_role:'controller'|'evaluator'|'observer'; notes:string };
type DocRow = { id:string; file_name:string; storage_path:string; mime_type:string; file_size_bytes:number|null; document_type:string; description:string };
type Review = { id:string; from_status:string; to_status:string; comment:string; actor_id:string|null; created_at:string }; type SeriesItem={id:string;title:string;status:string;planned_at:string;recurrence_index:number|null;recurrence_group_id:string|null;cancelled_reason?:string};
const statusLabel:Record<string,string>={draft:'پیش‌نویس',submitted:'ارسال‌شده',changes_requested:'نیازمند اصلاح',rejected:'ردشده',approved:'تأیید نهایی'};
const roleLabel:Record<string,string>={controller:'Controller',evaluator:'Evaluator',observer:'Observer'};
const input=UI_INPUT_CLASS;
export const EmergencyDrillsAdvancedPanel:React.FC<{drill:DrillRef|null;onDrillUpdated?:()=>void}>=({drill,onDrillUpdated})=>{
 const {snapshot,currentUser,environment,effectiveOnline,showToast}=useHse();
 const [msel,setMsel]=useState<Msel[]>([]),[roles,setRoles]=useState<RoleRow[]>([]),[docs,setDocs]=useState<DocRow[]>([]),[reviews,setReviews]=useState<Review[]>([]),[series,setSeries]=useState<SeriesItem[]>([]); const [newSeriesDate,setNewSeriesDate]=useState('');
 const [busy,setBusy]=useState(false),[comment,setComment]=useState(''); const [reportStatus,setReportStatus]=useState(drill?.report_status||'draft');
 const [inject,setInject]=useState({inject_number:'1',planned_offset_minutes:'0',inject_title:'',inject_description:'',delivery_method:'verbal',expected_action:'',controller_notes:''});
 const [assignment,setAssignment]=useState({profile_id:'',assignment_role:'controller' as RoleRow['assignment_role'],notes:''});
 const [doc,setDoc]=useState({file_name:'',storage_path:'',mime_type:'application/octet-stream',file_size_bytes:'',document_type:'other',description:''});
 const [selectedFile,setSelectedFile]=useState<File|null>(null);
 const canManage=['super_admin','hse_manager','hse_officer'].includes(currentUser?.role||'');
 const canReview=['super_admin','hse_manager'].includes(currentUser?.role||'');
 const canOperate=canManage||roles.some(x=>x.profile_id===currentUser?.id&&x.assignment_role==='controller');
 const reload=async()=>{
  if(!drill)return;
  if(environment==='production'){
   const sb=getSupabaseClient(); if(!sb||!effectiveOnline)throw new Error('برای بارگذاری اطلاعات تکمیلی اتصال آنلاین لازم است.');
   const [m,r,d,a,s]=await Promise.all([
    sb.from('emergency_drill_msel').select('*').eq('organization_id',drill.organization_id).eq('drill_id',drill.id).order('inject_number'),
    sb.from('emergency_drill_role_assignments').select('*').eq('organization_id',drill.organization_id).eq('drill_id',drill.id).order('created_at'),
    sb.from('emergency_drill_documents').select('*').eq('organization_id',drill.organization_id).eq('drill_id',drill.id).order('created_at',{ascending:false}),
    sb.from('emergency_drill_aar_reviews').select('*').eq('organization_id',drill.organization_id).eq('drill_id',drill.id).order('created_at',{ascending:false}),
    drill.recurrence_group_id?sb.from('emergency_drills').select('id,title,status,planned_at,recurrence_index,recurrence_group_id,cancelled_reason').eq('organization_id',drill.organization_id).eq('recurrence_group_id',drill.recurrence_group_id).order('recurrence_index'):Promise.resolve({data:[],error:null})
   ]);
   const err=m.error||r.error||d.error||a.error||s.error;if(err)throw err;
   setMsel((m.data||[]) as Msel[]);setRoles((r.data||[]) as RoleRow[]);setDocs((d.data||[]) as DocRow[]);setReviews((a.data||[]) as Review[]);setSeries((s.data||[]) as SeriesItem[]);
  }else{
   const key='araz_hse_drill_advanced_'+snapshot.organization.id+'_'+drill.id;
   const data=readJson<Record<string, any>>(key, {});
   const main=readJson<Record<string, any>>('araz_hse_drill_workspace_'+snapshot.organization.id, {});
   setMsel(data.msel||[]);setRoles(data.roles||[]);setDocs(data.docs||[]);setReviews(data.reviews||[]);setSeries(data.series||main.drills?.filter((x:SeriesItem)=>x.recurrence_group_id===drill.recurrence_group_id)||[]);
  }
 };
 useEffect(()=>{setReportStatus(drill?.report_status||'draft');setMsel([]);setRoles([]);setDocs([]);setReviews([]);setSeries([]);if(drill)void reload().catch(e=>showToast('error',e instanceof Error?e.message:'بارگذاری ناموفق بود.'));},[drill?.id,drill?.report_status,environment,effectiveOnline]);
 const persistDemo=(patch:Partial<{msel:Msel[];roles:RoleRow[];docs:DocRow[];reviews:Review[];series:SeriesItem[]}>)=>{
  if(!drill)return;const key='araz_hse_drill_advanced_'+snapshot.organization.id+'_'+drill.id;
  const old=readJson<Record<string, any>>(key, {});if(!writeJson(key,{...old,...patch}))showToast('error','ذخیره‌سازی محلی ناموفق بود');if(patch.series){const mainKey='araz_hse_drill_workspace_'+snapshot.organization.id;const main=readJson<Record<string, any>>(mainKey, {});const ids=new Set(patch.series.map(x=>x.id));main.drills=(main.drills||[]).map((x:any)=>ids.has(x.id)?{...x,...patch.series!.find(y=>y.id===x.id)}:x);if(!writeJson(mainKey,main))showToast('error','ذخیره‌سازی محلی ناموفق بود');}
 };
 const run=async(fn:()=>Promise<void>,success:string)=>{setBusy(true);try{await fn();showToast('success',success);await reload();}catch(e){showToast('error',e instanceof Error?e.message:'عملیات ناموفق بود.');}finally{setBusy(false);}};
 const addInject=()=>run(async()=>{
  if(!drill||!inject.inject_title.trim())throw new Error('عنوان Inject الزامی است.');
  if(!Number.isInteger(Number(inject.inject_number))||Number(inject.inject_number)<1)throw new Error('شماره Inject باید عدد صحیح مثبت باشد.');
  if(!Number.isInteger(Number(inject.planned_offset_minutes))||Number(inject.planned_offset_minutes)<0)throw new Error('زمان Inject باید عدد صحیح نامنفی باشد.');
  const row={organization_id:drill.organization_id,drill_id:drill.id,inject_number:Number(inject.inject_number),planned_offset_minutes:Number(inject.planned_offset_minutes),inject_title:inject.inject_title.trim(),inject_description:inject.inject_description,delivery_method:inject.delivery_method,expected_action:inject.expected_action,controller_notes:inject.controller_notes,status:'planned'};
  if(environment==='production'){const sb=getSupabaseClient();if(!sb)throw new Error('Supabase در دسترس نیست.');const {error}=await sb.from('emergency_drill_msel').insert(row);if(error)throw error;}
  else{const next=[...msel,{...row,id:crypto.randomUUID()} as Msel].sort((a,b)=>a.inject_number-b.inject_number);setMsel(next);persistDemo({msel:next});}
  setInject(p=>({...p,inject_number:String(Number(p.inject_number)+1),inject_title:'',inject_description:'',expected_action:'',controller_notes:''}));
 },'Inject به MSEL اضافه شد.');
 const updateInject=(item:Msel,status:Msel['status'])=>run(async()=>{
  if(environment==='production'){const sb=getSupabaseClient();if(!sb)throw new Error('Supabase در دسترس نیست.');const {data,error}=await sb.from('emergency_drill_msel').update({status,delivered_at:status==='delivered'?new Date().toISOString():null,delivered_by:status==='delivered'?currentUser?.id:null,updated_at:new Date().toISOString()}).eq('id',item.id).eq('organization_id',drill!.organization_id).eq('status','planned').select('id');if(error)throw error;if(!data?.length)throw new Error('Inject قبلاً تغییر کرده یا دسترسی لازم را ندارید.');}
  else{const next=msel.map(x=>x.id===item.id?{...x,status,delivered_at:status==='delivered'?new Date().toISOString():null}:x);setMsel(next);persistDemo({msel:next});}
 },'وضعیت Inject به‌روزرسانی شد.');
 const addRole=()=>run(async()=>{
  if(!drill||!assignment.profile_id)throw new Error('کاربر را انتخاب کنید.');
  const row={organization_id:drill.organization_id,drill_id:drill.id,profile_id:assignment.profile_id,assignment_role:assignment.assignment_role,notes:assignment.notes};
  if(environment==='production'){const sb=getSupabaseClient();if(!sb)throw new Error('Supabase در دسترس نیست.');const {error}=await sb.from('emergency_drill_role_assignments').insert(row);if(error)throw error;}
  else{const next=[...roles,{...row,id:crypto.randomUUID()} as RoleRow];setRoles(next);persistDemo({roles:next});}
 },'نقش عملیاتی تخصیص یافت.');
 const addDocument=()=>run(async()=>{
  if(!drill||!selectedFile)throw new Error('ابتدا فایل سند را انتخاب کنید.');
  if(selectedFile.size<=0||selectedFile.size>20*1024*1024)throw new Error('حجم فایل باید بین صفر تا ۲۰ مگابایت باشد.');
  const allowed=['application/pdf','image/jpeg','image/png','image/webp','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation','text/plain','text/csv'];
  if(!allowed.includes(selectedFile.type))throw new Error('نوع فایل پشتیبانی نمی‌شود. PDF، تصاویر، Office، TXT و CSV مجاز هستند.');
  const sb=getSupabaseClient();
  if(environment==='production'&&(!sb||!effectiveOnline))throw new Error('برای آپلود سند اتصال آنلاین لازم است.');
  const safeName=selectedFile.name.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100)||'document';
  const storagePath=drill.organization_id+'/'+drill.id+'/'+crypto.randomUUID()+'-'+safeName;
  let uploaded=false;
  if(environment==='production'){
   const {error}=await sb!.storage.from('emergency-drill-documents').upload(storagePath,selectedFile,{upsert:false,contentType:selectedFile.type});
   if(error)throw error;
   uploaded=true;
  }
  const row={organization_id:drill.organization_id,drill_id:drill.id,file_name:(doc.file_name.trim()||selectedFile.name),storage_path:storagePath,mime_type:selectedFile.type,file_size_bytes:selectedFile.size,document_type:doc.document_type,description:doc.description,uploaded_by:currentUser?.id||null};
  try{
   if(environment==='production'){const {error}=await sb!.from('emergency_drill_documents').insert(row);if(error)throw error;}
   else{const next=[{...row,id:crypto.randomUUID()},...docs] as DocRow[];setDocs(next);persistDemo({docs:next});}
  }catch(error){if(uploaded)await sb!.storage.from('emergency-drill-documents').remove([storagePath]);throw error;}
  setDoc({file_name:'',storage_path:'',mime_type:'application/octet-stream',file_size_bytes:'',document_type:'other',description:''});setSelectedFile(null);
 },'فایل سند به‌صورت خصوصی بارگذاری و ثبت شد.');
 const downloadDocument=async(item:DocRow)=>{
  let popup:Window|null=null;
  try{
   if(environment!=='production'){showToast('warning','دانلود سند فقط در محیط Production فعال است.');return;}
   const sb=getSupabaseClient();if(!sb||!effectiveOnline)throw new Error('اتصال آنلاین در دسترس نیست.');
   popup=window.open('about:blank','_blank');
   const {data,error}=await sb.storage.from('emergency-drill-documents').createSignedUrl(item.storage_path,60);
   if(error)throw error;if(!data?.signedUrl)throw new Error('لینک دانلود امن ساخته نشد.');
   if(popup)popup.location.href=data.signedUrl;else window.location.href=data.signedUrl;
  }catch(e){popup?.close();showToast('error',e instanceof Error?e.message:'دانلود فایل ناموفق بود.');}
 };
  const rescheduleSeries=()=>run(async()=>{
  if(!drill?.recurrence_group_id||!newSeriesDate)throw new Error('این مانور عضو یک سری تکرارشونده نیست یا تاریخ جدید تعیین نشده است.');
  const base=series.find(x=>x.id===drill.id);if(!base)throw new Error('اطلاعات سری در دسترس نیست.');
  const delta=new Date(newSeriesDate).getTime()-new Date(base.planned_at).getTime();if(!Number.isFinite(delta))throw new Error('تاریخ جدید معتبر نیست.');
  const targets=series.filter(x=>x.status==='planned');if(!targets.length)throw new Error('نوبت برنامه‌ریزی‌شده‌ای برای تغییر وجود ندارد.');
  if(environment==='production'){const sb=getSupabaseClient();if(!sb||!effectiveOnline)throw new Error('اتصال آنلاین در دسترس نیست.');const {data,error}=await sb.rpc('reschedule_emergency_drill_series',{p_group_id:drill.recurrence_group_id,p_base_drill_id:drill.id,p_new_base_planned_at:new Date(newSeriesDate).toISOString()});if(error)throw error;if(!data)throw new Error('هیچ نوبت برنامه‌ریزی‌شده‌ای تغییر نکرد.');}
  else{const next=series.map(x=>targets.some(t=>t.id===x.id)?{...x,planned_at:new Date(new Date(x.planned_at).getTime()+delta).toISOString()}:x);setSeries(next);persistDemo({series:next});}
 },'تاریخ نوبت‌های برنامه‌ریزی‌شده سری جابه‌جا شد.');
 const cancelSeries=()=>run(async()=>{
  if(!drill?.recurrence_group_id)throw new Error('این مانور عضو سری تکرارشونده نیست.');
  const targets=series.filter(x=>x.status==='planned');if(!targets.length)throw new Error('نوبت برنامه‌ریزی‌شده‌ای برای لغو وجود ندارد.');
  if(environment==='production'){const sb=getSupabaseClient();if(!sb||!effectiveOnline)throw new Error('اتصال آنلاین در دسترس نیست.');const {data,error}=await sb.rpc('cancel_emergency_drill_series',{p_group_id:drill.recurrence_group_id,p_reason:'لغو سری توسط مدیر'});if(error)throw error;if(!data)throw new Error('هیچ نوبت برنامه‌ریزی‌شده‌ای لغو نشد.');}
  else{const next=series.map(x=>targets.some(t=>t.id===x.id)?{...x,status:'cancelled',cancelled_reason:'لغو سری توسط مدیر'}:x);setSeries(next);persistDemo({series:next});}
 },'تمام نوبت‌های برنامه‌ریزی‌شده سری لغو شدند؛ مانورهای اجراشده دست‌نخورده باقی ماندند.');
 const reviewAar=(toStatus:'changes_requested'|'rejected'|'approved')=>run(async()=>{
  if(!drill||!canReview)throw new Error('دسترسی بررسی AAR ندارید.');
  if(!comment.trim()&&toStatus!=='approved')throw new Error('برای رد یا درخواست اصلاح، توضیح الزامی است.');
  const patch:any={report_status:toStatus,aar_review_comment:comment.trim(),updated_by:currentUser?.id,updated_at:new Date().toISOString()};
  if(toStatus==='approved'){patch.approved_by=currentUser?.id;patch.approved_at=new Date().toISOString();}
  if(environment==='production'){const sb=getSupabaseClient();if(!sb)throw new Error('Supabase در دسترس نیست.');const {error}=await sb.from('emergency_drills').update(patch).eq('id',drill.id).eq('organization_id',drill.organization_id);if(error)throw error;}
  else{const next=[...reviews,{id:crypto.randomUUID(),from_status:reportStatus,to_status:toStatus,comment:comment.trim(),actor_id:currentUser?.id||null,created_at:new Date().toISOString()}];setReviews(next);persistDemo({reviews:next});}
  setComment('');setReportStatus(toStatus);onDrillUpdated?.();
 },toStatus==='approved'?'گزارش AAR تأیید شد.':toStatus==='rejected'?'گزارش AAR رد شد.':'گزارش برای اصلاح بازگشت.');
 const submitAgain=()=>run(async()=>{
  if(!drill||!canManage)throw new Error('دسترسی ارسال گزارش ندارید.');
  const patch={report_status:'submitted',aar_review_comment:'',approved_by:null,approved_at:null,updated_by:currentUser?.id,updated_at:new Date().toISOString()};
  if(environment==='production'){const sb=getSupabaseClient();if(!sb)throw new Error('Supabase در دسترس نیست.');const {error}=await sb.from('emergency_drills').update(patch).eq('id',drill.id).eq('organization_id',drill.organization_id);if(error)throw error;}
  else{const next=[...reviews,{id:crypto.randomUUID(),from_status:drill.report_status||'draft',to_status:'submitted',comment:'ارسال مجدد',actor_id:currentUser?.id||null,created_at:new Date().toISOString()}];setReviews(next);persistDemo({reviews:next});}
  setReportStatus('submitted');onDrillUpdated?.();
 },'AAR مجدداً ارسال شد.');
 if(!drill)return <section className={UI_CARD+' p-4'}><p>برای مشاهده MSEL، نقش‌ها، اسناد و تاریخچه AAR ابتدا یک مانور را از دفتر مانورها انتخاب کنید.</p></section>;
 return <section className={UI_CARD+' p-4 space-y-6'}>
  <header><h3 className="font-semibold text-lg">ابزارهای پیشرفته مانور</h3><p className="text-xs text-slate-500 mt-1">MSEL، تخصیص نقش‌ها، رجیستری اسناد و گردش‌کار بازبینی AAR · {drill.id.slice(0,8)}</p></header>
  {drill.recurrence_group_id&&<div className="border-b pb-4 space-y-3">
   <h4 className="font-semibold">مدیریت سری مانورهای تکرارشونده</h4>
   <p className="text-xs text-slate-500">تغییر تاریخ فقط روی نوبت‌های آینده با وضعیت برنامه‌ریزی‌شده اعمال می‌شود؛ نوبت‌های اجراشده یا تکمیل‌شده تغییر نمی‌کنند.</p>
   <div className="flex flex-wrap gap-2"><input className={input+' max-w-xs'} type="datetime-local" value={newSeriesDate} onChange={e=>setNewSeriesDate(e.target.value)}/><button disabled={busy||!canManage} onClick={()=>void rescheduleSeries()} className={UI_BTN_SECONDARY}>جابه‌جایی نوبت‌های آینده</button><button disabled={busy||!canReview} onClick={()=>void cancelSeries()} className={UI_BTN_SECONDARY}>لغو نوبت‌های آینده</button></div>
   <div className="grid md:grid-cols-2 gap-2">{series.map(x=><div key={x.id} className="border rounded p-2 text-sm"><b>{x.title}</b><div className="text-xs text-slate-500">نوبت {x.recurrence_index||'—'} · {new Date(x.planned_at).toLocaleString('fa-IR')} · {x.status}</div></div>)}</div>
  </div>}
  <div className="border-b pb-4 space-y-3">
   <h4 className="font-semibold">گردش‌کار AAR و تاریخچه تصمیم‌ها</h4>
   <div className="flex flex-wrap gap-2 items-center"><span className="text-sm">وضعیت فعلی: <b>{statusLabel[reportStatus]||drill.report_status||'پیش‌نویس'}</b></span>
    {canManage&&['changes_requested','rejected'].includes(reportStatus)&&<button disabled={busy} onClick={()=>void submitAgain()} className={UI_BTN_PRIMARY}>ارسال مجدد برای بررسی</button>}
   </div>
   {canReview&&reportStatus==='submitted'&&<><textarea className={input} rows={2} placeholder="نظر بازبین؛ برای درخواست اصلاح یا رد الزامی است" value={comment} onChange={e=>setComment(e.target.value)}/><div className="flex flex-wrap gap-2"><button disabled={busy} onClick={()=>void reviewAar('changes_requested')} className={UI_BTN_SECONDARY}>درخواست اصلاح</button><button disabled={busy} onClick={()=>void reviewAar('rejected')} className={UI_BTN_SECONDARY}>رد گزارش</button><button disabled={busy} onClick={()=>void reviewAar('approved')} className={UI_BTN_PRIMARY}>تأیید نهایی</button></div></>}
   <div className="space-y-2">{reviews.length?reviews.map(x=><div key={x.id} className="border-r-2 border-slate-300 pr-3 py-1 text-sm"><b>{statusLabel[x.to_status]||x.to_status}</b><span className="text-xs text-slate-500 mr-2">{new Date(x.created_at).toLocaleString('fa-IR')}</span>{x.comment&&<p className="text-slate-600 mt-1">{x.comment}</p>}</div>):<p className="text-xs text-slate-500">هنوز سابقه بازبینی ثبت نشده است.</p>}</div>
  </div>
  <div className="border-b pb-4 space-y-3">
   <h4 className="font-semibold">MSEL — فهرست رویدادهای تزریقی سناریو</h4>
   {canManage&&<div className="grid md:grid-cols-3 gap-2"><input className={input} type="number" min="1" value={inject.inject_number} onChange={e=>setInject({...inject,inject_number:e.target.value})} placeholder="شماره Inject"/><input className={input} type="number" min="0" value={inject.planned_offset_minutes} onChange={e=>setInject({...inject,planned_offset_minutes:e.target.value})} placeholder="دقیقه از شروع"/><input className={input} value={inject.inject_title} onChange={e=>setInject({...inject,inject_title:e.target.value})} placeholder="عنوان Inject"/><input className={input} value={inject.inject_description} onChange={e=>setInject({...inject,inject_description:e.target.value})} placeholder="شرح محرک / پیام"/><select className={input} value={inject.delivery_method} onChange={e=>setInject({...inject,delivery_method:e.target.value})}><option value="verbal">شفاهی</option><option value="radio">بی‌سیم</option><option value="phone">تلفن</option><option value="written">پیام مکتوب</option><option value="simulated">شبیه‌سازی</option></select><input className={input} value={inject.expected_action} onChange={e=>setInject({...inject,expected_action:e.target.value})} placeholder="اقدام مورد انتظار"/><input className={input+' md:col-span-2'} value={inject.controller_notes} onChange={e=>setInject({...inject,controller_notes:e.target.value})} placeholder="یادداشت Controller"/><button disabled={busy} onClick={()=>void addInject()} className={UI_BTN_PRIMARY}>افزودن Inject</button></div>}
   {msel.map(x=><div key={x.id} className="border rounded-lg p-3 flex flex-wrap justify-between gap-2"><div><b>{x.inject_number}. {x.inject_title}</b><p className="text-xs text-slate-500">{x.planned_offset_minutes} دقیقه · {x.delivery_method} · اقدام مورد انتظار: {x.expected_action||'—'}</p><p className="text-sm">{x.inject_description}</p></div><div className="flex items-center gap-2 text-sm"><span>{x.status==='delivered'?'ارسال‌شده':x.status==='skipped'?'ردشده':'برنامه‌ریزی‌شده'}</span>{canManage&&x.status==='planned'&&<><button disabled={busy} onClick={()=>void updateInject(x,'delivered')} className={UI_BTN_SECONDARY}>ثبت اجرا</button><button disabled={busy} onClick={()=>void updateInject(x,'skipped')} className={UI_BTN_SECONDARY}>رد کردن</button></>}</div></div>)}
   {!msel.length&&<p className="text-xs text-slate-500">هنوز Inject تعریف نشده است.</p>}
  </div>
  <div className="border-b pb-4 space-y-3">
   <h4 className="font-semibold">تخصیص نقش‌های عملیاتی</h4>
   {canManage&&<div className="grid md:grid-cols-3 gap-2"><select className={input} value={assignment.profile_id} onChange={e=>setAssignment({...assignment,profile_id:e.target.value})}><option value="">انتخاب کاربر</option>{snapshot.users.filter(u=>u.status==='active').map(u=><option key={u.id} value={u.id}>{u.full_name} · {u.role}</option>)}</select><select className={input} value={assignment.assignment_role} onChange={e=>setAssignment({...assignment,assignment_role:e.target.value as RoleRow['assignment_role']})}>{Object.entries(roleLabel).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><input className={input} value={assignment.notes} onChange={e=>setAssignment({...assignment,notes:e.target.value})} placeholder="شرح مسئولیت"/><button disabled={busy} onClick={()=>void addRole()} className={UI_BTN_PRIMARY}>تخصیص نقش</button></div>}
   {roles.map(x=><div key={x.id} className="border-b py-2 text-sm"><b>{roleLabel[x.assignment_role]}</b> — {snapshot.users.find(u=>u.id===x.profile_id)?.full_name||x.profile_id}{x.notes&&<span className="text-slate-500"> · {x.notes}</span>}</div>)}
   {!roles.length&&<p className="text-xs text-slate-500">نقشی تخصیص داده نشده است.</p>}
  </div>
  <div className="space-y-3">
   <h4 className="font-semibold">رجیستری اسناد مانور</h4>
   <p className="text-xs text-slate-500">در Production فایل‌ها در مخزن خصوصی ذخیره می‌شوند؛ حداکثر حجم ۲۰ مگابایت است. لینک دانلود موقت فقط برای HSE و افراد تخصیص‌یافته ساخته می‌شود. در DEMO آپلود باینری غیرفعال است.</p>
   {canManage&&<div className="grid md:grid-cols-3 gap-2"><input disabled={environment!=='production'} className={input} value={doc.file_name} onChange={e=>setDoc({...doc,file_name:e.target.value})} placeholder="عنوان نمایشی فایل (اختیاری)"/><input disabled={environment!=='production'} className={input} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx,.txt,.csv" onChange={e=>setSelectedFile(e.target.files?.[0]||null)}/><select className={input} value={doc.document_type} onChange={e=>setDoc({...doc,document_type:e.target.value})}><option value="other">سایر</option><option value="scenario">سناریو</option><option value="map">نقشه</option><option value="checklist">چک‌لیست</option><option value="permit">مجوز</option><option value="report">گزارش</option><option value="photo">تصویر</option></select><input className={input+' md:col-span-2'} value={doc.description} onChange={e=>setDoc({...doc,description:e.target.value})} placeholder="توضیحات"/><button disabled={busy||!selectedFile||environment!=='production'} onClick={()=>void addDocument()} className={UI_BTN_PRIMARY}>آپلود و ثبت سند</button></div>}
   {docs.map(x=><div key={x.id} className="border-b py-2 text-sm flex flex-wrap items-center justify-between gap-2"><div><b>{x.file_name}</b><p className="text-xs text-slate-500">{x.document_type} · {x.mime_type} · {Math.ceil((x.file_size_bytes||0)/1024)} KB</p>{x.description&&<p>{x.description}</p>}</div><button type="button" onClick={()=>void downloadDocument(x)} className={UI_BTN_SECONDARY}>دانلود امن</button></div>)}
   {!docs.length&&<p className="text-xs text-slate-500">سندی ثبت نشده است.</p>}
  </div>
 </section>;
};
