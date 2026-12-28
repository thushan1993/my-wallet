'use strict';
{
const VERSION='2.17.0';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LSget=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}};
const LSset=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){toast('Phone storage is full. Save a backup and delete old entries.');return false}};

/* ---------- state ---------- */
const DEF_ACCTS=[{id:'aed',name:'ADCB',cur:'AED',type:'bank',start:0},{id:'lkr',name:'Sampath Bank',cur:'LKR',type:'bank',start:0},{id:'tabby',name:'Tabby',cur:'AED',type:'credit',start:0}];
const DEF={rate:90,accts:DEF_ACCTS,
  catsOut:['Food & groceries','Rent','WiFi','DU bill','Thushan online shopping','Others online shopping','Online settlements','Amma / family','Sri Lanka home','Transport','Shopping','Health','Eating out','Other'],
  catsIn:['Salary','Bonus','Freelance','Gifts','Refunds','Other'],syncUrl:'',syncKey:''};
let S={...DEF,...LSget('mb-settings',{})};if(Array.isArray(S.catsOut)&&S.catsOut.includes('Wife online purchases'))S.catsOut=S.catsOut.map(c=>c==='Wife online purchases'?'Online shopping':c).filter((c,i,a)=>a.indexOf(c)===i);if(Array.isArray(S.accts))S.accts.forEach(a=>{if(a.type!=='credit'&&/^\s*aed\s*(card|bank|account)?\s*$/i.test(a.name||''))a.name='ADCB';if(a.type!=='credit'&&/^\s*lkr\s*(card|bank|account)?\s*$/i.test(a.name||''))a.name='Sampath Bank';if(a.type==='credit'&&a.limit==null&&/tabby/i.test(a.name)&&!/installments/i.test(a.name))a.limit=5000});if(!S.intCats){S.intCats=1;[['catsIn','Bank interest']].forEach(([k,c])=>{if(Array.isArray(S[k])&&!S[k].includes(c)){const i=S[k].indexOf('Other');S[k].splice(i<0?S[k].length:i,0,c)}})}if(!Array.isArray(S.accts)||!S.accts.length)S.accts=DEF_ACCTS.map(a=>({...a}));
let E=LSget('mb-entries',[]);   // {id,date,kind,amount,acct,to,recv,cat,person,note,ts,sample?}
let Q=LSget('mb-queue',[]);
let skipped=[];
const KL={in:'Income',out:'Expense',pay:'Card payment',xfer:'Transfer',lout:'Loan given',lin:'Loan repaid',bin:'Loan taken',bout:'Loan I repaid',open:'Opening balance'};
const KS={in:'Salary, money in',out:'Cash, card or Tabby',pay:'Pay Tabby / credit card',xfer:'AED ⇄ LKR, between accounts',lout:'You lent money',lin:'Paid back to you',bin:'You borrowed money',bout:'You paid someone back',open:'Money already in an account'};
const ui={view:'home',period:'month',y:0,m:0,cv:LSget('mb-view','ALL_AED'),shown:80,kind:'out',edit:null,last:LSget('mb-last',{})};
const now=new Date();ui.y=now.getFullYear();ui.m=now.getMonth();
const saveE=()=>LSset('mb-entries',E),saveS=()=>LSset('mb-settings',S),saveQ=()=>LSset('mb-queue',Q);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>iso(new Date());
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONL=['January','February','March','April','May','June','July','August','September','October','November','December'];
const fmtD=s=>{const[y,m,d]=s.split('-');return +d+' '+MON[+m-1]+' '+y};
const DOW=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

/* ---------- accounts ---------- */
const A=id=>S.accts.find(a=>a.id===id);
const aName=id=>(A(id)||{name:'?'}).name;
const aCur=id=>(A(id)||{cur:'AED'}).cur;
const banks=c=>S.accts.filter(a=>a.type==='bank'&&(!c||a.cur===c));
const credits=()=>S.accts.filter(a=>a.type==='credit');
const firstBank=c=>(banks(c)[0]||banks()[0]||S.accts[0]).id;
const AED_RE=/^\s*(aed\s*(card|bank|account)?|adcb.*)\s*$/i,LKR_RE=/^\s*(lkr\s*(card|bank|account)?|sampath.*)\s*$/i;
function acctByName(name,cur){name=String(name||'').trim();if(!name)return null;const a=S.accts.find(x=>x.name.toLowerCase()===name.toLowerCase());if(a)return a.id;
  if(AED_RE.test(name)&&banks('AED').length)return firstBank('AED');if(LKR_RE.test(name)&&banks('LKR').length)return firstBank('LKR');
  const id='a'+uid();if(/lkr|sampath|rs\b|rupee/i.test(name))cur='LKR';else if(/aed|adcb|dirham/i.test(name))cur='AED';S.accts.push({id,name,cur:cur||'AED',type:/tabby|card|credit|tamara/i.test(name)?'credit':'bank',start:0});saveS();return id}

/* migrate entries from version 1 (kinds tbuy/tpay/xfer with cur) */
function migrate(){let ch=false;E=E.map(e=>{if(e.acct)return e;ch=true;const cur=e.cur||'AED',tab=(credits()[0]||{}).id||'tabby',b=firstBank(cur);
  const base={...e};delete base.cur;
  if(e.kind==='tbuy')return{...base,kind:'out',acct:tab};
  if(e.kind==='tpay')return{...base,kind:'pay',acct:b,to:tab};
  if(e.kind==='xfer')return{...base,kind:'xfer',acct:b,to:firstBank('LKR'),recv:e.recv||0};
  return{...base,acct:b}});if(ch)saveE()}
migrate();

/* ---------- money ---------- */
const vcur=()=>ui.cv.endsWith('LKR')?'LKR':'AED';
const rate=()=>+S.rate>0?+S.rate:90;
const toV=(a,c)=>vcur()==='AED'?(c==='AED'?a:a/rate()):(c==='LKR'?a:a*rate());
function money(a,c,sign){const ab=Math.abs(a);const dec=c==='AED'||ab<100?2:0;
  return (a<-0.004?'−':sign&&a>0.004?'+':'')+(c==='LKR'?'Rs ':'AED ')+ab.toLocaleString('en-US',{minimumFractionDigits:dec,maximumFractionDigits:dec})}
const short=a=>{const ab=Math.abs(a);const s=ab>=1e6?(ab/1e6).toFixed(1)+'M':ab>=1e3?(ab/1e3).toFixed(ab>=1e4?0:1)+'k':Math.round(ab)+'';return (a<0?'−':'')+s};
const both=o=>['AED','LKR'].filter(k=>Math.abs(o[k]||0)>0.004).map(k=>money(o[k],k)).join(' + ')||money(0,'AED');
const recvOf=e=>{if(e.recv>0)return e.recv;const fc=aCur(e.acct),tc=aCur(e.to);return fc===tc?e.amount:fc==='AED'?e.amount*rate():e.amount/rate()};

/* effect of one entry on one account (credit cards go negative = owed) */
function eff(e,id){switch(e.kind){
  case'in':case'lin':case'bin':return e.acct===id?e.amount:0;
  case'out':case'lout':case'bout':return e.acct===id?-e.amount:0;
  case'open':return e.acct===id?(A(id)&&A(id).type==='credit'?-e.amount:e.amount):0;
  case'pay':case'xfer':return (e.acct===id?-e.amount:0)+(e.to===id?recvOf(e):0)}return 0}
function balance(id,upto,from){const a=A(id);let b=from?0:(+a.start||0);for(const e of E){if(e.date>upto||(from&&e.date<from))continue;b+=eff(e,id)}return b}

/* ---------- periods ---------- */
function range(){if(ui.period==='month')return[iso(new Date(ui.y,ui.m,1)),iso(new Date(ui.y,ui.m+1,0))];if(ui.period==='year')return[ui.y+'-01-01',ui.y+'-12-31'];return['0000-01-01','9999-12-31']}
const dayBefore=s=>{const d=new Date(s+'T00:00');d.setDate(d.getDate()-1);return iso(d)};
const within=(e,r)=>e.date>=r[0]&&e.date<=r[1];
const pName=()=>ui.period==='month'?MONL[ui.m]+' '+ui.y:ui.period==='year'?String(ui.y):'All time';

/* ---------- views ---------- */
function go(v){ui.view=v;document.querySelectorAll('.view').forEach(x=>x.classList.toggle('on',x.id==='v-'+v));
  document.querySelectorAll('#tabs button').forEach(b=>b.setAttribute('aria-current',b.dataset.v===v));
  if(v==='add'&&!ui.edit)resetForm();window.scrollTo(0,0);render();
  document.querySelector('meta[name=theme-color]').content=v==='home'?'#0a2540':getComputedStyle(document.body).backgroundColor}
$('#tabs').onclick=e=>{const b=e.target.closest('button');if(b)go(b.dataset.v)};
document.addEventListener('click',e=>{const ga=e.target.closest('[data-acct]');if(ga){ui.pendAcct=ga.dataset.acct;ui.period='all';ui.lday=null;$('#q').value='';$('#fType').value='';go('list');return}const g=e.target.closest('[data-go]');if(g)go(g.dataset.go);
  const q=e.target.closest('[data-quick]');if(q){ui.edit=null;ui.kind=q.dataset.quick;go('add');
    if(q.dataset.person){$('#fPer').value=q.dataset.person;perChips()}if(q.dataset.to){$('#fTo').value=q.dataset.to;syncForm()}
    if(q.dataset.from){$('#fFrom').value=q.dataset.from;syncForm()}if(q.dataset.amt)$('#fAmt').value=q.dataset.amt;$('#fAmt').focus()}});
function render(){nowStrip();if(ui.view==='home')renderHome();else if(ui.view==='list')renderList();else if(ui.view==='more')renderMore();else if(ui.view==='set')renderSet();syncPill()}

/* balances as of today, after every entry */
const nowBal=id=>{const a=A(id),b=balance(id,today());return a.type==='credit'?money(-b,a.cur)+' owed':money(b,a.cur)};
function nowStrip(){$('#nowStrip').innerHTML=S.accts.map(a=>`<span>${esc(a.name)}: <b>${esc(nowBal(a.id))}</b></span>`).join('')}
/* ---------- home ---------- */
function wfRows(el,rows,cur){ // rows: {l,v,s?,tot?,col}
  const run=[];let acc=0,max=0;for(const r of rows){if(r.tot){run.push([0,r.v]);acc=r.v}else{const a=acc,b=acc+r.v;run.push([Math.min(a,b),Math.max(a,b)]);acc=b}max=Math.max(max,...run[run.length-1].map(Math.abs))}
  max=max||1;const mn=Math.min(0,...run.map(x=>x[0]));const span=max-mn||1;
  el.innerHTML=rows.map((r,i)=>{const[a,b]=run[i];const L=(a-mn)/span*100,W=Math.max(.6,(b-a)/span*100);
    return`<div class="wfr${r.tot?' tot':''}"><span>${esc(r.l)}</span><span class="v">${esc(money(r.v,cur,!r.tot))}</span>${r.s?`<span class="s">${esc(r.s)}</span>`:''}<span class="bk"><i style="left:${L.toFixed(1)}%;width:${W.toFixed(1)}%;background:${r.col}"></i></span></div>`}).join('')}
function flowsFor(ids,r){ // sum flows touching a group of accounts within r
  const set=new Set(ids),f={inc:0,incL:{},pay:0,send:0,sendTo:0,spend:0,spendC:{},lout:0,lin:0,bin:0,bout:0,intr:0,recvIn:0,other:0,open:0};
  for(const e of E){if(!within(e,r))continue;const from=set.has(e.acct),to=set.has(e.to);
    if(e.kind==='open'&&from){f.open+=e.amount;continue}
    if(e.kind==='in'&&from&&/interest|poli/i.test(e.cat||'')){f.intr+=e.amount}
    else if(e.kind==='in'&&from){f.inc+=e.amount;f.incL[e.cat||'Other']=(f.incL[e.cat||'Other']||0)+e.amount}
    else if(e.kind==='out'&&from){f.spend+=e.amount;f.spendC[e.cat||'Other']=(f.spendC[e.cat||'Other']||0)+e.amount}
    else if(e.kind==='lout'&&from)f.lout+=e.amount;else if(e.kind==='lin'&&from)f.lin+=e.amount;else if(e.kind==='bin'&&from)f.bin+=e.amount;else if(e.kind==='bout'&&from)f.bout+=e.amount;
    else if(e.kind==='pay'){if(from&&!to)f.pay+=e.amount;else if(to&&!from)f.recvIn+=recvOf(e)}
    else if(e.kind==='xfer'){if(from&&!to)f.send+=e.amount;else if(to&&!from)f.recvIn+=recvOf(e)}}
  return f}
