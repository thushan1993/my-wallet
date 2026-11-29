'use strict';
{
const VERSION='1.1.0';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LSget=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}};
const LSset=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){toast('Phone storage is full. Save a backup and delete old entries.');return false}};

/* ---------- state ---------- */
const DEF={rate:82,catsOut:['Food & groceries','Rent','Transport','Bills & utilities','Shopping','Health','Family support','Eating out','Entertainment','Other'],catsIn:['Salary','Business','Freelance','Gifts','Refunds','Other'],syncUrl:'',syncKey:''};
let S={...DEF,...LSget('mb-settings',{})};
let E=LSget('mb-entries',[]);        // {id,date,kind,amount,cur,cat,person,recv,note}
let Q=LSget('mb-queue',[]);          // pending sheet changes
let skipped=[];
const KL={in:'Income',out:'Expense',tbuy:'Tabby purchase',tpay:'Tabby payment',xfer:'Transfer to SL',lout:'Loan given',lin:'Loan repaid'};
const KS={in:'Salary, money in',out:'Cash or card',tbuy:'Bought with Tabby',tpay:'Paid Tabby back',xfer:'Money sent home',lout:'You lent money',lin:'Paid back to you'};
const ui={view:'home',period:'month',y:0,m:0,cv:LSget('mb-view','ALL_AED'),shown:80,kind:'out',cur:LSget('mb-cur','AED'),edit:null};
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

/* ---------- money ---------- */
const vcur=()=>ui.cv.endsWith('LKR')?'LKR':'AED';
const rate=()=>+S.rate>0?+S.rate:82;
const conv=(a,c)=>{const r=rate();if(ui.cv==='ALL_AED')return c==='AED'?a:a/r;if(ui.cv==='ALL_LKR')return c==='LKR'?a:a*r;return c===ui.cv?a:0};
function money(a,c,sign){const ab=Math.abs(a);const dec=c==='AED'||ab<100?2:0;
  return (a<0?'−':sign&&a>0?'+':'')+(c==='LKR'?'Rs ':'AED ')+ab.toLocaleString('en-US',{minimumFractionDigits:dec,maximumFractionDigits:dec})}
const short=a=>{const ab=Math.abs(a);const s=ab>=1e6?(ab/1e6).toFixed(1)+'M':ab>=1e3?(ab/1e3).toFixed(ab>=1e4?0:1)+'k':Math.round(ab)+'';return (a<0?'−':'')+s};
const both=o=>['AED','LKR'].filter(k=>Math.abs(o[k]||0)>0.004).map(k=>money(o[k],k)).join(' + ')||money(0,vcur());

/* ---------- maths ---------- */
function range(){if(ui.period==='month')return[iso(new Date(ui.y,ui.m,1)),iso(new Date(ui.y,ui.m+1,0))];if(ui.period==='year')return[ui.y+'-01-01',ui.y+'-12-31'];return['0000-01-01','9999-12-31']}
function prevRange(){if(ui.period==='month')return[iso(new Date(ui.y,ui.m-1,1)),iso(new Date(ui.y,ui.m,0))];if(ui.period==='year')return[(ui.y-1)+'-01-01',(ui.y-1)+'-12-31'];return null}
const within=(e,r)=>e.date>=r[0]&&e.date<=r[1];
const inView=e=>ui.cv.startsWith('ALL')||e.cur===ui.cv;
function sums(list){let i=0,o=0,x=0;for(const e of list){if(!inView(e))continue;const v=conv(e.amount,e.cur);
  if(e.kind==='in')i+=v;else if(e.kind==='out'||e.kind==='tbuy')o+=v;else if(e.kind==='xfer')x+=v}return{i,o,x,n:i-o}}
