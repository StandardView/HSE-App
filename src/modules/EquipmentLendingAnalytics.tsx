import React, { useMemo, useState } from 'react';
import { Printer, FileSpreadsheet, ChevronLeft } from 'lucide-react';

type AnalyticsEquipment = { id:string; name:string; total_quantity:number; defective_quantity:number; is_consumable:boolean };
type AnalyticsLoan = {
  id:string; recipient_full_name:string; department_name:string; issued_at:string; expected_return_at:string|null; status:string;
  items:Array<{equipment_id:string; quantity:number; returned_quantity:number; equipment?:{name:string}}>;
  returns?:Array<{returned_at:string; items:Array<{quantity:number}>}>;
};
type Props = {
  equipment:AnalyticsEquipment[];
  loans:AnalyticsLoan[];
  departments:Array<{id:string;name:string}>;
  lastUpdated:Date|null;
  onLoanFilter:(filter:'overdue'|'partial'|'outstanding'|'open'|'returned'|'all')=>void;
  onInventoryFilter:(filter:'defective'|'zero')=>void;
  showToast:(kind:'success'|'error',message:string)=>void;
};
const fa=(n:number)=>new Intl.NumberFormat('fa-IR').format(n);
const escapeHtml=(v:unknown)=>String(v??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]||c));