const topCats=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([k,v])=>k).join(', ');
function renderHome(){
  const r=range();$('#plabel').textContent=pName();$('#prev').style.visibility=$('#next').style.visibility=ui.period==='all'?'hidden':'visible';
  const isNow=ui.period==='month'&&ui.y===now.getFullYear()&&ui.m===now.getMonth();
  $('#title').textContent=ui.period==='all'?'All time':isNow?'This month':pName();
  document.querySelectorAll('#periodSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.p===ui.period));$('#viewSel').value=ui.cv;
  const end=r[1]>'9000'?today()>(E.map(e=>e.date).sort().pop()||'')?today():E.map(e=>e.date).sort().pop():r[1];
  const startD=dayBefore(r[0]);
  // AED salary accounts
  const ab=banks('AED').map(a=>a.id),open=ab.reduce((s,id)=>s+(r[0]<'0001'?(+A(id).start||0):balance(id,startD)),0),close=ab.reduce((s,id)=>s+balance(id,end),0);
  const f=flowsFor(ab,r);
  $('#balLbl').textContent=ui.period==='month'?'Left to carry to next month':'Left in your AED account';
  $('#bal').textContent=money(close,'AED');
  $('#balChg').textContent=E.length?'Started with '+money(open,'AED')+(f.inc?' · income '+money(f.inc,'AED'):''):'Tap + to add your first entry, or load the sample year in Settings';
  // account tiles
  $('#nowAt').textContent=fmtD(today());$('#accts').innerHTML=S.accts.filter(a=>!(isInstAcct(a)&&balance(a.id,'9999-12-31')>-0.004)).map(a=>{const b=balance(a.id,today());const cr=a.type==='credit';
    const dn=cr?cardPlan(a.id).dueNow:0;return`<button class="acct${cr&&b<-0.004?' cr':''}" ${cr?'data-go="more"':`data-acct="${esc(a.id)}"`}><small>${esc(a.name)}</small><b>${esc(money(cr?Math.max(0,-b):b,a.cur))}</b><p>${cr?(b<-0.004?'owed · '+money(dn,a.cur)+' due this month':b>0.004?'paid '+money(b,a.cur)+' more than the purchases you added. Add the old bill in Settings > Accounts > Owed at start':'nothing owed')+(+a.limit?' · limit left '+money(Math.min(+a.limit,+a.limit+b),a.cur):''):'balance'}</p></button>`}).join('');
  // salary plan waterfall
  const other=close-open-(f.open+f.inc-f.pay-f.send-f.spend-f.lout+f.lin+f.bin-f.bout+f.intr+f.recvIn);
  const rows=[{l:ui.period==='month'?'Carried from last month':'Starting balance',v:open,tot:1,col:'#8aa0b8'}];
  if(f.open)rows.push({l:'Opening balance / correction',v:f.open,s:'Money that was already in the account',col:'#8aa0b8'});
  if(f.inc)rows.push({l:'Salary and income',v:f.inc,s:topCats(f.incL),col:'var(--inc)'});
  if(f.intr)rows.push({l:'Bank interest',v:f.intr,col:'var(--inc)'});
  if(f.recvIn)rows.push({l:'Money in from other accounts',v:f.recvIn,col:'var(--inc)'});
  if(f.pay)rows.push({l:'Credit card / Tabby bill paid',v:-f.pay,col:'#6a4ce2'});
  if(f.send)rows.push({l:'Sent to Sri Lanka',v:-f.send,col:'var(--snd)'});
  if(f.spend)rows.push({l:'Bills and spending',v:-f.spend,s:topCats(f.spendC),col:'var(--exp)'});
  if(f.lout)rows.push({l:'Loans given',v:-f.lout,col:'#ec4647'});
  if(f.lin)rows.push({l:'Loans paid back',v:f.lin,col:'var(--inc)'});
  if(f.bin)rows.push({l:'Loans I took',v:f.bin,col:'var(--inc)'});
  if(f.bout)rows.push({l:'Loans I paid back',v:-f.bout,col:'#ec4647'});
  if(Math.abs(other)>0.01)rows.push({l:'Other',v:other,col:'#8aa0b8'});
  rows.push({l:ui.period==='month'?'Left to carry forward':'Left now',v:close,tot:1,col:close<0?'#ec4647':'var(--pink)'});
  $('#wfTitle').textContent='Salary plan · '+banks('AED').map(a=>a.name).join(', ');
  $('#wfNote').textContent=ui.period==='month'?'How this month\'s salary was used, in order. Tabby purchases count when you pay the bill.':'Money in and out of your AED account.';
  wfRows($('#wf'),rows,'AED');renderMonthsDue();renderGroc();
  // LKR accounts
  const lb=banks('LKR').map(a=>a.id);
  if(lb.length){const lo=lb.reduce((s,id)=>s+(r[0]<'0001'?(+A(id).start||0):balance(id,startD)),0),lc=lb.reduce((s,id)=>s+balance(id,end),0),g=flowsFor(lb,r);
    const lr=[{l:'Balance at start',v:lo,tot:1,col:'#8aa0b8'}];
    if(g.open)lr.push({l:'Opening balance / correction',v:g.open,s:'Money that was already in the account',col:'#8aa0b8'});
    if(g.recvIn)lr.push({l:'Received from UAE',v:g.recvIn,col:'var(--snd)'});if(g.inc)lr.push({l:'Other income',v:g.inc,col:'var(--inc)'});if(g.intr)lr.push({l:'Bank interest',v:g.intr,col:'var(--inc)'});
    Object.entries(g.spendC).sort((a,b)=>b[1]-a[1]).forEach(([k,v])=>lr.push({l:k,v:-v,col:'var(--exp)'}));
    if(g.lout)lr.push({l:'Loans given',v:-g.lout,col:'#ec4647'});if(g.lin)lr.push({l:'Loans paid back',v:g.lin,col:'var(--inc)'});if(g.bin)lr.push({l:'Loans I took',v:g.bin,col:'var(--inc)'});if(g.bout)lr.push({l:'Loans I paid back',v:-g.bout,col:'#ec4647'});
    if(g.send)lr.push({l:'Sent to UAE (AED)',v:-g.send,col:'#8aa0b8'});
    lr.push({l:'Balance now',v:lc,tot:1,col:'var(--snd)'});
    $('#lkTitle').textContent=banks('LKR').map(a=>a.name).join(', ');$('#lkNote').textContent='Money that reached Sri Lanka, and what you spent or lent from it.';wfRows($('#lk'),lr,'LKR');$('#lk').closest('.card').hidden=false}
  else $('#lk').closest('.card').hidden=true;
  // categories (all accounts, in view currency)
  const m={};for(const e of E)if(within(e,r)&&e.kind==='out'&&!e.person){const k=e.cat||'Other';m[k]=(m[k]||0)+toV(e.amount,aCur(e.acct))}
  const cr=Object.entries(m).sort((a,b)=>b[1]-a[1]),tot=cr.reduce((a,b)=>a+b[1],0),max=cr[0]?cr[0][1]:1,c=vcur();
  $('#catNote').textContent=cr.length?money(tot,c)+' in total, from all accounts and cards (shown in '+c+')':'';
  $('#cats').innerHTML=cr.length?cr.slice(0,12).map(([k,v])=>`<div class="cat"><div class="lb"><span>${esc(k)}</span><span>${esc(money(v,c))} · ${Math.round(v/tot*100)}%</span></div><div class="tr"><i style="width:${(v/max*100).toFixed(1)}%"></i></div></div>`).join(''):'<p class="empty">No spending in this period.</p>';
  drawTrend();
}
function months(){const out=[];let n,ey,em;if(ui.period==='year'){for(let i=0;i<12;i++)out.push([ui.y,i]);return out}
  if(ui.period==='month'){ey=ui.y;em=ui.m;n=6}else{const ds=E.map(e=>e.date).sort();ey=now.getFullYear();em=now.getMonth();
    if(ds.length){const[y,m]=ds[0].split('-');n=Math.min(24,Math.max(6,(ey-y)*12+em-(m-1)+1))}else n=6}
  for(let i=n-1;i>=0;i--){const d=new Date(ey,em-i,1);out.push([d.getFullYear(),d.getMonth()])}return out}
function msums(k){let i=0,o=0,x=0;for(const e of E){if(!e.date.startsWith(k))continue;const c=aCur(e.acct);
  if(e.kind==='in')i+=toV(e.amount,c);else if(e.kind==='out'&&!e.person)o+=toV(e.amount,c);else if(e.kind==='xfer'&&aCur(e.acct)==='AED'&&aCur(e.to)==='LKR')x+=toV(e.amount,c)}return{i,o,x}}
function tipAt(box,html,x,y){const t=box.querySelector('.tip');t.innerHTML=html;t.style.opacity=1;const W=box.clientWidth,tw=t.offsetWidth;t.style.left=Math.max(0,Math.min(W-tw,x-tw/2))+'px';t.style.top=Math.max(0,y-t.offsetHeight-10)+'px'}
function niceMax(v){if(v<=0)return 1;const p=10**Math.floor(Math.log10(v));const f=v/p;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p}
const barP=(x,y,w,h,r)=>{if(h<=0)return'';r=Math.min(r,w/2,h);return`M${x},${y+h}V${y+r}Q${x},${y} ${x+r},${y}H${x+w-r}Q${x+w},${y} ${x+w},${y+r}V${y+h}Z`};
function drawTrend(){
  const box=$('#trend'),svg=box.querySelector('svg'),W=box.clientWidth,H=box.clientHeight,c=vcur();if(!W)return;
  const ms=months(),data=ms.map(([y,m])=>({y,m,...msums(y+'-'+pad(m+1))}));
  $('#trendNote').textContent=(ui.period==='year'?'Each month of '+ui.y:'Last '+ms.length+' months')+'. Tap a month for details.';
  const L=W<520?36:52,R=6,T=10,B=26,pw=W-L-R,ph=H-T-B,mx=niceMax(Math.max(...data.map(d=>Math.max(d.i,d.o,d.x)),0));
  const ticks=W<520?[0,.5,1]:[0,.25,.5,.75,1],slot=pw/data.length,bw=Math.max(2,Math.min(18,(slot-10)/3));
  let g=ticks.map(t=>{const y=T+ph-t*ph;return`<line x1="${L}" x2="${W-R}" y1="${y}" y2="${y}" stroke="var(--grid)"/><text x="${L-6}" y="${y+4}" text-anchor="end" font-size="12" fill="var(--mute)">${esc(short(mx*t))}</text>`}).join('');
  const every=slot<36?Math.ceil(36/slot):1;
  g+=data.map((d,i)=>{const cx=L+slot*i+slot/2,x0=cx-1.5*bw-2;
    return[['i','var(--inc)'],['o','var(--exp)'],['x','var(--snd)']].map(([k,f],j)=>{const h=d[k]/mx*ph;return`<path d="${barP(x0+j*(bw+2),T+ph-h,bw,h,3)}" fill="${f}"/>`}).join('')+
    (i%every===0?`<text x="${cx}" y="${H-7}" text-anchor="middle" font-size="12" fill="var(--mute)">${MON[d.m]}</text>`:'')+
    `<rect x="${L+slot*i}" y="${T}" width="${slot}" height="${ph}" fill="transparent" data-i="${i}"/>`}).join('');
  svg.innerHTML=g+`<line x1="${L}" x2="${W-R}" y1="${T+ph}" y2="${T+ph}" stroke="var(--mute)"/>`;
  const show=ev=>{const i=ev.target.dataset&&ev.target.dataset.i;if(i===undefined){box.querySelector('.tip').style.opacity=0;return}const d=data[i];
    tipAt(box,`<b>${MONL[d.m]} ${d.y}</b><br>Income ${esc(money(d.i,c))}<br>Spending ${esc(money(d.o,c))}<br>Sent to SL ${esc(money(d.x,c))}`,L+slot*i+slot/2,T+ph-Math.max(d.i,d.o,d.x)/mx*ph)};
  svg.onmousemove=show;svg.onclick=show;svg.onmouseleave=()=>box.querySelector('.tip').style.opacity=0;
}

/* ---------- list ---------- */
const inK=e=>e.kind==='in'||e.kind==='lin'||e.kind==='bin';
function describe(e){if(e.kind==='pay'||e.kind==='xfer')return aName(e.acct)+' → '+aName(e.to)+(aCur(e.acct)!==aCur(e.to)?' · '+money(recvOf(e),aCur(e.to))+' arrived':'');
  return [e.cat,e.person&&(e.kind==='lin'||e.kind==='bin'?'from ':'to ')+e.person,aName(e.acct)].filter(Boolean).join(' · ')}
function renderList(){const r=ui.lday?[ui.lday,ui.lday]:range(),q=$('#q').value.trim().toLowerCase(),t=$('#fType').value,ac=ui.pendAcct!=null?ui.pendAcct:$('#fAcct').value;ui.pendAcct=null;
  $('#fAcct').innerHTML='<option value="">All accounts</option>'+S.accts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');$('#fAcct').value=ac;
  const list=E.filter(e=>within(e,r)&&(!t||e.kind===t)&&(!ac||e.acct===ac||e.to===ac)&&(!q||[e.cat,e.note,e.person,KL[e.kind],aName(e.acct),aName(e.to)].join(' ').toLowerCase().includes(q)))
    .sort((a,b)=>a.date===b.date?(b.ts||0)-(a.ts||0):a.date<b.date?1:-1);
  const RB={};if(ac&&A(ac)){let b=+A(ac).start||0;[...E].sort((a,b)=>a.date===b.date?(a.ts||0)-(b.ts||0):a.date<b.date?-1:1).forEach(e=>{const d=eff(e,ac);if(d){b+=d;RB[e.id]=b}})}
  const pl=ui.lday?fmtD(ui.lday):pName();document.querySelectorAll('#lSeg button').forEach(b=>b.setAttribute('aria-pressed',ui.lday?b.dataset.p==='day':b.dataset.p===ui.period));
  $('#lNav').hidden=!ui.lday&&ui.period==='all';$('#lDay').hidden=!ui.lday;if(ui.lday)$('#lDay').value=ui.lday;$('#lLbl').textContent=pl;
  $('#listTitle').textContent='Entries · '+(ac&&A(ac)?A(ac).name+' · ':'')+pl;let last='',h='';
  if(ac&&A(ac)){const a=A(ac),cr=a.type==='credit',nb=balance(ac,'9999-12-31');h+=`<p class="small" style="margin:0 0 8px">${esc(a.name)} now: <b>${esc(money(cr?-nb:nb,a.cur))}</b>${cr?' owed':''}. Each entry shows the balance after it. ${+a.start?'Starting balance in Settings: '+esc(money(cr?-a.start:+a.start,a.cur))+'.':''}</p>`}
  for(const e of list.slice(0,ui.shown)){if(e.date!==last){last=e.date;const d=new Date(e.date+'T00:00');h+=`<div class="day">${DOW[d.getDay()]}, ${fmtD(e.date)}</div>`}
    const neutral=e.kind==='pay'||e.kind==='xfer'||e.kind==='open';
    h+=`<button class="item" data-ed="${esc(e.id)}"><span><span class="tag">${KL[e.kind]}</span>${e.sample?'<span class="tag">sample</span>':''}</span><span class="a ${inK(e)?'in':neutral?'':'out'}">${inK(e)?'+':neutral?'':'−'}${esc(money(e.amount,aCur(e.acct)))}</span>
      <span class="d">${esc(describe(e))}${e.note?' · '+esc(e.note):''}${extOf(e).map(x=>' · '+esc(extText(e,x))).join('')}${ac&&RB[e.id]!=null?` · <b${A(ac).type!=="credit"&&RB[e.id]<-0.004?' style="color:#d4303b"':''}>${esc(A(ac).name)} after: ${esc(money(A(ac).type==='credit'?-RB[e.id]:RB[e.id],A(ac).cur))}</b>`:''}${Q.some(o=>o.id===e.id)?' · waiting to sync':''}</span></button>`}
  $('#rows').innerHTML=h||`<p class="empty">${E.length?'Nothing here. Change the month or day above, or the filters.':'No entries yet. Tap + to add one.'}</p>`;
  $('#more').innerHTML=list.length>ui.shown?`<button class="btn" id="moreBtn" style="margin-top:12px">Show more</button>`:'';
  $('#skipped').textContent=skipped.length?'Rows in your sheet I could not read (check Date, Type, Amount): '+skipped.slice(0,15).join(', '):''}
$('#rows').onclick=e=>{const b=e.target.closest('[data-ed]');if(b)startEdit(b.dataset.ed)};
document.addEventListener('click',e=>{if(e.target.id==='moreBtn'){ui.shown+=80;renderList()}});
['#q','#fType','#fAcct'].forEach(s=>$(s).addEventListener('input',()=>{ui.shown=80;renderList()}));
$('#fType').innerHTML+=Object.entries(KL).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');

/* ---------- cards & loans ---------- */
function renderMore(){
  const t=today(),ym=t.slice(0,7);
  $('#cards').innerHTML=credits().length?credits().map(a=>{const owed=-balance(a.id,'9999-12-31'),cp=cardPlan(a.id);
    const bought=E.filter(e=>e.kind==='out'&&!e.person&&e.acct===a.id&&e.date.startsWith(ym)).reduce((s,e)=>s+e.amount,0);
    const fk=Object.keys(cp.fut).filter(k=>cp.fut[k]>0.004).sort().slice(0,6);
    // payments to this card pay the parts in due-date order; a plan is gone once all its parts are paid
    let pool=E.filter(e=>e.kind==='pay'&&e.to===a.id).reduce((s,e)=>s+recvOf(e),0);const paidP=new Set(),SCH=schedule(a.id);
    SCH.forEach(x=>{if(pool>=x.amt-0.01){pool-=x.amt;paidP.add(x)}else pool=0});
    const plans=E.filter(e=>e.kind==='out'&&e.acct===a.id&&e.plan&&(e.plan.n>1||e.plan.first)).map(e=>{const ps=parts(e),sch=SCH.filter(x=>x.e===e),left=sch.filter(x=>!paidP.has(x)).length;const nx=sch.find(x=>!paidP.has(x));return{e,left,ps,nx}}).filter(x=>x.left>0);
    return`<div class="wfr"><span><b>${esc(a.name)}</b></span><span class="v">${owed>0.004?esc(money(owed,a.cur))+' owed':'nothing owed'}</span>${+a.limit?`<span class="s">Limit ${esc(money(+a.limit,a.cur))} · <b>left to spend ${esc(money(Math.min(+a.limit,+a.limit-owed),a.cur))}</b></span><span class="bk"><i style="left:0;width:${Math.max(0,Math.min(100,owed/a.limit*100)).toFixed(1)}%;background:#6a4ce2"></i></span>`:''}
      <span class="s">Due this month: <b>${esc(money(cp.dueNow,a.cur))}</b>${cp.paidThis?' (already paid '+esc(money(cp.paidThis,a.cur))+')':''} · bought this month ${esc(money(bought,a.cur))}</span></div>
      ${fk.length?`<table class="mini" style="margin-top:6px"><tr><th>Coming months</th><th class="num">To pay</th></tr>${fk.map(k=>{const[y,m]=k.split('-');return`<tr><td>${MONL[m-1]} ${y}</td><td class="num">${esc(money(cp.fut[k],a.cur))}</td></tr>`}).join('')}</table>`:''}
      ${plans.length?`<p class="small mute" style="margin:10px 0 4px">Split payments</p>${plans.map(x=>`<div class="small" style="padding:4px 0">${x.e.person?'<b>For '+esc(x.e.person)+'</b>':'<b>Mine</b>'} · ${esc(x.e.cat&&!/online shopping/i.test(x.e.cat)?x.e.cat:(x.e.note||x.e.cat||'Purchase'))}<br><b>${x.left} × ${esc(money(x.ps[0].amt,a.cur))} left to pay</b>${x.nx?' · next '+esc(fmtD(x.nx.due)):''}${extOf(x.e).map(v=>`<div class="mute">${esc(extText(x.e,v))} <button type="button" class="link small" style="padding:4px 6px;font-size:13px" data-extundo="${esc(x.e.id)}" data-i="${v.i}" data-due="${v.due}">Undo</button></div>`).join('')}${isInstAcct(a)?`<div style="margin-top:6px"><button type="button" class="btn" data-ext="${esc(x.e.id)}">Extend due date</button></div>`:''}</div>`).join('')}`:''}
      <div class="row" style="justify-content:flex-start;margin:10px 0 16px"><button class="btn" data-quick="out" data-from="${esc(a.id)}">+ Buy with ${esc(a.name)}</button>${cp.dueNow>0.004?`<button class="btn pk" data-quick="pay" data-to="${esc(a.id)}" data-amt="${cp.dueNow}">Pay ${esc(money(cp.dueNow,a.cur))} now</button>`:''}</div>`}).join('')
    :'<p class="empty">No credit cards. Add one in Settings → Accounts.</p>';
  const isFr=e=>e.kind==='out'&&e.person&&A(e.acct)&&A(e.acct).type==='credit';
  const L={};for(const e of E)if(e.kind==='lout'||e.kind==='lin'||isFr(e)){const n=(e.person||'Someone').trim(),k=n.toLowerCase(),c=aCur(e.acct);const p=L[k]||(L[k]={name:n,given:{AED:0,LKR:0},back:{AED:0,LKR:0},int:{AED:0,LKR:0},acct:isFr(e)?firstBank(c):e.acct,next:null});if(isFr(e)){p.given[c]+=e.owe||e.amount;const nx=parts(e).sort((a,b)=>a.due<b.due?-1:1).find(x=>x.due>today());if(nx&&(!p.next||nx.due<p.next.due))p.next={due:nx.due,amt:nx.amt,c}}else if(e.kind==='lout')p.given[c]+=e.amount;else{p.back[c]+=e.amount-(e.int||0);p.int[c]+=e.int||0}}
  const lp=Object.values(L).map(p=>({...p,out:{AED:p.given.AED-p.back.AED,LKR:p.given.LKR-p.back.LKR}})).sort((a,b)=>(b.out.AED*rate()+b.out.LKR)-(a.out.AED*rate()+a.out.LKR));
  $('#loans').innerHTML=lp.length?lp.map(p=>{const g=p.given.AED*rate()+p.given.LKR,o=p.out.AED*rate()+p.out.LKR,pct=g?Math.max(0,Math.min(100,(1-o/g)*100)):100;
    const owes=['AED','LKR'].filter(k=>p.out[k]>0.004).map(k=>money(p.out[k],k)).join(' + ');
    return`<button class="cat ln" data-quick="lin" data-person="${esc(p.name)}" data-from="${esc(p.acct)}" style="border:0;background:none;text-align:left;padding:0;width:100%"><div class="lb"><span><b>${esc(p.name)}</b></span><span>${owes?'<b>'+esc(owes)+'</b> still to get':'✅ all paid back'}</span></div><div class="tr"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="lb small mute"><span>Gave ${esc(both(p.given))} · ${p.back.AED+p.back.LKR>0?'got back '+esc(both(p.back)):'nothing back yet'}${p.int.AED+p.int.LKR>0?' · interest '+esc(both(p.int)):''}</span><span>${Math.round(pct)}% repaid</span></div>${p.next?`<div class="small" style="margin-top:2px">Next part for ${esc(p.name)}'s purchase: <b>${esc(fmtD(p.next.due))} · ${esc(money(p.next.amt,p.next.c))}</b></div>`:''}</button>`}).join(''):'<p class="empty">No loans yet.</p>';
  const D={};for(const e of E)if(e.kind==='bin'||e.kind==='bout'){const n=(e.person||'Someone').trim(),k=n.toLowerCase(),c=aCur(e.acct);const p=D[k]||(D[k]={name:n,got:{AED:0,LKR:0},paid:{AED:0,LKR:0},int:{AED:0,LKR:0},acct:e.acct});if(e.kind==='bin')p.got[c]+=e.amount;else{p.paid[c]+=e.amount-(e.int||0);p.int[c]+=e.int||0}if(e.kind==='bin')p.acct=e.acct}
  const dp=Object.values(D).map(p=>({...p,left:{AED:p.got.AED-p.paid.AED,LKR:p.got.LKR-p.paid.LKR}})),dv=p=>p.left.AED*rate()+p.left.LKR;dp.sort((a,b)=>dv(b)-dv(a));
  const tl={AED:0,LKR:0};dp.forEach(p=>['AED','LKR'].forEach(c=>{if(p.left[c]>0.004)tl[c]+=p.left[c]}));
  $('#debtNote').textContent=dp.length?(tl.AED+tl.LKR>0.004?'Still to pay back: '+both(tl)+'. Tap a person to record a payment.':'You have paid back everyone. 🎉'):'When someone lends you money, add it here with "+ I borrowed".';
  $('#debts').innerHTML=dp.map(p=>{const g=p.got.AED*rate()+p.got.LKR,pct=g?Math.max(0,Math.min(100,(1-dv(p)/g)*100)):100;
    const left=['AED','LKR'].filter(k=>p.left[k]>0.004).map(k=>money(p.left[k],k)).join(' + ');
    return`<button class="cat ln" data-quick="bout" data-person="${esc(p.name)}" data-from="${esc(p.acct)}" data-amt="${p.left.AED>0.004&&!(p.left.LKR>0.004)?p.left.AED:p.left.LKR>0.004&&!(p.left.AED>0.004)?p.left.LKR:''}" style="border:0;background:none;text-align:left;padding:0;width:100%"><div class="lb"><span><b>${esc(p.name)}</b></span><span>${left?'<b>'+esc(left)+'</b> left to pay':'✅ paid off'}</span></div><div class="tr"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="lb small mute"><span>Borrowed ${esc(both(p.got))} · ${p.paid.AED+p.paid.LKR>0?'paid '+esc(both(p.paid)):'nothing paid yet'}${p.int.AED+p.int.LKR>0?' · interest '+esc(both(p.int)):''}</span><span>${Math.round(pct)}% paid</span></div></button>`}).join('');
  const isInt=e=>e.kind==='in'&&/interest|poli/i.test(e.cat||''),IM={},IA={};
  for(const e of E){if(!isInt(e))continue;const m=e.date.slice(0,7),c=aCur(e.acct);(IM[m]||(IM[m]={AED:0,LKR:0}))[c]+=e.amount;if(e.date.startsWith(t.slice(0,4))){const n=aName(e.acct);IA[n]=IA[n]||{AED:0,LKR:0};IA[n][c]+=e.amount}}
  const im=Object.keys(IM).sort().reverse(),cm=IM[t.slice(0,7)],yr=t.slice(0,4),yt={AED:0,LKR:0};im.filter(m=>m.startsWith(yr)).forEach(m=>{yt.AED+=IM[m].AED;yt.LKR+=IM[m].LKR});
  $('#intSum').innerHTML=im.length?`This month: <b>${cm?esc(both(cm)):'nothing yet'}</b>. This year: <b>${esc(both(yt))}</b>${Object.keys(IA).length>1?' ('+Object.entries(IA).map(([n,v])=>esc(n)+' '+esc(both(v))).join(', ')+')':''}.`:'When the bank adds interest, add an Income with the category "Bank interest" into that account.';
  $('#intTbl').innerHTML=im.length?'<tr><th>Month</th><th class="num">Interest got</th></tr>'+im.slice(0,12).map(m=>{const[y,mo]=m.split('-');return`<tr><td>${MONL[mo-1]} ${y}</td><td class="num">${esc(both(IM[m]))}</td></tr>`}).join(''):'';
  const fam=E.filter(e=>e.kind==='out'&&/amma|mother|family|thaththa|father/i.test(e.cat+' '+e.note)).sort((a,b)=>a.date<b.date?1:-1);
  const fy=fam.filter(e=>e.date.startsWith(String(now.getFullYear())));
  $('#famNote').textContent=fam.length?'This year: '+both(fy.reduce((o,e)=>(o[aCur(e.acct)]+=e.amount,o),{AED:0,LKR:0}))+'. Use the category "Amma / family".':'Add an Expense with the category "Amma / family" from your LKR bank.';
  $('#fam').innerHTML=fam.length?'<tr><th>Date</th><th>From</th><th class="num">Amount</th></tr>'+fam.slice(0,8).map(e=>`<tr><td>${fmtD(e.date)}</td><td>${esc(aName(e.acct))}</td><td class="num">${esc(money(e.amount,aCur(e.acct)))}</td></tr>`).join(''):'';
  const xs=E.filter(e=>e.kind==='xfer').sort((a,b)=>a.date<b.date?1:-1);const lx=lastXfer();
  $('#xferNote').textContent=xs.length?(lx?'Last rate 1 AED = '+lx.r.toFixed(2)+' LKR.':''):'Add a transfer each time you send money home.';
  $('#xfers').innerHTML=xs.length?'<tr><th>Date</th><th class="num">Sent</th><th class="num">Arrived</th></tr>'+xs.slice(0,8).map(e=>`<tr><td>${fmtD(e.date)}</td><td class="num">${esc(money(e.amount,aCur(e.acct)))}</td><td class="num">${esc(money(recvOf(e),aCur(e.to)))}</td></tr>`).join(''):'';
}
/* ---------- credit card schedule (Tabby pay-in-4 etc.) ---------- */
function addMonths(d,k){const[y,m,dd]=d.split('-').map(Number);const last=new Date(y,m-1+k+1,0).getDate();return iso(new Date(y,m-1+k,Math.min(dd,last)))}
const firstOfNext=d=>{const[y,m]=d.split('-').map(Number);return iso(new Date(y,m,1))};
/* due date extensions of one part: plan.ext = [{i: part, was, due, fee, by}], by: me (my cost) | lent (friend pays me back) | friend (their money) */
const extOf=(e,i)=>((e.plan&&e.plan.ext)||[]).filter(x=>!i||x.i===i).sort((a,b)=>a.due<b.due?-1:1);
const extFeeId=(e,x)=>e.id+'-ext'+x.i+'-'+x.due;
const extText=(e,x)=>'Date extended: '+fmtD(x.was)+' → '+fmtD(x.due)+' · '+(x.fee?'fee '+money(x.fee,aCur(e.acct))+' ('+(x.by==='friend'?'paid with '+(e.person||'friend')+"'s money":x.by==='lent'?'you paid, '+(e.person||'friend')+' owes it':'you paid')+')':'no fee');
function parts(e){const p=e.plan||{n:1,now:false},n=Math.max(1,p.n||1),base=Math.round(e.amount/n*100)/100;const out=[];
  for(let i=0;i<n;i++){const amt=i===n-1?Math.round((e.amount-base*(n-1))*100)/100:base;
    const due=p.first?addMonths(p.first,i):n===1&&!p.now?monthEnd(e.date.slice(0,7)):p.now?addMonths(e.date,i):addMonths(e.date,i+1);const x=extOf(e,i+1).pop();out.push({due:x?x.due:due,amt,i:i+1,n,e})}return out}
function schedule(id){return E.filter(e=>e.kind==='out'&&e.acct===id).flatMap(parts).sort((a,b)=>a.due<b.due?-1:1)}
const monthEnd=ym=>{const[y,m]=ym.split('-').map(Number);return iso(new Date(y,m,0))};
function cardPlan(id){const sch=schedule(id),ym=today().slice(0,7),end=monthEnd(ym),a=A(id);
  const dueTo=sch.filter(x=>x.due<=end).reduce((s,x)=>s+x.amt,0)+(+a.start<0?-a.start:0)+E.filter(e=>e.kind==='open'&&e.acct===id&&e.date<=end).reduce((s,e)=>s+e.amount,0),paidTo=E.filter(e=>e.kind==='pay'&&e.to===id&&e.date<=end).reduce((s,e)=>s+recvOf(e),0);
  const paidThis=E.filter(e=>e.kind==='pay'&&e.to===id&&e.date.startsWith(ym)).reduce((s,e)=>s+recvOf(e),0);
  let extra=Math.max(0,paidTo-dueTo);const fut={};for(const x of sch){if(x.due<=end)continue;const k=x.due.slice(0,7);let v=x.amt;const u=Math.min(extra,v);extra-=u;v-=u;fut[k]=(fut[k]||0)+v}
  return{dueNow:Math.max(0,Math.round((dueTo-paidTo)*100)/100),paidThis,fut,sch}}
/* unpaid installment parts on all cards (payments pay parts in due-date order) */
function unpaidParts(){const out=[];credits().forEach(a=>{let pool=E.filter(e=>e.kind==='pay'&&e.to===a.id).reduce((s,e)=>s+recvOf(e),0);
  if(!isInstAcct(a))return;schedule(a.id).forEach(x=>{if(pool>=x.amt-0.01)pool-=x.amt;else{pool=0;out.push({...x,a})}})});return out}
function renderMonthsDue(){const el=$('#mdue');if(!el)return;const U=unpaidParts(),M={};
  U.forEach(x=>{const m=x.due.slice(0,7),who=x.e.person||'Me (Thushan)',o=M[m]||(M[m]={});o[who]=(o[who]||0)+x.amt});
  const ms=Object.keys(M).sort().slice(0,6);el.closest('.card').hidden=!ms.length;if(!ms.length)return;
  el.innerHTML=ms.map(m=>{const[y,mo]=m.split('-'),o=M[m],tot=Object.values(o).reduce((s,v)=>s+v,0);
    const rows=Object.entries(o).sort((a,b)=>a[0].startsWith('Me')?-1:b[0].startsWith('Me')?1:b[1]-a[1]);
    return`<div style="margin:0 0 14px"><div class="row" style="justify-content:space-between"><b>${MONL[mo-1]} ${y}</b><b>${esc(money(tot,'AED'))}</b></div>${rows.map(([w,v])=>`<div class="row small" style="justify-content:space-between;padding:3px 0 0 10px"><span>${esc(w)}${w.startsWith('Me')?'':' <span class="mute">(gives you)</span>'}</span><span>${esc(money(v,'AED'))}</span></div>`).join('')}</div>`}).join('')}
/* ---------- groceries: what was bought, from the items of each bill ----------
   e.items is the sheet's 'Bill items' text: "Chicken fresh 40.15; Coconut 4.95 x2; Garlic 190 g 4.95".
   It only explains an entry that is already counted: it never changes spending or balances. */
const GROC=[ // first match wins, so "chicken masala" is a spice and "eggplant" is a vegetable
  ['Spices and salt',/masala|curry powder|chill?i (powder|whole|flakes)|dried chill?i|\bsalt\b|turmeric|pepper powder|cinnamon|cumin/i],
  ['Chicken',/chicken/i],
  ['Meat and fish',/\b(beef|mutton|lamb|fish|tuna|prawns?|shrimps?|sardines?|salmon)\b/i],
  ['Coconut',/coconut/i,'coconut'],
  ['Eggs',/\beggs?\b/i,'pack'],
  ['Yogurt, cheese, milk powder',/yogh?urt|cheese|happy cow|butter|curd|laban|milk powder/i],
  ['Fresh milk',/milk/i,'pack'],
  ['Rice',/\brice\b/i,'pack'],
  ['Nuts',/cashew|almond|peanut|pistachio|walnut|\bnuts?\b/i],
  ['Fruit',/apple|banana|orange|mango|grape|papaya|melon|lemon|lime|pineapple|avocado|guava|\bpears?\b|kiwi|berr(y|ies)/i],
  ['Vegetables',/onion|potato|tomato|cucumber|beans?\b|eggplant|brinjal|chill?i|karela|gourd|dambala|okra|garlic|ginger|carrot|cabbage|leaves|leeks?|beetroot|pumpkin|spinach|lettuce|capsicum|cauliflower|broccoli|radish|vegetable/i],
  ['Other items',/./]];
function billItems(e){return String(e.items||'').split(/[;\n]/).map(t=>{const m=t.trim().match(/^(.+?)\s+(\d+(?:\.\d+)?)(?:\s*[x×]\s*(\d+))?$/i);if(!m)return null;
  const qty=+m[3]||1,w=m[1].match(/(\d+(?:\.\d+)?)\s*(kg|g)\b/i),l=m[1].match(/(\d+(?:\.\d+)?)\s*(ml|l|ltr|liters?|litres?)\b/i),pc=m[1].match(/(\d+)\s*pcs\b/i),name=m[1].trim();
  return{name,qty,sum:+m[2]*qty,kg:w?w[1]*(w[2].toLowerCase()==='g'?.001:1)*qty:0,pcs:pc?pc[1]*qty:0,ltr:l?l[1]*(l[2].toLowerCase()==='ml'?.001:1)*qty:0,g:GROC.find(x=>x[1].test(name))}}).filter(Boolean)}
const kgTxt=k=>k<1?Math.round(k*1000)+' g':+k.toFixed(2)+' kg';
const times=n=>n===1?'once':n+' times';
/* totals per group; times = number of bills it was on. kg, litres or pieces only when every line of it has one written */
function grocSum(r){const G={};let bills=0,total=0;for(const e of E){if(e.kind!=='out'||!e.items||!within(e,r))continue;const its=billItems(e);if(!its.length)continue;bills++;
  for(const i of its){const v=toV(i.sum,aCur(e.acct));total+=v;const g=G[i.g[0]]||(G[i.g[0]]={name:i.g[0],unit:i.g[2],items:{},...grocNew()}),k=i.name.toLowerCase(),t=g.items[k]||(g.items[k]={name:i.name,...grocNew()});
    for(const o of[g,t]){o.v+=v;o.qty+=i.qty;o.on.add(e.id);if(i.kg)o.kg+=i.kg;else o.noKg=true;if(i.pcs)o.pcs+=i.pcs;else o.noPcs=true;if(i.ltr)o.ltr+=i.ltr;else o.noLtr=true}}}
  return{G,bills,total}}
const grocNew=()=>({v:0,qty:0,kg:0,noKg:false,pcs:0,noPcs:false,ltr:0,noLtr:false,on:new Set()});
const grocOpen=new Set();
function renderGroc(){const el=$('#groc'),card=el.closest('.card');card.hidden=!E.some(e=>e.items);if(card.hidden)return;
  const r=range(),{G,bills,total}=grocSum(r),c=vcur(),mon=ui.period==='month';
  $('#grocTitle').textContent='Groceries · '+pName();
  if(!bills){$('#grocNote').textContent='';el.innerHTML='<p class="empty">No bill items for this period.</p>';return}
  const pm=new Date(ui.y,ui.m-1,1),P=mon?grocSum([iso(pm),iso(new Date(ui.y,ui.m,0))]):null;
  const nM=new Set(E.filter(e=>e.kind==='out'&&e.items&&within(e,r)).map(e=>e.date.slice(0,7))).size;
  $('#grocNote').textContent=money(total,c)+' on '+bills+(bills===1?' bill':' bills')+'. Tap a line to see the items.'+(Object.values(G).some(g=>g.noKg&&/Chicken|Vegetables|Fruit/.test(g.name))?' The bills do not print kg, so this shows money and how many times you bought it.':'');
  const L=Object.values(G).sort((a,b)=>(a.name==='Other items')-(b.name==='Other items')||b.v-a.v),max=Math.max(...L.map(g=>g.v));
  const amt=(o,unit)=>o.kg&&!o.noKg?kgTxt(o.kg)+' · '+times(o.on.size):o.pcs&&!o.noPcs?o.pcs+(o.name==='Eggs'?' eggs':' pieces')+' · '+times(o.on.size):o.ltr&&!o.noLtr?+o.ltr.toFixed(2)+' litres · '+times(o.on.size):unit?o.qty+' '+unit+(o.qty===1?'':'s')+' · '+times(o.on.size):times(o.on.size);
  el.innerHTML=L.map(g=>{const cmp=mon?(P.bills?MON[pm.getMonth()]+': '+money(P.G[g.name]?P.G[g.name].v:0,c):''):nM>1?'about '+money(g.v/nM,c)+' a month':'';
    return`<details class="cat groc" data-g="${esc(g.name)}"${grocOpen.has(g.name)?' open':''}><summary><div class="lb"><span><b>${esc(g.name)}</b></span><span class="gv">${esc(money(g.v,c))}</span></div><div class="lb small"><span class="mute">${esc(amt(g,g.unit))}</span><span>${esc(cmp)}</span></div><div class="tr"><i style="width:${(g.v/max*100).toFixed(1)}%"></i></div></summary>
      <table class="mini">${Object.values(g.items).sort((a,b)=>b.v-a.v).map(t=>`<tr><td>${esc(t.name)}${t.qty>t.on.size?' × '+t.qty:''}<div class="small mute">${esc(times(t.on.size))}</div></td><td class="num">${esc(money(t.v,c))}</td></tr>`).join('')}</table></details>`}).join('')}
$('#groc').addEventListener('toggle',ev=>{const d=ev.target;if(d.isConnected&&d.dataset.g)grocOpen[d.open?'add':'delete'](d.dataset.g)},true);

/* ---------- extend one part's due date (Tabby 'Extend': new date + a fee) ---------- */
const addDays=(d,k)=>{const t=new Date(d+'T00:00');t.setDate(t.getDate()+k);return iso(t)};
let extE=null;
const extPart=()=>parts(extE).find(p=>p.i===+$('#xPart').value);
function openExt(id){const e=E.find(x=>x.id===id),left=unpaidParts().filter(p=>p.e===e);if(!e||!left.length)return;extE=e;const c=aCur(e.acct),who=e.person;
  $('#xFor').textContent=(who?'For '+who+' · ':'')+(e.note||e.cat||'Purchase');
  $('#xPart').innerHTML=left.map(p=>`<option value="${p.i}">${esc(fmtD(p.due))} · ${esc(money(p.amt,c))}</option>`).join('');
  $('#xFee').value='';$('#xCur').textContent=c;$('#xPaid').value=today();
  $('#xBy').innerHTML=who?`<option value="friend">${esc(who)}'s money</option><option value="lent">I paid, ${esc(who)} owes me</option><option value="me">I paid, it is my cost</option>`:'<option value="me">I paid</option>';
  $('#xFrom').innerHTML=opts(banks(c),firstBank(c));setExtDays(14);$('#extDlg').showModal()}
function setExtDays(k){$('#xDue').value=addDays(extPart().due,k);syncExt()}
function syncExt(){const p=extPart(),fee=+$('#xFee').value||0,by=$('#xBy').value,who=extE.person,d=$('#xDue').value;$('#xDue').min=addDays(p.due,1);
  document.querySelectorAll('#xDays [data-d]').forEach(b=>b.classList.toggle('pk',addDays(p.due,+b.dataset.d)===d));
  $('#wXBy').hidden=!fee||!who;$('#wXPay').hidden=!fee||by==='friend';
  $('#xNote').textContent='Only this part moves. The other parts keep their dates.'+(!fee?'':by==='friend'?' The fee is kept as a note only. Your balances do not change.':by==='lent'?' The fee leaves your account and is added to what '+who+' owes you.':' The fee leaves your account and counts as your spending.')}
$('#xDays').onclick=ev=>{const b=ev.target.closest('[data-d]');if(b)setExtDays(+b.dataset.d)};
$('#xPart').addEventListener('input',()=>setExtDays(14));['#xDue','#xFee','#xBy'].forEach(q=>$(q).addEventListener('input',syncExt));
$('#xCancel').onclick=()=>$('#extDlg').close();
$('#extForm').onsubmit=ev=>{ev.preventDefault();
  const e=E.find(x=>x.id===extE.id),p=extPart(),due=$('#xDue').value,fee=Math.round((+$('#xFee').value||0)*100)/100; // look it up again: a sync may have replaced the list
  if(!e){$('#extDlg').close();toast('This purchase was deleted');return}
  if(!due||due<=p.due){toast('Pick a date after '+fmtD(p.due));return}
  const x={i:p.i,was:p.due,due,fee,by:fee&&e.person?$('#xBy').value:'me'};e.plan={...(e.plan||{n:1,now:false}),ext:[...extOf(e),x]};
  let f=null;if(fee&&x.by!=='friend'){f={id:extFeeId(e,x),date:$('#xPaid').value||today(),kind:x.by==='lent'?'lout':'out',amount:fee,acct:$('#xFrom').value,to:'',recv:0,cat:x.by==='lent'?'':'Extension fee',person:x.by==='lent'?e.person:'',note:'Due date extension: '+(e.note||e.cat||'purchase'),ts:Date.now(),...(e.sample?{sample:true}:{})};E.push(f)}
  saveE();if(!e.sample){queue('update',e);if(f)queue('add',f)}$('#extDlg').close();render();toast('Saved ✓ New date '+fmtD(due)+(f?' · '+aName(f.acct)+' now '+nowBal(f.acct):''),()=>undoExt(e.id,x.i,x.due))};
function undoExt(id,i,due){const e=E.find(x=>x.id===id),x=e&&extOf(e,i).find(v=>v.due===due);if(!x)return;const f=E.find(v=>v.id===extFeeId(e,x));
  e.plan={...e.plan,ext:extOf(e).filter(v=>v!==x)};if(!e.plan.ext.length)delete e.plan.ext;if(f)E=E.filter(v=>v!==f);
  saveE();if(!e.sample){queue('update',e);if(f)queue('delete',f)}render()}
let undoArm='';document.addEventListener('click',ev=>{const o=ev.target.closest('[data-ext]');if(o){openExt(o.dataset.ext);return}
  const u=ev.target.closest('[data-extundo]');if(!u)return;const k=u.dataset.extundo+u.dataset.i+u.dataset.due;if(undoArm!==k){undoArm=k;u.textContent='Tap again to undo';setTimeout(()=>{if(undoArm===k){undoArm='';u.textContent='Undo'}},4000);return}
  undoArm='';undoExt(u.dataset.extundo,+u.dataset.i,u.dataset.due);toast('Extension removed')});
function lastXfer(){const x=E.filter(e=>e.kind==='xfer'&&aCur(e.acct)==='AED'&&aCur(e.to)==='LKR'&&e.recv>0).sort((a,b)=>a.date<b.date?1:-1)[0];return x?{r:x.recv/x.amount,d:x.date}:null}

/* ---------- add / edit ---------- */
$('#types').innerHTML=Object.keys(KL).map(k=>`<button type="button" data-k="${k}">${KL[k]}<small>${KS[k]}</small></button>`).join('');
$('#types').onclick=e=>{const b=e.target.closest('[data-k]');if(b){ui.kind=b.dataset.k;fillForm(true)}};
const opts=(list,sel)=>list.map(a=>`<option value="${esc(a.id)}"${a.id===sel?' selected':''}>${esc(a.name)} (${a.cur}${a.type==='credit'?', card':''})</option>`).join('');
function fillForm(defaults){const k=ui.kind;document.querySelectorAll('#types button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===k));
  const two=k==='pay'||k==='xfer',fromList=k==='in'||k==='lin'||k==='bin'?banks():k==='out'||k==='open'?S.accts:banks(),toList=k==='pay'?credits():banks();
  const lastFrom=ui.last[k],defFrom=k==='out'?(lastFrom&&A(lastFrom)?lastFrom:firstBank('AED')):k==='xfer'?firstBank('AED'):k==='pay'?firstBank('AED'):(lastFrom&&A(lastFrom)&&A(lastFrom).type==='bank'?lastFrom:firstBank('AED'));
  const defTo=k==='pay'?(credits()[0]||{}).id:k==='xfer'?firstBank('LKR'):'';
  const fv=defaults?defFrom:$('#fFrom').value,tv=defaults?defTo:$('#fTo').value;
  $('#fFrom').innerHTML=opts(fromList,fv);$('#fTo').innerHTML=opts(toList,tv);
  $('#wTo').hidden=!two;$('#fAmt').min=k==='open'?'':'0';$('#amtLbl').textContent=k==='open'?'Amount already in the account':'Amount';$('#fromLbl').textContent=k==='open'?'Account':k==='in'||k==='lin'||k==='bin'?'Into account':k==='out'?'Paid with':k==='bout'?'Paid from':'From';$('#toLbl').textContent=k==='pay'?'Card to pay':'To account';
  const hasCat=k==='in'||k==='out',loan=k==='lout'||k==='lin'||k==='bin'||k==='bout';$('#wCat').hidden=!hasCat;$('#wPer').hidden=!loan;$('#fFirst').innerHTML=opts(banks(),firstBank('AED'));
  const base=(k==='in'?S.catsIn:S.catsOut).filter(x=>x!=='Other'),own=[...new Set(E.filter(e=>e.kind===(k==='in'?'in':'out')&&e.cat&&!base.includes(e.cat)&&e.cat!=='Other').map(e=>e.cat))].sort(),list=[...base,...own,'Other'],sel=$('#fCat'),v=sel.value;
  sel.innerHTML=list.map(x=>`<option>${esc(x)}</option>`).join('');if(list.includes(v))sel.value=v;$('#fCatO').value='';syncCat();
  $('#people').innerHTML=[...new Set(E.filter(e=>e.person).map(e=>e.person))].map(p=>`<option value="${esc(p)}">`).join('');perChips();
  $('#fGo').textContent=ui.edit?'Save changes':'Save '+KL[k].toLowerCase();syncForm()}
/* 'Other' category: type your own name */
function syncCat(){const k=ui.kind;$('#wCatO').hidden=!((k==='in'||k==='out')&&$('#fCat').value==='Other')}
$('#fCat').addEventListener('input',()=>{syncCat();if(!$('#wCatO').hidden)$('#fCatO').focus()});
/* names already used, as tap-to-pick buttons */
function perChips(){const k=ui.kind,src=k==='lin'?['lout']:k==='bout'?['bin']:k==='lout'?['lout','lin']:k==='bin'?['bin','bout']:[];
  if(!src.length){$('#perChips').innerHTML='';return}const q=$('#fPer').value.trim().toLowerCase(),seen={};
  E.filter(e=>src.includes(e.kind)&&e.person).sort((a,b)=>a.date<b.date?1:-1).forEach(e=>{const n=e.person.trim();if(!seen[n.toLowerCase()])seen[n.toLowerCase()]=n});
  const names=Object.values(seen).filter(n=>!q||(n.toLowerCase().includes(q)&&n.toLowerCase()!==q)).slice(0,8);
  $('#perChips').innerHTML=names.map(n=>`<button type="button" class="btn" data-pn="${esc(n)}">${esc(n)}</button>`).join('')}
$('#fPer').addEventListener('input',perChips);
$('#perChips').onclick=ev=>{const b=ev.target.closest('[data-pn]');if(b){$('#fPer').value=b.dataset.pn;perChips();$('#fAmt').value||$('#fAmt').focus()}};
/* transfers between AED and LKR: enter today's rate OR the LKR that arrived; the other is worked out */
const defRate=()=>{const lx=lastXfer();return lx?Math.round(lx.r*100)/100:rate()};
let rateSrc='rate';
function planVal(){const v=$('#fPlan').value;if(!ui.split)return{n:1,now:false};return{n:Math.max(2,Math.min(36,Math.round(+$('#fParts').value)||4)),now:v==='now'}}
$('#splitTgl').onclick=()=>{ui.split=!ui.split;syncPlan()};
$('#partBtns').onclick=ev=>{const b=ev.target.closest('[data-n]');if(b){$('#fParts').value=b.dataset.n;syncPlan()}};
function syncPlan(){const k=ui.kind,a=A($('#fFrom').value),bank=!!a&&a.type!=='credit',on=k==='out'&&a&&(!bank||!ui.edit);$('#wPlan').hidden=!on;if(!on)return;if(bank&&ui.edit)ui.split=false;$('#wSplit').hidden=!ui.split;$('#wShop').hidden=!bank;$('#splitTgl').textContent=!bank&&!isInstAcct(a)?(ui.split?'✕ Not a split, add to the '+a.name+' card bill':'Split / installment purchase (pay in parts)'):bank?(ui.split?'✕ No installments, pay the full amount now':'Pay in installments? (Noon, Amazon…)'):(ui.split?'✕ Don\'t split, add to the card bill':'Split into parts?');document.querySelectorAll('#partBtns [data-n]').forEach(b=>b.classList.toggle('pk',+b.dataset.n===+$('#fParts').value));
  const {n,now}=planVal(),amt=+$('#fAmt').value||0;$('#wFirst').hidden=bank||!now||!!(ui.edit&&ui.edit.plan&&ui.edit.plan.now);
  const fake={amount:amt,date:$('#fDate').value||today(),plan:{n,now}},ps=amt?parts(fake):[];
  {const owe=-balance(a.id,'9999-12-31')+(ui.edit&&ui.edit.acct===a.id?-ui.edit.amount:0)+amt,lim=+a.limit||0;
    $('#cardNote').innerHTML=bank?'':ui.split?'<b>Kept separate from the '+esc(a.name)+' card bill and limit.</b> You pay the 1st part now from your bank, and each other part when it is due (Cards & loans → '+esc(a.name)+' installments → Pay now).':'No money leaves your pocket now. It is added to the '+esc(a.name)+' bill, paid at month end from your salary.<br><b>'+esc(a.name)+' owed after this: '+esc(money(owe,a.cur))+'</b>'+(lim?' · limit left '+esc(money(lim-owe,a.cur)):'')}
  $('#planNote').textContent=!amt||!ui.split?'':(bank&&now?'Today from '+a.name+': '+money(ps[0].amt,a.cur)+'. Then ':'')+ps.slice(bank&&now?1:0).map(x=>fmtD(x.due).replace(/ \d{4}$/,'')+': '+money(x.amt,a.cur)).join(' · ')+(bank?' ('+(ps.length-(now?1:0))+' monthly payments left)':'')}
['#fPlan','#fParts','#fAmt','#fDate'].forEach(x=>$(x).addEventListener('input',syncPlan));
function syncForm(ev){syncPlan();const k=ui.kind,fc=aCur($('#fFrom').value),tc=aCur($('#fTo').value);$('#curTag').textContent=fc;
  const diff=(k==='pay'||k==='xfer')&&$('#fTo').value&&fc!==tc;$('#wRecv').hidden=!diff;$('#recvNote').hidden=!diff;if(!diff)return;
  const id=ev&&ev.target&&ev.target.id;if(id==='fRate')rateSrc='rate';if(id==='fRecv')rateSrc='recv';
  if(!$('#fRate').value&&rateSrc==='rate')$('#fRate').value=defRate();
  $('#recvLbl').textContent='Amount received ('+tc+')';
  const a=+$('#fAmt').value||0,r=+$('#fRate').value||0,rv=+$('#fRecv').value||0;
  if(rateSrc==='rate'&&a&&r){const v=fc==='AED'?a*r:a/r;$('#fRecv').value=Math.round(v*100)/100}
  else if(rateSrc==='recv'&&a&&rv){$('#fRate').value=Math.round((fc==='AED'?rv/a:a/rv)*100)/100}
  const lx=lastXfer();$('#recvNote').textContent='Type today\'s rate, or the rupees that arrived. The other one fills in. '+(lx?'Last time: 1 AED = '+lx.r.toFixed(2)+' LKR ('+fmtD(lx.d)+').':'')}
$('#fFrom').addEventListener('input',()=>{if(ui.kind!=='xfer')return;const f=$('#fFrom').value;if($('#fTo').value===f||aCur($('#fTo').value)===aCur(f)){const o=banks().find(a=>a.cur!==aCur(f))||banks().find(a=>a.id!==f);if(o)$('#fTo').value=o.id}});
['#fFrom','#fTo','#fAmt','#fRecv','#fRate'].forEach(s=>$(s).addEventListener('input',syncForm));
function resetForm(){ui.edit=null;ui.split=false;rateSrc='rate';$('#form').reset();$('#fDate').value=today();$('#fTitle').textContent='Add an entry';$('#cancelEdit').hidden=true;$('#fDel').hidden=true;fillForm(true)}
function startEdit(id){const e=E.find(x=>x.id===id);if(!e)return;ui.edit=e;ui.kind=e.kind;go('add');fillForm(false);
  $('#fFrom').value=e.acct;if(e.to)$('#fTo').value=e.to;$('#fAmt').value=e.amount;$('#fCat').value=e.cat||'';$('#fPer').value=e.person||'';syncCat();perChips();$('#fRecv').value=e.recv||'';rateSrc='recv';$('#fRate').value=e.recv&&aCur(e.acct)!==aCur(e.to)?Math.round((aCur(e.acct)==='AED'?e.recv/e.amount:e.amount/e.recv)*100)/100:'';
  $('#fDate').value=e.date;$('#fNote').value=e.note||'';$('#fFor').value=e.kind==='out'?e.person||'':'';ui.split=!!(e.plan&&(e.plan.n>1||e.plan.now));$('#fPlan').value=e.plan&&e.plan.now?'now':'later';$('#fParts').value=e.plan&&e.plan.n>1?e.plan.n:4;syncForm();$('#fTitle').textContent='Edit entry';$('#cancelEdit').hidden=false;$('#fDel').hidden=false;$('#fGo').textContent='Save changes'}
$('#cancelEdit').onclick=()=>{resetForm();go('list')};
$('#form').onsubmit=ev=>{ev.preventDefault();const amt=+$('#fAmt').value;if(ui.kind==='open'?!amt:!(amt>0)){$('#fAmt').focus();return}
  const k=ui.kind,two=k==='pay'||k==='xfer';if(['lout','lin','bin','bout'].includes(k)&&!$('#fPer').value.trim()){$('#fPer').focus();toast('Add the person\'s name');return}
  if(two&&(!$('#fTo').value||$('#fTo').value===$('#fFrom').value)){toast(k==='pay'?'Add a credit card in Settings first':'Pick two different accounts');return}
  const e={id:ui.edit?ui.edit.id:uid(),date:$('#fDate').value||today(),kind:k,amount:Math.round(amt*100)/100,acct:$('#fFrom').value,to:two?$('#fTo').value:'',
    recv:two&&!$('#wRecv').hidden?(Math.abs(+$('#fRecv').value||0)||Math.round(amt*(aCur($('#fFrom').value)==='AED'?(+$('#fRate').value||defRate()):1/(+$('#fRate').value||defRate()))*100)/100):0,cat:k==='in'||k==='out'?($('#fCat').value==='Other'&&$('#fCatO').value.trim()?$('#fCatO').value.trim():$('#fCat').value):'',person:['lout','lin','bin','bout'].includes(k)?$('#fPer').value.trim():(k==='out'&&ui.edit&&ui.edit.person?ui.edit.person:''),note:$('#fNote').value.trim(),ts:ui.edit?ui.edit.ts||Date.now():Date.now()};if(ui.edit&&ui.edit.int)e.int=ui.edit.int;if(ui.edit&&ui.edit.items&&k==='out')e.items=ui.edit.items;
  {const fr=$('#fFor').value.trim();if(k==='out'&&ui.split&&fr){e.person=fr;if(e.cat!=='Others online shopping'){if(e.cat&&e.cat!=='Other'&&!/online shopping/i.test(e.cat))e.note=e.cat+(e.note?' · '+e.note:'');e.cat='Others online shopping'}if(!(ui.edit&&ui.edit.owe))e.owe=e.amount}else if(ui.edit&&ui.edit.owe&&e.person){e.owe=ui.edit.owe}}
  if(k==='out'&&A(e.acct).type==='credit'&&!isInstAcct(A(e.acct))&&ui.split&&!ui.edit){const card=A(e.acct);e.acct=instAcctFor(card.name,card.cur).id;if(!e.note)e.note=card.name+' split purchase'}
  let instBank=null;if(k==='out'&&A(e.acct).type!=='credit'&&ui.split&&!ui.edit){instBank=e.acct;const shop=$('#fShop').value.trim()||'Shop',nm=shop+' installments';
    let c=S.accts.find(x=>x.type==='credit'&&x.name.toLowerCase()===nm.toLowerCase());if(!c){c={id:'a'+uid(),name:nm,cur:A(instBank).cur,type:'credit',start:0};S.accts.push(c);saveS()}
    e.acct=c.id;if(!e.note)e.note=shop+' purchase'}
  if(k==='out'&&A(e.acct).type==='credit'){e.plan=planVal();if(ui.edit&&ui.edit.plan&&ui.edit.plan.first&&e.plan.n===ui.edit.plan.n){e.plan.first=ui.edit.plan.first;e.plan.now=false}const xs=extOf(ui.edit||{}).filter(x=>x.i<=e.plan.n);if(xs.length)e.plan.ext=xs;if(e.plan.n===1&&!e.plan.now&&!e.plan.first&&!xs.length)delete e.plan}
  const was=ui.edit;if(was)E=E.map(x=>x.id===e.id?e:x);else E.push(e);
  let firstPay=null;if(!was&&e.plan&&e.plan.now){const p1=parts(e)[0];firstPay={id:uid(),date:e.date,kind:'pay',amount:p1.amt,acct:instBank||$('#fFirst').value||firstBank('AED'),to:e.acct,recv:0,cat:'',person:'',note:'1st part: '+(e.note||e.cat||'purchase'),link:e.id,ts:Date.now()+1};E.push(firstPay)}
  saveE();if(firstPay)queue('add',firstPay);if(e.recv>0&&aCur(e.acct)!==aCur(e.to)){const r=aCur(e.acct)==='AED'?e.recv/e.amount:e.amount/e.recv;S.rate=Math.round(r*100)/100;saveS()}ui.last[k]=instBank||e.acct;LSset('mb-last',ui.last);if(!e.sample)queue(was?'update':'add',e);
  resetForm();nowStrip();{const ids=[...new Set([e.acct,e.to,firstPay&&firstPay.acct].filter(Boolean))];toast((was?'Saved. ':'Saved ✓ ')+ids.map(id=>aName(id)+' now '+nowBal(id)).join(' · '))}if(was)go('list');else $('#fAmt').focus()};
$('#fDel').onclick=()=>{const e=ui.edit;if(!e)return;const fees=extOf(e).map(x=>extFeeId(e,x)),linked=E.filter(x=>x.link===e.id||fees.includes(x.id));E=E.filter(x=>x.id!==e.id&&!linked.includes(x));saveE();if(!e.sample){queue('delete',e);linked.forEach(x=>queue('delete',x))}resetForm();go('list');
  toast(linked.length?'Entry and its linked payments deleted':'Entry deleted',()=>{E.push(e,...linked);saveE();if(!e.sample){queue('add',e);linked.forEach(x=>queue('add',x))}render()})};

/* ---------- home controls ---------- */
$('#periodSeg').onclick=e=>{const p=e.target.dataset.p;if(p){ui.period=p;render()}};
$('#viewSel').onchange=e=>{ui.cv=e.target.value;LSset('mb-view',ui.cv);render()};
const step=d=>{if(ui.period==='month'){const t=new Date(ui.y,ui.m+d,1);ui.y=t.getFullYear();ui.m=t.getMonth()}else ui.y+=d;render()};
$('#prev').onclick=()=>step(-1);$('#next').onclick=()=>step(1);
/* Entries: its own period picker (Month / Year / Day / All) */
$('#lSeg').onclick=e=>{const p=e.target.dataset.p;if(!p)return;ui.shown=80;if(p==='day'){ui.lday=ui.lday||today()}else{ui.lday=null;ui.period=p}render()};
const lstep=d=>{ui.shown=80;if(ui.lday){const t=new Date(ui.lday+'T00:00');t.setDate(t.getDate()+d);ui.lday=iso(t);render()}else step(d)};
$('#lPrev').onclick=()=>lstep(-1);$('#lNext').onclick=()=>lstep(1);$('#lDay').oninput=e=>{if(e.target.value){ui.lday=e.target.value;ui.shown=80;render()}};
let sx=null;$('#v-home').addEventListener('touchstart',e=>{sx=e.touches[0].clientX},{passive:true});
$('#v-home').addEventListener('touchend',e=>{if(sx===null||ui.period==='all')return;const dx=e.changedTouches[0].clientX-sx;if(Math.abs(dx)>80&&!e.target.closest('.fig'))step(dx<0?1:-1);sx=null},{passive:true});

/* ---------- settings ---------- */
function renderSet(){if(document.activeElement!==$('#rate'))$('#rate').value=S.rate;const lx=lastXfer(),ub=$('#useRate');ub.hidden=!lx||Math.abs(lx.r-rate())<0.005;if(lx)ub.textContent='Use my last transfer rate ('+lx.r.toFixed(2)+')';
  if(!$('#acctList').contains(document.activeElement))$('#acctList').innerHTML=S.accts.map(a=>`<div class="ac" data-a="${esc(a.id)}">
    <label>Name<input class="in" data-f="name" value="${esc(a.name)}" maxlength="30"></label>
    <label>Currency<select class="in" data-f="cur"><option${a.cur==='AED'?' selected':''}>AED</option><option${a.cur==='LKR'?' selected':''}>LKR</option></select></label>
    <label>Type<select class="in" data-f="type"><option value="bank"${a.type==='bank'?' selected':''}>Bank / cash</option><option value="credit"${a.type==='credit'?' selected':''}>Credit card</option></select></label>
    ${a.type==='credit'?`<div class="full"><label>Credit limit<input class="in" data-f="limit" type="number" step="1" inputmode="decimal" value="${+a.limit||''}" placeholder="e.g. 5000"></label></div>`:''}
    <div class="full"><label>${a.type==='credit'?'Owed now (as Tabby app shows)':'Balance now (as your bank app shows)'}<input class="in" data-f="now" type="number" step="0.01" inputmode="decimal" value="${(()=>{const b=balance(a.id,today());return Math.round((a.type==='credit'?-b:b)*100)/100})()}"></label></div>
    <div class="full"><label>${a.type==='credit'?'Owed at start':'Starting balance'}<input class="in" data-f="start" type="number" step="0.01" inputmode="decimal" value="${a.type==='credit'?(-(+a.start||0)||''):(+a.start||'')}" placeholder="0"></label><button class="btn" data-rm="${esc(a.id)}">Remove</button></div></div>`).join('');
  const ch=(k,el)=>{$(el).innerHTML=S[k].map((c,i)=>`<span>${esc(c)}<button aria-label="Remove ${esc(c)}" data-ck="${k}" data-i="${i}">×</button></span>`).join('')};ch('catsOut','#chOut');ch('catsIn','#chIn');
  if(document.activeElement!==$('#sUrl'))$('#sUrl').value=S.syncUrl||'';if(document.activeElement!==$('#sKey'))$('#sKey').value=S.syncKey||'';
  $('#sNote').textContent=S.syncUrl?(sync.busy?'Syncing…':sync.err?'❌ Sync failed: '+sync.err:sync.at?'✅ Working. Last synced '+new Date(sync.at).toLocaleString()+(sync.rows!=null?' · '+sync.rows+' rows in the sheet':''):'Not synced yet. Tap Save and sync now.')+(Q.length?' · '+Q.length+' changes waiting to send':''):'Sync is off. Everything is saved on this phone only.';$('#sNote').style.color=S.syncUrl&&sync.err?'#d4303b':'';
  $('#ver').textContent=VERSION;renderSnaps()}
$('#acctList').addEventListener('change',e=>{const row=e.target.closest('[data-a]'),f=e.target.dataset.f;if(!row||!f)return;const a=A(row.dataset.a);if(!a)return;
  if(f==='now'){const v=+e.target.value||0,cr=a.type==='credit',cur=balance(a.id,today()),curShown=cr?-cur:cur,diff=Math.round((v-curShown)*100)/100;
    if(Math.abs(diff)>=0.01){const has=E.some(x=>x.acct===a.id);const en={id:uid(),date:today(),kind:'open',amount:diff,acct:a.id,to:'',recv:0,cat:'',person:'',note:has?'Balance correction':'Opening balance',ts:Date.now()};E.push(en);saveE();queue('add',en)}
    if(Math.abs(diff)>=0.01)toast(a.name+' now '+nowBal(a.id)+' (saved as an entry today)');renderSet();return}
  if(f==='limit'){a.limit=Math.abs(+e.target.value||0)}else if(f==='start'){const v=+e.target.value||0;a.start=a.type==='credit'?-v:v}else if(f==='name'){const v=e.target.value.trim();if(v)a.name=v}else a[f]=e.target.value;
  saveS();if(f==='type'){e.target.blur();renderSet()}});
$('#acctList').addEventListener('click',e=>{const id=e.target.dataset.rm;if(!id)return;if(E.some(x=>x.acct===id||x.to===id)){toast('This account has entries. Delete or move them first.');return}
  if(S.accts.length<=1)return;S.accts=S.accts.filter(a=>a.id!==id);saveS();renderSet()});
$('#addAcct').onclick=()=>{S.accts.push({id:'a'+uid(),name:'New card',cur:'AED',type:'credit',start:0});saveS();renderSet();const ins=$('#acctList').querySelectorAll('input[data-f=name]');ins[ins.length-1].select()};
$('#rate').oninput=e=>{const v=+e.target.value;if(v>0){S.rate=v;saveS()}};
$('#useRate').onclick=()=>{const lx=lastXfer();if(lx){S.rate=Math.round(lx.r*100)/100;saveS();renderSet();toast('Rate set to '+S.rate)}};
document.addEventListener('click',e=>{const k=e.target.dataset&&e.target.dataset.ck;if(!k)return;if(S[k].length<=1){toast('Keep at least one category');return}
  S[k]=S[k].filter((_,i)=>i!=e.target.dataset.i);saveS();renderSet()});
const addCat=(k,inp)=>{const v=$(inp).value.trim();if(!v)return;if(S[k].some(x=>x.toLowerCase()===v.toLowerCase())){toast('Already there');return}S[k]=[...S[k],v];saveS();$(inp).value='';renderSet()};
$('#addOut').onclick=()=>addCat('catsOut','#newOut');$('#addIn').onclick=()=>addCat('catsIn','#newIn');
$('#newOut').onkeydown=e=>{if(e.key==='Enter')addCat('catsOut','#newOut')};$('#newIn').onkeydown=e=>{if(e.key==='Enter')addCat('catsIn','#newIn')};

/* sample year: January 2026 to today, following Thushan's monthly flow */
function sampleEntries(){const aed=firstBank('AED'),lkr=firstBank('LKR'),tab=(credits()[0]||{}).id;if(!tab||!lkr)return[];
  let seed=20260101;const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const R=(a,b,st=5)=>Math.round((a+rnd()*(b-a))/st)*st;let n=0;const out=[],lim=today();
  const mk=(y,m,dd,kind,amount,acct,x={})=>{const date=iso(new Date(y,m,dd));if(date<=lim)out.push({id:'smp'+(n++)+uid(),date,kind,amount,acct,to:'',recv:0,cat:'',person:'',note:'',ts:Date.now()+n,sample:true,...x})};
  const shop=[['Food & groceries','Carrefour'],['Food & groceries','Lulu'],['Shopping','Clothes'],['Eating out','Dinner'],['Food & groceries','Spinneys'],['Health','Pharmacy'],['Shopping','Home items']];
  const tabbyBuys=(y,m)=>{let tot=0;const k=3+Math.floor(rnd()*3);for(let i=0;i<k;i++){const [c,nt]=shop[Math.floor(rnd()*shop.length)],v=R(90,320);tot+=v;mk(y,m,4+i*5,'out',v,tab,{cat:c,note:nt+' (Tabby)'})}return tot};
  let prevTabby=tabbyBuys(2025,11);
  const lastM=now.getFullYear()>2026?11:now.getMonth();
  for(let m=0;m<=lastM;m++){const y=2026;
    mk(y,m,1,'in',4800,aed,{cat:'Salary',note:'Monthly salary'});
    const bonus=m===6?1500:0;if(bonus)mk(y,m,1,'in',bonus,aed,{cat:'Bonus',note:'Mid-year bonus'});
    mk(y,m,1,'pay',prevTabby,aed,{to:tab,note:'Last month Tabby bill'});
    const wifi=150,du=R(100,170),shopO=R(80,300),online=R(30,150);
    const loanOut=m===1?300:m===7?250:0,loanBack=(m===3||m===4)?150:m===9?250:0;
    const borrow=m===5?600:0,repay=(m===7||m===8)?200:0;const room=4800+bonus+borrow-prevTabby-(wifi+du+shopO+online)-loanOut-repay-R(80,260);
    const send=Math.max(2000,Math.min(3200+bonus,Math.floor(room/100)*100)),rt=Math.round((88.5+rnd()*3)*100)/100;
    mk(y,m,2,'xfer',send,aed,{to:lkr,recv:Math.round(send*rt),note:'Rate '+rt});
    mk(y,m,3,'out',wifi,aed,{cat:'WiFi',note:'Home WiFi'});mk(y,m,5,'out',du,aed,{cat:'DU bill',note:'Mobile'});
    mk(y,m,10,'out',shopO,aed,{cat:'Thushan online shopping',note:'Noon / Amazon order'});mk(y,m,12,'out',online,aed,{cat:'Online settlements',note:'Online payment'});
    if(m===1)mk(y,m,8,'lout',300,aed,{person:'Nimal',note:'Loan in Dubai'});if(m===3||m===4)mk(y,m,20,'lin',150,aed,{person:'Nimal',note:'Paid back'});
    if(m===7)mk(y,m,9,'lout',250,aed,{person:'Ruwan',note:'Loan in Dubai'});if(m===9)mk(y,m,18,'lin',250,aed,{person:'Ruwan',note:'Paid back'});
    if(borrow)mk(y,m,4,'bin',borrow,aed,{person:'Saman',note:'Borrowed for car repair'});if(repay)mk(y,m,25,'bout',repay,aed,{person:'Saman',note:'Paid back'});
    mk(y,m,6,'out',m===3?75000:50000,lkr,{cat:'Amma / family',note:m===3?'For Amma, Avurudu':'For Amma'});
    mk(y,m,28,'in',R(900,1600,10),lkr,{cat:'Bank interest',note:'Savings interest'});
    mk(y,m,15,'out',R(8000,14000,500),lkr,{cat:'Sri Lanka home',note:'Home bills, Sri Lanka'});
    if(m===2)mk(y,m,14,'lout',25000,lkr,{person:'Kamal',note:'Loan in Sri Lanka'});if(m===5)mk(y,m,20,'lin',10000,lkr,{person:'Kamal',note:'Paid back'});if(m===8)mk(y,m,20,'lin',15000,lkr,{person:'Kamal',note:'Paid back'});
    prevTabby=tabbyBuys(y,m);
    if(y===now.getFullYear()&&m===now.getMonth()){const id='smpplan'+uid();mk(y,m,now.getDate(),'out',500,tab,{id,cat:'Shopping',note:'Phone (Tabby pay in 4)',plan:{n:4,now:true}});mk(y,m,now.getDate(),'pay',125,aed,{to:tab,note:'1st part: Phone',link:id})}}
  return out}
$('#sampleAdd').onclick=()=>{if(E.some(e=>e.sample)){toast('Sample is already loaded');return}const s=sampleEntries();if(!s.length){toast('Add an LKR bank and a credit card first');return}
  E.push(...s);saveE();ui.period='month';ui.y=now.getFullYear();ui.m=now.getMonth();toast('Sample year loaded');go('home')};
$('#sampleDel').onclick=()=>{const n=E.filter(e=>e.sample).length;E=E.filter(e=>!e.sample);saveE();toast(n?'Sample removed':'No sample to remove');render()};

function renderSnaps(){const a=LSget('mb-snaps',[]),el=$('#snaps');if(!el)return;el.innerHTML=a.length?'<p class="small mute" style="margin:8px 0 4px">Automatic safety copies (made before the app changed your data):</p>'+a.map((x,i)=>`<button class="btn" data-snap="${i}" style="margin:4px 6px 0 0">Restore copy from ${esc(new Date(x.at).toLocaleString())} (${x.E.filter(e=>!e.sample).length} entries)</button>`).join(''):''}
document.addEventListener('click',ev=>{const b=ev.target.closest('[data-snap]');if(!b)return;const x=LSget('mb-snaps',[])[+b.dataset.snap];if(!x)return;
  snap('before restore');E=x.E;const keep={syncUrl:S.syncUrl,syncKey:S.syncKey};S={...x.S,...keep,merged2114:1,rep2115:1};saveE();saveS();
  if(S.syncUrl){Q=E.filter(e=>!e.sample).map(e=>({action:'update',id:e.id,row:toRow(e)}));saveQ()}toast('Restored '+E.length+' entries');render();renderSnaps()});
$('#bExp').onclick=async()=>{const data=JSON.stringify({app:'my-wallet',version:VERSION,saved:new Date().toISOString(),entries:E,settings:{...S,syncKey:''}},null,1);
  const name='my-wallet-backup-'+today()+'.json';const file=new File([data],name,{type:'application/json'});
  try{if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:name});return}}catch(e){if(e&&e.name==='AbortError')return}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)};
