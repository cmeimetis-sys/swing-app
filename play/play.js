/* On-course play mode: scorecard, ball position, landing guess and next-shot advice.
   Course maps: (c) OpenStreetMap contributors (ODbL), via Overture Maps. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const store={get(k,d){try{const v=localStorage.getItem('gs.'+k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem('gs.'+k,JSON.stringify(v))}catch(e){}}};
let toast=t=>{},onChange=()=>{};
const hyp=Math.hypot,clamp=(v,a,b)=>v<a?a:v>b?b:v;
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],add=(a,b)=>[a[0]+b[0],a[1]+b[1]],mul=(a,k)=>[a[0]*k,a[1]*k];
const dist=(a,b)=>hyp(a[0]-b[0],a[1]-b[1]);
const unit=v=>{const n=hyp(v[0],v[1])||1;return[v[0]/n,v[1]/n]};
const perpR=f=>[f[1],-f[0]]; // right of direction f (x east, y north)
function gauss(){let u=0,v=0;while(!u)u=Math.random();while(!v)v=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}

/* ---------------- clubs ---------------- */
const CLUBS=[ // id, name, full total distance (m) for a mid-handicap player, wedge = can be hit part-swing
 ['D','Driver',205],['3W','3 wood',185],['5W','5 wood',172],['H4','4 hybrid',162],['5i','5 iron',152],['6i','6 iron',143],['7i','7 iron',134],
 ['8i','8 iron',124],['9i','9 iron',114],['PW','Pitching wedge',103],['GW','Gap wedge',90],['SW','Sand wedge',75],['LW','Lob wedge',58]];
const WEDGE=new Set(['PW','GW','SW','LW']);
function clubId(name){const s=String(name||'').toLowerCase().replace(/[^a-z0-9 ]/g,' ');
  if(/driver|\bdr\b/.test(s))return'D';
  let m=s.match(/(\d)\s*(w|wood)\b/);if(m)return m[1]==='3'?'3W':'5W';
  m=s.match(/(\d)\s*(h|hy|hybrid|rescue)\b/)||s.match(/(?:hybrid|rescue)\s*(\d)/);if(m)return'H4';
  m=s.match(/(\d)\s*(i|iron)\b/)||s.match(/iron\s*(\d)/);if(m){const n=+m[1];return n<=5?'5i':n+'i'}
  if(/pitch|\bpw\b/.test(s))return'PW';if(/gap|\bgw\b|\baw\b|approach|\b50\b|\b52\b/.test(s))return'GW';if(/sand|\bsw\b|\b54\b|\b56\b/.test(s))return'SW';if(/lob|\blw\b|\b58\b|\b60\b/.test(s))return'LW';
  return null}
function rangeStats(){const out={},L=(window.__RANGE&&window.__RANGE.list)||[];
  for(const ses of L){const id=clubId(ses.club);if(!id)continue;const k=ses.du==='yd'?.9144:1;
    for(const s of ses.shots||[]){if(s.carry==null)continue;(out[id]=out[id]||[]).push({c:s.carry*k,t:(s.total!=null?s.total:s.carry*1.06)*k,side:(s.totalSide!=null?s.totalSide:s.carrySide||0)*k})}}
  return out}
const mean=a=>a.reduce((p,q)=>p+q,0)/a.length,sd=a=>{const m=mean(a);return Math.sqrt(a.reduce((p,q)=>p+(q-m)**2,0)/Math.max(1,a.length-1))};
function bag(){const cfg=store.get('bag',{}),rs=rangeStats(),cs=store.get('clubOnCourse',{});
  return CLUBS.filter(([id])=>!(cfg[id]&&cfg[id].off)).map(([id,name,T0])=>{
    let T=cfg[id]&&cfg[id].t?cfg[id].t:T0,sdD=Math.max(5,T*.07),sdS=Math.max(3,T*(id==='D'?.085:.07)),bias=0,src='typical';
    const r=rs[id];if(r&&r.length>=3&&!(cfg[id]&&cfg[id].t)){T=mean(r.map(x=>x.t));sdD=Math.max(4,sd(r.map(x=>x.t)));sdS=Math.max(3,sd(r.map(x=>x.side)));bias=mean(r.map(x=>x.side));src=`range (${r.length} shots)`}
    const c=cs[id];if(c&&c.length>=2){const w=c.length/(c.length+3),al=c.map(x=>x.along),sd_=c.map(x=>x.side);
      T=T*(1-w)+mean(al)*w;bias=bias*(1-w)+mean(sd_)*w;if(c.length>=4){sdD=sdD*(1-w)+Math.max(4,sd(al))*w;sdS=sdS*(1-w)+Math.max(3,sd(sd_))*w}src+=` + ${c.length} on course`}
    return{id,name,T,sdD,sdS,bias,src,wedge:WEDGE.has(id)}})}

/* ---------------- course data ---------------- */
let DATA=null,loading=null;
function load(){if(DATA)return Promise.resolve(DATA);if(loading)return loading;
  loading=fetch('play/courses.json').then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(d=>{DATA=d;
    d.courses.forEach(c=>{c.polys=c.feats.filter(f=>f[0]!=='tree'&&!f[0].endsWith('_l')).map(f=>{const a=f[1],p=[];for(let i=0;i<a.length;i+=2)p.push([a[i],a[i+1]]);let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const[x,y]of p){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}return{t:f[0],p,bb:[x0,y0,x1,y1]}});
      c.trees=c.feats.filter(f=>f[0]==='tree').map(f=>f[1]);c.lines=c.feats.filter(f=>f[0].endsWith('_l')).map(f=>{const a=f[1],p=[];for(let i=0;i<a.length;i+=2)p.push([a[i],a[i+1]]);return p})});return d}).catch(e=>{loading=null;throw e});
  return loading}
function pip(pt,poly){let x=pt[0],y=pt[1],inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const xi=poly[i][0],yi=poly[i][1],xj=poly[j][0],yj=poly[j][1];if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))inside=!inside}return inside}
const RANK={water:9,water_hazard:9,bunker:8,sand:8,green:7,tee:6,fairway:5,wood:4,scrub:3,rough:1};
function lieAt(c,pt){let best='rough',br=0;for(const q of c.polys){const b=q.bb;if(pt[0]<b[0]||pt[0]>b[2]||pt[1]<b[1]||pt[1]>b[3])continue;const r=RANK[q.t]||0;if(r>br&&pip(pt,q.p)){best=q.t;br=r}}
  if(br<4)for(const t of c.trees)if(Math.abs(t[0]-pt[0])<4.5&&Math.abs(t[1]-pt[1])<4.5&&dist(t,pt)<4.5)return'trees';
  return{water_hazard:'water',sand:'bunker',scrub:'trees',wood:'trees',tee:'fairway'}[best]||best}
