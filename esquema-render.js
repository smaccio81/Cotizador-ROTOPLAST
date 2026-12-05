/* esquema-render.js — Simple Clima
   Dibuja el esquema de instalación en SVG a partir del PROYECTO (los datos editables).
   Lo usan:
     · esquema.html → el editor (dibuja en pantalla y genera la imagen).
     · index.html   → regenera la imagen cuando se abre una cotización en otra PC
                      (en la nube se guarda el proyecto, que pesa pocos KB, no la imagen).

   Proyecto (v1):
   { v:1, amb:'Nave', room:{largo,ancho,alto}, roomSrc:{…medidas que mandó el cotizador},
     vista:'plan'|'lateral',
     units:[{uid,eid,cat,name,bodyW,bodyH,apW,apH,apR,apCirc,fa,q,
             wall:'top'|'bottom'|'left'|'right'|'ceiling'|null,
             t,      // 0..1 posición a lo largo de la pared (equipos de pared)
             fx,fy,  // 0..1 posición dentro del local (techo, portátil, ext. Sirocco)
             facing, placed}],
     elems:[{id,type:'arrow',x1,y1,x2,y2} | {id,type:'text',x,y,text}] } // en metros desde la esquina sup. izq.
*/
(function(G){
'use strict';

const VW=1100, VH=720;                       // lienzo virtual (la imagen sale a 2×)
const FONT="Montserrat,Arial,Helvetica,sans-serif";

const META={
  pw:        {label:'Pared',        col:'#1d4ed8', fill:'#dbeafe'},
  tc:        {label:'Techo',        col:'#1e3a8a', fill:'#e0e7ff'},
  si_siroco: {label:'Sirocco',      col:'#6d28d9', fill:'#ede9fe'},
  si_central:{label:'Central',      col:'#5b21b6', fill:'#f5f3ff'},
  ext_exa:   {label:'Ext. EXA',     col:'#b45309', fill:'#fef3c7'},
  ext_si:    {label:'Ext. Sirocco', col:'#c2410c', fill:'#ffedd5'},
  po:        {label:'Portátil',     col:'#0f766e', fill:'#ccfbf1'},
};
// Color Rotoplast: los equipos son color arena; P.colores==='tipo' vuelve a un color por tipo de equipo
const ROTO_COL='#7c5a1c', ROTO_FILL='#ecd3a0';
const META_ROTO=Object.fromEntries(Object.entries(META).map(([k,m])=>[k,{...m,col:ROTO_COL,fill:ROTO_FILL}]));
let PAL=META_ROTO;
const AIR_IN='#3b82f6', AIR_OUT='#ef4444', AIR_PO='#14b8a6';
const WALL_CATS=['pw','ext_exa','si_siroco','si_central'];
const WALLS=['top','bottom','left','right'];
const WALL_ANG={top:0,right:90,bottom:180,left:270};

const isExternal=u=>u.cat==='si_siroco'||u.cat==='si_central';
const isInFlow=u=>u.cat!=='ext_exa'&&u.cat!=='ext_si';
const onWall=u=>WALL_CATS.includes(u.cat)&&WALLS.includes(u.wall);
// Equipo de pared "suelto": posición libre en metros (mx,my; puede quedar fuera del local, ej. en un
// patio) y giro en grados (rot; 0 = sopla hacia el Sur, igual que uno colgado en la pared Norte).
const suelto=u=>WALL_CATS.includes(u.cat)&&u.wall==='free';
// Distancia (px) desde p hasta el borde del local en la dirección (dx,dy); si p está afuera, null.
function hastaPared(p,dx,dy,R){
  if(p.x<R.x-1||p.x>R.x+R.w+1||p.y<R.y-1||p.y>R.y+R.h+1) return null;
  const ts=[];
  if(dx>1e-9) ts.push((R.x+R.w-p.x)/dx); if(dx<-1e-9) ts.push((R.x-p.x)/dx);
  if(dy>1e-9) ts.push((R.y+R.h-p.y)/dy); if(dy<-1e-9) ts.push((R.y-p.y)/dy);
  return ts.length?Math.max(0,Math.min(...ts)):null;
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const n1=v=>Math.round(v*10)/10;
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ── Primitivas SVG ─────────────────────────────────────────────────────────── */
function rect(x,y,w,h,r,fill,stroke,sw,extra){
  return `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(Math.max(0,w))}" height="${n1(Math.max(0,h))}" rx="${r||0}" fill="${fill||'none'}" stroke="${stroke||'none'}" stroke-width="${sw||0}"${extra||''}/>`;
}
function circle(cx,cy,r,fill,stroke,sw,extra){
  return `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(Math.max(0,r))}" fill="${fill||'none'}" stroke="${stroke||'none'}" stroke-width="${sw||0}"${extra||''}/>`;
}
function line(x1,y1,x2,y2,col,sw,dash,extra){
  return `<line x1="${n1(x1)}" y1="${n1(y1)}" x2="${n1(x2)}" y2="${n1(y2)}" stroke="${col}" stroke-width="${sw||1}"${dash?` stroke-dasharray="${dash}"`:''} stroke-linecap="round"${extra||''}/>`;
}
function arrow(x1,y1,x2,y2,col,lw,dashed){
  const dx=x2-x1, dy=y2-y1, len=Math.hypot(dx,dy);
  if(len<5) return '';
  lw=lw||2;
  const a=Math.atan2(dy,dx), hl=lw>1.5?10:7, bx=x2-hl*0.8*Math.cos(a), by=y2-hl*0.8*Math.sin(a);
  return line(x1,y1,bx,by,col,lw,dashed?'5 4':'')
    +`<polygon points="${n1(x2)},${n1(y2)} ${n1(x2-hl*Math.cos(a-0.42))},${n1(y2-hl*Math.sin(a-0.42))} ${n1(x2-hl*Math.cos(a+0.42))},${n1(y2-hl*Math.sin(a+0.42))}" fill="${col}"/>`;
}
// Texto con halo blanco para que se lea sobre flechas y rayados.
function text(x,y,s,size,fill,o){
  o=o||{};
  const rot=o.rot?` transform="rotate(${o.rot} ${n1(x)} ${n1(y)})"`:'';
  const halo=o.halo===false?'':` paint-order="stroke" stroke="#fff" stroke-width="${o.haloW||3}" stroke-linejoin="round"`;
  return `<text x="${n1(x)}" y="${n1(y)}" font-family="${FONT}" font-size="${size}" font-weight="${o.w||700}" fill="${fill}" text-anchor="${o.anchor||'middle'}" dominant-baseline="${o.base||'central'}"${halo}${rot}>${esc(s)}</text>`;
}
// Punto local de un grupo rotado → coordenadas absolutas.
function toAbs(px,py,ang,lx,ly){
  const r=ang*Math.PI/180;
  return {x:px+lx*Math.cos(r)-ly*Math.sin(r), y:py+lx*Math.sin(r)+ly*Math.cos(r)};
}

/* ── Símbolos reutilizables ─────────────────────────────────────────────────── */
// Hélice de 3 palas (extractores y ventiladores)
function helice(cx,cy,r,col){
  let s=circle(cx,cy,r,'#fff',col,1.2);
  [0,120,240].forEach(a=>{
    s+=`<ellipse cx="${n1(cx)}" cy="${n1(cy-r*0.48)}" rx="${n1(r*0.26)}" ry="${n1(r*0.46)}" fill="${col}" opacity=".8" transform="rotate(${a} ${n1(cx)} ${n1(cy)})"/>`;
  });
  return s+circle(cx,cy,r*0.16,col);
}
// Turbina centrífuga (caracol): voluta + boca de salida hacia +y local
function caracol(cx,cy,r,col){
  return rect(cx,cy,r*0.95,r*1.05,1,'#fff',col,1.2)
    +circle(cx,cy,r,'#fff',col,1.4)
    +circle(cx,cy,r*0.55,'none',col,1,' stroke-dasharray="3 2"')
    +circle(cx,cy,r*0.18,col);
}
// Ventilador axial visto de arriba (4 palas)
function ventilador(cx,cy,r,col){
  let s=circle(cx,cy,r,'#fff',col,1.2);
  [45,135,225,315].forEach(a=>{
    s+=`<ellipse cx="${n1(cx)}" cy="${n1(cy-r*0.5)}" rx="${n1(r*0.22)}" ry="${n1(r*0.45)}" fill="${col}" opacity=".55" transform="rotate(${a} ${n1(cx)} ${n1(cy)})"/>`;
  });
  return s+circle(cx,cy,r*0.14,col);
}
// Rejilla de lamas (líneas paralelas dentro de un rectángulo)
function lamas(x,y,w,h,col,n,vertical){
  let s=rect(x,y,w,h,1,'#fff',col,0.8);
  for(let i=1;i<=n;i++){
    if(vertical){ const xx=x+w*i/(n+1); s+=line(xx,y+1.5,xx,y+h-1.5,col,0.8); }
    else        { const yy=y+h*i/(n+1); s+=line(x+1.5,yy,x+w-1.5,yy,col,0.8); }
  }
  return s;
}
// Tres flechas de aire en abanico, en coordenadas locales (salen hacia +y)
function flechasAire(x0,y0,ancho,largo,col,lw){
  const dx=ancho*0.32, ab=largo*0.14;
  return arrow(x0,y0,x0,y0+largo,col,lw)
    +arrow(x0-dx,y0,x0-dx-ab,y0+largo*0.82,col,lw*0.85)
    +arrow(x0+dx,y0,x0+dx+ab,y0+largo*0.82,col,lw*0.85);
}

/* ── Flujo de aire y alcance ────────────────────────────────────────────────── */
// Alcance en metros: el que se cargó a mano (alcM) o el de la ficha (fa). 0 = sin dato.
const alcDe=u=>(+u.alcM>0?+u.alcM:(+u.fa>0?+u.fa:0));
const fmtNum=v=>String(Math.round(v*10)/10).replace('.',',');
// Flujo en coordenadas locales (sale hacia +y). estilo 'flechas' (tres flechas) o 'abanico' (cono).
function flujo(x0,y0,ancho,largo,col,lw,estilo,grad){
  if(estilo!=='abanico') return flechasAire(x0,y0,ancho,largo,col,lw);
  const a=Math.max(ancho*0.42,4), b=a+Math.tan(14*Math.PI/180)*largo, y1=y0+largo;
  let s=`<path d="M${n1(x0-a)},${n1(y0)} L${n1(x0+a)},${n1(y0)} L${n1(x0+b)},${n1(y1)} L${n1(x0-b)},${n1(y1)}Z" fill="url(#${grad})"/>`;
  s+=line(x0-a,y0,x0-b,y1,col,1,'5 4',' opacity=".7"')+line(x0+a,y0,x0+b,y1,col,1,'5 4',' opacity=".7"');
  [-0.6,0,0.6].forEach(k=>{ const x=x0+b*k; s+=`<polygon points="${n1(x)},${n1(y1+2)} ${n1(x-6)},${n1(y1-8)} ${n1(x+6)},${n1(y1-8)}" fill="${col}"/>`; });
  return s;
}
// "Alcance ≈ X m" sobre la flecha central, siempre derecho (horizontal si el aire va de costado)
function txtAlc(px,py,ang,ly,alc,col,horizontal){
  const a=toAbs(px,py,ang,0,ly);
  return text(a.x,a.y,`Alcance ≈ ${fmtNum(alc)} m`,9,col,{rot:horizontal?0:-90,w:600});
}

/* ── Layout de planta ───────────────────────────────────────────────────────── */
function outward(u,SC){
  switch(u.cat){
    case 'pw':        return u.bodyH*SC+22;
    case 'ext_exa':   return Math.max(8,u.bodyH*SC)+Math.min(SC*1.5,50)+6;
    case 'si_siroco':
    case 'si_central':return Math.max(30,SC*0.5)+u.bodyH*SC+20;
    default:          return 0;
  }
}
// Cotas en cadena: el local y los sectores anexos que quedan a su costado (horizontal) o arriba/abajo (vertical)
function cadenas(P,L,A){
  const h=[[0,L]], v=[[0,A]], e=0.01;
  (P.sectores||[]).filter(x=>!x.oculto).forEach(x=>{
    const d=secDims(x), x0=+x.x||0, y0=+x.y||0;
    if(x0+d.w<=e||x0>=L-e) h.push([x0,x0+d.w]);
    if(y0+d.h<=e||y0>=A-e) v.push([y0,y0+d.h]);
  });
  h.sort((a,b)=>a[0]-b[0]); v.sort((a,b)=>a[0]-b[0]);
  return {h, v};
}
// Volumen climatizado como lo calcula el cotizador: local + sectores anexos (largo × ancho × alto)
function volTotal(P){
  const r=P.room||{}, sec=(P.sectores||[]);
  return {vol:(+r.largo||0)*(+r.ancho||0)*(+r.alto||0)+sec.reduce((t,x)=>t+(+x.largo||0)*(+x.ancho||0)*(+x.alto||0),0), n:sec.length};
}
function layout(P){
  const L=+P.room.largo||10, A=+P.room.ancho||6, H=+P.room.alto||3;
  const us=(P.units||[]).filter(u=>u.placed&&onWall(u));
  const ch=cadenas(P,L,A);
  const calc=SC=>{
    const out={top:0,bottom:0,left:0,right:0};
    us.forEach(u=>{ out[u.wall]=Math.max(out[u.wall],outward(u,SC)); });
    // sectores anexos pegados al local: se deja lugar para verlos
    (P.sectores||[]).filter(x=>!x.oculto).forEach(x=>{
      const d=secDims(x), x0=+x.x||0, y0=+x.y||0, e=30;
      if(x0<0) out.left=Math.max(out.left,-x0*SC+e);  if(x0+d.w>L) out.right=Math.max(out.right,(x0+d.w-L)*SC+e);
      if(y0<0) out.top=Math.max(out.top,-y0*SC+e);    if(y0+d.h>A) out.bottom=Math.max(out.bottom,(y0+d.h-A)*SC+e);
    });
    // equipos sueltos fuera del local (patio): se deja lugar para verlos
    (P.units||[]).filter(u=>u.placed&&suelto(u)).forEach(u=>{
      const e=(Math.max(u.bodyW||1,u.bodyH||1)+0.6)*SC+44, x=+u.mx||0, y=+u.my||0;   // +44: lugar para el nombre
      if(x<0) out.left=Math.max(out.left,-x*SC+e);  if(x>L) out.right=Math.max(out.right,(x-L)*SC+e);
      if(y<0) out.top=Math.max(out.top,-y*SC+e);    if(y>A) out.bottom=Math.max(out.bottom,(y-A)*SC+e);
    });
    // abajo queda lugar para el cuadro de caudales y la escala
    // con cotas en cadena va una línea más (el total), lejos del título
    return {ml:ch.v.length>1?Math.max(110,out.left+78):Math.max(80,out.left+48), mr:Math.max(60,out.right+20),
      mt:ch.h.length>1?Math.max(116,out.top+116):Math.max(80,out.top+48), mb:Math.max(volTotal(P).n?114:98,out.bottom+28), out};
  };
  // la escala más grande con la que entra todo (local + lo que queda afuera: sectores, patio, equipos de pared)
  const entra=sc=>{ const k=calc(sc); return L*sc<=VW-k.ml-k.mr && A*sc<=VH-k.mt-k.mb; };
  let lo=0.2, hi=Math.min((VW-140)/L,(VH-140)/A);
  if(entra(hi)) lo=hi; else for(let i=0;i<40;i++){ const mid=(lo+hi)/2; if(entra(mid)) lo=mid; else hi=mid; }
  let SC=lo; const m=calc(SC);
  const w=L*SC, h=A*SC, maxW=VW-m.ml-m.mr, maxH=VH-m.mt-m.mb;
  return {x:m.ml+(maxW-w)/2, y:m.mt+(maxH-h)/2, w, h, wm:L, hm:A, alto:H, SC, out:m.out};
}
/* ── Sectores anexos ────────────────────────────────────────────────────────────
   Espacio contiguo que sirve el mismo sistema por conducto (vestidores, depósitos…).
   sector: {id, nom, largo, ancho, alto, x, y (m: esquina sup. izq. respecto del local), rot (0|90), oculto} */
function secDims(x){ const r=(+x.rot||0)%180===90; return {w:r?(+x.ancho||1):(+x.largo||1), h:r?(+x.largo||1):(+x.ancho||1)}; }
function sectoresPlan(P,R,sel){
  return (P.sectores||[]).filter(x=>!x.oculto).map(x=>{
    const d=secDims(x), X=R.x+(+x.x||0)*R.SC, Y=R.y+(+x.y||0)*R.SC, w=d.w*R.SC, h=d.h*R.SC, on=x.id===sel;
    const fs=clamp(Math.min(w,h)*0.13,8,12);
    let g=rect(X,Y,w,h,0,'#f1f5f9',on?'#ca8a04':'#1a2030',on?3:2);
    g+=text(X+w/2,Y+h/2-fs*0.7,x.nom||'Sector anexo',fs,'#475569');
    g+=text(X+w/2,Y+h/2+fs*0.7,`${fmtNum(+x.largo||0)} × ${fmtNum(+x.ancho||0)} m`,Math.max(7,fs*0.85),'#64748b',{w:600});
    return `<g class="s" data-sid="${esc(x.id)}">${g}</g>`;
  }).join('');
}
function unitPos(u,R){
  if(suelto(u)) return {x:R.x+(+u.mx||0)*R.SC, y:R.y+(+u.my||0)*R.SC};
  if(onWall(u)){
    const t=clamp(u.t==null?0.5:u.t,0,1);
    switch(u.wall){
      case 'top':    return {x:R.x+R.w*t, y:R.y};
      case 'bottom': return {x:R.x+R.w*t, y:R.y+R.h};
      case 'left':   return {x:R.x,       y:R.y+R.h*t};
      case 'right':  return {x:R.x+R.w,   y:R.y+R.h*t};
    }
  }
  return {x:R.x+R.w*clamp(u.fx==null?0.5:u.fx,0,1), y:R.y+R.h*clamp(u.fy==null?0.5:u.fy,0,1)};
}
// Posición horizontal (0..1) del equipo en la vista lateral (corte Norte→Sur visto desde el Este)
function planFrac(u,largo){
  if(suelto(u)) return (+u.mx||0)/(largo||10);
  if(onWall(u)){
    if(u.wall==='top'||u.wall==='bottom') return u.t==null?0.5:u.t;
    return u.wall==='left'?0:1;
  }
  return u.fx==null?0.5:u.fx;
}

/* ── Equipos en planta ──────────────────────────────────────────────────────── */
// Todos los equipos de pared se dibujan como si estuvieran en la pared NORTE
// (pared sobre el eje x, interior hacia +y) y se rotan a su pared.
function unitPlan(u,R,sel,labels,o){
  o=o||{};
  const m=PAL[u.cat]||PAL.pw, SC=R.SC, p=unitPos(u,R);
  const roomMin=Math.min(R.w,R.h), alc=alcDe(u), est=o.flujo||'flechas', verAlc=o.verAlc!==false;
  let g='', lbl=null, alcLbl='';
  // sin flecha de aire: ocultada a mano, o con un ducto saliendo de su boca (el aire lo muestran las rejillas)
  const sinFl=!!u.sinFlecha||!!(o.conDucto&&o.conDucto.has(u.uid));
  const short=u.name.replace('Extractor ','').replace(' Touch','').replace(' Std','').replace('Portatil ','');

  if(onWall(u)||suelto(u)){
    const libre=suelto(u), ang=libre?(+u.rot||0):WALL_ANG[u.wall];
    const ar=ang*Math.PI/180, dirx=-Math.sin(ar), diry=Math.cos(ar);   // hacia dónde sopla
    // texto del alcance: horizontal si el aire va de costado; nombre: vertical solo en paredes Este/Oeste
    const vertical=libre?Math.abs(dirx)>0.7:(u.wall==='left'||u.wall==='right');
    const lblVert=!libre&&vertical;
    // hasta dónde puede llegar el aire: la pared de enfrente (suelto: el borde del local en su dirección)
    const profDe=(base)=>{ if(!libre) return (vertical?R.w:R.h)-base;
      const d=hastaPared(p,dirx,diry,R); return d==null?Math.max(R.w,R.h)*2:Math.max(10,d-base); };
    const bW=Math.max(u.bodyW*SC,10), bD=Math.max(u.bodyH*SC,8);
    const aW=Math.max((u.apW>0?u.apW:u.apR*2)*SC,8);
    let s='', lblY;
    if(u.cat==='pw'){
      const BAR=clamp(bD*0.15,5,12), pad=clamp(Math.min(bW,bD)*0.16,3,9);
      s+=rect(-bW/2,-bD,bW,bD,3,`url(#h_pw)`,m.col,1.5);                 // gabinete con paneles (rayado)
      s+=rect(-bW/2+pad,-bD+pad,bW-2*pad,bD-pad,2,m.fill,m.col,0.8);       // interior
      s+=ventilador(0,-bD/2+pad/2,Math.min(bW-2*pad,bD-pad)*0.36,m.col);
      s+=rect(-aW/2,-BAR/2,aW,BAR,2,m.col);                                // boca de inyección
      // a escala: hasta donde llega el aire, o hasta la pared de enfrente si el local es más corto
      const prof=profDe(BAR/2+6);
      const L=alc>0?clamp(alc*SC,10,prof):roomMin*0.35;
      if(!sinFl) s+=flujo(0,BAR/2+2,aW,L,AIR_IN,2,est,'gFan_in');
      if(!sinFl&&alc>0&&verAlc) alcLbl=txtAlc(p.x,p.y,ang,BAR/2+2+L*0.55,alc,'#1d4ed8',vertical);
      lblY=-bD-11;
    } else if(u.cat==='ext_exa'){
      const BD=Math.max(8,u.bodyH*SC), BAR=clamp(aW*0.08,4,10), len=Math.min(SC*1.5,50);
      s+=rect(-aW/2,-BD,aW,BD,2,m.fill,m.col,1.5);                         // carcasa
      s+=helice(0,-BD/2,Math.min(aW,BD)*0.42,m.col);
      s+=lamas(-aW/2,-BAR/2,aW,BAR,m.col,0);                               // persiana sobre la pared
      [-0.28,0,0.28].forEach(k=>{ s+=arrow(aW*k,-BD-2,aW*k,-BD-2-len,AIR_OUT,2); });
      lblY=BAR/2+11;                                                       // etiqueta del lado de adentro
    } else { // si_siroco / si_central (exteriores, con conducto)
      // suelto (en un patio): sin el tramo de conducto hasta la pared, la boca queda en el frente del equipo
      const GAP=libre?Math.max(6,SC*0.15):Math.max(30,SC*0.5), central=u.cat==='si_central';
      const pad=clamp(Math.min(bW,bD)*0.13,3,10), dW=Math.min(aW,bW*0.8);
      s+=rect(-dW/2,-GAP-1,dW,GAP+1,0,'#f1f5f9',m.col,1.2);               // conducto
      s+=line(-dW/2,-GAP*0.5,dW/2,-GAP*0.5,m.col,0.6,'3 2');
      s+=rect(-bW/2,-GAP-bD,bW,bD,4,`url(#h_${u.cat})`,m.col,2);
      s+=rect(-bW/2+pad,-GAP-bD+pad,bW-2*pad,bD-2*pad,3,m.fill,m.col,0.8);
      const r=Math.min(bW,bD)*(central?0.3:0.26);
      s+= central ? ventilador(0,-GAP-bD/2,r,m.col) : caracol(-r*0.3,-GAP-bD/2-r*0.1,r,m.col);
      s+=rect(-dW/2,-5,dW,10,2,m.col);                                     // boca en la pared
      // la ficha dice "depende del ducto": sin alcance cargado a mano se dibuja una flecha de referencia
      // con un ducto dibujado desde su boca, el aire lo muestran el ducto y sus rejillas
      if(!sinFl){
        const prof=profDe(12);
        const L=alc>0?clamp(alc*SC,10,prof):Math.min(roomMin*(central?0.4:0.35),prof);
        s+=flujo(0,7,dW,L,AIR_IN,central?2.5:2,est,'gFan_in');
        if(alc>0&&verAlc) alcLbl=txtAlc(p.x,p.y,ang,7+L*0.55,alc,'#1d4ed8',vertical);
      }
      lblY=-GAP-bD-11;
    }
    g+=`<g transform="translate(${n1(p.x)},${n1(p.y)}) rotate(${n1(ang)})">${s}</g>`;
    const a=toAbs(p.x,p.y,ang,0,lblY);
    lbl=text(a.x,a.y,short,9,m.col,{rot:lblVert?-90:0});
  } else if(u.cat==='tc'){
    const b=Math.max(u.bodyW*SC,14), hw=b/2, st=clamp(b*0.2,4,14);
    g+=rect(p.x-hw,p.y-hw,b,b,4,m.fill,m.col,2);
    // cuatro bocas con lamas
    g+=lamas(p.x-hw+st,p.y-hw+1.5,b-2*st,st-2,m.col,2,true);
    g+=lamas(p.x-hw+st,p.y+hw-st+0.5,b-2*st,st-2,m.col,2,true);
    g+=lamas(p.x-hw+1.5,p.y-hw+st,st-2,b-2*st,m.col,2,false);
    g+=lamas(p.x+hw-st+0.5,p.y-hw+st,st-2,b-2*st,m.col,2,false);
    const r=Math.min(u.apCirc?u.apR*SC:Math.max(u.apW,u.apH)*SC/2, hw-st-2);
    g+=circle(p.x,p.y,Math.max(r,3),m.col+'33',m.col,1.5)+circle(p.x,p.y,Math.max(r,3)*0.35,m.col);
    const ducto=sinFl;   // con ducto, el aire sale por las rejillas
    const len=ducto?0:(alc>0?Math.max(alc*SC,12):clamp(SC*3,18,70));
    if(!ducto){
      if(est==='abanico') g=circle(p.x,p.y,hw+2+len,'url(#gRad_in)','#3b82f6',1,' stroke-dasharray="5 4" opacity=".8"')+g;
      [[0,-1],[0,1],[1,0],[-1,0]].forEach(([dx,dy])=>{
        g+=arrow(p.x+dx*(hw+2),p.y+dy*(hw+2),p.x+dx*(hw+2+len),p.y+dy*(hw+2+len),AIR_IN,1.8);
      });
      if(alc>0&&verAlc) alcLbl=text(p.x+hw+2+len*0.5,p.y-10,`Alcance ≈ ${fmtNum(alc)} m`,9,'#1d4ed8',{w:600});
    }
    lbl=text(p.x,p.y-hw-len-9,u.name.replace('Techo','').trim(),9,m.col);
  } else if(u.cat==='ext_exa'){ // montado en techo (con adaptador)
    const aW=Math.max(Math.max(u.apW,u.apH)*SC,14), hw=aW/2;
    g+=rect(p.x-hw,p.y-hw,aW,aW,4,m.fill,m.col,2);
    g+=helice(p.x,p.y,hw*0.62,m.col);
    [[0,-1],[0,1],[1,0],[-1,0]].forEach(([dx,dy])=>{
      g+=arrow(p.x+dx*(hw+22),p.y+dy*(hw+22),p.x+dx*(hw+3),p.y+dy*(hw+3),AIR_OUT,1.6);
    });
    lbl=text(p.x,p.y+hw+30,short,9,m.col);
  } else if(u.cat==='ext_si'){
    const r=Math.max(14,(u.apCirc?u.apR:Math.max(u.apW,u.apH)/2)*SC*0.7);
    if(WALLS.includes(u.wall)){
      const o={top:[0,-1],bottom:[0,1],left:[-1,0],right:[1,0]}[u.wall];
      const w=u.wall==='top'?{x:p.x,y:R.y}:u.wall==='bottom'?{x:p.x,y:R.y+R.h}:u.wall==='left'?{x:R.x,y:p.y}:{x:R.x+R.w,y:p.y};
      g+=line(p.x,p.y,w.x,w.y,m.col,Math.max(4,r*0.5),'',' opacity=".25"');
      g+=line(p.x,p.y,w.x,w.y,m.col,1.5,'5 4');
      g+=arrow(w.x,w.y,w.x+o[0]*32,w.y+o[1]*32,AIR_OUT,2);
    }
    g+=`<g transform="translate(${n1(p.x)},${n1(p.y)})">${caracol(-r*0.15,-r*0.1,r,m.col)}</g>`;
    lbl=text(p.x,p.y+r+12,short,8,m.col);
  } else if(u.cat==='po'){
    const ang=WALL_ANG[u.facing]||0;
    const bW=Math.max(u.bodyW*SC,14), bD=Math.max(u.bodyH*SC,10);
    // hasta la pared hacia la que sopla
    const hasta={top:p.y-R.y, bottom:R.y+R.h-p.y, left:p.x-R.x, right:R.x+R.w-p.x}[u.facing||'top']-bD/2-4;
    const faLen=alc>0?clamp(alc*SC,10,Math.max(10,hasta)):roomMin*0.3;
    let s=rect(-bW/2,-bD/2,bW,bD,4,m.fill,m.col,2);
    s+=lamas(-bW/2+3,-bD/2+3,bW-6,bD*0.3,m.col,Math.max(2,Math.round(bW/9)),true);   // frente (rejilla)
    s+=rect(-bW/2+3,bD/2-bD*0.38,bW-6,bD*0.3,2,'url(#h_po)',m.col,0.6);               // panel trasero
    // las flechas salen por el frente (−y local): se espejan
    if(!sinFl) s+=`<g transform="translate(0,${n1(-bD/2-2)}) scale(1,-1)">${flujo(0,0,bW,faLen,AIR_PO,2,est,'gFan_po')}</g>`;
    g+=`<g transform="translate(${n1(p.x)},${n1(p.y)}) rotate(${ang})">${s}</g>`;
    if(!sinFl&&alc>0&&verAlc) alcLbl=txtAlc(p.x,p.y,ang,-(bD/2+2+faLen*0.55),alc,'#0f766e',u.facing==='left'||u.facing==='right');
    const a=toAbs(p.x,p.y,ang,0,bD/2+11);
    lbl=text(a.x,a.y,u.name.replace('Portatil ','').replace('ROTO ','R'),8,m.col);
  }
  // La etiqueta va aparte (encima de todo) y se puede arrastrar: corrimiento lblDx/lblDy.
  if(alcLbl&&labels) labels.push(`<g class="alc">${alcLbl}</g>`);
  if(lbl&&labels) labels.push(`<g class="l" data-lbl="${esc(u.uid)}" transform="translate(${n1(u.lblDx||0)},${n1(u.lblDy||0)})">${lbl}</g>`);
  return `<g class="u" data-uid="${esc(u.uid)}"${sel?' filter="url(#selGlow)"':''}>${g}</g>`;
}

/* ── Local, cotas, rosa de vientos, escala y balance ────────────────────────── */
function gridStep(SC){ return [1,2,5,10,20].find(s=>s*SC>=14)||50; }
// Plano de fondo en metros: bg={url, w,h (px de la imagen), mpp (metros por px), x,y (m desde la esquina sup. izq. del local), op}
function bgRect(bg,R){
  const mpp=+bg.mpp>0?+bg.mpp:R.wm/(bg.w||1);
  return {x:R.x+(+bg.x||0)*R.SC, y:R.y+(+bg.y||0)*R.SC, w:(bg.w||1)*mpp*R.SC, h:(bg.h||1)*mpp*R.SC};
}
function roomPlan(R,bg,P){
  let s='';
  const conBg=!!(bg&&bg.url);
  s+=rect(R.x,R.y,R.w,R.h,0,'#f8fafc');
  if(conBg){ const b=bgRect(bg,R); s+=`<image href="${bg.url}" x="${n1(b.x)}" y="${n1(b.y)}" width="${n1(b.w)}" height="${n1(b.h)}" preserveAspectRatio="none" opacity="${bg.op==null?0.35:bg.op}"/>`; }
  if(!conBg){   // con plano de fondo la cuadrícula ensucia: se omite
    const st=gridStep(R.SC);
    for(let x=st;x<R.wm;x+=st) s+=line(R.x+x*R.SC,R.y,R.x+x*R.SC,R.y+R.h,'#e2e8f0',0.6);
    for(let y=st;y<R.hm;y+=st) s+=line(R.x,R.y+y*R.SC,R.x+R.w,R.y+y*R.SC,'#e2e8f0',0.6);
  }
  s+=rect(R.x,R.y,R.w,R.h,0,'none','#1a2030',3);
  // cotas generales (la orientación la da la rosa de los vientos)
  const fs=Math.max(11,Math.min(14,Math.round(R.SC*0.22)));
  const yc=R.y-R.out.top-26, xc=R.x-R.out.left-30;
  // en cadena con los sectores anexos de los costados, y el total por fuera
  const ch=cadenas(P||{},R.wm,R.hm), SC=R.SC;
  ch.h.forEach(([a,b])=>{ s+=cota(R.x+a*SC,yc,R.x+b*SC,yc,fmtM(b-a),fs,false); });
  if(ch.h.length>1){ const a=ch.h[0][0], b=Math.max(...ch.h.map(i=>i[1])); s+=cota(R.x+a*SC,yc-30,R.x+b*SC,yc-30,'Total '+fmtM(b-a),fs,false); }
  ch.v.forEach(([a,b])=>{ s+=cota(xc,R.y+a*SC,xc,R.y+b*SC,fmtM(b-a),fs,true); });
  if(ch.v.length>1){ const a=ch.v[0][0], b=Math.max(...ch.v.map(i=>i[1])); s+=cota(xc-30,R.y+a*SC,xc-30,R.y+b*SC,'Total '+fmtM(b-a),fs,true); }
  return s;
}
function fmtM(v){ return String(Math.round(v*100)/100).replace('.',',')+' m'; }
function cota(x1,y1,x2,y2,txt,fs,vert){
  const c='#334155';
  let s=line(x1,y1,x2,y2,c,1);
  if(vert){ s+=line(x1-5,y1,x1+5,y1,c,1)+line(x2-5,y2,x2+5,y2,c,1); s+=text(x1-9,(y1+y2)/2,txt,fs,c,{rot:-90}); }
  else    { s+=line(x1,y1-5,x1,y1+5,c,1)+line(x2,y2-5,x2,y2+5,c,1); s+=text((x1+x2)/2,y1-10,txt,fs,c); }
  return s;
}
function compass(P){
  if(P&&P.sinNorte) return '';
  const cx=VW-40, cy=42, r=22, a=normA(+(P&&P.norte)||0), ar=a*Math.PI/180;
  return circle(cx,cy,r,'#fff','#cbd5e1',1.5)
    +`<g transform="rotate(${n1(a)} ${cx} ${cy})">`
    +`<polygon points="${cx},${cy-r+4} ${cx+6},${cy} ${cx},${cy-3} ${cx-6},${cy}" fill="#e74c3c"/>`
    +`<polygon points="${cx},${cy+r-4} ${cx+6},${cy} ${cx},${cy+3} ${cx-6},${cy}" fill="#94a3b8"/></g>`
    +text(cx+Math.sin(ar)*(r+9),cy-Math.cos(ar)*(r+9),'N',11,'#e74c3c');
}
// Nombre de cada pared según dónde quedó el norte (8 rumbos). Sin norte: arriba/abajo/izquierda/derecha
const normA=a=>((a%360)+360)%360;
const DIR8=['N','NE','E','SE','S','SO','O','NO'], DIR8L=['Norte','Noreste','Este','Sureste','Sur','Suroeste','Oeste','Noroeste'];
function wallName(P,w,corto){
  if(!(w in WALL_ANG)) return '';
  if(P&&P.sinNorte) return corto?'':{top:'de arriba',bottom:'de abajo',left:'izquierda',right:'derecha'}[w];
  const i=Math.round(normA(WALL_ANG[w]-(+(P&&P.norte)||0))/45)%8;
  return corto?DIR8[i]:DIR8L[i];
}
function scaleBar(x,y,SC){
  const m=SC>80?1:SC>30?2:SC>15?5:SC>6?10:20, px=m*SC, c='#475569';
  return rect(x,y-3,px/2,6,0,c)+rect(x+px/2,y-3,px/2,6,0,'#fff',c,1)+rect(x,y-3,px,6,0,'none',c,1)
    +text(x,y+13,'0',8,c,{w:600})+text(x+px,y+13,m+' m',8,c,{w:600});
}
const BAL_W=230;
// ¿De qué lado va el cuadro de caudales? Donde menos equipos de la pared Sur (y sus flechas) caen.
function ladoBalance(us,R){
  const choques=(x0,x1)=>us.filter(u=>onWall(u)&&u.wall==='bottom').filter(u=>{
    const p=unitPos(u,R), hw=Math.max(u.bodyW,u.apW||0,u.apR*2||0)*R.SC/2+8;
    return p.x+hw>x0 && p.x-hw<x1;
  }).length;
  return choques(VW-BAL_W-12,VW-12)<choques(12,BAL_W+12)?'right':'left';
}
function balance(us,lado,P){
  let inj=0,ext=0;
  us.forEach(u=>{ if(isInFlow(u)) inj+=(+u.q||0); else ext+=(+u.q||0); });
  if(!inj&&!ext) return '';
  // con sectores anexos, arriba va el volumen total (local + anexos), el mismo que usa el cotizador
  const vt=P?volTotal(P):{n:0}, dv=vt.n?16:0;
  const bx=lado==='right'?VW-BAL_W-12:12, by=VH-82-dv, f=v=>v.toLocaleString('es-AR'), bal=inj-ext;
  const t=(y,s,c)=>text(bx+12,by+y+dv,s,10,c,{anchor:'start',halo:false});
  return rect(bx,by,BAL_W,70+dv,7,'rgba(13,27,46,.9)')
    +(vt.n?text(bx+12,by+16,`Volumen: ${f(Math.round(vt.vol))} m³ (local + ${vt.n} anexo${vt.n>1?'s':''})`,10,'#e2e8f0',{anchor:'start',halo:false}):'')
    +t(16,`Inyección:  ${f(inj)} m³/h`,'#93c5fd')+t(32,`Extracción: ${f(ext)} m³/h`,'#fca5a5')
    +t(48,`Balance:    ${bal>=0?'+':''}${f(bal)} m³/h`,bal>=0?'#86efac':'#fca5a5')
    +text(bx+12,by+62+dv,vt.n?'VOLUMEN Y CAUDAL':'CAUDAL',7,'#64748b',{anchor:'start',halo:false});
}
/* ── Ductos, rejillas y cotas ───────────────────────────────────────────────────
   ducto: {id,type:'ducto',kind:'iny'|'ret'|'agua',pts:[{x,y}] (m),ancho (m),seccion:'800 × 600',rej:[s (m desde el inicio)]}
   cota:  {id,type:'cota',pts:[a,b] (m),off (m, corrimiento de la línea de medida)} */
const DKIND={
  iny: {col:'#2563eb', fill:'#dbeafe', lbl:'Inyección'},
  ret: {col:'#dc2626', fill:'#fee2e2', lbl:'Retorno / extracción'},
  agua:{col:'#0891b2', fill:'#cffafe', lbl:'Agua / drenaje'},
};
function pathLen(pts){ let L=0; for(let i=1;i<(pts||[]).length;i++) L+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y); return L; }
// Punto y dirección a s metros del inicio del recorrido
function pointAt(pts,s){
  let acc=0;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1], b=pts[i], L=Math.hypot(b.x-a.x,b.y-a.y);
    if(!L) continue;
    if(s<=acc+L||i===pts.length-1){ const t=clamp((s-acc)/L,0,1); return {x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t, ux:(b.x-a.x)/L, uy:(b.y-a.y)/L}; }
    acc+=L;
  }
  return pts[0]?{x:pts[0].x,y:pts[0].y,ux:1,uy:0}:{x:0,y:0,ux:1,uy:0};
}
// Punto del recorrido más cercano a (x,y): {s, d (distancia), x, y, i (tramo)}
function projOnPath(pts,x,y){
  let best=null, acc=0;
  for(let i=1;i<(pts||[]).length;i++){
    const a=pts[i-1], b=pts[i], dx=b.x-a.x, dy=b.y-a.y, L2=dx*dx+dy*dy, L=Math.sqrt(L2);
    const t=L2?clamp(((x-a.x)*dx+(y-a.y)*dy)/L2,0,1):0, px=a.x+dx*t, py=a.y+dy*t, d=Math.hypot(x-px,y-py);
    if(!best||d<best.d) best={s:acc+L*t, d, x:px, y:py, i};
    acc+=L;
  }
  return best;
}
// Ángulo legible (nunca cabeza abajo) para un texto a lo largo de un tramo
const angLegible=(ux,uy)=>{ let a=Math.atan2(uy,ux)*180/Math.PI; if(a>90) a-=180; if(a<=-90) a+=180; return a; };
const cheuron=(x,y,ux,uy,sz,col)=>{
  const nx=-uy, ny=ux;
  return `<polyline points="${n1(x-ux*sz-nx*sz*0.8)},${n1(y-uy*sz-ny*sz*0.8)} ${n1(x)},${n1(y)} ${n1(x-ux*sz+nx*sz*0.8)},${n1(y-uy*sz+ny*sz*0.8)}" fill="none" stroke="${col}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
};
function ductoSVG(el,R,sel,borrador){
  const k=DKIND[el.kind]||DKIND.iny, M=(el.pts||[]).map(p=>({x:R.x+p.x*R.SC, y:R.y+p.y*R.SC}));
  if(M.length<2) return M.length?circle(M[0].x,M[0].y,4,k.col):'';
  const agua=el.kind==='agua';
  const W=agua?3:Math.max(6,(+el.ancho||0.6)*R.SC);
  const d='M'+M.map(p=>`${n1(p.x)},${n1(p.y)}`).join(' L');
  let s='';
  if(agua){
    s+=`<path d="${d}" fill="none" stroke="${k.col}" stroke-width="3" stroke-dasharray="9 4" stroke-linejoin="round" stroke-linecap="round"/>`;
  } else {
    s+=`<path d="${d}" fill="none" stroke="${k.col}" stroke-width="${n1(W+3)}" stroke-linejoin="round"/>`;
    s+=`<path d="${d}" fill="none" stroke="${k.fill}" stroke-width="${n1(W)}" stroke-linejoin="round"/>`;
    s+=`<path d="${d}" fill="none" stroke="${k.col}" stroke-width=".8" stroke-dasharray="6 4" opacity=".55"/>`;
  }
  // sentido del aire / agua: un chevron en el medio de cada tramo largo
  for(let i=1;i<M.length;i++){
    const a=M[i-1], b=M[i], L=Math.hypot(b.x-a.x,b.y-a.y); if(L<34) continue;
    s+=cheuron((a.x+b.x)/2+(b.x-a.x)/L*4,(a.y+b.y)/2+(b.y-a.y)/L*4,(b.x-a.x)/L,(b.y-a.y)/L,agua?5:Math.min(W*0.32,7),k.col);
  }
  // rejillas / difusores
  if(!agua) (el.rej||[]).forEach(sm=>{
    const q=pointAt(el.pts,sm), x=R.x+q.x*R.SC, y=R.y+q.y*R.SC, G=Math.max(W*0.95,9), ang=Math.atan2(q.uy,q.ux)*180/Math.PI;
    const len=clamp(R.SC*1.3,10,30), ret=el.kind==='ret', ca=ret?AIR_OUT:AIR_IN;
    let g=lamas(-G/2,-G/2,G,G,k.col,3,true);
    [-1,1].forEach(sd=>{ g+= ret ? arrow(0,sd*(G/2+len),0,sd*(G/2+2),ca,1.6) : arrow(0,sd*(G/2+2),0,sd*(G/2+len),ca,1.6); });
    s+=`<g transform="translate(${n1(x)},${n1(y)}) rotate(${n1(ang)})">${g}</g>`;
  });
  // largo total + sección sobre el tramo más largo
  if(!borrador){
    let bi=1, bl=0; for(let i=1;i<M.length;i++){ const L=Math.hypot(M[i].x-M[i-1].x,M[i].y-M[i-1].y); if(L>bl){bl=L;bi=i;} }
    const a=M[bi-1], b=M[bi], ux=(b.x-a.x)/(bl||1), uy=(b.y-a.y)/(bl||1), ang=angLegible(ux,uy);
    const r=ang*Math.PI/180, nx=Math.sin(r), ny=-Math.cos(r), off=W/2+9;
    const t=`${fmtNum(pathLen(el.pts))} m${el.seccion?' · '+el.seccion:''}`;
    s+=text((a.x+b.x)/2+nx*off,(a.y+b.y)/2+ny*off,t,9,k.col,{rot:ang,w:700});
  }
  return `<g class="e" data-eid="${esc(el.id)}"${sel?' filter="url(#selGlow)"':''}${borrador?' opacity=".75"':''}>${s}</g>`;
}
function cotaSVG(el,R,sel,borrador){
  const p=el.pts||[]; if(p.length<2) return '';
  const a={x:R.x+p[0].x*R.SC, y:R.y+p[0].y*R.SC}, b={x:R.x+p[1].x*R.SC, y:R.y+p[1].y*R.SC};
  const L=Math.hypot(b.x-a.x,b.y-a.y); if(L<2) return '';
  const ux=(b.x-a.x)/L, uy=(b.y-a.y)/L, nx=-uy, ny=ux, off=(el.off==null?0.8:+el.off)*R.SC, col=sel?'#ca8a04':'#334155';
  const a2={x:a.x+nx*off,y:a.y+ny*off}, b2={x:b.x+nx*off,y:b.y+ny*off}, ext=Math.sign(off||1)*4;
  let s=line(a.x,a.y,a2.x+nx*ext,a2.y+ny*ext,col,0.8)+line(b.x,b.y,b2.x+nx*ext,b2.y+ny*ext,col,0.8);
  s+=line(a2.x,a2.y,b2.x,b2.y,col,1.2);
  const tk=(q)=>line(q.x-(ux+nx)*4,q.y-(uy+ny)*4,q.x+(ux+nx)*4,q.y+(uy+ny)*4,col,1.6);  // marca a 45°
  s+=tk(a2)+tk(b2);
  const ang=angLegible(ux,uy), r=ang*Math.PI/180, tx=Math.sin(r), ty=-Math.cos(r);
  s+=text((a2.x+b2.x)/2+tx*9,(a2.y+b2.y)/2+ty*9,`${fmtNum(pathLen(p))} m`,10,col,{rot:ang,w:700});
  s=line(a2.x,a2.y,b2.x,b2.y,'transparent',12)+s;     // zona de agarre
  return `<g class="e" data-eid="${esc(el.id)}"${borrador?' opacity=".75"':''}>${s}</g>`;
}
// Equipos de conducto (Siroco, central, techo) que tienen un ducto saliendo de su boca
function conDucto(P,R,us){
  const set=new Set(), ds=(P.elems||[]).filter(e=>e.type==='ducto'&&e.kind!=='agua'&&(e.pts||[]).length>=2);
  if(!ds.length) return set;
  us.filter(u=>u.cat==='si_siroco'||u.cat==='si_central'||u.cat==='tc'||u.cat==='pw').forEach(u=>{
    const q=unitPos(u,R), mx=(q.x-R.x)/R.SC, my=(q.y-R.y)/R.SC, tol=Math.max(0.4,(u.bodyW||1)/2);
    if(ds.some(d=>[d.pts[0],d.pts[d.pts.length-1]].some(p=>Math.hypot(p.x-mx,p.y-my)<=tol))) set.add(u.uid);
  });
  return set;
}
function ductosPlan(P,R,sel){ return (P.elems||[]).filter(e=>e.type==='ducto').map(e=>ductoSVG(e,R,e.id===sel)).join(''); }
// Manijas de los puntos del elemento seleccionado (solo en el editor)
function manijasPts(el,R,hs){
  if(!el||!el.pts) return '';
  return el.pts.map((p,i)=>`<rect data-vh="${i}" data-eid="${esc(el.id)}" x="${n1(R.x+p.x*R.SC-hs/2)}" y="${n1(R.y+p.y*R.SC-hs/2)}" width="${n1(hs)}" height="${n1(hs)}" fill="#fff" stroke="#ca8a04" stroke-width="2" style="cursor:move"><title>Arrastrá el punto · doble clic lo borra</title></rect>`).join('');
}

function elemsPlan(P,R,sel){
  let s='';
  (P.elems||[]).forEach(el=>{
    const on=el.id===sel;
    if(el.type==='cota') s+=cotaSVG(el,R,on);
    else if(el.type==='arrow'){
      const x1=R.x+el.x1*R.SC, y1=R.y+el.y1*R.SC, x2=R.x+el.x2*R.SC, y2=R.y+el.y2*R.SC;
      s+=`<g class="e" data-eid="${esc(el.id)}">${line(x1,y1,x2,y2,'transparent',14)}${arrow(x1,y1,x2,y2,on?'#F5C400':'#e74c3c',on?2.6:2)}</g>`;
    } else if(el.type==='text'){
      s+=`<g class="e" data-eid="${esc(el.id)}">${text(R.x+el.x*R.SC,R.y+el.y*R.SC,el.text,13,on?'#2563EB':'#1e293b',{anchor:'start',base:'auto'})}</g>`;
    }
  });
  return s;
}

/* ── Vista lateral (corte Norte → Sur) ──────────────────────────────────────── */
// Alto del equipo visto de costado (m) y altura de montaje por defecto (m del piso a la base)
const altoEquipo=u=>Math.max(u.apH||0,u.apW||0,0.3);
const altDefault=(u,alto)=>Math.round(Math.max(0,alto*0.62-altoEquipo(u)/2)*10)/10;
let _base=null;  // altura de montaje del último equipo dibujado en lateral (se marca en su grupo)
let LAT=null;   // geometría de la última vista lateral (el editor la usa para arrastrar alturas)
function lateral(P,us){
  const o={verAlc:P.verAlcance!==false};
  const L=+P.room.largo||10, H=+P.room.alto||3;
  const dN=us.filter(u=>u.wall==='top'&&['pw','ext_exa'].includes(u.cat)).reduce((m,u)=>Math.max(m,u.bodyH),0);
  const dS=us.filter(u=>u.wall==='bottom'&&['pw','ext_exa'].includes(u.cat)).reduce((m,u)=>Math.max(m,u.bodyH),0);
  const mt=110, mb=70;
  const sc0=Math.min((VW-150)/L,(VH-mt-mb)/H);
  const ml=Math.max(90,dN*sc0+20), mr=Math.max(60,dS*sc0+20);
  const maxW=VW-ml-mr, maxH=VH-mt-mb, SC=Math.min(maxW/L,maxH/H);
  const LW=L*SC, LH=H*SC, LX=ml+(maxW-LW)/2, LY=mt+(maxH-LH)/2;
  LAT={LX,LY,LW,LH,SC};
  let s='';
  s+=rect(LX,LY,LW,LH,0,'#f8fafc','#1a2030',3);
  for(let x=LX;x<LX+LW;x+=20) s+=line(x,LY,x-12,LY-12,'#cbd5e1',1);
  for(let x=LX;x<LX+LW;x+=14) s+=line(x,LY+LH,x+10,LY+LH+10,'#cbd5e1',1);
  const fs=Math.max(11,Math.min(14,Math.round(SC*0.18)));
  s+=cota(LX,LY+LH+44,LX+LW,LY+LH+44,fmtM(L),fs,false);   // abajo: arriba van los equipos de techo
  s+=cota(LX-ml+30,LY,LX-ml+30,LY+LH,fmtM(H),fs,true);
  if(!P.sinNorte) s+=text(LX+26,LY+12,wallName(P,'top').toUpperCase(),8,'#94a3b8')+text(LX+LW-26,LY+12,wallName(P,'bottom').toUpperCase(),8,'#94a3b8');
  const idx={}, tot={};
  us.forEach(u=>{ const k=u.wall||('f'+u.uid); tot[k]=(tot[k]||0)+1; });
  us.forEach(u=>{
    const k=u.wall||('f'+u.uid); idx[k]=idx[k]||0;
    const x=LX+LW*clamp(planFrac(u,L),suelto(u)?-0.08:0.05,suelto(u)?1.08:0.95);
    _base=null; const inner=unitLateral(u,x,LX,LY,LW,LH,SC,idx[k],tot[k],o);
    s+=`<g class="u" data-uid="${esc(u.uid)}"${_base!=null?` data-base="${n1(_base)}"`:''}>${inner}</g>`;
    idx[k]++;
  });
  s+=scaleBar(LX+LW-(SC>80?1:SC>30?2:SC>15?5:SC>6?10:20)*SC,LY+LH+70,SC);
  return s;
}
function unitLateral(u,x,LX,LY,LW,LH,SC,i,n,o){
  o=o||{};
  const m=PAL[u.cat]||PAL.pw, bW=Math.min(u.bodyW*SC,LW*0.18), bH=u.bodyH*SC;
  const lbl=u.name.replace('Extractor ','').replace(' Touch','').replace(' Std','');
  let s='';
  switch(u.cat){
    case 'tc':{
      s+=rect(x-bW/2,LY-bH,bW,bH,3,`url(#h_tc)`,m.col,1.5);
      const r=Math.min(u.apR>0?u.apR*SC:bW*0.3,bW*0.45,18);
      s+=rect(x-r,LY-2,2*r,6,1,m.col);
      const fa=LH*0.6;
      if(!u.sinFlecha) s+=arrow(x,LY+6,x,LY+6+fa,AIR_IN,2)+arrow(x-r,LY+6,x-r-fa*0.35,LY+6+fa*0.8,AIR_IN,1.6)+arrow(x+r,LY+6,x+r+fa*0.35,LY+6+fa*0.8,AIR_IN,1.6);
      s+=text(x,LY-bH-9,u.name.replace('Techo','').trim(),8,m.col);
      break;
    }
    case 'pw':case 'ext_exa':{
      const wall=u.wall||(u.cat==='pw'?'top':'bottom');
      const depth=Math.max(bH,6), uHm=altoEquipo(u), uH=uHm*SC, Hm=LH/SC;
      // Altura de montaje: hM = metros del piso a la base del equipo. Sin dato: la de siempre
      // (centro al 62% del alto), escalonando si hay varios en la misma pared.
      const sp=uH+10, desf=(i*sp-(n-1)*sp/2)/SC;
      const base=clamp(u.hM!=null&&u.hM!==''?+u.hM:altDefault(u,Hm)-desf, 0, Math.max(0,Hm-uHm));
      const my=LY+LH-base*SC-uH/2;
      if(wall!=='ceiling') _base=base;
      const air=u.cat==='pw';
      // cota de altura: del piso a la base del equipo
      const cotaAlt=(cx)=>{ if(base<0.2) return ''; const y1=LY+LH, y2=my+uH/2, c='#64748b';
        return line(cx,y1,cx,y2,c,0.9,'3 2')+line(cx-4,y2,cx+4,y2,c,1.2)+line(cx-4,y1,cx+4,y1,c,1.2)
          +text(cx-7,(y1+y2)/2,`${fmtNum(base)} m`,8,c,{rot:-90,w:700}); };
      if(wall==='ceiling'){
        const w2=Math.min(u.bodyW*SC,LW*0.15), ap=Math.max(u.apW,u.apH)*SC;
        s+=rect(x-w2/2,LY-depth,w2,depth,3,m.fill,m.col,1.5)+rect(x-ap/2,LY-5,ap,5,2,m.col);
        s+=arrow(x,LY-depth-2,x,LY-depth-30,AIR_OUT,2)+text(x,LY-depth-40,lbl,8,m.col);
        break;
      }
      if(wall==='top'||wall==='bottom'){
        const N=wall==='top', bx=N?LX-depth:LX+LW;
        s+=rect(bx,my-uH/2,depth,uH,3,air?'url(#h_pw)':m.fill,m.col,1.5);
        s+=rect(N?LX-6:LX+LW,my-uH/2,6,uH,2,m.col);
        if(air&&!u.sinFlecha){ const alc=alcDe(u), fa=alc>0?Math.min(alc*SC,LW-6):LW*0.3, d=N?1:-1, x0=N?LX+3:LX+LW-3;
          // las flechas de los costados abren un poco, sin atravesar el piso ni el techo
          const yIn=v=>clamp(v,LY+5,LY+LH-5);
          s+=arrow(x0,my,x0+d*fa,my,AIR_IN,2)+arrow(x0,my-uH*0.3,x0+d*fa*0.8,yIn(my-uH*0.3+fa*0.12),AIR_IN,1.6)+arrow(x0,my+uH*0.3,x0+d*fa*0.8,yIn(my+uH*0.3+fa*0.18),AIR_IN,1.6);
          if(alc>0&&o.verAlc) s+=text(x0+d*fa*0.5,my-9,`Alcance ≈ ${fmtNum(alc)} m`,8,'#1d4ed8',{w:600});
        } else if(!air){ const d=N?-1:1, x0=N?LX-depth-3:LX+LW+depth+3; s+=arrow(x0,my,x0+d*30,my,AIR_OUT,2); }
        s+=text(bx+depth/2,my,lbl.split(' ').slice(0,2).join(' '),7,m.col,{rot:-90});
        s+=cotaAlt(N?bx-10:bx+depth+18);
      } else {
        const px=wall==='left'?LX+LW*0.08:wall==='right'?LX+LW*0.92:x;   // suelto: donde está
        s+=rect(px-depth/2,my-uH/2,depth,uH,3,m.fill,m.col,1,' stroke-dasharray="3 3"');
        s+=cotaAlt(px+depth/2+14);
        s+= air ? (u.sinFlecha?'':arrow(px,my,px,my+Math.min(u.fa*SC,LH*0.5),AIR_IN,1.6)) : arrow(px,my-uH/2,px,my-uH/2-26,AIR_OUT,1.8);
        s+=text(px,my-uH/2-(air?8:34),lbl.split(' ').slice(0,2).join(' '),7,m.col);
      }
      break;
    }
    case 'si_siroco':case 'si_central':{
      const wall=u.wall||'top', GAP=40, bw=Math.max(bW,20), bh=Math.max(bH,20);
      if(wall==='free'){   // suelto (patio): apoyado en el piso, sin conducto automático
        s+=rect(x-bw/2,LY+LH-bh,bw,bh,4,`url(#h_${u.cat})`,m.col,2);
        s+=text(x,LY+LH-bh-9,lbl.split(' ').slice(0,2).join(' '),7,m.col);
        break;
      }
      let bx,by,wp;
      if(wall==='top')        {bx=x-bw/2;by=LY-GAP-bh;wp={x,y:LY};}
      else if(wall==='bottom'){bx=x-bw/2;by=LY+LH+GAP;wp={x,y:LY+LH};}
      else if(wall==='left')  {bx=LX-GAP-bh;by=LY+LH/2-bw/2;wp={x:LX,y:LY+LH/2};}
      else                    {bx=LX+LW+GAP;by=LY+LH/2-bw/2;wp={x:LX+LW,y:LY+LH/2};}
      const side=wall==='left'||wall==='right';
      const W_=side?bh:bw, H_=side?bw:bh, c={x:bx+W_/2,y:by+H_/2};
      s+=line(c.x,c.y,wp.x,wp.y,m.col,Math.max(6,Math.min(W_,H_)*0.35),'',' opacity=".25"')+line(c.x,c.y,wp.x,wp.y,m.col,1.5,'5 4');
      s+=rect(bx,by,W_,H_,4,`url(#h_${u.cat})`,m.col,2);
      s+=text(c.x,c.y,lbl.split(' ').slice(0,2).join(' '),7,m.col);
      const d={top:[0,1],bottom:[0,-1],left:[1,0],right:[-1,0]}[wall], fa=Math.min(LW*0.3,LH*0.4);
      if(!u.sinFlecha) s+=arrow(wp.x+d[0]*5,wp.y+d[1]*5,wp.x+d[0]*(5+fa),wp.y+d[1]*(5+fa),AIR_IN,2);
      break;
    }
    case 'ext_si':{
      const r=Math.max(12,Math.min(u.apR>0?u.apR*SC:16,24)), y=LY+LH*0.6;
      s+=`<g transform="translate(${n1(x)},${n1(y)})">${caracol(0,0,r,m.col)}</g>`;
      s+=arrow(x+r,y,LX+LW+30,y,AIR_OUT,1.8)+text(x,y+r+10,lbl,7,m.col);
      break;
    }
    case 'po':{
      const w=Math.max(bW,14), h=Math.max(bH,10), fa=alcDe(u)>0?Math.min(alcDe(u)*SC,LW*0.9):LW*0.3;
      s+=rect(x-w/2,LY+LH-h-4,w,h,3,m.fill,m.col,1.5)+circle(x-w/2+4,LY+LH-2,2.5,m.col)+circle(x+w/2-4,LY+LH-2,2.5,m.col);
      if(!u.sinFlecha) s+=arrow(x+w/2,LY+LH-h/2-4,x+w/2+fa,LY+LH-h/2-4,AIR_PO,2);
      s+=text(x,LY+LH-h-14,u.name.replace('Portatil ','R').replace('ROTO ','R'),7,m.col);
      break;
    }
  }
  return s;
}