function tabbyOwed(upto){const o={AED:0,LKR:0};for(const e of E)if(e.date<=upto){if(e.kind==='tbuy')o[e.cur]+=e.amount;if(e.kind==='tpay')o[e.cur]-=e.amount}return o}
function loansBy(upto){const m={};for(const e of E)if(e.date<=upto&&(e.kind==='lout'||e.kind==='lin')){const k=(e.person||'Someone').trim(),key=k.toLowerCase();
  const p=m[key]||(m[key]={name:k,given:{AED:0,LKR:0},back:{AED:0,LKR:0},last:''});(e.kind==='lout'?p.given:p.back)[e.cur]+=e.amount;if(e.date>p.last)p.last=e.date}
  return Object.values(m).map(p=>({...p,out:{AED:p.given.AED-p.back.AED,LKR:p.given.LKR-p.back.LKR}}))}
function lastXfer(){const x=E.filter(e=>e.kind==='xfer'&&e.cur==='AED'&&e.recv>0).sort((a,b)=>a.date<b.date?1:-1)[0];return x?{r:x.recv/x.amount,d:x.date}:null}
const sumCur=l=>l.reduce((o,e)=>(o[e.cur]+=e.amount,o),{AED:0,LKR:0});

/* ---------- views ---------- */
function go(v){ui.view=v;document.querySelectorAll('.view').forEach(x=>x.classList.toggle('on',x.id==='v-'+v));
  document.querySelectorAll('#tabs button').forEach(b=>b.setAttribute('aria-current',b.dataset.v===v));
  if(v==='add'&&!ui.edit)resetForm();window.scrollTo(0,0);render();
  document.querySelector('meta[name=theme-color]').content=v==='home'?'#0a2540':getComputedStyle(document.body).backgroundColor}
$('#tabs').onclick=e=>{const b=e.target.closest('button');if(b)go(b.dataset.v)};
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g)go(g.dataset.go);
  const q=e.target.closest('[data-quick]');if(q){resetForm();setKind(q.dataset.quick);if(q.dataset.person)$('#fPer').value=q.dataset.person;if(q.dataset.cur)setCur(q.dataset.cur);go('add');$('#fAmt').focus()}});

function render(){
  if(ui.view==='home')renderHome();else if(ui.view==='list')renderList();else if(ui.view==='more')renderMore();else if(ui.view==='set')renderSet();
  syncPill()}