const LIE_TXT={water:'water',bunker:'bunker',green:'green',fairway:'fairway',rough:'rough',trees:'trees'};

/* hole geometry, cached per hole */
function holeGeo(c,h){if(h._g)return h._g;const L=h.line,tee=L[0],end=L[L.length-1];
  let green=null,gd=1e9;for(const q of c.polys){if(q.t!=='green')continue;const ins=pip(end,q.p);let d=ins?0:Math.min(...q.p.map(v=>dist(v,end)));if(d<gd&&d<25){gd=d;green=q}}
  let pin=end;if(green){let sx=0,sy=0;green.p.forEach(v=>{sx+=v[0];sy+=v[1]});const cen=[sx/green.p.length,sy/green.p.length];if(pip(cen,green.p))pin=cen}
  const f=unit(sub(end,tee)),r=perpR(f);
  // lie grid over the hole corridor
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of L){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}
  const M=90;x0-=M;y0-=M;x1+=M;y1+=M;const S=2,nx=Math.ceil((x1-x0)/S),ny=Math.ceil((y1-y0)/S);
  return h._g={tee,end,pin,green,f,r,grid:{x0,y0,S,nx,ny,a:new Int8Array(nx*ny).fill(-1)}}}
const LIES=['rough','fairway','green','bunker','water','trees'];
function lieFast(c,g,pt){const G=g.grid,i=Math.floor((pt[0]-G.x0)/G.S),j=Math.floor((pt[1]-G.y0)/G.S);if(i<0||j<0||i>=G.nx||j>=G.ny)return lieAt(c,pt);const k=j*G.nx+i;if(G.a[k]<0)G.a[k]=LIES.indexOf(lieAt(c,[G.x0+(i+.5)*G.S,G.y0+(j+.5)*G.S]));return LIES[G.a[k]]}

/* ---------------- strokes to hole out (mid-handicap baseline, metres) ---------------- */
const lerpT=(T,d)=>{if(d<=T[0][0])return T[0][1];for(let i=1;i<T.length;i++)if(d<=T[i][0]){const[a,b]=[T[i-1],T[i]];return a[1]+(b[1]-a[1])*(d-a[0])/(b[0]-a[0])}const a=T[T.length-2],b=T[T.length-1];return b[1]+(b[1]-a[1])*(d-b[0])/(b[0]-a[0])};
const PUTT=[[0,1],[1,1.05],[2,1.35],[3,1.55],[5,1.75],[8,1.9],[12,2.03],[20,2.2],[30,2.4],[40,2.55]];
const FAIR=[[3,2.2],[10,2.4],[25,2.6],[50,2.8],[100,3.0],[150,3.25],[200,3.55],[250,3.85],[300,4.15],[400,4.65],[500,5.15]];
function E(d,lie){if(lie==='green')return lerpT(PUTT,d);const b=lerpT(FAIR,d);
  if(lie==='fairway')return b;if(lie==='rough')return b+(d<30?.15:.3);if(lie==='bunker')return b+(d<45?.45:.5);if(lie==='trees')return b+.8;return b+.3}
function evalLand(c,g,from,pt){const lie=lieFast(c,g,pt);if(lie!=='water')return{lie,e:E(dist(pt,g.pin),lie)};
  // penalty drop: back along the shot line to dry ground
  const u=unit(sub(from,pt));let q=pt;for(let i=0;i<60&&lieFast(c,g,q)==='water';i++)q=add(q,mul(u,3));const l2=lieFast(c,g,q);
  return{lie:'water',e:1+E(dist(q,g.pin),l2==='fairway'?'rough':l2)}}

/* point on the hole line at distance D from p (furthest along the line) */
function onLineAt(L,p,D){let best=null;for(let i=0;i<L.length-1;i++){const a=L[i],b=L[i+1],d=sub(b,a),f=sub(a,p),A=d[0]*d[0]+d[1]*d[1],B=2*(f[0]*d[0]+f[1]*d[1]),Cc=f[0]*f[0]+f[1]*f[1]-D*D,disc=B*B-4*A*Cc;if(disc<0||!A)continue;
  for(const s of[(-B+Math.sqrt(disc))/(2*A),(-B-Math.sqrt(disc))/(2*A)])if(s>=0&&s<=1&&(!best||i+s>best[0]))best=[i+s,add(a,mul(d,s))]}
  return best?best[1]:null}
function lineProgress(L,p){let best=1e9,pos=0,acc=0;for(let i=0;i<L.length-1;i++){const a=L[i],b=L[i+1],d=sub(b,a),A=d[0]*d[0]+d[1]*d[1],s=clamp(((p[0]-a[0])*d[0]+(p[1]-a[1])*d[1])/(A||1),0,1),q=add(a,mul(d,s)),e=dist(p,q);if(e<best){best=e;pos=acc+s*Math.sqrt(A)}acc+=Math.sqrt(A)}return pos}

/* plan the next shot: Monte Carlo over clubs x aim points, minimise expected strokes */
function plan(c,h,ball,only){const g=holeGeo(c,h),B=bag(),dp=dist(ball,g.pin),lie0=lieFast(c,g,ball);if(lie0==='green'||dp<4)return null;
  const N=140,cands=[];
  for(const cl of B){if(only&&cl.id!==only)continue;if(cl.id==='D'&&dist(ball,g.tee)>30)continue;
    const T=cl.T*(lie0==='rough'&&cl.T>120?.93:lie0==='bunker'?(dp<45?1:.85):lie0==='trees'?.7:1);
    const aims=[];
    if(dp<=T+12){if(cl.wedge)aims.push({p:g.pin,d:Math.min(dp,T),k:'pin'});else if(dp>=T*.82)aims.push({p:g.pin,d:T,k:'pin'})}
    if(dp>T*.82&&!(cl.wedge&&dp<=T+12)){const q=onLineAt(h.line,ball,T);if(q&&dist(q,g.pin)>8)aims.push({p:q,d:T,k:'line'});const u=unit(sub(g.pin,ball));if(dp>T+5)aims.push({p:add(ball,mul(u,T)),d:T,k:'dir'})}
    if(cl.wedge&&dp>T+12)continue; // wedges only when the green is in range
    if(!aims.length)continue;
    for(const a of aims.slice())for(const o of[-16,-8,8,16]){const u=unit(sub(a.p,ball)),r=perpR(u);aims.push({p:add(a.p,mul(r,o)),d:a.d,k:a.k,o})}
    for(const a of aims){const u=unit(sub(a.p,ball)),r=perpR(u),k=a.d/T,sD=cl.wedge&&k<.9?Math.max(3,cl.sdD*k*.8+2):cl.sdD,sS=Math.max(2.5,cl.sdS*Math.max(.35,k));
      let tot=0,cnt={};for(let i=0;i<N;i++){const al=a.d+gauss()*sD,sd_=cl.bias*Math.max(.35,k)+gauss()*sS,pt=add(ball,add(mul(u,al),mul(r,sd_))),ev=evalLand(c,g,ball,pt);tot+=ev.e;cnt[ev.lie]=(cnt[ev.lie]||0)+1}
      const mean_=add(ball,add(mul(u,a.d),mul(r,cl.bias*Math.max(.35,k))));
      cands.push({cl,aim:a.p,d:a.d,k:a.k,o:a.o||0,full:k>.9,exp:1+tot/N,lies:cnt,N,u,r,mean:mean_,sD,sS})}}
  cands.sort((a,b)=>a.exp-b.exp);return{best:cands[0],all:cands,dp,lie0}}

