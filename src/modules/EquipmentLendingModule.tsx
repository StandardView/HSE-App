import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertCircle, ArrowLeftRight, ClipboardList, Eye, Package, Plus, Printer, RefreshCw, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import { JalaliDateTimePicker } from '../components/ui/JalaliDateTimePicker';
import { EquipmentLendingAnalytics } from './EquipmentLendingAnalytics';
import { useHse } from '../context/HseContext';
import { getSupabaseClient } from '../services/supabaseClient';
import { formatJalaliLong, toPersianDigits } from '../utils/jalali';

type Equipment = { id: string; name: string; total_quantity: number; defective_quantity: number; is_consumable: boolean; notes: string };
type LoanItem = { id: string; equipment_id: string; quantity: number; returned_quantity: number; condition_at_issue: string; condition_at_return: string; return_notes: string; equipment?: Equipment };
type ReturnRecord = { id: string; loan_id: string; returned_at: string; returner_name: string; return_signature: string; received_by_name: string; notes: string; items: Array<{ id: string; loan_item_id: string; quantity: number; condition: string; notes: string }> };
type Loan = {
  id: string; recipient_type: 'employee'|'contractor'; recipient_full_name: string; recipient_national_id: string;
  recipient_mobile: string; department_name: string; contractor_company: string; work_location: string;
  expected_return_at: string|null; issued_at: string; status: string; issue_signature: string; issue_notes: string;
  issued_by_name: string; items: LoanItem[]; returns?: ReturnRecord[];
};
type ReturnLine = { loan_item_id: string; quantity: number; condition: string; notes: string };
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
  const [detailLoan,setDetailLoan] = useState<Loan|null>(null);
  const [lastUpdated,setLastUpdated] = useState<Date|null>(null);
  const [loanAlertFilter,setLoanAlertFilter] = useState<'all'|'overdue'|'partial'|'outstanding'|'open'|'returned'>('all');
  const [inventoryAlertFilter,setInventoryAlertFilter] = useState<'all'|'defective'|'zero'>('all');

  const isHse = ['super_admin','hse_manager','hse_officer'].includes(currentUser?.role || '');
  const activeLoans = loans.filter(l => ['open','partially_returned'].includes(l.status));
  const outstandingCount = loans.reduce((sum,l)=>sum+l.items.reduce((s,i)=>s+i.quantity-i.returned_quantity,0),0);
  const availableCount = equipment.reduce((sum,e)=>sum+Math.max(0,e.total_quantity-e.defective_quantity-loans.reduce((s,l)=>s+l.items.filter(i=>i.equipment_id===e.id).reduce((q,i)=>q+i.quantity-i.returned_quantity,0),0)),0);
  const filteredLoans = useMemo(()=>loans.filter(l => {
    const matchesSearch=[l.recipient_full_name,l.recipient_national_id,l.recipient_mobile,l.contractor_company].join(' ').toLowerCase().includes(search.toLowerCase());
    const matchesAlert=loanAlertFilter==='all'||(loanAlertFilter==='open'&&l.status==='open')||(loanAlertFilter==='returned'&&l.status==='returned')||(loanAlertFilter==='partial'&&l.status==='partially_returned')||(loanAlertFilter==='outstanding'&&l.items.some(i=>i.quantity>i.returned_quantity))||(loanAlertFilter==='overdue'&&['open','partially_returned'].includes(l.status)&&Boolean(l.expected_return_at)&&new Date(l.expected_return_at!).getTime()<Date.now());
    return matchesSearch&&matchesAlert;
  }),[loans,search,loanAlertFilter]);
  const filteredEquipment=equipment.filter(e=>inventoryAlertFilter==='all'||(inventoryAlertFilter==='defective'&&e.defective_quantity>0)||(inventoryAlertFilter==='zero'&&!e.is_consumable&&e.total_quantity-e.defective_quantity-loans.reduce((n,l)=>n+l.items.filter(i=>i.equipment_id===e.id).reduce((q,i)=>q+i.quantity-i.returned_quantity,0),0)<=0));

  const loadData = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true); setError('');
    try {
      if (environment === 'demo') {
        setEquipment([
          {id:'demo-eq-1',name:'کلاه ایمنی',total_quantity:18,defective_quantity:0,is_consumable:false,notes:''},
          {id:'demo-eq-2',name:'عینک ایمنی',total_quantity:24,defective_quantity:1,is_consumable:false,notes:''},
          {id:'demo-eq-3',name:'دستکش ایمنی',total_quantity:30,defective_quantity:0,is_consumable:true,notes:'نمونه نمایشی؛ مصرفی'},
          {id:'demo-eq-4',name:'هارنس کار در ارتفاع',total_quantity:6,defective_quantity:0,is_consumable:false,notes:''},
          {id:'demo-eq-5',name:'شیلد محافظ صورت',total_quantity:8,defective_quantity:0,is_consumable:false,notes:''},
        ]);
        setLoans([]);
      } else {
        const sb = getSupabaseClient(); if (!sb) throw new Error('اتصال Supabase پیکربندی نشده است.');
        const orgId = currentUser.organization_id;
        const [eqRes,loanRes,itemRes,returnRes,returnItemRes] = await Promise.all([
          sb.from('hse_loan_equipment').select('id,name,total_quantity,defective_quantity,is_consumable,notes').eq('organization_id',orgId).order('name'),
          sb.from('hse_equipment_loans').select('*').eq('organization_id',orgId).order('issued_at',{ascending:false}),
          sb.from('hse_equipment_loan_items').select('*').eq('organization_id',orgId),
          sb.from('hse_equipment_returns').select('*').eq('organization_id',orgId).order('returned_at',{ascending:true}),
          sb.from('hse_equipment_return_items').select('*').eq('organization_id',orgId),
        ]);
        if(eqRes.error) throw eqRes.error; if(loanRes.error) throw loanRes.error; if(itemRes.error) throw itemRes.error;
        if(returnRes.error) throw returnRes.error; if(returnItemRes.error) throw returnItemRes.error;
        const eqRows = eqRes.data || []; const itemRows = itemRes.data || [];
        const returnItemRows = returnItemRes.data || [];
        const returnRows = (returnRes.data || []).map((r:any)=>({...r,items:returnItemRows.filter((i:any)=>i.return_id===r.id)}));
        setEquipment(eqRows as Equipment[]);
        setLoans((loanRes.data || []).map((l:any)=>({...l,
          items:itemRows.filter((i:any)=>i.loan_id===l.id).map((i:any)=>({...i,equipment:eqRows.find((e:any)=>e.id===i.equipment_id)})),
          returns:returnRows.filter((r:any)=>r.loan_id===l.id),
        })));
      }
      setLastUpdated(new Date());
    } catch (e:any) { setError(e.message || 'بارگذاری اطلاعات ناموفق بود.'); }
    finally { setLoading(false); }
  },[currentUser,environment]);
  useEffect(()=>{void loadData();},[loadData]);

  const persistDemo = (nextEquipment:Equipment[],nextLoans:Loan[]) => {
    setEquipment(nextEquipment); setLoans(nextLoans); setLastUpdated(new Date());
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
    const cleanId=digits(nationalId).replace(/[\\s-]/g,'');
    let cleanMobile=digits(mobile).replace(/[^0-9]/g,'');
    // Accept common Iranian mobile formats: 09..., 9..., 98..., +98..., and 0098...
    if(cleanMobile.startsWith('0098')) cleanMobile='0'+cleanMobile.slice(4);
    else if(cleanMobile.startsWith('98') && cleanMobile.length===12) cleanMobile='0'+cleanMobile.slice(2);
    else if(cleanMobile.startsWith('9') && cleanMobile.length===10) cleanMobile='0'+cleanMobile;
    const items=issueLines
      .map(x=>({...x,quantity:digits(x.quantity).trim()}))
      .filter(x=>x.equipment_id && /^\\d+$/.test(x.quantity) && Number(x.quantity)>0);

    if(!recipientName.trim()){
      showToast('error','نام و نام خانوادگی دریافت‌کننده را وارد کنید.');return;
    }
    if(!/^\\d{10}$/.test(cleanId)){
      showToast('error','کد ملی باید دقیقاً ۱۰ رقم باشد. فاصله و خط تیره را حذف کنید.');return;
    }
    if(!/^09\\d{9}$/.test(cleanMobile)){
      showToast('error','شماره موبایل معتبر وارد کنید؛ برای مثال 09123456789.');return;
    }
    if(recipientType==='contractor'&&!company.trim()){
      showToast('error','نام شرکت پیمانکار را وارد کنید.');return;
    }
    if(!items.length){
      showToast('error','حداقل یک قلم تجهیز را انتخاب کنید و تعداد آن را به‌صورت عدد صحیح بزرگ‌تر از صفر وارد کنید.');return;
    }
    if(!issueSignature){showToast('error','امضای دریافت‌کننده برای ثبت تحویل الزامی است.');return;}
    setSaving(true);
    try{
      const recipient={recipient_type:recipientType,full_name:recipientName.trim(),national_id:cleanId,mobile:cleanMobile,department_name:department,contractor_company:recipientType==='contractor'?company:'',work_location:workLocation};
      const itemsPayload=items.map(x=>({equipment_id:x.equipment_id,quantity:Number(digits(x.quantity)),condition:x.condition}));
      if(environment==='demo'){
        const loan:Loan={id:crypto.randomUUID(),...recipient,recipient_full_name:recipient.full_name,recipient_national_id:recipient.national_id,recipient_mobile:recipient.mobile,expected_return_at:expectedReturn?new Date(expectedReturn).toISOString():null,issued_at:new Date().toISOString(),status:'open',issue_signature:issueSignature,issue_notes:issueNotes,issued_by_name:currentUser!.full_name,items:itemsPayload.map(x=>({id:crypto.randomUUID(),...x,returned_quantity:0,condition_at_issue:x.condition,condition_at_return:'',return_notes:'',equipment:equipment.find(e=>e.id===x.equipment_id)}))};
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
        const nextLoans=loans.map(l=>l.id!==selectedLoan.id?l:{...l,items:l.items.map(i=>{const line=lines.find(x=>x.loan_item_id===i.id);return line?{...i,returned_quantity:i.returned_quantity+Number(line.quantity),condition_at_return:line.condition,return_notes:line.notes}:i;}),returns:[...(l.returns||[]),{id:crypto.randomUUID(),loan_id:l.id,returned_at:new Date().toISOString(),returner_name:returnerName,return_signature:returnSignature,received_by_name:currentUser!.full_name,notes:returnNotes,items:lines.map((line)=>({id:crypto.randomUUID(),loan_item_id:line.loan_item_id,quantity:Number(line.quantity),condition:line.condition,notes:line.notes}))}]});
        const updated=nextLoans.find(l=>l.id===selectedLoan.id)!;updated.status=updated.items.every(i=>i.returned_quantity===i.quantity)?'returned':'partially_returned';persistDemo(equipment,nextLoans);
      }else{
        const sb=getSupabaseClient();if(!sb)throw new Error('اتصال Supabase در دسترس نیست.');
        const {error}=await sb.rpc('return_hse_equipment_loan',{p_loan_id:selectedLoan.id,p_returner_name:returnerName,p_items:lines,p_return_signature:returnSignature,p_notes:returnNotes});
        if(error)throw error;await loadData();
      }
      setSelectedLoan(null);showToast('success','عودت تجهیزات ثبت شد.');
    }catch(e:any){showToast('error',e.message||'ثبت عودت ناموفق بود.');}finally{setSaving(false);}
  };

  const printReceipt = (loan:Loan) => {
    // Open the print context synchronously from the user's click. This avoids
    // browsers suppressing window.print() when it is deferred through effects/RAF
    // inside an embedded app preview.
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast('error','مرورگر پنجره چاپ را مسدود کرده است. اجازه بازشدن Pop-up برای این سایت را فعال کنید و دوباره تلاش کنید.');
      return;
    }
    try {
      flushSync(() => setReceipt(loan));
      const printContent = document.getElementById('hse-loan-print');
      if (!printContent) throw new Error('محتوای رسید برای چاپ آماده نشد.');
      const styles = Array.from(document.querySelectorAll('style,link[rel="stylesheet"]'))
        .map(node => (node as HTMLElement).outerHTML).join('\n');
      let didPrint = false;
      const runPrint = () => {
        if (didPrint) return;
        didPrint = true;
        printWindow.focus();
        printWindow.print();
      };
      printWindow.onload = runPrint;
      printWindow.onafterprint = () => printWindow.close();
      printWindow.document.open();
      printWindow.document.write(`<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <base href="${document.baseURI}" />
  <title>پرونده تحویل و عودت تجهیزات HSE</title>
  ${styles}
  <style>
    @page { size: A4; margin: 12mm; }
    html, body { background: #fff !important; color: #111 !important; direction: rtl; }
    body { margin: 0; padding: 0; }
    body * { visibility: visible !important; }
    #hse-loan-print { display: block !important; position: static !important; inset: auto !important; width: 100% !important; padding: 0 !important; color: #111 !important; background: #fff !important; }
    img { max-width: 100%; }
    table { border-collapse: collapse; }
    tr, .break-inside-avoid { break-inside: avoid; page-break-inside: avoid; }
    @media screen { body { padding: 16px; } }
  </style>
</head>
<body>
  <div id="hse-loan-print">${printContent.innerHTML}</div>
</body>
</html>`);
      printWindow.document.close();
      // The load event normally fires after styles and embedded signature images
      // are ready. Keep a fallback for browsers that do not dispatch it for
      // document.write() navigations.
      window.setTimeout(runPrint, 800);
    } catch (error:any) {
      printWindow.close();
      showToast('error',error?.message || 'آماده‌سازی نسخه چاپی ناموفق بود.');
    }
  };
  const statusLabel=(s:string)=>s==='returned'?'عودت کامل':s==='partially_returned'?'عودت بخشی':'نزد دریافت‌کننده';
  const dateLabel=(v:string|null)=>v?formatJalaliLong(new Date(v)):'—';

  if(!isHse)return <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">دسترسی به مدیریت تحویل تجهیزات فقط برای کاربران مجاز HSE فعال است.</div>;

  return <div className="space-y-5" dir="rtl">
    <style>{`@media print { @page { size:A4; margin:12mm } body * { visibility:hidden!important } #hse-loan-print,#hse-loan-print * { visibility:visible!important } #hse-loan-print { display:block!important; position:fixed!important; inset:0!important; width:100%!important; padding:8mm!important; color:#111!important; background:#fff!important; z-index:999999!important } .no-print { display:none!important } }`}</style>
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
        <EquipmentLendingAnalytics equipment={equipment} loans={loans} departments={snapshot.departments} lastUpdated={lastUpdated} showToast={showToast} onLoanFilter={filter=>{setLoanAlertFilter(filter);setTab('loans');}} onInventoryFilter={filter=>{setInventoryAlertFilter(filter);setTab('inventory');}} />
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"><div className="p-4 border-b border-slate-100 dark:border-slate-800 font-semibold text-sm">آخرین تحویل‌ها</div><div className="divide-y divide-slate-100 dark:divide-slate-800">{loans.slice(0,5).map(l=><div key={l.id} className="px-4 py-3 flex items-center justify-between gap-3"><div><div className="text-sm font-medium">{l.recipient_full_name}</div><div className="text-xs text-slate-500 mt-1">{dateLabel(l.issued_at)}</div></div><span className="text-xs text-slate-600">{statusLabel(l.status)}</span></div>)}{!loans.length&&<p className="p-6 text-center text-sm text-slate-500">هنوز تحویلی ثبت نشده است.</p>}</div></div>
      </div>}
      {tab==='inventory'&&<div className="no-print rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800"><div><h3 className="font-semibold text-sm">فهرست تجهیزات</h3><p className="text-xs text-slate-500 mt-1">ثبت تعداد کل، تعداد معیوب و اقلام مصرفی</p></div><button className={buttonPrimary} onClick={()=>{resetEquipmentForm();setShowEquipmentForm(true)}}><Plus className="h-4 w-4"/>افزودن تجهیز</button></div>
        {inventoryAlertFilter!=='all'&&<div className="mx-4 mt-3 flex items-center justify-between rounded-lg bg-blue-50 dark:bg-blue-950/30 p-3 text-sm"><span>فیلتر هشدار فعال است.</span><button className="text-blue-700" onClick={()=>setInventoryAlertFilter('all')}>پاک‌کردن فیلتر</button></div>}
        {showEquipmentForm&&<div className="m-4 rounded-xl border border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 dark:border-blue-900 p-4 space-y-3"><div className="font-semibold text-sm">{editingEquipment?'ویرایش تجهیز':'ثبت تجهیز جدید'}</div><div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3"><Field label="نام وسیله" required><input className={inputClass} value={equipmentName} onChange={e=>setEquipmentName(e.target.value)} placeholder="مثلاً عینک ایمنی"/></Field><Field label="تعداد کل" required><input className={inputClass} inputMode="numeric" value={equipmentTotal} onChange={e=>setEquipmentTotal(e.target.value)}/></Field><Field label="تعداد معیوب"><input className={inputClass} inputMode="numeric" value={equipmentDefective} onChange={e=>setEquipmentDefective(e.target.value)}/></Field><Field label="توضیحات"><input className={inputClass} value={equipmentNotes} onChange={e=>setEquipmentNotes(e.target.value)}/></Field></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={equipmentConsumable} onChange={e=>setEquipmentConsumable(e.target.checked)}/>تجهیز مصرفی (قابل عودت نیست)</label><div className="flex justify-end gap-2"><button className={buttonSecondary} onClick={resetEquipmentForm}>انصراف</button><button className={buttonPrimary} disabled={saving} onClick={()=>void saveEquipment()}>{saving?'در حال ذخیره...':'ذخیره تجهیز'}</button></div></div>}
        <div className="hidden md:block overflow-x-auto"><table className="w-full text-sm text-right"><thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500"><tr><th className="px-4 py-3">نام وسیله</th><th className="px-4 py-3">کل موجودی</th><th className="px-4 py-3">نزد افراد</th><th className="px-4 py-3">معیوب</th><th className="px-4 py-3">قابل تحویل</th><th className="px-4 py-3">نوع</th><th className="px-4 py-3">عملیات</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{filteredEquipment.map(e=>{const issued=loans.reduce((s,l)=>s+l.items.filter(i=>i.equipment_id===e.id).reduce((q,i)=>q+i.quantity-i.returned_quantity,0),0);return <tr key={e.id}><td className="px-4 py-3 font-medium">{e.name}</td><td className="px-4 py-3">{toPersianDigits(e.total_quantity)}</td><td className="px-4 py-3">{toPersianDigits(issued)}</td><td className="px-4 py-3">{toPersianDigits(e.defective_quantity)}</td><td className="px-4 py-3 font-semibold">{toPersianDigits(e.total_quantity-e.defective_quantity-issued)}</td><td className="px-4 py-3">{e.is_consumable?'مصرفی':'امانی'}</td><td className="px-4 py-3"><button className="text-blue-700 hover:underline" onClick={()=>{setEditingEquipment(e);setEquipmentName(e.name);setEquipmentTotal(String(e.total_quantity));setEquipmentDefective(String(e.defective_quantity));setEquipmentConsumable(e.is_consumable);setEquipmentNotes(e.notes);setShowEquipmentForm(true)}}>ویرایش</button></td></tr>})}</tbody></table></div><div className="grid gap-3 p-3 md:hidden">{filteredEquipment.map(e=>{const issued=loans.reduce((sum,l)=>sum+l.items.filter(i=>i.equipment_id===e.id).reduce((q,i)=>q+i.quantity-i.returned_quantity,0),0);const available=e.total_quantity-e.defective_quantity-issued;return <article key={e.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-3"><div className="flex items-start justify-between gap-2"><div className="font-semibold text-sm min-w-0">{e.name}</div><span className="shrink-0 rounded-full px-2 py-1 text-[11px] bg-slate-100 dark:bg-slate-800">{e.is_consumable?'مصرفی':'امانی'}</span></div><div className="grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2"><span className="text-slate-500">کل موجودی</span><div className="font-semibold mt-1">{toPersianDigits(e.total_quantity)}</div></div><div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2"><span className="text-slate-500">نزد افراد</span><div className="font-semibold mt-1">{toPersianDigits(issued)}</div></div><div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2"><span className="text-slate-500">معیوب</span><div className="font-semibold mt-1">{toPersianDigits(e.defective_quantity)}</div></div><div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 p-2"><span className="text-blue-700 dark:text-blue-300">قابل تحویل</span><div className="font-bold mt-1 text-blue-800 dark:text-blue-200">{toPersianDigits(available)}</div></div></div><button type="button" className="w-full min-h-11 rounded-lg border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-300 text-sm font-medium" onClick={()=>{setEditingEquipment(e);setEquipmentName(e.name);setEquipmentTotal(String(e.total_quantity));setEquipmentDefective(String(e.defective_quantity));setEquipmentConsumable(e.is_consumable);setEquipmentNotes(e.notes);setShowEquipmentForm(true)}}>ویرایش تجهیز</button></article>})}{!filteredEquipment.length&&<p className="p-6 text-center text-sm text-slate-500">تجهیزی برای نمایش وجود ندارد.</p>}</div>
      </div>}
      {tab==='loans'&&<div className="no-print space-y-3">
        {showIssue&&<div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4"><div className="flex justify-between items-center"><h3 className="font-bold">ثبت تحویل تجهیزات</h3><button className="text-sm text-slate-500" onClick={()=>setShowIssue(false)}>بستن</button></div>
          <div className="flex gap-2"><button className={recipientType==='employee'?buttonPrimary:buttonSecondary} onClick={()=>setRecipientType('employee')}>کارمند هتل</button><button className={recipientType==='contractor'?buttonPrimary:buttonSecondary} onClick={()=>setRecipientType('contractor')}>پیمانکار</button></div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3"><Field label="نام و نام خانوادگی" required><input className={inputClass} value={recipientName} onChange={e=>setRecipientName(e.target.value)}/></Field><Field label="کد ملی (۱۰ رقم)" required><input className={inputClass} inputMode="numeric" maxLength={10} value={nationalId} onChange={e=>setNationalId(e.target.value)}/></Field><Field label="شماره موبایل" required><input className={inputClass} inputMode="tel" value={mobile} onChange={e=>setMobile(e.target.value)}/></Field><Field label="واحد سازمانی" required><select className={inputClass} value={department} onChange={e=>setDepartment(e.target.value)}><option value="">انتخاب واحد</option>{snapshot.departments.map(d=><option key={d.id} value={d.name}>{d.name}</option>)}<option value="سایر">سایر</option></select></Field>{recipientType==='contractor'&&<Field label="نام شرکت پیمانکار" required><input className={inputClass} value={company} onChange={e=>setCompany(e.target.value)}/></Field>}<Field label="محل فعالیت / پروژه"><input className={inputClass} value={workLocation} onChange={e=>setWorkLocation(e.target.value)} placeholder="مثلاً موتورخانه"/></Field><JalaliDateTimePicker label="تاریخ مورد انتظار عودت" value={expectedReturn} onChange={setExpectedReturn}/></div>
          <div className="space-y-2"><div className="flex items-center justify-between"><h4 className="font-semibold text-sm">اقلام تحویلی</h4><button className={buttonSecondary} onClick={()=>setIssueLines([...issueLines,{equipment_id:'',quantity:'1',condition:'سالم'}])}><Plus className="h-4 w-4"/>افزودن قلم</button></div>{issueLines.map((line,index)=><div key={index} className="grid sm:grid-cols-[1fr_110px_1fr_40px] gap-2 items-end rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3"><Field label="نام وسیله"><select className={inputClass} value={line.equipment_id} onChange={e=>setIssueLines(issueLines.map((x,i)=>i===index?{...x,equipment_id:e.target.value}:x))}><option value="">انتخاب تجهیز</option>{equipment.filter(e=>!e.is_consumable).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></Field><Field label="تعداد"><input className={inputClass} type="number" min="1" value={line.quantity} onChange={e=>setIssueLines(issueLines.map((x,i)=>i===index?{...x,quantity:e.target.value}:x))}/></Field><Field label="وضعیت هنگام تحویل"><select className={inputClass} value={line.condition} onChange={e=>setIssueLines(issueLines.map((x,i)=>i===index?{...x,condition:e.target.value}:x))}>{CONDITION_OPTIONS.map(c=><option key={c}>{c}</option>)}</select></Field><button className="h-10 text-red-600" onClick={()=>setIssueLines(issueLines.filter((_,i)=>i!==index))} aria-label="حذف قلم"><Trash2 className="h-4 w-4"/></button></div>)}</div>
          <Field label="توضیحات"><textarea className={inputClass+' min-h-20 py-2'} value={issueNotes} onChange={e=>setIssueNotes(e.target.value)}/></Field>
          <SignaturePad label="امضای دریافت‌کننده" value={issueSignature} onChange={setIssueSignature}/>
          <div className="flex justify-end"><button className={buttonPrimary} disabled={saving} onClick={()=>void issueEquipment()}>{saving?'در حال ثبت...':'ثبت تحویل و صدور رسید'}</button></div>
        </div>}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"><div className="p-4 flex flex-wrap justify-between gap-3 items-center border-b border-slate-100 dark:border-slate-800"><div><h3 className="font-semibold text-sm">سوابق تحویل و عودت</h3><p className="text-xs text-slate-500 mt-1">جست‌وجو با نام، کد ملی، موبایل یا شرکت پیمانکار</p>{loanAlertFilter!=='all'&&<button className="text-xs text-blue-700 mt-1 underline" onClick={()=>setLoanAlertFilter('all')}>پاک‌کردن فیلتر هشدار</button>}</div><div className="relative w-full sm:w-72"><Search className="absolute right-3 top-3 h-4 w-4 text-slate-400"/><input className={inputClass+' pr-9'} placeholder="جست‌وجو..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div><div className="hidden md:block overflow-x-auto"><table className="w-full text-sm text-right"><thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500"><tr><th className="px-4 py-3">دریافت‌کننده</th><th className="px-4 py-3">نوع</th><th className="px-4 py-3">تاریخ تحویل</th><th className="px-4 py-3">اقلام</th><th className="px-4 py-3">وضعیت</th><th className="px-4 py-3">عملیات</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{filteredLoans.map(l=><tr key={l.id}><td className="px-4 py-3"><div className="font-medium">{l.recipient_full_name}</div><div className="text-xs text-slate-500">{l.recipient_national_id} · {l.recipient_mobile}</div></td><td className="px-4 py-3">{l.recipient_type==='employee'?'کارمند':'پیمانکار'}</td><td className="px-4 py-3 whitespace-nowrap">{dateLabel(l.issued_at)}</td><td className="px-4 py-3">{l.items.map(i=><div key={i.id} className="text-xs">{i.equipment?.name||'تجهیز'}: {toPersianDigits(i.quantity)} / عودت {toPersianDigits(i.returned_quantity)}</div>)}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs ${l.status==='returned'?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700'}`}>{statusLabel(l.status)}</span></td><td className="px-4 py-3 whitespace-nowrap"><button className="text-blue-700 hover:underline ml-3" onClick={()=>setDetailLoan(l)}><Eye className="inline h-3.5 w-3.5 ml-1"/>مشاهده جزئیات</button><button className="text-slate-700 dark:text-slate-300 hover:underline ml-3" onClick={()=>printReceipt(l)}><Printer className="inline h-3.5 w-3.5 ml-1"/>چاپ رسید</button>{['open','partially_returned'].includes(l.status)&&<button className="text-emerald-700 hover:underline" onClick={()=>openReturn(l)}>ثبت عودت</button>}</td></tr>)}</tbody></table>{!filteredLoans.length&&<p className="p-8 text-center text-sm text-slate-500">موردی برای نمایش وجود ندارد.</p>}</div><div className="grid gap-3 p-3 md:hidden">{filteredLoans.map(l=><article key={l.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="font-semibold text-sm">{l.recipient_full_name}</div><div className="text-xs text-slate-500 mt-1">{toPersianDigits(l.recipient_national_id)} · {toPersianDigits(l.recipient_mobile)}</div></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] ${l.status==='returned'?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700'}`}>{statusLabel(l.status)}</span></div><div className="grid grid-cols-2 gap-2 text-xs"><div><span className="text-slate-500">نوع دریافت‌کننده</span><div className="font-medium mt-1">{l.recipient_type==='employee'?'کارمند':'پیمانکار'}</div></div><div><span className="text-slate-500">تاریخ تحویل</span><div className="font-medium mt-1">{dateLabel(l.issued_at)}</div></div></div><div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2 space-y-1"><div className="text-xs font-semibold text-slate-600 dark:text-slate-300">اقلام تحویلی</div>{l.items.map(i=><div key={i.id} className="flex justify-between gap-2 text-xs"><span className="min-w-0">{i.equipment?.name||'تجهیز'}</span><span className="shrink-0 tabular-nums">{toPersianDigits(i.quantity)} / عودت {toPersianDigits(i.returned_quantity)}</span></div>)}</div><div className="grid grid-cols-2 sm:grid-cols-3 gap-2"><button type="button" className="min-h-11 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium" onClick={()=>setDetailLoan(l)}><Eye className="inline h-4 w-4 ml-1"/>جزئیات</button><button type="button" className="min-h-11 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium" onClick={()=>printReceipt(l)}><Printer className="inline h-4 w-4 ml-1"/>چاپ رسید</button>{['open','partially_returned'].includes(l.status)&&<button type="button" className="min-h-11 rounded-lg border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-medium col-span-2 sm:col-span-1" onClick={()=>openReturn(l)}>ثبت عودت</button>}</div></article>)}{!filteredLoans.length&&<p className="p-8 text-center text-sm text-slate-500">موردی برای نمایش وجود ندارد.</p>}</div></div>

        {detailLoan&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6 no-print" role="dialog" aria-modal="true" aria-label="جزئیات پرونده تحویل و عودت">
          <div className="w-full max-w-4xl hse-dvh-modal overflow-y-auto overscroll-contain rounded-2xl bg-white dark:bg-slate-900 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
              <div><h3 className="font-bold">جزئیات تحویل و عودت تجهیزات</h3><p className="text-xs text-slate-500 mt-1">شماره پرونده: {detailLoan.id.slice(0,8).toUpperCase()}</p></div>
              <button type="button" onClick={()=>setDetailLoan(null)} className={buttonSecondary}><X className="h-4 w-4"/>بستن</button>
            </div>
            <div className="p-5 space-y-5" dir="rtl">
              <section className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                <h4 className="font-semibold mb-3">اطلاعات دریافت‌کننده و تحویل</h4>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
                  <p>نام: <b>{detailLoan.recipient_full_name}</b></p><p>نوع: {detailLoan.recipient_type==='employee'?'کارمند':'پیمانکار'}</p>
                  <p>کد ملی: {toPersianDigits(detailLoan.recipient_national_id)}</p><p>موبایل: {toPersianDigits(detailLoan.recipient_mobile)}</p>
                  <p>واحد: {detailLoan.department_name||'—'}</p><p>شرکت پیمانکار: {detailLoan.contractor_company||'—'}</p>
                  <p>محل فعالیت: {detailLoan.work_location||'—'}</p><p>تاریخ تحویل: {dateLabel(detailLoan.issued_at)}</p>
                  <p>موعد عودت: {dateLabel(detailLoan.expected_return_at)}</p><p>تحویل‌دهنده: {detailLoan.issued_by_name||'—'}</p>
                  <p>وضعیت: {statusLabel(detailLoan.status)}</p>
                </div>
                {detailLoan.issue_notes&&<p className="text-sm mt-3">توضیحات تحویل: {detailLoan.issue_notes}</p>}
                <div className="mt-4"><div className="text-xs text-slate-500 mb-1">امضای دریافت‌کننده هنگام تحویل</div>{detailLoan.issue_signature?<img src={detailLoan.issue_signature} alt="امضای دریافت‌کننده" className="max-h-28 max-w-xs rounded border border-slate-200 bg-white p-2 object-contain"/>:<span className="text-xs text-slate-400">امضا ثبت نشده است.</span>}</div>
              </section>
              <section className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                <h4 className="font-semibold p-4 border-b border-slate-200 dark:border-slate-700">اقلام تحویلی و وضعیت عودت</h4>
                <div className="hidden md:block overflow-x-auto"><table className="w-full text-sm text-right"><thead className="bg-slate-50 dark:bg-slate-800"><tr><th className="p-3">تجهیز</th><th className="p-3">تحویلی</th><th className="p-3">عودت‌شده</th><th className="p-3">مانده</th><th className="p-3">وضعیت تحویل</th><th className="p-3">آخرین وضعیت عودت</th></tr></thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{detailLoan.items.map(item=><tr key={item.id}><td className="p-3 font-medium">{item.equipment?.name||'تجهیز'}</td><td className="p-3">{toPersianDigits(item.quantity)}</td><td className="p-3">{toPersianDigits(item.returned_quantity)}</td><td className="p-3">{toPersianDigits(item.quantity-item.returned_quantity)}</td><td className="p-3">{item.condition_at_issue||'—'}</td><td className="p-3">{item.condition_at_return||'—'}</td></tr>)}</tbody></table></div><div className="grid gap-2 p-3 md:hidden">{detailLoan.items.map(item=><article key={item.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2"><div className="font-semibold text-sm">{item.equipment?.name||'تجهیز'}</div><div className="grid grid-cols-2 gap-2 text-xs"><div>تحویلی: <b>{toPersianDigits(item.quantity)}</b></div><div>عودت‌شده: <b>{toPersianDigits(item.returned_quantity)}</b></div><div>مانده: <b>{toPersianDigits(item.quantity-item.returned_quantity)}</b></div><div>وضعیت تحویل: <b>{item.condition_at_issue||'—'}</b></div><div className="col-span-2">آخرین وضعیت عودت: <b>{item.condition_at_return||'—'}</b></div></div></article>)}</div>
              </section>
              <section className="space-y-3">
                <h4 className="font-semibold">سوابق عودت</h4>
                {(detailLoan.returns||[]).length===0?<p className="rounded-lg bg-slate-50 dark:bg-slate-800 p-4 text-sm text-slate-500">هنوز عودتی برای این پرونده ثبت نشده است.</p>:
                (detailLoan.returns||[]).map((record,index)=><div key={record.id} className="rounded-xl border border-emerald-200 dark:border-emerald-900 p-4 space-y-3">
                  <div className="flex flex-wrap justify-between gap-2"><b>مرحله عودت {toPersianDigits(index+1)}</b><span className="text-xs text-slate-500">{dateLabel(record.returned_at)}</span></div>
                  <div className="grid sm:grid-cols-2 gap-2 text-sm"><p>عودت‌دهنده: {record.returner_name||detailLoan.recipient_full_name}</p><p>تحویل‌گیرنده HSE: {record.received_by_name||'—'}</p></div>
                  <div className="hidden md:block overflow-x-auto"><table className="w-full text-sm text-right"><thead><tr className="text-xs text-slate-500"><th className="py-2">تجهیز</th><th className="py-2">تعداد عودتی</th><th className="py-2">وضعیت</th><th className="py-2">توضیحات</th></tr></thead><tbody>{record.items.map((ri)=><tr key={ri.id} className="border-t border-slate-100 dark:border-slate-800"><td className="py-2">{detailLoan.items.find(i=>i.id===ri.loan_item_id)?.equipment?.name||'تجهیز'}</td><td className="py-2">{toPersianDigits(ri.quantity)}</td><td className="py-2">{ri.condition}</td><td className="py-2">{ri.notes||'—'}</td></tr>)}</tbody></table></div><div className="grid gap-2 md:hidden">{record.items.map(ri=><article key={ri.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1"><div className="font-semibold">{detailLoan.items.find(i=>i.id===ri.loan_item_id)?.equipment?.name||'تجهیز'}</div><div>تعداد عودتی: <b>{toPersianDigits(ri.quantity)}</b></div><div>وضعیت: <b>{ri.condition}</b></div><div>توضیحات: {ri.notes||'—'}</div></article>)}</div>
                  {record.notes&&<p className="text-sm">توضیحات عودت: {record.notes}</p>}
                  <div><div className="text-xs text-slate-500 mb-1">امضای عودت‌دهنده</div>{record.return_signature?<img src={record.return_signature} alt="امضای عودت‌دهنده" className="max-h-28 max-w-xs rounded border border-slate-200 bg-white p-2 object-contain"/>:<span className="text-xs text-slate-400">امضا ثبت نشده است.</span>}</div>
                </div>)}
              </section>
              <div className="flex justify-end"><button className={buttonPrimary} onClick={()=>printReceipt(detailLoan)}><Printer className="h-4 w-4"/>چاپ پرونده کامل</button></div>
            </div>
          </div>
        </div>}
        {selectedLoan&&<div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-4 space-y-4"><div className="flex items-center justify-between"><h3 className="font-bold">ثبت عودت تجهیزات · {selectedLoan.recipient_full_name}</h3><button className="text-sm text-slate-500" onClick={()=>setSelectedLoan(null)}>بستن</button></div>{returnLines.map((line,index)=>{const item=selectedLoan.items.find(i=>i.id===line.loan_item_id)!;return <div key={line.loan_item_id} className="grid sm:grid-cols-[1fr_100px_1fr_1fr] gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3"><div className="text-sm self-center"><b>{item.equipment?.name||'تجهیز'}</b><div className="text-xs text-slate-500">مانده: {toPersianDigits(item.quantity-item.returned_quantity)}</div></div><Field label="تعداد عودتی"><input className={inputClass} type="number" min="0" max={item.quantity-item.returned_quantity} value={line.quantity} onChange={e=>setReturnLines(returnLines.map((x,i)=>i===index?{...x,quantity:Math.min(Number(e.target.value),item.quantity-item.returned_quantity)}:x))}/></Field><Field label="وضعیت"><select className={inputClass} value={line.condition} onChange={e=>setReturnLines(returnLines.map((x,i)=>i===index?{...x,condition:e.target.value}:x))}>{CONDITION_OPTIONS.map(c=><option key={c}>{c}</option>)}</select></Field><Field label="توضیحات"><input className={inputClass} value={line.notes} onChange={e=>setReturnLines(returnLines.map((x,i)=>i===index?{...x,notes:e.target.value}:x))}/></Field></div>})}<Field label="نام عودت‌دهنده"><input className={inputClass} value={returnerName} onChange={e=>setReturnerName(e.target.value)}/></Field><Field label="توضیحات عودت"><textarea className={inputClass+' min-h-16 py-2'} value={returnNotes} onChange={e=>setReturnNotes(e.target.value)}/></Field><SignaturePad label="امضای عودت‌دهنده" value={returnSignature} onChange={setReturnSignature}/><div className="flex justify-end"><button className={buttonPrimary} disabled={saving} onClick={()=>void saveReturn()}>{saving?'در حال ثبت...':'ثبت عودت'}</button></div></div>}
      </div>}
    </>}
    {receipt&&<div id="hse-loan-print" className="hidden" dir="rtl"><div className="text-center border-b-2 border-slate-800 pb-4 mb-5"><h1 className="text-xl font-bold">پرونده تحویل و عودت امانی تجهیزات HSE</h1><p className="mt-1 text-sm">شرکت هتل‌های زنجیره‌ای آراز</p><p className="text-xs mt-1">شماره پرونده: {receipt.id.slice(0,8).toUpperCase()}</p></div><div className="grid grid-cols-2 gap-3 text-sm mb-5"><p>نام و نام خانوادگی: {receipt.recipient_full_name}</p><p>نوع دریافت‌کننده: {receipt.recipient_type==='employee'?'کارمند هتل':'پیمانکار'}</p><p>کد ملی: {toPersianDigits(receipt.recipient_national_id)}</p><p>شماره موبایل: {toPersianDigits(receipt.recipient_mobile)}</p><p>واحد: {receipt.department_name||'—'}</p><p>شرکت پیمانکار: {receipt.contractor_company||'—'}</p><p>محل فعالیت: {receipt.work_location||'—'}</p><p>تاریخ تحویل: {dateLabel(receipt.issued_at)}</p><p>تاریخ مورد انتظار عودت: {dateLabel(receipt.expected_return_at)}</p><p>تحویل‌دهنده: {receipt.issued_by_name||'—'}</p></div><h3 className="font-bold mb-2">اقلام تحویلی</h3><table className="w-full border-collapse text-sm mb-5"><thead><tr><th className="border p-2">ردیف</th><th className="border p-2">نام وسیله</th><th className="border p-2">تعداد</th><th className="border p-2">عودت‌شده</th><th className="border p-2">مانده</th><th className="border p-2">وضعیت تحویل</th></tr></thead><tbody>{receipt.items.map((i,n)=><tr key={i.id}><td className="border p-2 text-center">{toPersianDigits(n+1)}</td><td className="border p-2">{i.equipment?.name||'تجهیز'}</td><td className="border p-2 text-center">{toPersianDigits(i.quantity)}</td><td className="border p-2 text-center">{toPersianDigits(i.returned_quantity)}</td><td className="border p-2 text-center">{toPersianDigits(i.quantity-i.returned_quantity)}</td><td className="border p-2">{i.condition_at_issue}</td></tr>)}</tbody></table><p className="text-sm mb-2">توضیحات تحویل: {receipt.issue_notes||'—'}</p><div className="grid grid-cols-2 gap-8 text-sm mb-6"><div>امضای دریافت‌کننده:<div className="h-24 border-b mt-2">{receipt.issue_signature&&<img src={receipt.issue_signature} className="h-20 max-w-full object-contain" alt="امضای دریافت‌کننده"/>}</div></div><div>تحویل‌دهنده (HSE):<div className="h-24 border-b mt-2"/></div></div><h3 className="font-bold border-b pb-2 mb-3">سوابق عودت</h3>{(receipt.returns||[]).length===0?<p className="text-sm mb-4">هنوز عودتی ثبت نشده است.</p>:(receipt.returns||[]).map((r,index)=><div key={r.id} className="mb-5 text-sm break-inside-avoid"><p className="font-semibold mb-2">مرحله {toPersianDigits(index+1)} · {dateLabel(r.returned_at)} · عودت‌دهنده: {r.returner_name||receipt.recipient_full_name}</p><table className="w-full border-collapse mb-2"><thead><tr><th className="border p-2">تجهیز</th><th className="border p-2">تعداد عودتی</th><th className="border p-2">وضعیت</th><th className="border p-2">توضیحات</th></tr></thead><tbody>{r.items.map(ri=><tr key={ri.id}><td className="border p-2">{receipt.items.find(i=>i.id===ri.loan_item_id)?.equipment?.name||'تجهیز'}</td><td className="border p-2">{toPersianDigits(ri.quantity)}</td><td className="border p-2">{ri.condition}</td><td className="border p-2">{ri.notes||'—'}</td></tr>)}</tbody></table><p>تحویل‌گیرنده HSE: {r.received_by_name||'—'} · توضیحات: {r.notes||'—'}</p><div className="mt-2">امضای عودت‌دهنده:<div className="h-20 border-b mt-1">{r.return_signature&&<img src={r.return_signature} className="h-16 max-w-full object-contain" alt="امضای عودت‌دهنده"/>}</div></div></div>)}<p className="text-xs mt-8">ثبت‌کننده: {receipt.issued_by_name} · تاریخ چاپ: {dateLabel(new Date().toISOString())}</p></div>}
  </div>;
};