$('#bImp').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(!Array.isArray(d.entries))throw 0;
  if(d.settings){S={...S,...d.settings,syncKey:S.syncKey,syncUrl:S.syncUrl}}
  const ids=new Set(E.map(x=>x.id));let n=0;for(const x of d.entries)if(x&&x.id&&!ids.has(x.id)&&x.date&&x.kind&&x.amount>0){E.push(x);n++}
  migrate();saveE();saveS();toast('Restored '+n+' entries');render()}catch(x){toast('That file is not a MY WALLET backup')}e.target.value=''};
let wipeArm=0;$('#wipe').onclick=()=>{if(Date.now()-wipeArm>4000){wipeArm=Date.now();$('#wipe').textContent='Tap again to delete everything';return}
  E=[];Q=[];saveE();saveQ();$('#wipe').textContent='Delete all data on this phone';toast('All data on this phone deleted');render()};

/* ---------- Google Sheet sync (Apps Script) ---------- */
const sync={busy:false,at:LSget('mb-syncat',0),err:''};
function syncPill(){const p=$('#syncPill');if(!S.syncUrl){p.className='sync off';p.innerHTML='<i></i>On this phone';return}
  p.className='sync'+(sync.err?' bad':'');p.innerHTML='<i></i>'+(sync.busy?'Syncing…':sync.err?'Sync problem':Q.length?Q.length+' to sync':'Synced with Sheet')}