/* ---------------- round state ---------------- */
let R=store.get('playRound',null),UI={mode:'measure',tgt:null,club:null,view:null,gps:null,start:{c:null,l:0},hist:false};
const save=()=>store.set('playRound',R);
function course(){return DATA&&R?DATA.courses.find(c=>c.id===R.c):null}
function layout(){const c=course();return c?c.layouts[R.l]:null}
function hole(){const L=layout();return L?L.holes[R.i]:null}
function hs(i){return R.h[i==null?R.i:i]}
function ballPos(){const H=hs(),h=hole(),c=course();if(H.ball)return H.ball;const g=holeGeo(c,h);return g.tee}
function strokes(H){return H.shots.length+H.pen+(H.putts||0)}
function scoreRel(){let s=0,p=0,n=0;const L=layout();R.h.forEach((H,i)=>{if(H.done){s+=strokes(H);p+=L.holes[i].par;n++}});return{s,p,n,rel:s-p}}
function recv(i){const L=layout(),h=L.holes[i];if(R.hcp==null||!h.hcp)return 0;const n=L.holes.length,ph=R.hcp*(n/18);const rank=[...L.holes].sort((a,b)=>a.hcp-b.hcp).indexOf(h)+1;const base=Math.floor(ph/n),rem=Math.round(ph-base*n);return base+(rank<=rem?1:0)}
function stbl(i){const H=hs(i);if(!H.done||R.hcp==null)return null;return Math.max(0,2+layout().holes[i].par+recv(i)-strokes(H))}
const relTxt=r=>r===0?'E':r>0?'+'+r:String(r);
function startRound(cid,li){const c=DATA.courses.find(x=>x.id===cid),L=c.layouts[li];const hc=$('plHcp')&&$('plHcp').value!==''?clamp(Math.round(+$('plHcp').value),0,54):null;
  R={c:cid,l:li,i:0,at:Date.now(),hcp:hc,h:L.holes.map(()=>({shots:[],pen:0,putts:null,done:false,ball:null,guess:false}))};store.set('lastHcp',hc);save();UI.tgt=null;UI.mode='measure';UI.club=null;UI.view=null;render()}

/* ---------------- rendering ---------------- */
const COL={bg:'#79a64f',rough:'#86b65a',fairway:'#a3d16a',tee:'#a3d16a',green:'#b9e683',bunker:'#f3e4b3',sand:'#f3e4b3',water:'#3e8fd1',water_hazard:'#3e8fd1',wood:'#2e6a3b',scrub:'#5e8f45'};
const ORDER=['wood','scrub','rough','fairway','tee','water','water_hazard','green','bunker','sand'];
let EL=null,svgK=1;
function frame(g){const o=g.tee,f=g.f,r=g.r;return{to:p=>{const d=sub(p,o);return[d[0]*r[0]+d[1]*r[1],-(d[0]*f[0]+d[1]*f[1])]},from:s=>add(o,add(mul(r,s[0]),mul(f,-s[1])))}}
function viewBox(h,g,F,ball){const pts=(UI.view==='ahead'?[ball,g.pin]:h.line.concat([ball])).map(F.to);let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const[x,y]of pts){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  x0-=35;x1+=35;if(UI.view==='ahead'&&x1-x0<80){const m=(x0+x1)/2;x0=m-40;x1=m+40}const k0=(x1-x0)/360;y0-=(UI.view==='ahead'?20:15)+90*k0;y1+=18+12*k0;let w=x1-x0,hh=y1-y0;const asp=1.45;if(hh/w<asp){const n=w*asp;y0-=(n-hh)/2;hh=n}else{const n=hh/asp;x0-=(n-w)/2;w=n}
  return[x0,y0,w,hh]}