function renderHome(){
  const r=range(),pr=prevRange(),c=vcur();
  const cur=E.filter(e=>within(e,r)),s=sums(cur),ps=pr?sums(E.filter(e=>within(e,pr))):null;
  const pName=ui.period==='month'?MONL[ui.m]+' '+ui.y:ui.period==='year'?String(ui.y):'All time';
  $('#plabel').textContent=pName;$('#prev').style.visibility=$('#next').style.visibility=ui.period==='all'?'hidden':'visible';
  const isNow=ui.period==='month'&&ui.y===now.getFullYear()&&ui.m===now.getMonth();
  $('#title').textContent=ui.period==='all'?'All time':isNow?'This month':pName;
  document.querySelectorAll('#periodSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.p===ui.period));$('#viewSel').value=ui.cv;
  $('#balLbl').textContent='Income minus spending'+(ui.cv.startsWith('ALL')?', in '+c:', '+c+' only');
  $('#bal').textContent=money(s.n,c);
  const vs=ui.period==='month'?'last month':'last year';
  $('#balChg').textContent=ps&&(ps.i||ps.o)?(s.n>=ps.n?'▲ ':'▼ ')+money(s.n-ps.n,c,1)+' vs '+vs:cur.length?'':E.length?'No entries in this period':'Tap + to add your first entry';
  $('#kIn').textContent=money(s.i,c);$('#kOut').textContent=money(s.o,c);$('#kSnd').textContent=money(s.x,c);
  const ch=(a,b)=>ps&&b?((a>=b?'+':'')+Math.round((a-b)/b*100)+'%'):'';
  $('#kInC').textContent=ch(s.i,ps&&ps.i);$('#kOutC').textContent=ch(s.o,ps&&ps.o);
  const recv=cur.filter(e=>e.kind==='xfer').reduce((a,e)=>a+(e.cur==='LKR'?e.amount:e.recv||e.amount*rate()),0);
  $('#kSndC').textContent=recv?money(recv,'LKR')+' arrived':'';
  const to=tabbyOwed(r[1]);$('#tOwe').textContent=both(to);$('#tOweP').textContent=to.AED>0.004||to.LKR>0.004?'Pay from next salary':'Nothing owed';
  const L=loansBy(r[1]),lo={AED:0,LKR:0},lg={AED:0,LKR:0};L.forEach(p=>['AED','LKR'].forEach(k=>{lo[k]+=Math.max(0,p.out[k]);lg[k]+=p.given[k]}));
  const open=L.filter(p=>p.out.AED>0.004||p.out.LKR>0.004).length,gT=lg.AED*rate()+lg.LKR,oT=lo.AED*rate()+lo.LKR;
  $('#lOwe').textContent=both(lo);$('#lOweP').textContent=open?open+(open===1?' person owes you':' people owe you'):'No open loans';
  $('#lMeter').style.width=(gT?(1-oT/gT)*100:0).toFixed(1)+'%';
  // categories
  const m={};for(const e of cur)if((e.kind==='out'||e.kind==='tbuy')&&inView(e)){const k=e.cat||'Other';m[k]=(m[k]||0)+conv(e.amount,e.cur)}
  const rows=Object.entries(m).sort((a,b)=>b[1]-a[1]),tot=rows.reduce((a,b)=>a+b[1],0),max=rows[0]?rows[0][1]:1;
  $('#catNote').textContent=rows.length?money(tot,c)+' in '+rows.length+' categor'+(rows.length===1?'y':'ies')+', Tabby included':'';
  $('#cats').innerHTML=rows.length?rows.slice(0,10).map(([k,v])=>`<div class="cat"><div class="lb"><span>${esc(k)}</span><span>${esc(money(v,c))} · ${Math.round(v/tot*100)}%</span></div><div class="tr"><i style="width:${(v/max*100).toFixed(1)}%"></i></div></div>`).join(''):'<p class="empty">No spending in this period.</p>';
  drawTrend();
}
function months(){const out=[];let n,ey,em;if(ui.period==='year'){for(let i=0;i<12;i++)out.push([ui.y,i]);return out}
  if(ui.period==='month'){ey=ui.y;em=ui.m;n=6}else{const ds=E.map(e=>e.date).sort();ey=now.getFullYear();em=now.getMonth();
    if(ds.length){const[y,m]=ds[0].split('-');n=Math.min(24,Math.max(6,(ey-y)*12+em-(m-1)+1))}else n=6}
  for(let i=n-1;i>=0;i--){const d=new Date(ey,em-i,1);out.push([d.getFullYear(),d.getMonth()])}return out}
function tipAt(box,html,x,y){const t=box.querySelector('.tip');t.innerHTML=html;t.style.opacity=1;const W=box.clientWidth,tw=t.offsetWidth;t.style.left=Math.max(0,Math.min(W-tw,x-tw/2))+'px';t.style.top=Math.max(0,y-t.offsetHeight-10)+'px'}
function niceMax(v){if(v<=0)return 1;const p=10**Math.floor(Math.log10(v));const f=v/p;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p}
const barP=(x,y,w,h,r)=>{if(h<=0)return'';r=Math.min(r,w/2,h);return`M${x},${y+h}V${y+r}Q${x},${y} ${x+r},${y}H${x+w-r}Q${x+w},${y} ${x+w},${y+r}V${y+h}Z`};
function drawTrend(){
  const box=$('#trend'),svg=box.querySelector('svg'),W=box.clientWidth,H=box.clientHeight,c=vcur();if(!W)return;
  const ms=months(),data=ms.map(([y,m])=>{const k=y+'-'+pad(m+1);return{y,m,...sums(E.filter(e=>e.date.startsWith(k)))}});
  $('#trendNote').textContent=(ui.period==='year'?'Each month of '+ui.y:'Last '+ms.length+' months')+', in '+c+'. Tap a month for details.';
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
function renderList(){const r=range(),q=$('#q').value.trim().toLowerCase(),t=$('#fType').value,cu=$('#fCurF').value;
  const list=E.filter(e=>within(e,r)&&(!t||e.kind===t)&&(!cu||e.cur===cu)&&(!q||[e.cat,e.note,e.person,KL[e.kind]].join(' ').toLowerCase().includes(q)))
    .sort((a,b)=>a.date===b.date?(b.ts||0)-(a.ts||0):a.date<b.date?1:-1);
  $('#listTitle').textContent='Entries · '+(ui.period==='month'?MONL[ui.m]+' '+ui.y:ui.period==='year'?ui.y:'all time');
  const inK=k=>k==='in'||k==='lin';let last='',h='';
  for(const e of list.slice(0,ui.shown)){if(e.date!==last){last=e.date;const d=new Date(e.date+'T00:00');h+=`<div class="day">${DOW[d.getDay()]}, ${fmtD(e.date)}</div>`}
    const det=[e.cat,e.person&&(e.kind==='lin'?'from ':'to ')+e.person,e.note].filter(Boolean).join(' · ');
    h+=`<button class="item" data-ed="${esc(e.id)}"><span><span class="tag">${KL[e.kind]}</span></span><span class="a ${inK(e.kind)?'in':e.kind==='out'||e.kind==='tbuy'?'out':''}">${inK(e.kind)?'+':'−'}${esc(money(e.amount,e.cur))}</span>
      <span class="d">${esc(det||'—')}${e.kind==='xfer'&&e.recv?' · '+esc(money(e.recv,'LKR'))+' arrived':''}${Q.some(o=>o.id===e.id)?' · waiting to sync':''}</span></button>`}
  $('#rows').innerHTML=h||`<p class="empty">${E.length?'Nothing matches. Change the month on Home or the filters.':'No entries yet. Tap + to add one.'}</p>`;
  $('#more').innerHTML=list.length>ui.shown?`<button class="btn" id="moreBtn" style="margin-top:12px">Show more</button>`:'';
  $('#skipped').textContent=skipped.length?'Rows in your sheet I could not read (check Date, Type, Amount): '+skipped.slice(0,15).join(', '):'';
}
$('#rows').onclick=e=>{const b=e.target.closest('[data-ed]');if(b)startEdit(b.dataset.ed)};
document.addEventListener('click',e=>{if(e.target.id==='moreBtn'){ui.shown+=80;renderList()}});
['#q','#fType','#fCurF'].forEach(s=>$(s).addEventListener('input',()=>{ui.shown=80;renderList()}));
$('#fType').innerHTML+=Object.entries(KL).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');

function renderMore(){
  const L=loansBy('9999-12-31').sort((a,b)=>(b.out.AED*rate()+b.out.LKR)-(a.out.AED*rate()+a.out.LKR));
  $('#loans').innerHTML=L.length?L.map(p=>{const g=p.given.AED*rate()+p.given.LKR,o=p.out.AED*rate()+p.out.LKR,pct=g?Math.max(0,Math.min(100,(1-o/g)*100)):100;
    const owes=['AED','LKR'].filter(k=>p.out[k]>0.004).map(k=>money(p.out[k],k)).join(' + ');const oc=p.out.LKR>0.004?'LKR':'AED';
    return`<button class="cat ln" data-quick="lin" data-person="${esc(p.name)}" data-cur="${oc}" style="border:0;background:none;text-align:left;padding:0;width:100%"><div class="lb"><span><b>${esc(p.name)}</b></span><span>${owes?'owes '+esc(owes):'all paid back'}</span></div><div class="tr"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="lb small mute"><span>Gave ${esc(both(p.given))} · got back ${esc(both(p.back))}</span><span>${Math.round(pct)}% repaid</span></div></button>`}).join('')
    :'<p class="empty">No loans yet.</p>';
  const to=tabbyOwed('9999-12-31');$('#tabbyNote').textContent=to.AED>0.004||to.LKR>0.004?'You owe Tabby '+both(to)+' now.':'Nothing owed on Tabby now.';
  $('#payTabby').hidden=!(to.AED>0.004||to.LKR>0.004);
  const mt={};for(const e of E)if(e.kind==='tbuy'||e.kind==='tpay'){const k=e.date.slice(0,7),o=mt[k]||(mt[k]={b:0,p:0});const v=e.cur==='AED'?e.amount:e.amount/rate();e.kind==='tbuy'?o.b+=v:o.p+=v}
  const ks=Object.keys(mt).sort().slice(-6).reverse();
  $('#tabby').innerHTML=ks.length?'<tr><th>Month</th><th class="num">Bought</th><th class="num">Paid</th></tr>'+ks.map(k=>{const[y,mo]=k.split('-');return`<tr><td>${MON[mo-1]} ${y}</td><td class="num">${esc(money(mt[k].b,'AED'))}</td><td class="num">${esc(money(mt[k].p,'AED'))}</td></tr>`}).join(''):'<tr><td class="empty">No Tabby entries yet.</td></tr>';
  const xs=E.filter(e=>e.kind==='xfer').sort((a,b)=>a.date<b.date?1:-1);const lx=lastXfer();
  $('#xferNote').textContent=xs.length?'This year: '+both(sumCur(xs.filter(e=>e.date.startsWith(String(now.getFullYear())))))+' sent.'+(lx?' Last rate 1 AED = '+lx.r.toFixed(2)+' LKR.':''):'Add a transfer each time you send money home.';
  $('#xfers').innerHTML=xs.length?'<tr><th>Date</th><th class="num">Sent</th><th class="num">Arrived</th></tr>'+xs.slice(0,8).map(e=>`<tr><td>${fmtD(e.date)}</td><td class="num">${esc(money(e.amount,e.cur))}</td><td class="num">${e.recv?esc(money(e.recv,'LKR')):'—'}</td></tr>`).join(''):'';
}
$('#payTabby').onclick=()=>{const to=tabbyOwed('9999-12-31');resetForm();setKind('tpay');const c=to.AED>0.004?'AED':'LKR';setCur(c);$('#fAmt').value=Math.round(to[c]*100)/100;$('#fNote').value='Tabby payment';go('add')};

/* ---------- add / edit ---------- */
$('#types').innerHTML=Object.keys(KL).map(k=>`<button type="button" data-k="${k}">${KL[k]}<small>${KS[k]}</small></button>`).join('');
$('#types').onclick=e=>{const b=e.target.closest('[data-k]');if(b)setKind(b.dataset.k)};
$('#curSeg').onclick=e=>{const c=e.target.dataset.c;if(c)setCur(c)};
function setCur(c){ui.cur=c;document.querySelectorAll('#curSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.c===c))}
function setKind(k){ui.kind=k;document.querySelectorAll('#types button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===k));
  const hasCat=['in','out','tbuy'].includes(k),loan=k==='lout'||k==='lin';$('#wCat').hidden=!hasCat;$('#wPer').hidden=!loan;$('#wRecv').hidden=k!=='xfer';
  if(k==='xfer'&&!ui.edit)setCur('AED');
  const list=k==='in'?S.catsIn:S.catsOut,sel=$('#fCat'),v=sel.value,extra=ui.edit&&ui.edit.cat&&!list.includes(ui.edit.cat)?[ui.edit.cat]:[];
  sel.innerHTML=[...list,...extra].map(x=>`<option>${esc(x)}</option>`).join('');if([...list,...extra].includes(v))sel.value=v;
  $('#people').innerHTML=[...new Set(E.filter(e=>e.person).map(e=>e.person))].map(p=>`<option value="${esc(p)}">`).join('');
  $('#fGo').textContent=ui.edit?'Save changes':'Save '+KL[k].toLowerCase()}
function resetForm(){ui.edit=null;$('#form').reset();$('#fDate').value=today();$('#fTitle').textContent='Add an entry';$('#cancelEdit').hidden=true;$('#fDel').hidden=true;setCur(ui.cur);setKind(ui.kind)}
function startEdit(id){const e=E.find(x=>x.id===id);if(!e)return;ui.edit=e;go('add');setKind(e.kind);setCur(e.cur);
  $('#fAmt').value=e.amount;$('#fCat').value=e.cat||'';$('#fPer').value=e.person||'';$('#fRecv').value=e.recv||'';$('#fDate').value=e.date;$('#fNote').value=e.note||'';
  $('#fTitle').textContent='Edit entry';$('#cancelEdit').hidden=false;$('#fDel').hidden=false}
$('#cancelEdit').onclick=()=>{resetForm();go('list')};
$('#form').onsubmit=ev=>{ev.preventDefault();const amt=+$('#fAmt').value;if(!(amt>0)){$('#fAmt').focus();return}
  const k=ui.kind;if((k==='lout'||k==='lin')&&!$('#fPer').value.trim()){$('#fPer').focus();toast('Add the person\'s name');return}
  const e={id:ui.edit?ui.edit.id:uid(),date:$('#fDate').value||today(),kind:k,amount:Math.round(amt*100)/100,cur:ui.cur,
    cat:['in','out','tbuy'].includes(k)?$('#fCat').value:'',person:(k==='lout'||k==='lin')?$('#fPer').value.trim():'',recv:k==='xfer'?Math.abs(+$('#fRecv').value||0):0,note:$('#fNote').value.trim(),ts:ui.edit?ui.edit.ts||Date.now():Date.now()};
  const was=ui.edit;if(was)E=E.map(x=>x.id===e.id?e:x);else E.push(e);saveE();LSset('mb-cur',ui.cur);queue(was?'update':'add',e);
  resetForm();toast(was?'Changes saved':KL[k]+' of '+money(e.amount,e.cur)+' saved');if(was)go('list');else $('#fAmt').focus()};
$('#fDel').onclick=()=>{const e=ui.edit;if(!e)return;E=E.filter(x=>x.id!==e.id);saveE();queue('delete',e);resetForm();go('list');
  toast('Entry deleted',()=>{E.push(e);saveE();queue('add',e);render()})};

/* ---------- home controls ---------- */
$('#periodSeg').onclick=e=>{const p=e.target.dataset.p;if(p){ui.period=p;render()}};
$('#viewSel').onchange=e=>{ui.cv=e.target.value;LSset('mb-view',ui.cv);render()};
const step=d=>{if(ui.period==='month'){const t=new Date(ui.y,ui.m+d,1);ui.y=t.getFullYear();ui.m=t.getMonth()}else ui.y+=d;render()};
$('#prev').onclick=()=>step(-1);$('#next').onclick=()=>step(1);
let sx=null;$('#v-home').addEventListener('touchstart',e=>{sx=e.touches[0].clientX},{passive:true});
$('#v-home').addEventListener('touchend',e=>{if(sx===null||ui.period==='all')return;const dx=e.changedTouches[0].clientX-sx;if(Math.abs(dx)>80&&!e.target.closest('.fig'))step(dx<0?1:-1);sx=null},{passive:true});

/* ---------- settings ---------- */
function renderSet(){if(document.activeElement!==$('#rate'))$('#rate').value=S.rate;const lx=lastXfer(),ub=$('#useRate');ub.hidden=!lx||Math.abs(lx.r-rate())<0.005;if(lx)ub.textContent='Use my last transfer rate ('+lx.r.toFixed(2)+')';
  const ch=(k,el)=>{$(el).innerHTML=S[k].map((c,i)=>`<span>${esc(c)}<button aria-label="Remove ${esc(c)}" data-k="${k}" data-i="${i}">×</button></span>`).join('')};ch('catsOut','#chOut');ch('catsIn','#chIn');
  if(document.activeElement!==$('#sUrl'))$('#sUrl').value=S.syncUrl||'';if(document.activeElement!==$('#sKey'))$('#sKey').value=S.syncKey||'';
  $('#sNote').textContent=S.syncUrl?(sync.err?'Last sync failed: '+sync.err:sync.at?'Last synced '+new Date(sync.at).toLocaleString():'Not synced yet')+(Q.length?' · '+Q.length+' changes waiting':''):'Sync is off. Everything is saved on this phone only.';
  $('#ver').textContent=VERSION}
$('#rate').oninput=e=>{const v=+e.target.value;if(v>0){S.rate=v;saveS()}};
$('#useRate').onclick=()=>{const lx=lastXfer();if(lx){S.rate=Math.round(lx.r*100)/100;saveS();renderSet();toast('Rate set to '+S.rate)}};
document.addEventListener('click',e=>{const k=e.target.dataset&&e.target.dataset.k;if(!k||!S[k]||!Array.isArray(S[k]))return;if(S[k].length<=1){toast('Keep at least one category');return}
  S[k]=S[k].filter((_,i)=>i!=e.target.dataset.i);saveS();renderSet()});
const addCat=(k,inp)=>{const v=$(inp).value.trim();if(!v)return;if(S[k].some(x=>x.toLowerCase()===v.toLowerCase())){toast('Already there');return}S[k]=[...S[k],v];saveS();$(inp).value='';renderSet()};
$('#addOut').onclick=()=>addCat('catsOut','#newOut');$('#addIn').onclick=()=>addCat('catsIn','#newIn');
$('#newOut').onkeydown=e=>{if(e.key==='Enter')addCat('catsOut','#newOut')};$('#newIn').onkeydown=e=>{if(e.key==='Enter')addCat('catsIn','#newIn')};
$('#bExp').onclick=async()=>{const data=JSON.stringify({app:'money-book',version:VERSION,saved:new Date().toISOString(),entries:E,settings:{...S,syncKey:''}},null,1);
  const name='my-wallet-backup-'+today()+'.json';const file=new File([data],name,{type:'application/json'});
  try{if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:name});return}}catch(e){if(e&&e.name==='AbortError')return}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)};
$('#bImp').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(!Array.isArray(d.entries))throw 0;
  const ids=new Set(E.map(x=>x.id));let n=0;for(const x of d.entries)if(x&&x.id&&!ids.has(x.id)&&x.date&&x.kind&&x.amount>0){E.push(x);n++}
  if(d.settings){S={...S,...d.settings,syncKey:S.syncKey,syncUrl:S.syncUrl}}saveE();saveS();toast('Restored '+n+' entries');render()}catch(x){toast('That file is not a Money Book backup')}e.target.value=''};