$('#syncPill').onclick=()=>S.syncUrl?doSync(true):go('set');
function toRow(e){const tc=e.to?aCur(e.to):'';return{Date:e.date,Type:KL[e.kind],Amount:e.amount,Currency:aCur(e.acct),Account:aName(e.acct),'To account':e.to?aName(e.to):'',
  Category:e.cat||'',Person:e.person||'','LKR received':e.to&&tc!==aCur(e.acct)?recvOf(e):'',Note:e.note||'',Interest:e.int||'',Installments:e.plan&&(e.plan.n>1||e.plan.now||e.plan.first||e.plan.ext)?e.plan.n+(e.plan.now?' (1st now)':'')+(e.plan.first?' (from '+e.plan.first+')':'')+(e.owe&&Math.abs(e.owe-e.amount)>0.004?' (friend owes '+e.owe+')':'')+extOf(e).map(x=>` (part ${x.i} extended ${x.was} to ${x.due}, fee ${x.fee||0}, ${x.by})`).join(''):'',ID:e.id}}
/* 'Bill items' go to the sheet only with a new row. An update leaves the sheet's own text alone, so it can be corrected there. */
const addRow=e=>e.items?{...toRow(e),'Bill items':e.items}:toRow(e);
function queue(action,e){if(!S.syncUrl)return;const pend=Q.find(o=>o.id===e.id&&o.action==='add'&&o!==sync.cur); // sync.cur is already on its way: later changes go behind it
  if(pend&&action==='update')pend.row=addRow(e);else if(pend&&action==='delete')Q=Q.filter(o=>o.id!==e.id||o===sync.cur);
  else{Q=Q.filter(o=>!(o.id===e.id&&o.action==='update'&&o!==sync.cur));Q.push({action,id:e.id,row:action==='add'?addRow(e):toRow(e)})}saveQ();doSync(false)}