const P=(F,pts)=>'M'+pts.map(p=>F.to(p).map(v=>v.toFixed(1)).join(' ')).join('L')+'Z';
function mapSVG(c,h,g,ball,pl){const F=frame(g),vb=viewBox(h,g,F,ball),k=vb[2]/360;svgK=k;
  const inV=q=>{const s=q.p.map(F.to);let a=1e9,b=-1e9,cc=1e9,d=-1e9;for(const[x,y]of s){a=Math.min(a,x);b=Math.max(b,x);cc=Math.min(cc,y);d=Math.max(d,y)}return!(b<vb[0]-20||a>vb[0]+vb[2]+20||d<vb[1]-20||cc>vb[1]+vb[3]+20)};
  let o=`<defs><pattern id="plStr" width="${(14*1).toFixed(1)}" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="7" fill="#fff" opacity=".07"/></pattern>
    <pattern id="plWd" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="4" fill="#3d7d47"/><circle cx="3.6" cy="3.6" r="1.8" fill="#4d9157"/></pattern></defs>
    <rect x="${vb[0]-50}" y="${vb[1]-50}" width="${vb[2]+100}" height="${vb[3]+100}" fill="${COL.bg}"/>`;
  const polys=c.polys.filter(inV);
  for(const t of ORDER)for(const q of polys)if(q.t===t){const d=P(F,q.p);
    if(t==='wood')o+=`<path d="${d}" fill="${COL.wood}"/><path d="${d}" fill="url(#plWd)"/>`;
    else if(t==='fairway'||t==='tee')o+=`<path d="${d}" fill="${COL[t]}" stroke="#93c15c" stroke-width="${(.8).toFixed(1)}"/><path d="${d}" fill="url(#plStr)"/>`;
    else if(t==='water'||t==='water_hazard')o+=`<path d="${d}" fill="${COL.water}" stroke="#a8d5f7" stroke-width="1.6"/>`;
    else if(t==='green')o+=`<path d="${d}" fill="${COL.green}" stroke="#5fa548" stroke-width="1.2"/>`;
    else if(t==='bunker'||t==='sand')o+=`<path d="${d}" fill="${COL.bunker}" stroke="#d8c07f" stroke-width=".8"/>`;
    else o+=`<path d="${d}" fill="${COL[t]||'#86b65a'}"/>`}
  for(const L of c.lines){const s=L.map(F.to);if(s.every(([x,y])=>x<vb[0]-20||x>vb[0]+vb[2]+20||y<vb[1]-20||y>vb[1]+vb[3]+20))continue;o+=`<path d="M${s.map(v=>v.map(n=>n.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="#3e8fd1" stroke-width="2"/>`}
  for(const t of c.trees){const[x,y]=F.to(t);if(x<vb[0]-8||x>vb[0]+vb[2]+8||y<vb[1]-8||y>vb[1]+vb[3]+8)continue;o+=`<circle cx="${(x+1.2).toFixed(1)}" cy="${(y+1.2).toFixed(1)}" r="4.2" fill="#000" opacity=".18"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#2e6a3b"/><circle cx="${(x-1).toFixed(1)}" cy="${(y-1).toFixed(1)}" r="1.9" fill="#4d9157"/>`}
  // hole line + yardage marks
  const hl=h.line.map(F.to);o+=`<path d="M${hl.map(v=>v.map(n=>n.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="${(1.2*k).toFixed(2)}" stroke-dasharray="${4*k} ${4*k}"/>`;
  const fs=11*k,txt=(x,y,t,cls='')=>`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${fs.toFixed(2)}" class="plt ${cls}" text-anchor="middle">${t}</text>`;
  for(const m of[100,150,200]){const q=onLineAt(h.line.slice().reverse(),g.pin,m);if(!q||dist(q,ball)<25)continue;const[x,y]=F.to(q);o+=`<circle cx="${x}" cy="${y}" r="${2.2*k}" fill="#fff" opacity=".85"/>`+txt(x+13*k,y+3.5*k,m,'sm')}
  // flag
  {const[x,y]=F.to(g.pin);o+=`<circle cx="${x}" cy="${y}" r="${2*k}" fill="#111"/><path d="M${x} ${y}V${y-22*k}" stroke="#fff" stroke-width="${1.4*k}"/><path d="M${x} ${y-22*k}l${11*k} ${3.5*k}l${-11*k} ${3.5*k}Z" fill="#ff5a4f"/>`}
  // plan
  if(pl&&pl.best){const b=pl.best,[ax,ay]=F.to(b.aim),[bx,by]=F.to(ball),[mx,my]=F.to(b.mean),ang=Math.atan2(my-by,mx-bx)*180/Math.PI;
    o+=`<ellipse cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" rx="${(b.sD*1.6).toFixed(1)}" ry="${(b.sS*1.6).toFixed(1)}" transform="rotate(${ang.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)})" fill="#FFD34D" fill-opacity=".18" stroke="#FFD34D" stroke-width="${1.3*k}" stroke-dasharray="${3*k} ${3*k}"/>
      <path d="M${bx} ${by}L${ax} ${ay}" stroke="#FFD34D" stroke-width="${2*k}" stroke-linecap="round"/><circle cx="${ax}" cy="${ay}" r="${3.5*k}" fill="none" stroke="#FFD34D" stroke-width="${1.6*k}"/>`}
  // measure target
  if(UI.tgt){const[tx,ty]=F.to(UI.tgt),[bx,by]=F.to(ball),[px,py]=F.to(g.pin);const d1=Math.round(dist(ball,UI.tgt)),d2=Math.round(dist(UI.tgt,g.pin));
    o+=`<path d="M${bx} ${by}L${tx} ${ty}L${px} ${py}" fill="none" stroke="#fff" stroke-width="${1.6*k}" stroke-dasharray="${5*k} ${3*k}"/><circle cx="${tx}" cy="${ty}" r="${5*k}" fill="none" stroke="#fff" stroke-width="${2*k}"/><circle cx="${tx}" cy="${ty}" r="${1.4*k}" fill="#fff"/>`+
      pill((bx+tx)/2,(by+ty)/2,d1+' m',k)+pill((tx+px)/2,(ty+py)/2,d2+' m',k)}
  // shots so far
  const H=hs();H.shots.forEach(s=>{const[a,b]=F.to(s.from),[x,y]=F.to(s.to);o+=`<path d="M${a} ${b}L${x} ${y}" stroke="#fff" stroke-opacity=".7" stroke-width="${1.3*k}"/><circle cx="${a}" cy="${b}" r="${2*k}" fill="#fff" opacity=".7"/>`});
  // ball
  {const[x,y]=F.to(ball);if(H.guess)o+=`<circle cx="${x}" cy="${y}" r="${9*k}" fill="none" stroke="#fff" stroke-width="${1.2*k}" stroke-dasharray="${2*k} ${2*k}"/>`;
   o+=`<circle cx="${x+.6*k}" cy="${y+.8*k}" r="${4.2*k}" fill="#000" opacity=".3"/><circle cx="${x}" cy="${y}" r="${4.2*k}" fill="#fff" stroke="#0b0f0d" stroke-width="${1.2*k}"/>`}
  if(UI.gps&&UI.gps.p){const[x,y]=F.to(UI.gps.p);o+=`<circle cx="${x}" cy="${y}" r="${Math.min(40,UI.gps.acc||8)}" fill="#3d9bff" opacity=".15"/><circle cx="${x}" cy="${y}" r="${4*k}" fill="#3d9bff" stroke="#fff" stroke-width="${1.5*k}"/>`}
  return{svg:`<svg id="plMap" viewBox="${vb.map(v=>v.toFixed(1)).join(' ')}" role="img" aria-label="Map of hole ${h.n}: ball, aim line and green">${o}</svg>`,F}}