let wipeArm=0;$('#wipe').onclick=()=>{if(Date.now()-wipeArm>4000){wipeArm=Date.now();$('#wipe').textContent='Tap again to delete everything';return}
  E=[];Q=[];saveE();saveQ();$('#wipe').textContent='Delete all data on this phone';toast('All data on this phone deleted');render()};

/* ---------- Google Sheet sync (Apps Script) ---------- */
const sync={busy:false,at:LSget('mb-syncat',0),err:''};
function syncPill(){const p=$('#syncPill');if(!S.syncUrl){p.className='sync off';p.innerHTML='<i></i>On this phone';return}
  p.className='sync'+(sync.err?' bad':'');p.innerHTML='<i></i>'+(sync.busy?'Syncing…':sync.err?'Sync problem':Q.length?Q.length+' to sync':'Synced with Sheet')}
$('#syncPill').onclick=()=>S.syncUrl?doSync(true):go('set');
function toRow(e){return{Date:e.date,Type:KL[e.kind],Amount:e.amount,Currency:e.cur,Category:e.cat||'',Person:e.person||'','LKR received':e.recv||'',Note:e.note||'',ID:e.id}}
function queue(action,e){if(!S.syncUrl)return;const pend=Q.find(o=>o.id===e.id&&o.action==='add');
  if(pend&&action==='update')pend.row=toRow(e);
  else if(pend&&action==='delete')Q=Q.filter(o=>o.id!==e.id);
  else{Q=Q.filter(o=>!(o.id===e.id&&o.action==='update'));Q.push({action,id:e.id,row:toRow(e)})}
  saveQ();doSync(false)}