/* ── Armado completo ────────────────────────────────────────────────────────── */
function defs(){
  let d='<defs>';
  Object.entries(PAL).forEach(([k,m])=>{
    d+=`<pattern id="h_${k}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="${m.fill}"/><line x1="0" y1="0" x2="0" y2="5" stroke="${m.col}" stroke-width="1.2" opacity=".55"/></pattern>`;
  });
  const fan=(id,c)=>`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".38"/><stop offset="1" stop-color="${c}" stop-opacity=".05"/></linearGradient>`;
  d+=fan('gFan_in',AIR_IN)+fan('gFan_po',AIR_PO);
  d+=`<radialGradient id="gRad_in"><stop offset="0" stop-color="${AIR_IN}" stop-opacity=".32"/><stop offset="1" stop-color="${AIR_IN}" stop-opacity=".04"/></radialGradient>`;
  d+='<filter id="selGlow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="0" stdDeviation="3.5" flood-color="#F5C400" flood-opacity="1"/></filter>';
  return d+'</defs>';
}
/* opts: {view, sel, bg:{url,op}, draft:{x1,y1,x2,y2} (px)} */
function build(P,opts){
  opts=opts||{};
  const view=opts.view||P.vista||'plan';
  PAL=P.colores==='tipo'?META:META_ROTO;
  const R=opts.R||layout(P);   // opts.R: escala congelada mientras se arrastra algo
  const us=(P.units||[]).filter(u=>u.placed);
  let s=defs()+rect(0,0,VW,VH,0,'#fff');
  if(view==='lateral'){
    s+=lateral(P,us);
  } else {
    s+=roomPlan(R,opts.bg!==undefined?opts.bg:P.bg,P);
    s+=sectoresPlan(P,R,opts.sel);                // sectores anexos pegados al local
    s+=ductosPlan(P,R,opts.sel);                  // los ductos van debajo de los equipos
    if(opts.ddraft) s+=ductoSVG(opts.ddraft,R,false,true);
    // primero los exteriores (detrás), después el resto; las etiquetas, arriba de todo
    const labels=[], o={flujo:P.flujo||'flechas', verAlc:P.verAlcance!==false, conDucto:conDucto(P,R,us)};
    us.filter(isExternal).forEach(u=>{ s+=unitPlan(u,R,u.uid===opts.sel,labels,o); });
    us.filter(u=>!isExternal(u)).forEach(u=>{ s+=unitPlan(u,R,u.uid===opts.sel,labels,o); });
    s+=labels.join('');
    s+=elemsPlan(P,R,opts.sel);
    if(opts.draft){ const d=opts.draft; s+=arrow(d.x1,d.y1,d.x2,d.y2,'#94a3b8',1.6,true); }
    if(opts.cdraft) s+=cotaSVG(opts.cdraft,R,false,true);
    if(opts.vh){ const el=(P.elems||[]).find(e=>e.id===opts.vh); s+=manijasPts(el,R,opts.hs||10); }
    if(opts.iman){ const m=opts.iman; s+=circle(m.x,m.y,(opts.hs||10)*0.9,'none','#16a34a',2)+circle(m.x,m.y,2.5,'#16a34a'); }  // punto imantado
    // Editando el plano de fondo: contorno y manijas en las esquinas (solo en el editor, no en la imagen)
    if(opts.bgEdit&&P.bg&&P.bg.url){
      const b=bgRect(P.bg,R), k='#ea580c', hs=opts.hs||10;
      s+=rect(b.x,b.y,b.w,b.h,0,'none',k,1.5,' stroke-dasharray="7 5"');
      [['tl',b.x,b.y],['tr',b.x+b.w,b.y],['bl',b.x,b.y+b.h],['br',b.x+b.w,b.y+b.h]].forEach(([c,x,y])=>{
        s+=`<rect data-bgh="${c}" x="${n1(x-hs/2)}" y="${n1(y-hs/2)}" width="${hs}" height="${hs}" fill="#fff" stroke="${k}" stroke-width="2" style="cursor:${c==='tl'||c==='br'?'nwse':'nesw'}-resize"/>`;
      });
    }
    if(opts.cal){ const c=opts.cal, k="#ea580c"; s+=line(c.x1,c.y1,c.x2,c.y2,k,2,"6 4")+circle(c.x1,c.y1,5,"#fff",k,2)+circle(c.x2,c.y2,5,"#fff",k,2); }
  }
  // Cuadro de caudales abajo, del lado donde no pisa equipos de la pared Sur; la escala, del otro.
  const lado=view==='lateral'?'left':ladoBalance(us,R);
  if(view!=='lateral'){
    const sx=lado==='left'?R.x+R.w-gridBarPx(R.SC):R.x;
    s+=scaleBar(sx,Math.min(VH-16,R.y+R.h+R.out.bottom+18),R.SC);
  }
  s+=(view==="lateral"?"":compass(P))+(opts.sinBalance?'':balance(us,lado,P));
  if(P.amb) s+=text(16,22,P.amb+(view==='lateral'?' — vista lateral':' — planta'),12,'#0D1B2E',{anchor:'start',halo:false});
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" width="${VW}" height="${VH}">${s}</svg>`;
  return {inner:s, svg, R, RL:view==='lateral'?LAT:null, W:VW, H:VH};
}
function gridBarPx(SC){ const m=SC>80?1:SC>30?2:SC>15?5:SC>6?10:20; return m*SC; }