function pill(x,y,t,k){const w=(t.length*6.6+12)*k,hh=17*k;return`<rect x="${(x-w/2).toFixed(1)}" y="${(y-hh/2).toFixed(1)}" width="${w.toFixed(1)}" height="${hh.toFixed(1)}" rx="${hh/2}" fill="#0b0f0d" opacity=".82"/><text x="${x.toFixed(1)}" y="${(y+4*k).toFixed(1)}" font-size="${(11.5*k).toFixed(2)}" class="plt" text-anchor="middle">${t}</text>`}

function greenDists(c,g,ball){if(!g.green){const d=Math.round(dist(ball,g.pin));return{f:null,m:d,b:null}}
  const u=unit(sub(g.pin,ball)),D=dist(ball,g.pin);let f=null,b=null;for(let s=Math.max(0,D-60);s<=D+60;s+=.5){const q=add(ball,mul(u,s));if(pip(q,g.green.p)){if(f==null)f=s;b=s}}
  return{f:f!=null?Math.round(f):null,m:Math.round(D),b:b!=null?Math.round(b):null}}
function aimWords(pl,c,g,ball){const b=pl.best,dAim=dist(b.aim,g.pin);
  if(b.k==='pin'){if(Math.abs(b.o)<1)return'at the flag';return`${Math.abs(b.o)} m ${b.o<0?'left':'right'} of the flag`}
  const lie=lieFast(c,g,b.aim),o=Math.abs(b.o),sd_=b.o<0?'left':'right';
  if(lie==='fairway')return o?`at the ${sd_} side of the fairway`:'down the middle of the fairway';
  if(lie==='green')return'onto the green';
  if(dAim<35)return`just short of the green${o?`, ${sd_} side`:''}`;
  return o?`aim ${o} m ${sd_} of the centre line`:'along the centre line'}
function riskLine(x){const n=x.N,L=x.lies,p=k=>Math.round(100*(L[k]||0)/n),out=[];
  for(const k of['water','bunker','trees'])if(p(k)>=8)out.push(`${p(k)}% ${k==='trees'?'in the trees':k==='water'?'in the water':'in a bunker'}`);return out.join(', ')}
function adviceHTML(c,h,g,ball,pl){if(!pl)return'';const b=pl.best;if(!b)return`<div class="card plAdv"><b>No club in your bag reaches from here.</b></div>`;
  const leave=Math.round(dist(b.mean,g.pin)),landLie=lieFast(c,g,b.mean),swing=b.cl.wedge&&!b.full?`, ${Math.round(b.d)} m ${b.d<30?'chip':'pitch'}`:'';
  let lines=[];const goingFor=b.k==='pin';
  if(!goingFor&&landLie!=='green'&&leave>=20){const nb=bag().filter(x=>x.T>=leave-6).sort((a,b_)=>a.T-b_.T)[0];lines.push(`Leaves about <b>${leave} m</b>${nb?`, a ${nb.name.toLowerCase()}`:''}.`)}
  const rk=riskLine(b);if(rk)lines.push(`Risk: ${rk}.`);
  if(Math.abs(b.cl.bias)>=4)lines.push(`Your ${b.cl.name.toLowerCase()} usually finishes ${Math.round(Math.abs(b.cl.bias))} m ${b.cl.bias>0?'right':'left'}; the aim allows for it.`);
  // compare with the most aggressive option
  const longest=pl.all.filter(x=>x.cl.T>b.cl.T+8).sort((x,y)=>x.exp-y.exp)[0];
  if(longest&&longest.exp-b.exp>=.05){const r2=riskLine(longest);lines.push(`${longest.cl.name}${r2?` brings ${r2}`:''}: costs ${(longest.exp-b.exp).toFixed(1)} shots on average.`)}
  const alts=[];const seen=new Set([b.cl.id]);for(const x of pl.all){if(seen.has(x.cl.id))continue;seen.add(x.cl.id);alts.push(x);if(alts.length>=2)break}
  return`<div class="card plAdv"><div class="lbl">Next shot</div><div class="plCue">${esc(b.cl.name)}${swing}, ${aimWords(pl,c,g,ball)}</div>
   <div class="plWhy">${lines.join(' ')}</div>
   <div class="plStat"><span>Expected to hole out <b>${b.exp.toFixed(1)}</b></span>${alts.map(x=>`<span>${esc(x.cl.name)} ${x.exp.toFixed(1)}</span>`).join('')}</div>
   <div class="lbl" style="font-size:12px;margin-top:6px">Club distances: ${esc(b.cl.src)}. Ellipse: where 3 in 4 of these shots land.</div></div>`}

function renderStart(el){setTimeout(head);const hist=store.get('playHist',[]),hcp=store.get('lastHcp',null);
  if(!DATA){el.innerHTML=`<div class="card"><div class="lbl">Loading course maps…</div></div>`;load().then(render).catch(e=>{el.innerHTML=`<div class="need"><b>Couldn't load the course maps.</b><div class="lbl">${esc(e.message)}</div></div>`});return}
  el.innerHTML=`<div class="plHero"><h2>Play a round</h2><p class="note">Pick the course. The app keeps score, shows where you are on each hole, guesses where your ball landed and suggests your next shot.</p></div>
   <div class="card"><div class="row"><label for="plHcp"><b>Playing handicap</b><div class="lbl">Optional, for Stableford points</div></label><input id="plHcp" type="number" inputmode="numeric" min="0" max="54" value="${hcp==null?'':hcp}" class="plIn"></div></div>
   ${DATA.courses.map(c=>`<div class="card plCourse"><h3>${esc(c.name)}</h3><div class="plLay">${c.layouts.map((L,i)=>`<button class="btn ${i===0?'pri':''}" data-st="${c.id}|${i}">${esc(L.name)} · par ${L.holes.reduce((a,h)=>a+h.par,0)}</button>`).join('')}</div></div>`).join('')}
   <button class="btn big" id="plBag" style="min-height:48px">Your bag and club distances</button>
   ${hist.length?`<div class="card"><b>Past rounds</b>${hist.slice(-8).reverse().map(r=>`<div class="row plHist"><span>${esc(new Date(r.at).toLocaleDateString())} · ${esc(r.name)}</span><b>${r.s} (${relTxt(r.rel)})${r.pts!=null?` · ${r.pts} pts`:''}</b></div>`).join('')}</div>`:''}
   <p class="note">Hole maps from OpenStreetMap (© OpenStreetMap contributors, ODbL). Par and stroke index as mapped there${''}; a few holes have estimated par.</p>`;
  el.querySelectorAll('[data-st]').forEach(b=>b.onclick=()=>{const[c,i]=b.dataset.st.split('|');startRound(c,+i)});$('plBag').onclick=openBag}