function pDate(s){s=String(s||'').trim();let m;if(m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))return m[1]+'-'+pad(m[2])+'-'+pad(m[3]);
  if(m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/)){let a=+m[1],b=+m[2],y=+m[3];if(y<100)y+=2000;let d=a,mo=b;if(b>12&&a<=12){d=b;mo=a}if(mo<1||mo>12||d<1||d>31)return null;return y+'-'+pad(mo)+'-'+pad(d)}
  const t=Date.parse(s);return isNaN(t)?null:iso(new Date(t))}
function pKind(s){s=String(s||'').toLowerCase();if(/opening|balance|correction/.test(s))return 'open';if(s.includes('tabby')||s.includes('card'))return /pay|paid|settle/.test(s)?'pay':'tbuy';if(/transfer|sent|send|remit/.test(s))return 'xfer';
  if(/borrow|taken|took|i repaid|i paid|my loan/.test(s))return /repa|back|return|paid|settle/.test(s)?'bout':'bin';if(/loan|lend/.test(s))return /repa|back|return|receiv|got/.test(s)?'lin':'lout';if(/income|salary|earn/.test(s))return 'in';if(/expense|spend|spent|bill|purchase/.test(s))return 'out';return null}
const pNum=s=>{const v=parseFloat(String(s??'').replace(/[^0-9.\-]/g,''));return isFinite(v)?v:NaN};
let rowFix=[];function fromRows(rows){rowFix=[];const out=[],bad=[];rows.forEach((r,i)=>{const g=k=>{const key=Object.keys(r).find(x=>x.trim().toLowerCase().startsWith(k));return key?String(r[key]??'').trim():''};
  const date=pDate(g('date'));let kind=pKind(g('type'));const amount=kind==='open'?pNum(g('amount')):Math.abs(pNum(g('amount')));let cur=g('currenc').toUpperCase();cur=/LKR|RS|RUP/.test(cur)?'LKR':'AED';
  if(!date||!kind||!(kind==='open'?amount:amount>0)){if(g('date')||g('amount'))bad.push(i+2);return}
  let acct=acctByName(g('account'),cur),to=acctByName(g('to acc'),cur);
  if(kind==='tbuy'){kind='out';acct=acct&&A(acct).type==='credit'?acct:(credits()[0]||{}).id||firstBank(cur)}
  if(!acct)acct=firstBank(cur);
  if(kind==='pay'&&!to)to=(credits()[0]||{}).id;if(kind==='xfer'&&!to)to=firstBank('LKR');
  let fixedTo=false;if(kind==='xfer'&&to&&to===acct){const o=banks().find(a=>a.cur!==aCur(acct));if(o){to=o.id;fixedTo=true}}
  if((kind==='pay'||kind==='xfer')&&(!to||to===acct)){bad.push(i+2);return}
  const inst=g('install'),pn=parseInt(inst)||0,po=+((inst.match(/owes ([\d.]+)/)||[])[1]||0),pf=(inst.match(/from (\d{4}-\d\d-\d\d)/)||[])[1];
  const ext=[...inst.matchAll(/part (\d+) extended (\d{4}-\d\d-\d\d) to (\d{4}-\d\d-\d\d), fee ([\d.]+), (me|lent|friend)/g)].map(m=>({i:+m[1],was:m[2],due:m[3],fee:+m[4],by:m[5]}));
  if(fixedTo)rowFix.push(g('id'));out.push({...(kind==='out'&&pf&&pn>=1?{plan:{n:pn,now:false,first:pf}}:kind==='out'&&pn>1?{plan:{n:pn,now:/now/i.test(inst)}}:{}),id:g('id')||('row'+(i+2)),date,kind,amount,acct,to:kind==='pay'||kind==='xfer'?to:'',recv:Math.abs(pNum(g('lkr rec')))||0,...(kind==='out'&&g('person')&&pn>=1?{owe:po||Math.abs(pNum(g('amount')))}:{}),...((kind==='lin'||kind==='bout')&&pNum(g('interest'))>0?{int:pNum(g('interest'))}:{}),cat:g('categ'),person:g('person'),note:g('note'),...(g('bill items')?{items:g('bill items')}:{}),ts:0});const oe=out[out.length-1];if(ext.length&&kind==='out')oe.plan={...(oe.plan||{n:pn||1,now:/1st now/i.test(inst)}),ext}});skipped=bad;return out}