const statusText=(s:string)=>s==='returned'?'عودت کامل':s==='partially_returned'?'عودت جزئی':'تحویل باز';
export const EquipmentLendingAnalytics:React.FC<Props>=({equipment,loans,departments,lastUpdated,onLoanFilter,onInventoryFilter,showToast})=>{
  const [period,setPeriod]=useState<'today'|'7d'|'month'|'3m'|'custom'|'all'>('3m');
  const [startDate,setStartDate]=useState('');
  const [endDate,setEndDate]=useState('');
  const [department,setDepartment]=useState('');
  const now=new Date();
  const analyticsLoans=useMemo(()=>{
    let start=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    if(period==='7d')start.setDate(start.getDate()-6);
    if(period==='month')start.setDate(1);
    if(period==='3m')start.setMonth(start.getMonth()-2,1);
    if(period==='all')start=new Date(0);
    if(period==='custom'&&startDate)start=new Date(startDate+'T00:00:00');
    const end=period==='custom'&&endDate?new Date(endDate+'T23:59:59.999'):now;
    return loans.filter(l=>{const d=new Date(l.issued_at);return d>=start&&d<=end&&(!department||l.department_name===department);});
  },[loans,period,startDate,endDate,department]);
  const counts={
    open:analyticsLoans.filter(l=>l.status==='open').length,
    partial:analyticsLoans.filter(l=>l.status==='partially_returned').length,
    returned:analyticsLoans.filter(l=>l.status==='returned').length
  };
  const total=analyticsLoans.length;
  const monthly=useMemo(()=>Array.from({length:6},(_,index)=>{
    const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-(5-index));
    let issued=0,returned=0;
    loans.forEach(l=>{
      if(department&&l.department_name!==department)return;
      const issueDate=new Date(l.issued_at);
      if(issueDate.getFullYear()===d.getFullYear()&&issueDate.getMonth()===d.getMonth())issued+=l.items.reduce((s,i)=>s+i.quantity,0);
      (l.returns||[]).forEach(r=>{const rd=new Date(r.returned_at);if(rd.getFullYear()===d.getFullYear()&&rd.getMonth()===d.getMonth())returned+=r.items.reduce((s,i)=>s+i.quantity,0);});
    });
    const start=new Date(d.getFullYear(),d.getMonth(),1);const end=new Date(d.getFullYear(),d.getMonth()+1,0);
    return {key:d.getFullYear()+'-'+d.getMonth(),label:new Intl.DateTimeFormat('fa-IR-u-ca-persian',{month:'short'}).format(d),issued,returned,start:start.toISOString().slice(0,10),end:end.toISOString().slice(0,10)};
  }),[loans,department]);
  const overdue=loans.filter(l=>['open','partially_returned'].includes(l.status)&&l.expected_return_at&&new Date(l.expected_return_at).getTime()<Date.now()&&(!department||l.department_name===department));
  const partial=loans.filter(l=>l.status==='partially_returned'&&(!department||l.department_name===department));
  const outstanding=loans.reduce((sum,l)=>sum+(!department||l.department_name===department?l.items.reduce((s,i)=>s+Math.max(0,i.quantity-i.returned_quantity),0):0),0);
  const defective=equipment.filter(e=>e.defective_quantity>0);
  const zero=equipment.filter(e=>!e.is_consumable&&e.total_quantity-e.defective_quantity-loans.reduce((sum,l)=>sum+l.items.filter(i=>i.equipment_id===e.id).reduce((s,i)=>s+i.quantity-i.returned_quantity,0),0)<=0);
  const reportRows=analyticsLoans.flatMap(l=>l.items.map(i=>[l.recipient_full_name,l.department_name,new Date(l.issued_at).toLocaleDateString('fa-IR'),i.equipment?.name||'تجهیز',i.quantity,i.returned_quantity,i.quantity-i.returned_quantity,statusText(l.status)]));
  const exportExcel=()=>{
    const html='<html><head><meta charset="UTF-8"></head><body dir="rtl"><h2>گزارش تحویل و عودت تجهیزات HSE</h2><table border="1"><tr><th>دریافت‌کننده</th><th>واحد</th><th>تاریخ تحویل</th><th>تجهیز</th><th>تحویلی</th><th>عودت‌شده</th><th>مانده</th><th>وضعیت</th></tr>'+reportRows.map(row=>'<tr>'+row.map(v=>'<td>'+escapeHtml(v)+'</td>').join('')+'</tr>').join('')+'</table></body></html>';
    const blob=new Blob(['\ufeff',html],{type:'application/vnd.ms-excel;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='equipment-lending-report.xls';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const printReport=()=>{
    const w=window.open('','_blank');if(!w){showToast('error','پنجره گزارش مسدود شد؛ اجازه بازشدن پنجره‌های بازشو را فعال کنید.');return;}
    const html='<html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>گزارش تحویل و عودت</title><style>body{font-family:Tahoma,Arial;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:18px}td,th{border:1px solid #bbb;padding:8px;text-align:right;font-size:12px}th{background:#eee}</style></head><body><h2>گزارش تحویل و عودت تجهیزات HSE</h2><p>تاریخ تهیه: '+new Date().toLocaleString('fa-IR')+' | تعداد پرونده‌ها: '+analyticsLoans.length+'</p><table><tr><th>دریافت‌کننده</th><th>واحد</th><th>تاریخ تحویل</th><th>تعداد اقلام</th><th>وضعیت</th><th>موعد عودت</th></tr>'+analyticsLoans.map(l=>'<tr><td>'+escapeHtml(l.recipient_full_name)+'</td><td>'+escapeHtml(l.department_name)+'</td><td>'+escapeHtml(new Date(l.issued_at).toLocaleDateString('fa-IR'))+'</td><td>'+l.items.reduce((s,i)=>s+i.quantity,0)+'</td><td>'+escapeHtml(statusText(l.status))+'</td><td>'+escapeHtml(l.expected_return_at?new Date(l.expected_return_at).toLocaleDateString('fa-IR'):'—')+'</td></tr>').join('')+'</table></body></html>';
    let didPrint=false;const runPrint=()=>{if(didPrint)return;didPrint=true;w.print();};w.onload=runPrint;w.document.write(html);w.document.close();window.setTimeout(runPrint,700);
  };
  const maxBar=Math.max(1,...monthly.flatMap(m=>[m.issued,m.returned]));
  return <div className="space-y-4">
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1"><span className="text-xs text-slate-500">بازه زمانی</span><select className="min-h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm" value={period} onChange={e=>setPeriod(e.target.value as any)}><option value="today">امروز</option><option value="7d">۷ روز اخیر</option><option value="month">ماه جاری</option><option value="3m">سه ماه اخیر</option><option value="custom">بازه دلخواه</option><option value="all">تمام سوابق</option></select></label>
        {period==='custom'&&<><label className="block space-y-1"><span className="text-xs text-slate-500">از تاریخ</span><input type="date" className="min-h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-sm" value={startDate} onChange={e=>setStartDate(e.target.value)}/></label><label className="block space-y-1"><span className="text-xs text-slate-500">تا تاریخ</span><input type="date" className="min-h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-sm" value={endDate} onChange={e=>setEndDate(e.target.value)}/></label></>}
        <label className="block space-y-1"><span className="text-xs text-slate-500">واحد سازمانی</span><select className="min-h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm" value={department} onChange={e=>setDepartment(e.target.value)}><option value="">همه واحدها</option>{departments.map(d=><option key={d.id} value={d.name}>{d.name}</option>)}</select></label>
      </div>
      <div className="flex gap-2"><button onClick={printReport} className="inline-flex items-center gap-2 rounded-lg border px-3 min-h-10 text-sm"><Printer className="w-4 h-4"/>چاپ گزارش</button><button onClick={exportExcel} className="inline-flex items-center gap-2 rounded-lg border px-3 min-h-10 text-sm"><FileSpreadsheet className="w-4 h-4"/>خروجی Excel</button></div>
      <p className="w-full text-[11px] text-slate-500">آخرین به‌روزرسانی داده‌ها: {lastUpdated?lastUpdated.toLocaleString('fa-IR'):'—'}</p>
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex justify-between items-center mb-1"><h3 className="font-semibold text-sm">وضعیت پرونده‌های تحویل</h3><span className="text-xs text-slate-500">{fa(total)} پرونده</span></div><p className="text-[11px] text-slate-500 mb-3">برای مشاهده پرونده‌های هر وضعیت، روی بخش نمودار یا عنوان آن کلیک کنید.</p>
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <svg viewBox="0 0 160 160" className="w-40 h-40 shrink-0" role="group" aria-label="نمودار تعاملی دونات وضعیت پرونده‌ها">
            <circle cx="80" cy="80" r="58" fill="none" stroke="currentColor" opacity=".12" strokeWidth="22"/>
            {([{key:'open',value:counts.open,color:'#D97706'},{key:'partial',value:counts.partial,color:'#2563EB'},{key:'returned',value:counts.returned,color:'#059669'}] as const).map((seg,index)=>{
              const circumference=364.42;const offset=index===0?0:index===1?counts.open/Math.max(1,total)*circumference:(counts.open+counts.partial)/Math.max(1,total)*circumference;
              return <circle key={seg.key} cx="80" cy="80" r="58" fill="none" stroke={seg.color} strokeWidth="22" strokeDasharray={(seg.value/Math.max(1,total)*circumference)+' '+circumference} strokeDashoffset={-offset} transform="rotate(-90 80 80)" className="cursor-pointer transition-all duration-150 hover:opacity-80 focus:outline-none focus:stroke-[27]" role="button" tabIndex={0} aria-label={"مشاهده پرونده‌های "+(seg.key==="open"?"تحویل باز":seg.key==="partial"?"عودت جزئی":"عودت کامل")+"؛ تعداد "+fa(seg.value)} onClick={()=>onLoanFilter(seg.key==="open"?"open":seg.key==="partial"?"partial":"returned")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onLoanFilter(seg.key==="open"?"open":seg.key==="partial"?"partial":"returned");}}}><title>{(seg.key==="open"?"تحویل باز":seg.key==="partial"?"عودت جزئی":"عودت کامل")+" · "+fa(seg.value)+" — برای مشاهده کلیک کنید"}</title></circle>;
            })}
            <text x="80" y="76" textAnchor="middle" fill="currentColor" fontSize="22" fontWeight="700">{fa(total)}</text><text x="80" y="96" textAnchor="middle" fill="currentColor" opacity=".6" fontSize="10">کل پرونده‌ها</text>
          </svg>
          <div className="flex-1 w-full space-y-2">
            {[{key:'open',label:'تحویل باز',value:counts.open,color:'#D97706',filter:'open' as const},{key:'partial',label:'عودت جزئی',value:counts.partial,color:'#2563EB',filter:'partial' as const},{key:'returned',label:'عودت کامل',value:counts.returned,color:'#059669',filter:'returned' as const}].map(x=><button key={x.key} onClick={()=>onLoanFilter(x.filter)} className="group w-full flex justify-between items-center gap-2 rounded-lg px-2 py-2 text-sm text-right transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><span className="flex items-center gap-2"><i className="w-2.5 h-2.5 rounded-full" style={{background:x.color}}/>{x.label}</span><span className="flex items-center gap-1"><b className="tabular-nums">{fa(x.value)} <small className="font-normal text-slate-500">({fa(total?Math.round(x.value/total*100):0)}%)</small></b><ChevronLeft className="h-4 w-4 text-slate-400 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"/></span></button>)}
          </div>
        </div>
      </section>
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex justify-between items-center mb-1"><h3 className="font-semibold text-sm">روند ماهانه تحویل و عودت</h3><span className="text-xs text-slate-500">تعداد اقلام</span></div><p className="text-[11px] text-slate-500 mb-3">برای فیلترکردن آمار بر اساس یک ماه، روی ستون‌های همان ماه کلیک کنید.</p>
        <div className="flex items-end gap-2 h-44 pt-3">{monthly.map(m=><button type="button" title="نمایش آمار این ماه" onClick={()=>{setPeriod('custom');setStartDate(m.start);setEndDate(m.end);}} key={m.key} className="group flex-1 h-full flex flex-col justify-end items-center gap-1 min-w-0 rounded-lg px-1 pb-1 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-[.98]"><div className="w-full flex items-end justify-center gap-1 h-full"><div title={'تحویل: '+m.issued} className="w-3 sm:w-5 rounded-t bg-blue-600 transition-all duration-150 group-hover:brightness-110" style={{height:(m.issued/maxBar*100)+'%'}}/><div title={'عودت: '+m.returned} className="w-3 sm:w-5 rounded-t bg-emerald-500 transition-all duration-150 group-hover:brightness-110" style={{height:(m.returned/maxBar*100)+'%'}}/></div><span className="text-[10px] text-slate-500">{m.label}</span></button>)}</div>
        <div className="flex justify-center gap-4 mt-3 text-xs"><span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-blue-600"/>تحویل</span><span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-emerald-500"/>عودت</span></div>
      </section>
    </div>
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="flex items-center justify-between mb-3"><h3 className="font-semibold text-sm">هشدارها و موارد نیازمند پیگیری</h3><span className="text-xs text-slate-500">وضعیت فعلی</span></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
        <button onClick={()=>onLoanFilter('overdue')} className="group relative rounded-lg border p-3 text-right transition-all duration-150 hover:border-red-400 hover:bg-red-50/40 dark:hover:bg-red-950/20 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-[.99]"><span className="text-xs font-semibold text-red-700">موعد عودت گذشته</span><div className="text-2xl font-bold mt-2">{fa(overdue.length)}</div><p className="text-[11px] text-slate-500 mt-1">پرونده‌های دارای موعد سپری‌شده</p><span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">مشاهده موارد <ChevronLeft className="h-3.5 w-3.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"/></span></button>
        <button onClick={()=>onInventoryFilter('defective')} className="group relative rounded-lg border p-3 text-right transition-all duration-150 hover:border-amber-400 hover:bg-amber-50/40 dark:hover:bg-amber-950/20 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-[.99]"><span className="text-xs font-semibold text-amber-700">تجهیزات معیوب</span><div className="text-2xl font-bold mt-2">{fa(defective.length)}</div><p className="text-[11px] text-slate-500 mt-1">انواع تجهیزات دارای مورد معیوب</p><span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">مشاهده موارد <ChevronLeft className="h-3.5 w-3.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"/></span></button>
        <button onClick={()=>onInventoryFilter('zero')} className="group relative rounded-lg border p-3 text-right transition-all duration-150 hover:border-orange-400 hover:bg-orange-50/40 dark:hover:bg-orange-950/20 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-[.99]"><span className="text-xs font-semibold text-orange-700">موجودی قابل تحویل صفر</span><div className="text-2xl font-bold mt-2">{fa(zero.length)}</div><p className="text-[11px] text-slate-500 mt-1">تجهیزات امانی بدون موجودی آزاد</p><span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">مشاهده موارد <ChevronLeft className="h-3.5 w-3.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"/></span></button>
        <button onClick={()=>onLoanFilter('partial')} className="group relative rounded-lg border p-3 text-right transition-all duration-150 hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-[.99]"><span className="text-xs font-semibold text-blue-700">عودت جزئی</span><div className="text-2xl font-bold mt-2">{fa(partial.length)}</div><p className="text-[11px] text-slate-500 mt-1">پرونده‌های تسویه‌نشده</p><span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">مشاهده موارد <ChevronLeft className="h-3.5 w-3.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"/></span></button>
        <button onClick={()=>onLoanFilter('outstanding')} className="group relative rounded-lg border p-3 text-right transition-all duration-150 hover:border-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-[.99]"><span className="text-xs font-semibold text-slate-700">اقلام نزد دریافت‌کنندگان</span><div className="text-2xl font-bold mt-2">{fa(outstanding)}</div><p className="text-[11px] text-slate-500 mt-1">تعداد اقلام عودت‌نشده</p><span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">مشاهده موارد <ChevronLeft className="h-3.5 w-3.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"/></span></button>
      </div>
    </section>
  </div>;
};