function pDate(s){s=String(s||'').trim();let m;if(m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))return m[1]+'-'+pad(m[2])+'-'+pad(m[3]);
  if(m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/)){let a=+m[1],b=+m[2],y=+m[3];if(y<100)y+=2000;let d=a,mo=b;if(b>12&&a<=12){d=b;mo=a}if(mo<1||mo>12||d<1||d>31)return null;return y+'-'+pad(mo)+'-'+pad(d)}
  const t=Date.parse(s);return isNaN(t)?null:iso(new Date(t))}
function pKind(s){s=String(s||'').toLowerCase();if(s.includes('tabby'))return /pay|paid|settle/.test(s)?'tpay':'tbuy';if(/transfer|sent|send|remit/.test(s))return 'xfer';
  if(/loan|lend|borrow/.test(s))return /repa|back|return|receiv|got/.test(s)?'lin':'lout';if(/income|salary|earn/.test(s))return 'in';if(/expense|spend|spent|bill|purchase/.test(s))return 'out';return null}
const pNum=s=>{const v=parseFloat(String(s??'').replace(/[^0-9.\-]/g,''));return isFinite(v)?v:NaN};
function fromRows(rows){const out=[],bad=[];rows.forEach((r,i)=>{const g=k=>{const key=Object.keys(r).find(x=>x.trim().toLowerCase().startsWith(k));return key?String(r[key]??'').trim():''};
  const date=pDate(g('date')),kind=pKind(g('type')),amount=Math.abs(pNum(g('amount')));let cur=g('currenc').toUpperCase();cur=/LKR|RS|RUP/.test(cur)?'LKR':/AED|DH|DIR/.test(cur)||!cur?'AED':'';
  if(!date||!kind||!(amount>0)||!cur){if(g('date')||g('amount'))bad.push(i+2);return}
  out.push({id:g('id')||('row'+(i+2)),date,kind,amount,cur,cat:g('categ'),person:g('person'),recv:Math.abs(pNum(g('lkr rec')))||0,note:g('note'),ts:0})});skipped=bad;return out}