function render(){if(!EL)return;const el=EL;if(!R){renderStart(el);return}
  if(!DATA){el.innerHTML=`<div class="card"><div class="lbl">Loading course maps…</div></div>`;load().then(render).catch(e=>{el.innerHTML=`<div class="need"><b>Couldn't load the course maps.</b><div class="lbl">${esc(e.message)}</div></div>`});return}
  const c=course(),L=layout();if(!c||!L){R=null;save();renderStart(el);return}
  if(R.fin){renderCard(el,true);return}
  const h=hole(),H=hs(),g=holeGeo(c,h),ball=ballPos(),lie=lieFast(c,g,ball),gd=greenDists(c,g,ball),sc=scoreRel();
  if(UI.view==null)UI.view=dist(ball,g.pin)<130&&H.shots.length?'ahead':'hole';
  const onGreen=lie==='green'||gd.m<4;
  const pl=!H.done&&!onGreen?plan(c,h,ball,UI.club):null;
  const m=mapSVG(c,h,g,ball,pl);
  const st=strokes(H);
  el.innerHTML=`<div class="plTop"><button class="btn" id="plPrev" aria-label="Previous hole" ${R.i?'':'disabled'}>‹</button>
     <div class="plHole"><b>Hole ${h.n}</b><span>Par ${h.par}${h.est?'*':''}${h.hcp?` · SI ${h.hcp}`:''} · ${h.len} m</span></div>
     <button class="btn" id="plNext" aria-label="Next hole" ${R.i<L.holes.length-1?'':'disabled'}>›</button></div>
   <div class="plScore"><span>This hole <b>${st}</b>${R.hcp!=null&&recv(R.i)?` <i>+${recv(R.i)} stroke${recv(R.i)>1?'s':''}</i>`:''}</span><span>Round <b>${sc.n?relTxt(sc.rel):'–'}</b>${sc.n?` after ${sc.n}`:''}</span><button class="plLink" id="plCard">Scorecard</button></div>
   <div class="plMapWrap">${m.svg}
     <div class="plDist" aria-live="polite">${gd.f!=null?`<span><i>Front</i>${gd.f}</span>`:''}<span class="mid"><i>${g.green?'Centre':'Flag'}</i>${gd.m}</span>${gd.b!=null?`<span><i>Back</i>${gd.b}</span>`:''}</div>
</div>     <div class="plLie">${H.guess?'<b>Guessed spot.</b> Tap where your ball really is.':UI.mode==='place'?'<b>Tap where your ball is.</b>':`Ball ${lie==='green'?'on':'in'} the <b>${LIE_TXT[lie]}</b>. Tap the map to measure.`}</div>
     <div class="plMapBtns"><button id="plView">${UI.view==='ahead'?'Whole hole':'Zoom in'}</button><button id="plMove" aria-pressed="${UI.mode==='place'}">Move ball</button><button id="plGps">GPS</button></div>
   ${H.done?doneHTML(h,H):onGreen?greenHTML(H,gd):adviceHTML(c,h,g,ball,pl)+hitHTML(pl,H)}
   <div class="btns" style="margin-top:0"><button class="btn" id="plPen" ${H.done?'disabled':''}>Penalty +1${H.pen?` (${H.pen})`:''}</button><button class="btn" id="plUndo" ${H.shots.length||H.pen||H.putts!=null?'':'disabled'}>Undo</button><button class="btn" id="plEnd" style="margin-left:auto">End round</button></div>`;
  wire(c,h,g,ball,pl,m.F);head()}
function head(){const t=window.PLAY.title();if($('title')&&!$('pg-play').hidden){$('title').textContent=t[0];$('subline').textContent=t[1]}}
function hitHTML(pl,H){const B=bag(),sel=UI.club||(pl&&pl.best&&pl.best.cl.id);
  return`<div class="plClubs" role="group" aria-label="Club">${B.map(x=>`<button data-cl="${x.id}" aria-pressed="${x.id===sel}" class="${pl&&pl.best&&!UI.club&&pl.best.cl.id===x.id?'rec':''}">${esc(x.id)}<small>${Math.round(x.T)}</small></button>`).join('')}</div>
   ${UI.club?`<button class="plLink" id="plAuto" style="align-self:flex-start">Back to the suggested club</button>`:''}
   <div class="btns" style="margin-top:0"><button class="btn pri big" id="plHit" ${pl&&pl.best?'':'disabled'}>Hit ${pl&&pl.best?esc(pl.best.cl.name.toLowerCase()):''}</button><button class="btn" id="plIn">Holed it</button></div>`}
function greenHTML(H,gd){return`<div class="card plAdv"><div class="lbl">On the green, ${gd.m} m from the hole</div><div class="plCue">How many putts?</div>
   <div class="plPutts">${[1,2,3,4].map(n=>`<button class="btn ${n===2?'pri':''}" data-pt="${n}">${n}</button>`).join('')}</div>
   <div class="lbl" style="margin-top:6px">From ${gd.m} m an average club golfer takes ${lerpT(PUTT,gd.m).toFixed(1)} putts.</div></div>`}
function doneHTML(h,H){const s=strokes(H),d=s-h.par,w={'-3':'Albatross','-2':'Eagle','-1':'Birdie',0:'Par',1:'Bogey',2:'Double bogey'}[d]||(d>0?`+${d}`:`${d}`);
  const last=R.i>=layout().holes.length-1;
  return`<div class="card plAdv plDone"><div class="plCue">${w}: ${s} on a par ${h.par}</div><div class="lbl">${H.shots.length} shot${H.shots.length===1?'':'s'}, ${H.putts||0} putt${H.putts===1?'':'s'}${H.pen?`, ${H.pen} penalty`:''}${R.hcp!=null?` · ${stbl(R.i)} Stableford pts`:''}</div>
   <div class="btns"><button class="btn pri big" id="plGo">${last?'Finish round':'Next hole ›'}</button></div></div>`}
