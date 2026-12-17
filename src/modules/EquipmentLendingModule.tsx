import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowDownToLine, ArrowLeftRight, ClipboardList, Package, Plus, Printer, RefreshCw, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { useHse } from '../context/HseContext';
import { getSupabaseClient } from '../services/supabaseClient';
import { formatJalaliLong, toPersianDigits } from '../utils/jalali';

type Equipment = { id: string; name: string; total_quantity: number; defective_quantity: number; is_consumable: boolean; notes: string };
type LoanItem = { id: string; equipment_id: string; quantity: number; returned_quantity: number; condition_at_issue: string; condition_at_return: string; return_notes: string; equipment?: Equipment };
type Loan = {
  id: string; recipient_type: 'employee'|'contractor'; recipient_full_name: string; recipient_national_id: string;
  recipient_mobile: string; department_name: string; contractor_company: string; work_location: string;
  expected_return_at: string|null; issued_at: string; status: string; issue_signature: string; issue_notes: string;
  issued_by_name: string; items: LoanItem[];
};
type ReturnLine = { loan_item_id: string; quantity: number; condition: string; notes: string };
const DEMO_KEY = 'hse_equipment_lending_demo_v1';
const CONDITION_OPTIONS = ['سالم','نیازمند بررسی','معیوب / خارج از سرویس'];
const digits = (value: string) => value.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

const SignaturePad: React.FC<{ value: string; onChange: (value: string) => void; label: string }> = ({ value, onChange, label }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(Boolean(value));
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;
    const img = new Image();
    img.onload = () => { const ctx = canvas.getContext('2d'); if (ctx) ctx.drawImage(img, 0, 0, canvas.width, canvas.height); };
    img.src = value;
  }, [value]);
  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  };
  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!; canvas.setPointerCapture(event.pointerId);
    const p = point(event); const ctx = canvas.getContext('2d')!;
    ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#172033';
    drawing.current = true;
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const p = point(event); const ctx = canvasRef.current!.getContext('2d')!;
    ctx.lineTo(p.x,p.y); ctx.stroke(); setHasInk(true);
  };
  const finish = () => { if (!drawing.current) return; drawing.current = false; onChange(canvasRef.current!.toDataURL('image/png')); };
  const clear = () => { const c=canvasRef.current!; c.getContext('2d')!.clearRect(0,0,c.width,c.height); setHasInk(false); onChange(''); };
  return <div className="space-y-2"><div className="flex items-center justify-between"><label className="text-sm font-medium">{label}</label><button type="button" onClick={clear} className="text-xs text-slate-500 hover:text-red-600">پاک کردن امضا</button></div><canvas ref={canvasRef} width={600} height={180} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} className="w-full h-28 bg-white border border-dashed border-slate-300 rounded-lg touch-none cursor-crosshair"/><p className="text-[11px] text-slate-500">{hasInk ? 'امضا ثبت شده است.' : 'امضا را با انگشت یا ماوس در کادر رسم کنید.'}</p></div>;
};

const Field: React.FC<{label:string; children:React.ReactNode; required?:boolean}> = ({label,children,required}) => <label className="block space-y-1.5"><span className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}{required && <b className="text-red-500 mr-1">*</b>}</span>{children}</label>;
const inputClass = 'w-full min-h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';
const buttonPrimary = 'inline-flex items-center justify-center gap-2 min-h-10 rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed';
const buttonSecondary = 'inline-flex items-center justify-center gap-2 min-h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800';