async function sCall(url,opt){let res;try{res=await fetch(url,opt)}catch(x){throw new Error('NET')}
  const t=await res.text();let j;try{j=JSON.parse(t)}catch(_){throw new Error(/accounts\.google|ServiceLogin|signin/i.test(t)?'LOGIN':'SCRIPT')}
  if(j&&j.error)throw new Error(j.error);return j}
const SYNC_ERR={NET:'Could not reach the script. Check the link ends with /exec, and in Deploy "Who has access" is Anyone.',
  LOGIN:'Google asks to sign in. In Apps Script: Deploy > Manage deployments > edit > Who has access: Anyone. Use the /exec link.',
  SCRIPT:'The script had an error. Open it from your Google Sheet (Extensions > Apps Script), Save, then Deploy > Manage deployments > edit > Version: New version > Deploy.',
  'bad key':'The secret word does not match the script. Type it exactly the same (capital and small letters matter).'};
async function doSync(loud){if(!S.syncUrl||sync.busy||!navigator.onLine){if(loud&&!navigator.onLine)toast('No internet. Changes will sync later.');return}
  sync.busy=true;syncPill();
  let sent=0;try{let j;do{while(Q.length){const o=sync.cur=Q[0];await sCall(S.syncUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({key:S.syncKey,action:o.action,id:o.id,entry:o.row})});
      Q=Q.filter(x=>x!==o);sync.cur=null;saveQ();sent++}
    j=await sCall(S.syncUrl+(S.syncUrl.includes('?')?'&':'?')+'key='+encodeURIComponent(S.syncKey)+'&t='+Date.now())}while(Q.length); // changed again meanwhile: send that first, then read
    const fresh=fromRows(j.rows||[]),old=new Map(E.map(e=>[e.id,e])),ids=new Set(fresh.map(e=>e.id)),keepLocal=E.filter(e=>!e.sample&&!ids.has(e.id));if(keepLocal.length)snap('before sync');E=fresh.map(e=>{const o=old.get(e.id);return o?{...e,ts:o.ts}:e}).concat(keepLocal,E.filter(e=>e.sample));saveE();if(keepLocal.length){keepLocal.forEach(e=>Q.push({action:'add',id:e.id,row:addRow(e)}));saveQ()}const rf=rowFix.length?E.filter(e=>rowFix.includes(e.id)):[];if(rf.length&&!sync.rf){sync.rf=1;rf.forEach(e=>Q.push({action:'update',id:e.id,row:toRow(e)}));saveQ()}if(fixTabby()|repairLkr()||rf.length)setTimeout(()=>doSync(false),500);
    sync.at=Date.now();LSset('mb-syncat',sync.at);sync.err='';sync.rows=(j.rows||[]).length;if(loud)toast('✅ Synced with your Google Sheet'+(sent?' · sent '+sent:'')+' · '+sync.rows+' rows in the sheet')}
  catch(x){const m=x&&x.message||'';sync.err=SYNC_ERR[m]||m||'Unknown problem';if(loud)toast('Sync failed. See Settings > Google Sheet sync.')}
  finally{sync.busy=false;sync.cur=null;render()}}