async function doSync(loud){if(!S.syncUrl||sync.busy||!navigator.onLine){if(loud&&!navigator.onLine)toast('No internet. Changes will sync later.');return}
  sync.busy=true;syncPill();
  try{while(Q.length){const o=Q[0];const res=await fetch(S.syncUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({key:S.syncKey,action:o.action,id:o.id,entry:o.row})});
      const j=await res.json();if(j.error)throw new Error(j.error);Q.shift();saveQ()}
    const res=await fetch(S.syncUrl+(S.syncUrl.includes('?')?'&':'?')+'key='+encodeURIComponent(S.syncKey)+'&t='+Date.now());const j=await res.json();if(j.error)throw new Error(j.error);
    const fresh=fromRows(j.rows||[]),old=new Map(E.map(e=>[e.id,e]));E=fresh.map(e=>{const o=old.get(e.id);return o?{...e,ts:o.ts}:e});saveE();
    sync.at=Date.now();LSset('mb-syncat',sync.at);sync.err='';if(loud)toast('Synced with your Google Sheet · '+E.length+' entries')}
  catch(x){sync.err=x&&x.message==='bad key'?'secret word does not match the script':x&&x.message&&!/fetch|network|load/i.test(x.message)?x.message:'could not reach the sheet';if(loud)toast('Sync failed: '+sync.err)}
  finally{sync.busy=false;render()}}