function wire(c,h,g,ball,pl,F){const H=hs();
  $('plPrev').onclick=()=>{R.i--;resetUI();save();render()};$('plNext').onclick=()=>{R.i++;resetUI();save();render()};
  $('plCard').onclick=()=>renderCard(EL,false);
  $('plView').onclick=()=>{UI.view=UI.view==='ahead'?'hole':'ahead';render()};
  $('plMove').onclick=()=>{UI.mode=UI.mode==='place'?'measure':'place';render()};
  $('plGps').onclick=()=>gps(c);
  const svg=$('plMap');svg.onclick=e=>{const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const s=pt.matrixTransform(svg.getScreenCTM().inverse()),p=F.from([s.x,s.y]);
    if(UI.mode==='place'||H.guess){placeBall(c,g,p);return}UI.tgt=UI.tgt&&dist(UI.tgt,p)<6*svgK?null:p;render()};
  if($('plPen'))$('plPen').onclick=()=>{H.pen++;(H.acts=H.acts||[]).push('pen');save();render()};
  $('plUndo').onclick=()=>undo();
  $('plEnd').onclick=()=>{const sc=scoreRel();if(!sc.n){if(R){R=null;save();render()}return}finish()};
  EL.querySelectorAll('[data-cl]').forEach(b=>b.onclick=()=>{UI.club=b.dataset.cl===UI.club?null:b.dataset.cl;render()});
  if($('plAuto'))$('plAuto').onclick=()=>{UI.club=null;render()};
  if($('plHit'))$('plHit').onclick=()=>hit(c,g,ball,pl);
  if($('plIn'))$('plIn').onclick=()=>{H.putts=0;H.shots.push({from:ball,to:g.pin,club:UI.club||(pl&&pl.best&&pl.best.cl.id)||'?',aim:g.pin});(H.acts=H.acts||[]).push('shot');H.ball=g.pin;H.guess=false;H.done=true;save();toast('In the hole!');render()};
  EL.querySelectorAll('[data-pt]').forEach(b=>b.onclick=()=>{H.putts=+b.dataset.pt;H.done=true;H.guess=false;save();render()});
  if($('plGo'))$('plGo').onclick=()=>{if(R.i>=layout().holes.length-1)finish();else{R.i++;resetUI();save();render();scrollTo(0,0)}}}
function resetUI(){UI.tgt=null;UI.mode='measure';UI.club=null;UI.view=null}
function hit(c,g,ball,pl){const H=hs(),b=pl&&pl.best;if(!b)return;
  H.shots.push({from:ball,club:b.cl.id,aim:b.aim,d:b.d,full:b.full&&(pl.lie0==='fairway'||dist(ball,g.tee)<30),to:b.mean,guess:true});(H.acts=H.acts||[]).push('shot');H.ball=b.mean;H.guess=true;UI.mode='place';UI.tgt=null;UI.club=null;
  const lie=lieFast(c,g,b.mean);UI.view=dist(b.mean,g.pin)<130?'ahead':'hole';save();render();
  toast(lie==='water'?'Best guess: in the water. Tap where it really is.':`Best guess: ${LIE_TXT[lie]}, ${Math.round(dist(b.mean,g.pin))} m left. Tap to correct.`)}
function placeBall(c,g,p){const H=hs(),last=H.shots[H.shots.length-1];
  if(last&&H.guess){last.to=p;last.guess=false;
    // learn this club's real distance and miss, full swings only
    if(last.full){const u=unit(sub(last.aim,last.from)),r=perpR(u),d=sub(p,last.from),al=d[0]*u[0]+d[1]*u[1],sd_=d[0]*r[0]+d[1]*r[1];
      if(al>15&&Math.abs(sd_)<80){const cs=store.get('clubOnCourse',{});(cs[last.club]=cs[last.club]||[]).push({along:al,side:sd_,at:Date.now()});cs[last.club]=cs[last.club].slice(-30);store.set('clubOnCourse',cs)}}}
  H.ball=p;H.guess=false;UI.mode='measure';UI.tgt=null;const lie=lieFast(c,g,p);if(lie==='green'||dist(p,g.pin)<130)UI.view='ahead';save();render()}
function undo(){const H=hs(),A=H.acts||(H.acts=[]);
  if(H.done&&H.putts){H.putts=null;H.done=false}
  else{const a=A.pop();if(a==='pen')H.pen=Math.max(0,H.pen-1);else if(H.shots.length){H.shots.pop();H.putts=null;H.done=false;H.ball=H.shots.length?H.shots[H.shots.length-1].to:null;H.guess=false}}
  UI.mode='measure';save();render()}
function gps(c){if(!navigator.geolocation){toast('No location on this device. Tap the map where your ball is.');UI.mode='place';render();return}
  toast('Finding you…');let done=false;const fail=m=>{if(done)return;done=true;UI.mode='place';render();toast(m)};
  setTimeout(()=>fail('Location is blocked here. Tap the map where your ball is.'),9000);
  try{navigator.geolocation.getCurrentPosition(pos=>{if(done)return;done=true;const la=pos.coords.latitude,lo=pos.coords.longitude,p=[(lo-c.lon)*c.kx,(la-c.lat)*c.ky],g=holeGeo(c,hole());
    UI.gps={p,acc:pos.coords.accuracy};if(dist(p,g.pin)>1500){toast(`You're ${(dist(p,g.pin)/1000).toFixed(1)} km from this hole. Tap the map instead.`);render();return}
    placeBall(c,g,p);toast(`Ball set to your position (±${Math.round(pos.coords.accuracy)} m)`)},
    e=>fail(e&&e.code===1?'Location is blocked in this viewer. Tap the map where your ball is.':'No GPS fix yet. Tap the map where your ball is.'),{enableHighAccuracy:true,timeout:8000,maximumAge:3000})}catch(e){fail('Location is blocked here. Tap the map where your ball is.')}}
function finish(){const c=course(),L=layout(),sc=scoreRel();let pts=null;if(R.hcp!=null){pts=0;R.h.forEach((H,i)=>{const p=stbl(i);if(p!=null)pts+=p})}
  const hist=store.get('playHist',[]);hist.push({at:R.at,name:`${c.short} ${L.name}`,s:sc.s,rel:sc.rel,n:sc.n,pts,putts:R.h.reduce((a,H)=>a+(H.done?H.putts||0:0),0)});store.set('playHist',hist.slice(-50));
  R.fin=true;save();render();scrollTo(0,0)}
function stats(){const L=layout(),c=course();let fw=0,fwN=0,gir=0,n=0,putts=0,pen=0;
  R.h.forEach((H,i)=>{if(!H.done)return;n++;const h=L.holes[i],g=holeGeo(c,h);putts+=H.putts||0;pen+=H.pen;
    if(h.par>3&&H.shots[0]){fwN++;if(lieFast(c,g,H.shots[0].to)==='fairway')fw++}
    const k=H.shots.findIndex(s=>lieFast(c,g,s.to)==='green'||dist(s.to,g.pin)<4);if(k>=0&&k+1+H.pen<=h.par-2)gir++});
  return{fw,fwN,gir,n,putts,pen}}