$('#sSave').onclick=()=>{const u=$('#sUrl').value.trim().replace(/\s+/g,'');if(!/^https:\/\/script\.google(usercontent)?\.com\//.test(u)){toast('Paste the web app link that starts with https://script.google.com/');return}
  if(/\/dev(\?|$)/.test(u)){toast('This is the test (/dev) link. Use the Web app link that ends with /exec');return}
  if(!$('#sKey').value.trim()){toast('Type your secret word');$('#sKey').focus();return}
  const first=!S.syncUrl;S.syncUrl=u;S.syncKey=$('#sKey').value.trim();saveS();
  if(first||sync.err||!sync.at){Q=E.filter(e=>!e.sample).map(e=>({action:'add',id:e.id,row:addRow(e)}));saveQ()}doSync(true)};
$('#sOff').onclick=()=>{S.syncUrl='';Q=[];saveS();saveQ();sync.err='';render();toast('Sync turned off')};
window.addEventListener('online',()=>doSync(false));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){now.setTime(Date.now());doSync(false)}});

/* ---------- toast ---------- */
let tt;function toast(msg,undo){$('#toastMsg').textContent=msg;const b=$('#toastBtn');b.hidden=!undo;b.onclick=()=>{undo&&undo();$('#toast').style.display='none'};$('#toast').style.display='flex';clearTimeout(tt);tt=setTimeout(()=>$('#toast').style.display='none',undo?6000:4500)}