$('#sSave').onclick=()=>{const u=$('#sUrl').value.trim();if(!/^https:\/\/script\.google(usercontent)?\.com\//.test(u)){toast('Paste the web app link that starts with https://script.google.com/');return}
  const first=!S.syncUrl;S.syncUrl=u;S.syncKey=$('#sKey').value.trim();saveS();
  if(first&&E.length){Q=E.map(e=>({action:'add',id:e.id,row:toRow(e)}));saveQ()}doSync(true)};
$('#sOff').onclick=()=>{S.syncUrl='';Q=[];saveS();saveQ();sync.err='';render();toast('Sync turned off')};
window.addEventListener('online',()=>doSync(false));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){now.setTime(Date.now());doSync(false)}});

/* ---------- toast ---------- */
let tt;function toast(msg,undo){$('#toastMsg').textContent=msg;const b=$('#toastBtn');b.hidden=!undo;b.onclick=()=>{undo&&undo();$('#toast').style.display='none'};$('#toast').style.display='flex';clearTimeout(tt);tt=setTimeout(()=>$('#toast').style.display='none',undo?6000:2800)}

/* ---------- start ---------- */
setCur(ui.cur);resetForm();render();
const ro=new ResizeObserver(drawTrend);ro.observe($('#trend'));
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
doSync(false);
}