function renderCard(el,final){setTimeout(head);const L=layout(),sc=scoreRel(),st=stats(),hcp=R.hcp!=null;
  const half=(a,b)=>{let o='',sp=0,ss=0,pp=0,ok=true;for(let i=a;i<b&&i<L.holes.length;i++){const h=L.holes[i],H=R.h[i],s=H.done?strokes(H):null,d=s==null?null:s-h.par;sp+=h.par;if(s!=null)ss+=s;else ok=false;const p=stbl(i);if(p!=null)pp+=p;
      o+=`<tr data-gh="${i}" class="${i===R.i&&!final?'cur':''}"><td>${h.n}</td><td>${h.par}${h.est?'*':''}</td><td><span class="sc ${d==null?'':d<=-2?'eag':d===-1?'bir':d===0?'par':d===1?'bog':'dbl'}">${s==null?'–':s}</span></td><td>${H.done?H.putts||0:'–'}</td>${hcp?`<td>${p==null?'–':p}</td>`:''}</tr>`}
    return o+`<tr class="tot"><td>${a===0?(L.holes.length>9?'Out':'Total'):'In'}</td><td>${sp}</td><td>${ss||'–'}</td><td></td>${hcp?`<td>${pp}</td>`:''}</tr>`};
  const pts=hcp?R.h.reduce((a,H,i)=>a+(stbl(i)||0),0):null;
  el.innerHTML=`<div class="plHero"><div class="lbl">${esc(course().name)} · ${esc(L.name)}</div><h2>${final?'Round done: ':''}${sc.n?`${sc.s} (${relTxt(sc.rel)})`:'No holes yet'}</h2>${hcp?`<div class="lbl">${pts} Stableford points · playing handicap ${R.hcp}</div>`:''}</div>
   <div class="plTiles"><div><b>${st.putts}</b><span>putts</span></div><div><b>${st.fwN?Math.round(100*st.fw/st.fwN)+'%':'–'}</b><span>fairways</span></div><div><b>${st.n?st.gir+'/'+st.n:'–'}</b><span>greens in reg.</span></div><div><b>${st.pen}</b><span>penalties</span></div></div>
   <div class="card" style="padding:6px 8px"><table class="plTab"><thead><tr><th>Hole</th><th>Par</th><th>Score</th><th>Putts</th>${hcp?'<th>Pts</th>':''}</tr></thead><tbody>${half(0,9)}${L.holes.length>9?half(9,18):''}</tbody></table></div>
   ${clubLearn()}
   <div class="btns">${final?`<button class="btn pri big" id="plNew">New round</button>`:`<button class="btn pri big" id="plBack">Back to hole ${hole().n}</button>`}</div>`;
  if($('plBack'))$('plBack').onclick=()=>render();if($('plNew'))$('plNew').onclick=()=>{R=null;save();render()};
  if(!final)el.querySelectorAll('[data-gh]').forEach(tr=>tr.onclick=()=>{R.i=+tr.dataset.gh;resetUI();save();render()})}
function clubLearn(){const cs=store.get('clubOnCourse',{}),rows=CLUBS.filter(([id])=>cs[id]&&cs[id].length).map(([id,name])=>{const a=cs[id];return`<div class="row plHist"><span>${esc(name)}</span><b>${Math.round(mean(a.map(x=>x.along)))} m${a.length>1?`, usually ${Math.abs(Math.round(mean(a.map(x=>x.side))))} m ${mean(a.map(x=>x.side))>0?'right':'left'}`:''} · ${a.length} shot${a.length>1?'s':''}</b></div>`});
  return rows.length?`<div class="card"><b>What the app learned on the course</b>${rows.join('')}<div class="lbl" style="margin-top:4px">From shots where you corrected the landing spot. It blends these into the next advice.</div></div>`:''}

/* bag sheet */
function openBag(){let sc=$('plScrim');if(!sc){sc=document.createElement('div');sc.className='scrim';sc.id='plScrim';sc.innerHTML='<div class="sheet" role="dialog" aria-modal="true" aria-label="Your bag" id="plSheet"></div>';document.body.appendChild(sc);sc.onclick=e=>{if(e.target===sc)sc.hidden=true}}
  sc.hidden=false;const cfg=store.get('bag',{}),rs=rangeStats(),B=bag();
  $('plSheet').innerHTML=`<div class="row"><h2>Your bag</h2><button class="btn" id="plBagX">Done</button></div>
   <div class="lbl">Total distance (carry plus roll) of a normal full swing, in metres. Clubs with range data use your launch-monitor numbers unless you type a number here.</div>
   ${CLUBS.map(([id,name,T0])=>{const b=B.find(x=>x.id===id),on=!(cfg[id]&&cfg[id].off);return`<div class="row plBagRow"><label class="chk" style="flex:1"><input type="checkbox" data-bon="${id}" ${on?'checked':''}> ${esc(name)}</label>
     <span class="lbl" style="font-size:12px">${rs[id]&&rs[id].length>=3?'range':''}</span><input class="plIn" type="number" inputmode="numeric" data-bt="${id}" placeholder="${Math.round(b?b.T:T0)}" value="${cfg[id]&&cfg[id].t?cfg[id].t:''}" aria-label="${esc(name)} distance in metres"></div>`}).join('')}`;
  $('plBagX').onclick=()=>{sc.hidden=true;render()};
  $('plSheet').querySelectorAll('[data-bon]').forEach(x=>x.onchange=()=>{const c=store.get('bag',{});const id=x.dataset.bon;c[id]=Object.assign(c[id]||{},{off:!x.checked});store.set('bag',c)});
  $('plSheet').querySelectorAll('[data-bt]').forEach(x=>x.onchange=()=>{const c=store.get('bag',{});const id=x.dataset.bt,v=+x.value;c[id]=Object.assign(c[id]||{},{t:v>20&&v<350?v:0});store.set('bag',c)})}

window.PLAY={init(o){toast=o.toast||toast;onChange=o.onChange||onChange},
  enter(el){EL=el;render();load().catch(()=>{})},
  title(){const c=course(),L=layout();return R&&c?['Play',`${c.short} · ${L.name}`]:['Play','On the course']},
  _t:{plan,lieAt,holeGeo,E,bag,get R(){return R},get DATA(){return DATA},load,startRound,hit:()=>{const c=course(),h=hole(),g=holeGeo(c,h),b=ballPos();hit(c,g,b,plan(c,h,b,UI.club))},placeBall:p=>placeBall(course(),holeGeo(course(),hole()),p),UI}};
})();