// Montserrat incrustada: una imagen SVG no puede usar las fuentes de la página,
// así que se baja una vez (solo los caracteres latinos) y se mete en el SVG.
// Sin internet sigue con Arial, como antes.
let _fontCSS=null;
function fontCSS(){
  if(_fontCSS) return _fontCSS;
  _fontCSS=(async()=>{
    try{
      const css=await (await fetch('https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700&display=swap')).text();
      const blocks=css.split('/* ').filter(b=>b.startsWith('latin */'));
      let out='';
      for(const b of blocks){
        const url=(b.match(/url\((https:[^)]+\.woff2)\)/)||[])[1], w=(b.match(/font-weight:\s*(\d+)/)||[])[1];
        if(!url||!w) continue;
        const buf=await (await fetch(url)).arrayBuffer();
        let bin=''; const u8=new Uint8Array(buf);
        for(let i=0;i<u8.length;i+=0x8000) bin+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));
        out+=`@font-face{font-family:'Montserrat';font-style:normal;font-weight:${w};src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2');}`;
      }
      return out;
    }catch(e){ console.warn('[Esquema] Sin Montserrat para la imagen:',e.message); return ''; }
  })();
  return _fontCSS;
}
// SVG → PNG (dataURL). El fondo queda blanco.
// Imagen para el presupuesto: planta, vista lateral o las dos (una arriba de la otra).
// P.imagen: 'plan' | 'lateral' | 'ambas'; los proyectos viejos usan la vista en la que quedaron.
function imagenModo(P){ return P.imagen||(P.vista==='lateral'?'lateral':'plan'); }
function imagenSVG(P){
  const modo=imagenModo(P);
  if(modo!=='ambas') return build(P,{view:modo}).svg;
  const a=build(P,{view:'plan'}).inner, b=build(P,{view:'lateral',sinBalance:true}).inner;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH*2}" width="${VW}" height="${VH*2}">${a}<g transform="translate(0,${VH})">${b}</g>${line(40,VH,VW-40,VH,'#cbd5e1',1,'6 5')}</svg>`;
}
async function toPNG(svg,scale){
  scale=scale||2;
  const vb=/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/.exec(svg), W=vb?+vb[1]:VW, H=vb?+vb[2]:VH;
  const css=await fontCSS();
  if(css) svg=svg.replace(/(<svg[^>]*>)/,`$1<style>${css}</style>`);
  return new Promise((res,rej)=>{
    const img=new Image();
    img.onload=()=>{
      try{
        const c=document.createElement('canvas'); c.width=W*scale; c.height=H*scale;
        const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,c.width,c.height);
        x.drawImage(img,0,0,c.width,c.height);
        res(c.toDataURL('image/png'));
      }catch(e){ rej(e); }
    };
    img.onerror=()=>rej(new Error('No se pudo generar la imagen del esquema'));
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  });
}

G.EsqRender={VW,VH,META,DKIND,WALL_CATS,WALLS,isExternal,isInFlow,onWall,suelto,layout,unitPos,bgRect,pathLen,pointAt,projOnPath,altoEquipo,altDefault,secDims,conDucto,wallName,build,imagenModo,imagenSVG,toPNG,version:9};
})(window);