export const EquipmentLendingModule: React.FC = () => {
  const { currentUser, snapshot, environment, showToast } = useHse();
  const [tab,setTab] = useState<'overview'|'inventory'|'loans'>('overview');
  const [equipment,setEquipment] = useState<Equipment[]>([]);
  const [loans,setLoans] = useState<Loan[]>([]);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [search,setSearch] = useState('');
  const [showEquipmentForm,setShowEquipmentForm] = useState(false);
  const [editingEquipment,setEditingEquipment] = useState<Equipment|null>(null);
  const [equipmentName,setEquipmentName] = useState('');
  const [equipmentTotal,setEquipmentTotal] = useState('1');
  const [equipmentDefective,setEquipmentDefective] = useState('0');
  const [equipmentConsumable,setEquipmentConsumable] = useState(false);
  const [equipmentNotes,setEquipmentNotes] = useState('');
  const [showIssue,setShowIssue] = useState(false);
  const [recipientType,setRecipientType] = useState<'employee'|'contractor'>('employee');
  const [recipientName,setRecipientName] = useState('');
  const [nationalId,setNationalId] = useState('');
  const [mobile,setMobile] = useState('');
  const [department,setDepartment] = useState('');
  const [company,setCompany] = useState('');
  const [workLocation,setWorkLocation] = useState('');
  const [expectedReturn,setExpectedReturn] = useState('');
  const [issueNotes,setIssueNotes] = useState('');
  const [issueSignature,setIssueSignature] = useState('');
  const [issueLines,setIssueLines] = useState<Array<{equipment_id:string;quantity:string;condition:string}>>([]);
  const [selectedLoan,setSelectedLoan] = useState<Loan|null>(null);
  const [returnLines,setReturnLines] = useState<ReturnLine[]>([]);
  const [returnSignature,setReturnSignature] = useState('');
  const [returnerName,setReturnerName] = useState('');
  const [returnNotes,setReturnNotes] = useState('');
  const [receipt,setReceipt] = useState<Loan|null>(null);

  const isHse = ['super_admin','hse_manager','hse_officer'].includes(currentUser?.role || '');
  const activeLoans = loans.filter(l => ['open','partially_returned'].includes(l.status));
  const outstandingCount = loans.reduce((sum,l)=>sum+l.items.reduce((s,i)=>s+i.quantity-i.returned_quantity,0),0);
  const availableCount = equipment.reduce((sum,e)=>sum+Math.max(0,e.total_quantity-e.defective_quantity-loans.reduce((s,l)=>s+l.items.filter(i=>i.equipment_id===e.id).reduce((q,i)=>q+i.quantity-i.returned_quantity,0),0)),0);
  const filteredLoans = useMemo(()=>loans.filter(l => [l.recipient_full_name,l.recipient_national_id,l.recipient_mobile,l.contractor_company].join(' ').toLowerCase().includes(search.toLowerCase())),[loans,search]);

  const loadData = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true); setError('');
    try {
      if (environment === 'demo') {
        let saved: any = null;
        try { saved = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); } catch { saved = null; }
        setEquipment(saved?.equipment || [
          {id:'demo-eq-1',name:'کلاه ایمنی',total_quantity:18,defective_quantity:0,is_consumable:false,notes:''},
          {id:'demo-eq-2',name:'عینک ایمنی',total_quantity:24,defective_quantity:1,is_consumable:false,notes:''},
          {id:'demo-eq-3',name:'دستکش ایمنی',total_quantity:30,defective_quantity:0,is_consumable:true,notes:'نمونه نمایشی؛ مصرفی'},
          {id:'demo-eq-4',name:'هارنس کار در ارتفاع',total_quantity:6,defective_quantity:0,is_consumable:false,notes:''},
          {id:'demo-eq-5',name:'شیلد محافظ صورت',total_quantity:8,defective_quantity:0,is_consumable:false,notes:''},
        ]);
        setLoans(saved?.loans || []);
      } else {
        const sb = getSupabaseClient(); if (!sb) throw new Error('اتصال Supabase پیکربندی نشده است.');
        const orgId = currentUser.organization_id;
        const [eqRes,loanRes,itemRes] = await Promise.all([
          sb.from('hse_loan_equipment').select('id,name,total_quantity,defective_quantity,is_consumable,notes').eq('organization_id',orgId).order('name'),
          sb.from('hse_equipment_loans').select('*').eq('organization_id',orgId).order('issued_at',{ascending:false}),
          sb.from('hse_equipment_loan_items').select('*').eq('organization_id',orgId),
        ]);
        if(eqRes.error) throw eqRes.error; if(loanRes.error) throw loanRes.error; if(itemRes.error) throw itemRes.error;
        const eqRows = eqRes.data || []; const itemRows = itemRes.data || [];
        setEquipment(eqRows as Equipment[]);
        setLoans((loanRes.data || []).map((l:any)=>({...l,items:itemRows.filter((i:any)=>i.loan_id===l.id).map((i:any)=>({...i,equipment:eqRows.find((e:any)=>e.id===i.equipment_id)}))})));
      }
    } catch (e:any) { setError(e.message || 'بارگذاری اطلاعات ناموفق بود.'); }
    finally { setLoading(false); }
  },[currentUser,environment]);
  useEffect(()=>{void loadData();},[loadData]);

  const persistDemo = (nextEquipment:Equipment[],nextLoans:Loan[]) => {
    setEquipment(nextEquipment); setLoans(nextLoans);
    localStorage.setItem(DEMO_KEY,JSON.stringify({equipment:nextEquipment,loans:nextLoans}));
  };
  const resetEquipmentForm = () => {setEquipmentName('');setEquipmentTotal('1');setEquipmentDefective('0');setEquipmentConsumable(false);setEquipmentNotes('');setEditingEquipment(null);setShowEquipmentForm(false);};
  const saveEquipment = async () => {
    const total=Number(digits(equipmentTotal)); const defective=Number(digits(equipmentDefective));
    if(!equipmentName.trim() || !Number.isInteger(total) || total<0 || !Number.isInteger(defective) || defective<0 || defective>total){showToast('error','نام و تعداد معتبر تجهیزات را وارد کنید.');return;}
    setSaving(true);
    try {
      if(environment==='demo'){
        const id=editingEquipment?.id || crypto.randomUUID();
        const next={id,name:equipmentName.trim(),total_quantity:total,defective_quantity:defective,is_consumable:equipmentConsumable,notes:equipmentNotes};
        persistDemo(editingEquipment?equipment.map(e=>e.id===id?next:e):[...equipment,next],loans);
      } else {
        const sb=getSupabaseClient(); if(!sb) throw new Error('اتصال Supabase در دسترس نیست.');
        const payload={name:equipmentName.trim(),total_quantity:total,defective_quantity:defective,is_consumable:equipmentConsumable,notes:equipmentNotes,organization_id:currentUser!.organization_id};
        const result=editingEquipment
          ? await sb.from('hse_loan_equipment').update(payload).eq('id',editingEquipment.id).eq('organization_id',currentUser!.organization_id)
          : await sb.from('hse_loan_equipment').insert({...payload,created_by:currentUser!.id});
        if(result.error) throw result.error;
        await loadData();
      }
      resetEquipmentForm();showToast('success','اطلاعات موجودی ذخیره شد.');
    }catch(e:any){showToast('error',e.message||'ذخیره تجهیزات ناموفق بود.');}finally{setSaving(false);}
  };

  const issueEquipment = async () => {
    const cleanId=digits(nationalId); const cleanMobile=digits(mobile);
    const items=issueLines.filter(x=>x.equipment_id && Number(digits(x.quantity))>0);
    if(!recipientName.trim() || !/^\d{10}$/.test(cleanId) || !/^\d{10,15}$/.test(cleanMobile) || !items.length || (recipientType==='contractor'&&!company.trim())){
      showToast('error','اطلاعات دریافت‌کننده و حداقل یک قلم تجهیزات را کامل کنید.');return;
    }
    if(!issueSignature){showToast('error','امضای دریافت‌کننده برای ثبت تحویل الزامی است.');return;}
    setSaving(true);
    try{
      const recipient={recipient_type:recipientType,full_name:recipientName.trim(),national_id:cleanId,mobile:cleanMobile,department_name:department,contractor_company:recipientType==='contractor'?company:'',work_location:workLocation};
      const itemsPayload=items.map(x=>({equipment_id:x.equipment_id,quantity:Number(digits(x.quantity)),condition:x.condition}));
      if(environment==='demo'){
        const loan:Loan={id:crypto.randomUUID(),...recipient,expected_return_at:expectedReturn?new Date(expectedReturn).toISOString():null,issued_at:new Date().toISOString(),status:'open',issue_signature:issueSignature,issue_notes:issueNotes,issued_by_name:currentUser!.full_name,items:itemsPayload.map(x=>({id:crypto.randomUUID(),...x,returned_quantity:0,condition_at_issue:x.condition,condition_at_return:'',return_notes:'',equipment:equipment.find(e=>e.id===x.equipment_id)}))};
        persistDemo(equipment,[loan,...loans]);setReceipt(loan);
      }else{
        const sb=getSupabaseClient();if(!sb)throw new Error('اتصال Supabase در دسترس نیست.');
        const {data,error}=await sb.rpc('create_hse_equipment_loan',{p_recipient:recipient,p_items:itemsPayload,p_expected_return_at:expectedReturn?new Date(expectedReturn).toISOString():null,p_issue_signature:issueSignature,p_issue_notes:issueNotes});
        if(error)throw error;
        await loadData();const fresh=await sb.from('hse_equipment_loans').select('*').eq('id',data).single();
        if(fresh.error)throw fresh.error;
        const eqMap=new Map(equipment.map(e=>[e.id,e]));
        const freshItems=await sb.from('hse_equipment_loan_items').select('*').eq('loan_id',data);
        const loan={...fresh.data,items:(freshItems.data||[]).map((i:any)=>({...i,equipment:eqMap.get(i.equipment_id)}))} as Loan;setReceipt(loan);
      }
      setShowIssue(false);setTab('loans');setRecipientName('');setNationalId('');setMobile('');setDepartment('');setCompany('');setWorkLocation('');setExpectedReturn('');setIssueNotes('');setIssueSignature('');setIssueLines([]);showToast('success','تحویل تجهیزات با موفقیت ثبت شد.');
    }catch(e:any){showToast('error',e.message||'ثبت تحویل ناموفق بود.');}finally{setSaving(false);}
  };

  const openReturn = (loan:Loan) => {
    setSelectedLoan(loan);setReturnerName(loan.recipient_full_name);setReturnNotes('');setReturnSignature('');
    setReturnLines(loan.items.filter(i=>i.quantity>i.returned_quantity).map(i=>({loan_item_id:i.id,quantity:0,condition:'سالم',notes:''})));
  };
  const saveReturn = async () => {
    if(!selectedLoan)return;
    const lines=returnLines.filter(x=>Number(x.quantity)>0);
    if(!lines.length){showToast('error','تعداد حداقل یک قلم برای عودت باید وارد شود.');return;}
    if(!returnSignature){showToast('error','امضای عودت‌دهنده الزامی است.');return;}
    setSaving(true);
    try{
      if(environment==='demo'){
        const nextLoans=loans.map(l=>l.id!==selectedLoan.id?l:{...l,items:l.items.map(i=>{const line=lines.find(x=>x.loan_item_id===i.id);return line?{...i,returned_quantity:i.returned_quantity+Number(line.quantity),condition_at_return:line.condition,return_notes:line.notes}:i;})});
        const updated=nextLoans.find(l=>l.id===selectedLoan.id)!;updated.status=updated.items.every(i=>i.returned_quantity===i.quantity)?'returned':'partially_returned';persistDemo(equipment,nextLoans);
      }else{
        const sb=getSupabaseClient();if(!sb)throw new Error('اتصال Supabase در دسترس نیست.');
        const {error}=await sb.rpc('return_hse_equipment_loan',{p_loan_id:selectedLoan.id,p_returner_name:returnerName,p_items:lines,p_return_signature:returnSignature,p_notes:returnNotes});
        if(error)throw error;await loadData();
      }
      setSelectedLoan(null);showToast('success','عودت تجهیزات ثبت شد.');
    }catch(e:any){showToast('error',e.message||'ثبت عودت ناموفق بود.');}finally{setSaving(false);}
  };

  const printReceipt = (loan:Loan) => {setReceipt(loan);setTimeout(()=>window.print(),100);};
  const statusLabel=(s:string)=>s==='returned'?'عودت کامل':s==='partially_returned'?'عودت بخشی':'نزد دریافت‌کننده';
  const dateLabel=(v:string|null)=>v?formatJalaliLong(new Date(v)):'—';

  if(!isHse)return <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">دسترسی به مدیریت تحویل تجهیزات فقط برای کاربران مجاز HSE فعال است.</div>;

  return <div className="space-y-5" dir="rtl">
    <style>{`@media print { body * { visibility:hidden!important } #hse-loan-print,#hse-loan-print * { visibility:visible!important } #hse-loan-print { position:absolute; inset:0; width:100%; padding:24px; color:#111!important; background:#fff!important } .no-print { display:none!important } }`}</style>
    <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div><div className="flex items-center gap-2"><div className="rounded-xl bg-blue-50 dark:bg-blue-950/50 p-2 text-blue-700 dark:text-blue-300"><Package className="h-5 w-5"/></div><div><h2 className="text-lg font-bold">مدیریت تحویل و عودت تجهیزات HSE</h2><p className="text-xs text-slate-500 mt-1">کنترل موجودی، تحویل امانی و سوابق عودت تجهیزات</p></div></div></div>
      <div className="flex flex-wrap gap-2"><button className={buttonSecondary} onClick={()=>void loadData()}><RefreshCw className="h-4 w-4"/>به‌روزرسانی</button><button className={buttonPrimary} onClick={()=>{setShowIssue(true);setTab('loans')}}><Plus className="h-4 w-4"/>تحویل جدید</button></div>
    </div>
    {error&&<div className="no-print flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertCircle className="h-4 w-4 mt-0.5 shrink-0"/><span>{error}</span></div>}
    <div className="no-print flex gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
      {[['overview','نمای کلی'],['inventory','موجودی تجهیزات'],['loans','تحویل‌ها و عودت‌ها']].map(([id,label])=><button key={id} onClick={()=>setTab(id as any)} className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm ${tab===id?'border-blue-600 text-blue-700 dark:text-blue-300 font-semibold':'border-transparent text-slate-500 hover:text-slate-800'}`}>{label}</button>)}
    </div>
    {loading?<div className="no-print rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500">در حال بارگذاری اطلاعات...</div>:<>
      {tab==='overview'&&<div className="no-print space-y-4">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {[[equipment.reduce((s,e)=>s+e.total_quantity,0),'کل موجودی ثبت‌شده',Package],[availableCount,'قابل تحویل در دفتر',ShieldCheck],[outstandingCount,'نزد دریافت‌کنندگان',ArrowLeftRight],[activeLoans.length,'پرونده باز',ClipboardList]].map(([v,l,I]:any)=><div key={l} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="flex items-center justify-between text-slate-500"><span className="text-xs">{l}</span><I className="h-4 w-4"/></div><div className="mt-3 text-2xl font-bold tabular-nums">{toPersianDigits(v)}</div></div>)}
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"><div className="p-4 border-b border-slate-100 dark:border-slate-800 font-semibold text-sm">وضعیت موجودی تجهیزات</div><div className="divide-y divide-slate-100 dark:divide-slate-800">{equipment.map(e=>{const issued=loans.reduce((s,l)=>s+l.items.filter(i=>i.equipment_id===e.id).reduce((q,i)=>q+i.quantity-i.returned_quantity,0),0);const available=e.total_quantity-e.defective_quantity-issued;return <div key={e.id} className="px-4 py-3 flex items-center justify-between gap-3"><div className="min-w-0"><div className="text-sm font-medium">{e.name}</div><div className="text-xs text-slate-500 mt-1">کل: {toPersianDigits(e.total_quantity)} · نزد افراد: {toPersianDigits(issued)} · معیوب: {toPersianDigits(e.defective_quantity)}</div></div><span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${available>0?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700'}`}>قابل تحویل: {toPersianDigits(available)}</span></div>})}{!equipment.length&&<p className="p-6 text-center text-sm text-slate-500">هنوز تجهیزی ثبت نشده است.</p>}</div></div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><h3 className="font-semibold text-sm mb-3">آخرین تحویل‌ها</h3>{loans.slice(0,5).map(l=><div key={l.id} className="flex items-center justify-between gap-3 py-2 border-t border-slate-100 dark:border-slate-800"><div><div className="text-sm font-medium">{l.recipient_full_name}</div><div className="text-xs text-slate-500">{dateLabel(l.issued_at)}</div></div><span className="text-xs text-slate-600">{statusLabel(l.status)}</span></div>)}{!loans.length&&<p className="text-sm text-slate-500">هنوز تحویلی ثبت نشده است.</p>}</div>
      </div>}
      {tab==='inventory'&&<div className="no-print rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800"><div><h3 className="font-semibold text-sm">فهرست تجهیزات</h3><p className="text-xs text-slate-500 mt-1">ثبت تعداد کل، تعداد معیوب و اقلام مصرفی</p></div><button className={buttonPrimary} onClick={()=>{resetEquipmentForm();setShowEquipmentForm(true)}}><Plus className="h-4 w-4"/>افزودن تجهیز</button></div>
        {showEquipmentForm&&<div className="m-4 rounded-xl border border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 dark:border-blue-900 p-4 space-y-3"><div className="font-semibold text-sm">{editingEquipment?'ویرایش تجهیز':'ثبت تجهیز جدید'}</div><div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3"><Field label="نام وسیله" required><input className={inputClass} value={equipmentName} onChange={e=>setEquipmentName(e.target.value)} placeholder="مثلاً عینک ایمنی"/></Field><Field label="تعداد کل" required><input className={inputClass} inputMode="numeric" value={equipmentTotal} onChange={e=>setEquipmentTotal(e.target.value)}/></Field><Field label="تعداد معیوب"><input className={inputClass} inputMode="numeric" value={equipmentDefective} onChange={e=>setEquipmentDefective(e.target.value)}/></Field><Field label="توضیحات"><input className={inputClass} value={equipmentNotes} onChange={e=>setEquipmentNotes(e.target.value)}/></Field></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={equipmentConsumable} onChange={e=>setEquipmentConsumable(e.target.checked)}/>تجهیز مصرفی (قابل عودت نیست)</label><div className="flex justify-end gap-2"><button className={buttonSecondary} onClick={resetEquipmentForm}>انصراف</button><button className={buttonPrimary} disabled={saving} onClick={()=>void saveEquipment()}>{saving?'در حال ذخیره...':'ذخیره تجهیز'}</button></div></div>}
        <div className="overflow-x-auto"><table className="w-full text-sm text-right"><thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500"><tr><th className="px-4 py-3">نام وسیله</th><th className="px-4 py-3">کل موجودی</th><th className="px-4 py-3">نزد افراد</th><th className="px-4 py-3">معیوب</th><th className="px-4 py-3">قابل تحویل</th><th className="px-4 py-3">نوع</th><th className="px-4 py-3">عملیات</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{equipment.map(e=>{const issued=loans.reduce((s,l)=>s+l.items.filter(i=>i.equipment_id===e.id).reduce((q,i)=>q+i.quantity-i.returned_quantity,0),0);return <tr key={e.id}><td className="px-4 py-3 font-medium">{e.name}</td><td className="px-4 py-3">{toPersianDigits(e.total_quantity)}</td><td className="px-4 py-3">{toPersianDigits(issued)}</td><td className="px-4 py-3">{toPersianDigits(e.defective_quantity)}</td><td className="px-4 py-3 font-semibold">{toPersianDigits(e.total_quantity-e.defective_quantity-issued)}</td><td className="px-4 py-3">{e.is_consumable?'مصرفی':'امانی'}</td><td className="px-4 py-3"><button className="text-blue-700 hover:underline" onClick={()=>{setEditingEquipment(e);setEquipmentName(e.name);setEquipmentTotal(String(e.total_quantity));setEquipmentDefective(String(e.defective_quantity));setEquipmentConsumable(e.is_consumable);setEquipmentNotes(e.notes);setShowEquipmentForm(true)}}>ویرایش</button></td></tr>})}</tbody></table></div>
      </div>}
      {tab==='loans'&&<div className="no-print space-y-3">
        {showIssue&&<div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4"><div className="flex justify-between items-center"><h3 className="font-bold">ثبت تحویل تجهیزات</h3><button className="text-sm text-slate-500" onClick={()=>setShowIssue(false)}>بستن</button></div>
          <div className="flex gap-2"><button className={recipientType==='employee'?buttonPrimary:buttonSecondary} onClick={()=>setRecipientType('employee')}>کارمند هتل</button><button className={recipientType==='contractor'?buttonPrimary:buttonSecondary} onClick={()=>setRecipientType('contractor')}>پیمانکار</button></div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3"><Field label="نام و نام خانوادگی" required><input className={inputClass} value={recipientName} onChange={e=>setRecipientName(e.target.value)}/></Field><Field label="کد ملی (۱۰ رقم)" required><input className={inputClass} inputMode="numeric" maxLength={10} value={nationalId} onChange={e=>setNationalId(e.target.value)}/></Field><Field label="شماره موبایل" required><input className={inputClass} inputMode="tel" value={mobile} onChange={e=>setMobile(e.target.value)}/></Field><Field label="واحد سازمانی" required><select className={inputClass} value={department} onChange={e=>setDepartment(e.target.value)}><option value="">انتخاب واحد</option>{snapshot.departments.map(d=><option key={d.id} value={d.name}>{d.name}</option>)}<option value="سایر">سایر</option></select></Field>{recipientType==='contractor'&&<Field label="نام شرکت پیمانکار" required><input className={inputClass} value={company} onChange={e=>setCompany(e.target.value)}/></Field>}<Field label="محل فعالیت / پروژه"><input className={inputClass} value={workLocation} onChange={e=>setWorkLocation(e.target.value)} placeholder="مثلاً موتورخانه"/></Field><Field label="تاریخ مورد انتظار عودت"><input className={inputClass} type="datetime-local" value={expectedReturn} onChange={e=>setExpectedReturn(e.target.value)}/></Field></div>
          <div className="space-y-2"><div className="flex items-center justify-between"><h4 className="font-semibold text-sm">اقلام تحویلی</h4><button className={buttonSecondary} onClick={()=>setIssueLines([...issueLines,{equipment_id:'',quantity:'1',condition:'سالم'}])}><Plus className="h-4 w-4"/>افزودن قلم</button></div>{issueLines.map((line,index)=><div key={index} className="grid sm:grid-cols-[1fr_110px_1fr_40px] gap-2 items-end rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3"><Field label="نام وسیله"><select className={inputClass} value={line.equipment_id} onChange={e=>setIssueLines(issueLines.map((x,i)=>i===index?{...x,equipment_id:e.target.value}:x))}><option value="">انتخاب تجهیز</option>{equipment.filter(e=>!e.is_consumable).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></Field><Field label="تعداد"><input className={inputClass} type="number" min="1" value={line.quantity} onChange={e=>setIssueLines(issueLines.map((x,i)=>i===index?{...x,quantity:e.target.value}:x))}/></Field><Field label="وضعیت هنگام تحویل"><select className={inputClass} value={line.condition} onChange={e=>setIssueLines(issueLines.map((x,i)=>i===index?{...x,condition:e.target.value}:x))}>{CONDITION_OPTIONS.map(c=><option key={c}>{c}</option>)}</select></Field><button className="h-10 text-red-600" onClick={()=>setIssueLines(issueLines.filter((_,i)=>i!==index))} aria-label="حذف قلم"><Trash2 className="h-4 w-4"/></button></div>)}</div>
          <Field label="توضیحات"><textarea className={inputClass+' min-h-20 py-2'} value={issueNotes} onChange={e=>setIssueNotes(e.target.value)}/></Field>
          <SignaturePad label="امضای دریافت‌کننده" value={issueSignature} onChange={setIssueSignature}/>
          <div className="flex justify-end"><button className={buttonPrimary} disabled={saving} onClick={()=>void issueEquipment()}>{saving?'در حال ثبت...':'ثبت تحویل و صدور رسید'}</button></div>
        </div>}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"><div className="p-4 flex flex-wrap justify-between gap-3 items-center border-b border-slate-100 dark:border-slate-800"><div><h3 className="font-semibold text-sm">سوابق تحویل و عودت</h3><p className="text-xs text-slate-500 mt-1">جست‌وجو با نام، کد ملی، موبایل یا شرکت پیمانکار</p></div><div className="relative w-full sm:w-72"><Search className="absolute right-3 top-3 h-4 w-4 text-slate-400"/><input className={inputClass+' pr-9'} placeholder="جست‌وجو..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div><div className="overflow-x-auto"><table className="w-full text-sm text-right"><thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500"><tr><th className="px-4 py-3">دریافت‌کننده</th><th className="px-4 py-3">نوع</th><th className="px-4 py-3">تاریخ تحویل</th><th className="px-4 py-3">اقلام</th><th className="px-4 py-3">وضعیت</th><th className="px-4 py-3">عملیات</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{filteredLoans.map(l=><tr key={l.id}><td className="px-4 py-3"><div className="font-medium">{l.recipient_full_name}</div><div className="text-xs text-slate-500">{l.recipient_national_id} · {l.recipient_mobile}</div></td><td className="px-4 py-3">{l.recipient_type==='employee'?'کارمند':'پیمانکار'}</td><td className="px-4 py-3 whitespace-nowrap">{dateLabel(l.issued_at)}</td><td className="px-4 py-3">{l.items.map(i=><div key={i.id} className="text-xs">{i.equipment?.name||'تجهیز'}: {toPersianDigits(i.quantity)} / عودت {toPersianDigits(i.returned_quantity)}</div>)}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs ${l.status==='returned'?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700'}`}>{statusLabel(l.status)}</span></td><td className="px-4 py-3 whitespace-nowrap"><button className="text-blue-700 hover:underline ml-3" onClick={()=>printReceipt(l)}><Printer className="inline h-3.5 w-3.5 ml-1"/>رسید</button>{['open','partially_returned'].includes(l.status)&&<button className="text-emerald-700 hover:underline" onClick={()=>openReturn(l)}>ثبت عودت</button>}</td></tr>)}</tbody></table>{!filteredLoans.length&&<p className="p-8 text-center text-sm text-slate-500">موردی برای نمایش وجود ندارد.</p>}</div></div>
        {selectedLoan&&<div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-4 space-y-4"><div className="flex items-center justify-between"><h3 className="font-bold">ثبت عودت تجهیزات · {selectedLoan.recipient_full_name}</h3><button className="text-sm text-slate-500" onClick={()=>setSelectedLoan(null)}>بستن</button></div>{returnLines.map((line,index)=>{const item=selectedLoan.items.find(i=>i.id===line.loan_item_id)!;return <div key={line.loan_item_id} className="grid sm:grid-cols-[1fr_100px_1fr_1fr] gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3"><div className="text-sm self-center"><b>{item.equipment?.name||'تجهیز'}</b><div className="text-xs text-slate-500">مانده: {toPersianDigits(item.quantity-item.returned_quantity)}</div></div><Field label="تعداد عودتی"><input className={inputClass} type="number" min="0" max={item.quantity-item.returned_quantity} value={line.quantity} onChange={e=>setReturnLines(returnLines.map((x,i)=>i===index?{...x,quantity:Math.min(Number(e.target.value),item.quantity-item.returned_quantity)}:x))}/></Field><Field label="وضعیت"><select className={inputClass} value={line.condition} onChange={e=>setReturnLines(returnLines.map((x,i)=>i===index?{...x,condition:e.target.value}:x))}>{CONDITION_OPTIONS.map(c=><option key={c}>{c}</option>)}</select></Field><Field label="توضیحات"><input className={inputClass} value={line.notes} onChange={e=>setReturnLines(returnLines.map((x,i)=>i===index?{...x,notes:e.target.value}:x))}/></Field></div>})}<Field label="نام عودت‌دهنده"><input className={inputClass} value={returnerName} onChange={e=>setReturnerName(e.target.value)}/></Field><Field label="توضیحات عودت"><textarea className={inputClass+' min-h-16 py-2'} value={returnNotes} onChange={e=>setReturnNotes(e.target.value)}/></Field><SignaturePad label="امضای عودت‌دهنده" value={returnSignature} onChange={setReturnSignature}/><div className="flex justify-end"><button className={buttonPrimary} disabled={saving} onClick={()=>void saveReturn()}>{saving?'در حال ثبت...':'ثبت عودت'}</button></div></div>}
      </div>}
    </>}
    {receipt&&<div id="hse-loan-print" className="hidden print:block" dir="rtl"><div className="text-center border-b-2 border-slate-800 pb-4 mb-5"><h1 className="text-xl font-bold">فرم تحویل امانی تجهیزات HSE</h1><p className="mt-1 text-sm">شرکت هتل‌های زنجیره‌ای آراز</p><p className="text-xs mt-1">شماره رسید: {receipt.id.slice(0,8).toUpperCase()}</p></div><div className="grid grid-cols-2 gap-3 text-sm mb-5"><p>نام و نام خانوادگی: {receipt.recipient_full_name}</p><p>نوع دریافت‌کننده: {receipt.recipient_type==='employee'?'کارمند هتل':'پیمانکار'}</p><p>کد ملی: {receipt.recipient_national_id}</p><p>شماره موبایل: {receipt.recipient_mobile}</p><p>واحد: {receipt.department_name||'—'}</p><p>شرکت پیمانکار: {receipt.contractor_company||'—'}</p><p>محل فعالیت: {receipt.work_location||'—'}</p><p>تاریخ تحویل: {dateLabel(receipt.issued_at)}</p><p>تاریخ مورد انتظار عودت: {dateLabel(receipt.expected_return_at)}</p></div><table className="w-full border-collapse text-sm mb-5"><thead><tr><th className="border p-2">ردیف</th><th className="border p-2">نام وسیله</th><th className="border p-2">تعداد</th><th className="border p-2">وضعیت هنگام تحویل</th></tr></thead><tbody>{receipt.items.map((i,n)=><tr key={i.id}><td className="border p-2 text-center">{n+1}</td><td className="border p-2">{i.equipment?.name||'تجهیز'}</td><td className="border p-2 text-center">{i.quantity}</td><td className="border p-2">{i.condition_at_issue}</td></tr>)}</tbody></table><p className="text-sm leading-8 mb-6">اینجانب دریافت تجهیزات فوق را تأیید می‌کنم و متعهد می‌شوم پس از پایان کار، آن‌ها را به دفتر HSE عودت دهم و در حفظ و نگهداری صحیح تجهیزات کوشا باشم.</p><div className="grid grid-cols-2 gap-8 text-sm"><div>امضای دریافت‌کننده:<div className="h-24 border-b mt-2">{receipt.issue_signature&&<img src={receipt.issue_signature} className="h-20 max-w-full object-contain" alt="امضای دریافت‌کننده"/>}</div></div><div>تحویل‌دهنده (HSE):<div className="h-24 border-b mt-2"/></div></div><p className="text-xs mt-8">ثبت‌کننده: {receipt.issued_by_name} · تاریخ چاپ: {dateLabel(new Date().toISOString())}</p></div>}
  </div>;
};