/* ---------- start ---------- */
/* safety copies of all data before any automatic fix (last 3) */
function snap(why){try{const a=LSget('mb-snaps',[]);a.unshift({at:Date.now(),why,E:JSON.parse(JSON.stringify(E)),S:JSON.parse(JSON.stringify({...S,syncKey:''}))});LSset('mb-snaps',a.slice(0,3))}catch(x){}}
/* one time: LKR entries that a name mix-up put under an AED account go back to the LKR bank */
function repairLkr(){const fix=[];let lk=banks('LKR')[0];
  const LK_IDS=['mx3lrp67i127ph','mx3lwi30h8def6','mx4f4trefke6o4'];
  const need=E.some(e=>(LK_IDS.includes(e.id)&&aCur(e.acct)!=='LKR')||(e.kind==='xfer'&&e.to&&e.to===e.acct));
  if(need){snap('before LKR fix');if(!lk){lk={id:'lkr'+uid(),name:'Sampath Bank',cur:'LKR',type:'bank',start:0};S.accts.push(lk)}
    E.forEach(e=>{if(LK_IDS.includes(e.id)&&aCur(e.acct)!=='LKR'){e.acct=lk.id;fix.push(e)}
      if(e.kind==='xfer'&&e.to&&e.to===e.acct&&aCur(e.acct)==='AED'){e.to=lk.id;fix.push(e)}})}
  if(!fix.length)return false;S.rep2115=1;saveS();saveE();if(S.syncUrl){fix.forEach(e=>{Q=Q.filter(o=>o.id!==e.id);Q.push({action:'update',id:e.id,row:toRow(e)})});saveQ()}return true}
/* one time (asked by Thushan 2 Dec): replace the two Tabby 'Balance correction' rows with clear entries */
function fixTabby(){if(S.tab2117)return false;const a=E.find(e=>e.id==='mx5o0lz47oulyd'),b=E.find(e=>e.id==='mx5o4dtk89lw97');
  if(!a||!b||Math.abs(a.amount+b.amount-1263.28)>0.01)return false;const tb=a.acct;snap('before Tabby fix');
  E=E.filter(e=>e!==a&&e!==b);
  const add=[{id:'tabfix1',date:'2026-11-29',kind:'open',amount:1080.13,acct:tb,to:'',recv:0,cat:'',person:'',note:'Tabby bill owed before salary (paid 30 Nov)',ts:1},
    {id:'tabfix2',date:'2026-12-01',kind:'open',amount:172.15,acct:tb,to:'',recv:0,cat:'',person:'',note:'Tabby purchases 25 Nov to 1 Dec',ts:2},
    {id:'tabfix3',date:'2026-12-02',kind:'out',amount:11,acct:tb,to:'',recv:0,cat:'Shopping',person:'',note:'Tabby purchase',ts:3}].filter(x=>!E.some(e=>e.id===x.id));
  E.push(...add);S.tab2117=1;saveS();saveE();
  if(S.syncUrl){Q=Q.filter(o=>o.id!==a.id&&o.id!==b.id);Q.push({action:'delete',id:a.id,row:toRow(a)},{action:'delete',id:b.id,row:toRow(b)});add.forEach(e=>Q.push({action:'add',id:e.id,row:toRow(e)}));saveQ()}return true}
/* split purchases never sit on a card's own bill: they get their own '<card> installments' account */
const isInstAcct=a=>!!a&&a.type==='credit'&&/installments$/i.test(a.name);
function instAcctFor(name,cur){const nm=name+' installments';let c=S.accts.find(x=>x.type==='credit'&&x.name.toLowerCase()===nm.toLowerCase());if(!c){c={id:'a'+uid(),name:nm,cur:cur||'AED',type:'credit',start:0};S.accts.push(c);saveS()}return c}
/* one time (asked by Thushan 8 Dec): move split purchases off the Tabby card into 'Tabby installments' */
function moveSplits(){if(S.split2130)return false;const mv=E.filter(e=>e.kind==='out'&&e.plan&&e.plan.n>1&&A(e.acct)&&A(e.acct).type==='credit'&&!isInstAcct(A(e.acct)));
  const ch=[];if(mv.length){snap('before moving split purchases');mv.forEach(e=>{const card=A(e.acct),c=instAcctFor(card.name,card.cur);
    E.forEach(x=>{if(x.kind==='pay'&&x.to===card.id&&x.link===e.id){x.to=c.id;ch.push(x)}});
    const p1=E.find(x=>x.kind==='pay'&&x.to===card.id&&!x.link&&x.date===e.date&&e.plan.now&&Math.abs(x.amount-parts(e)[0].amt)<0.01&&/1st part/i.test(x.note||''));if(p1){p1.to=c.id;p1.link=e.id;ch.push(p1)}
    e.acct=c.id;ch.push(e)})}
  S.split2130=1;saveS();saveE();if(S.syncUrl&&ch.length){ch.forEach(e=>{Q=Q.filter(o=>o.id!==e.id);Q.push({action:'update',id:e.id,row:toRow(e)})});saveQ()}return ch.length>0}
/* one time (Thushan 8 Dec): older Tabby plans still running, parts left */
function addOldPlans(){if(S.old2131)return;const tb=S.accts.find(a=>a.type==='credit'&&/^tabby$/i.test(a.name.trim()));if(!tb){return}
  snap('before adding old Tabby plans');const c=instAcctFor(tb.name,tb.cur);
  const add=[{id:'tabold1',date:'2026-12-08',kind:'out',amount:86.87,acct:c.id,to:'',recv:0,cat:'Thushan online shopping',person:'',note:'Older Tabby plan: last part left (86.87 also paid 30 Nov)',plan:{n:1,now:false,first:'2027-01-07'},ts:Date.now()},
    {id:'tabold2',date:'2026-12-08',kind:'out',amount:174.54,acct:c.id,to:'',recv:0,cat:'Thushan online shopping',person:'',note:'Older Tabby plan: parts 3 and 4 of 4 (87.27 each; part 2 paid 30 Nov)',plan:{n:2,now:false,first:'2027-01-09'},ts:Date.now()+1}].filter(x=>!E.some(e=>e.id===x.id));
  E.push(...add);S.old2131=1;saveS();saveE();if(S.syncUrl){add.forEach(e=>Q.push({action:'add',id:e.id,row:toRow(e)}));saveQ()}}
/* one time (Thushan 8 Dec): two plans bought for Priyamal; he owes Thushan the 1st parts and pays him each later part */
function addPriyamal(){if(S.pri2132)return;const tb=S.accts.find(a=>a.type==='credit'&&/^tabby$/i.test(a.name.trim()));if(!tb)return;
  snap('before adding Priyamal plans');const c=instAcctFor(tb.name,tb.cur);
  const add=[{id:'tabpri1',date:'2026-12-08',kind:'out',amount:374.48,owe:468.10,acct:c.id,to:'',recv:0,cat:'Others online shopping',person:'Priyamal',note:'For Priyamal: 374.45 in 6. You paid 1st part 93.62 (he owes it). 4 parts left.',plan:{n:4,now:false,first:'2027-01-10'},ts:Date.now()},
    {id:'tabpri2',date:'2026-12-08',kind:'out',amount:1138.48,owe:1423.10,acct:c.id,to:'',recv:0,cat:'Others online shopping',person:'Priyamal',note:'For Priyamal: 1138.48 in 6. You paid 1st part 284.62 (he owes it). 4 parts left.',plan:{n:4,now:false,first:'2027-01-10'},ts:Date.now()+1}].filter(x=>!E.some(e=>e.id===x.id));
  const nd=E.find(e=>e.id==='mxa41dqzgp4owa');if(nd&&!nd.person){nd.person='Nandu';nd.owe=nd.amount;add.push(nd)}
  E.push(...add.filter(x=>x!==nd));S.pri2132=1;saveS();saveE();if(S.syncUrl){add.forEach(e=>Q.push({action:e===nd?'update':'add',id:e.id,row:toRow(e)}));saveQ()}}
/* Thushan 8 Dec: Priyamal's 374.45 plan has 4 parts left, not 3 */
function fixPri1(){if(S.pri2141)return;const e=E.find(x=>x.id==='tabpri1');S.pri2141=1;saveS();if(!e||e.plan.n===4)return;snap('before Priyamal fix');
  Object.assign(e,{amount:224.66,owe:318.28,note:'For Priyamal: 374.45 in 6. You paid 1st part 93.62 (he owes it). 4 parts left.',plan:{n:4,now:false,first:'2027-01-10'}});saveE();
  if(S.syncUrl){Q=Q.filter(o=>o.id!==e.id);Q.push({action:'update',id:e.id,row:toRow(e)});saveQ()}}
/* Thushan 8 Dec (2nd fix): Priyamal's parts equal the 1st part: 4 x 93.62 and 4 x 284.62 left; he also owes both 1st parts */
function fixPri2(){if(S.pri2143)return;S.pri2143=1;saveS();const ch=[];
  const want={tabpri1:{amount:374.48,owe:468.10,note:'For Priyamal: 4 x 93.62 left. You paid the 1st part 93.62 (he owes it).'},tabpri2:{amount:1138.48,owe:1423.10,note:'For Priyamal: 4 x 284.62 left. You paid the 1st part 284.62 (he owes it).'}};
  Object.entries(want).forEach(([id,w])=>{const e=E.find(x=>x.id===id);if(e&&Math.abs(e.amount-w.amount)>0.01){if(!ch.length)snap('before Priyamal fix 2');Object.assign(e,w,{plan:{n:4,now:false,first:(e.plan&&e.plan.first)||'2027-01-10'}});ch.push(e)}});
  if(!ch.length)return;saveE();if(S.syncUrl){ch.forEach(e=>{Q=Q.filter(o=>o.id!==e.id);Q.push({action:'update',id:e.id,row:toRow(e)})});saveQ()}}
/* Thushan 23 Dec: Priyamal's plans have 4 parts from Dec: part 3 of 6 (93.62 + 284.62) was December's (paid 23 Dec), parts 4-6 on 10 Jan, 10 Feb, 10 Mar */
function fixPri3(){if(S.pri2160)return;S.pri2160=1;saveS();const ch=[];
  ['tabpri1','tabpri2'].forEach(id=>{const e=E.find(x=>x.id===id);if(e&&e.plan&&e.plan.first==='2027-01-10'){if(!ch.length)snap('before Priyamal date fix');e.plan={...e.plan,first:'2026-12-10'};ch.push(e)}});
  if(!ch.length)return;saveE();if(S.syncUrl){ch.forEach(e=>{Q=Q.filter(o=>o.id!==e.id);Q.push({action:'update',id:e.id,row:toRow(e)})});saveQ()}}
/* Thushan 8 Dec: 'Online shopping' becomes 'Thushan online shopping' (own) and 'Others online shopping' (bought for friends, not his spending) */
function splitShopping(){if(S.shop2150)return;S.shop2150=1;if(Array.isArray(S.catsOut)){S.catsOut=S.catsOut.map(c=>c==='Online shopping'?'Thushan online shopping':c);if(!S.catsOut.includes('Thushan online shopping'))S.catsOut.splice(Math.max(0,S.catsOut.indexOf('Other')),0,'Thushan online shopping');if(!S.catsOut.includes('Others online shopping'))S.catsOut.splice(S.catsOut.indexOf('Thushan online shopping')+1,0,'Others online shopping')}saveS();
  const ch=E.filter(e=>e.kind==='out'&&!e.sample&&(e.person?e.cat!=='Others online shopping':e.cat==='Online shopping'));if(!ch.length)return;snap('before splitting online shopping');
  ch.forEach(e=>{if(e.person){if(e.cat&&!/online shopping/i.test(e.cat))e.note=e.cat+(e.note?' · '+e.note:'');e.cat='Others online shopping'}else e.cat='Thushan online shopping'});saveE();
  if(S.syncUrl){ch.forEach(e=>{Q=Q.filter(o=>o.id!==e.id);Q.push({action:'update',id:e.id,row:toRow(e)})});saveQ()}}
/* one time: keep ONE AED bank (ADCB) and ONE LKR bank (Sampath Bank); move every entry of the duplicates into it */
function mergeBanks(){if(S.merged2114)return;snap('before account merge');const moved=new Set(),cnt=id=>E.filter(e=>e.acct===id||e.to===id).length;
  [['AED',AED_RE,'ADCB','aed'],['LKR',LKR_RE,'Sampath Bank','lkr']].forEach(([cur,re,nm,defId])=>{
    const g=S.accts.filter(a=>a.cur===cur&&(a.type==='bank'||re.test(a.name))&&!/tabby|tamara|credit/i.test(a.name));if(!g.length)return;
    const keep=g.slice().sort((a,b)=>cnt(b.id)-cnt(a.id)||(a.id===defId?-1:b.id===defId?1:0))[0];
    g.filter(a=>a!==keep).forEach(a=>{keep.start=(+keep.start||0)+(+a.start||0);
      E.forEach(e=>{if(e.acct===a.id){if(e.kind==='open'&&a.type==='credit')e.amount=-e.amount;e.acct=keep.id;moved.add(e)}if(e.to===a.id){e.to=keep.id;moved.add(e)}})});
    keep.name=nm;keep.type='bank';S.accts=S.accts.filter(x=>x===keep||!g.includes(x))});
  S.merged2114=1;saveS();saveE();if(S.syncUrl)moved.forEach(e=>{if(!e.sample&&!Q.some(o=>o.id===e.id))Q.push({action:'update',id:e.id,row:toRow(e)})});saveQ()}
mergeBanks();repairLkr();fixTabby();moveSplits();addOldPlans();addPriyamal();fixPri1();fixPri2();splitShopping();fixPri3();
resetForm();render();
const ro=new ResizeObserver(drawTrend);ro.observe($('#trend'));
let swReg=null;
if('serviceWorker' in navigator&&location.protocol==='https:'){const had=!!navigator.serviceWorker.controller;let reloaded=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!reloaded){reloaded=true;location.reload()}});
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>{swReg=r;r.update().catch(()=>{})}).catch(()=>{});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&swReg)swReg.update().catch(()=>{})})}
$('#upd').onclick=async()=>{toast('Checking for update…');try{if(swReg)await swReg.update();const ks=await caches.keys();await Promise.all(ks.map(k=>caches.delete(k)))}catch(e){}location.reload()};
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
saveS();doSync(false);
}
