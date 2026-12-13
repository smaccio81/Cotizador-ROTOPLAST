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
const poAng=u=>u.rot!=null&&u.rot!==''?(((+u.rot%360)+360)%360):(WALL_ANG[u.facing]||0);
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
    return {ml:ch.v.length>1?Math.max(110,out.left+78):Math.max(80,out.left+48), mr:Math.max(60,out.right+20,cuadroAncho(P)),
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
/* ── Aberturas ──────────────────────────────────────────────────────────────────
   abertura: {id,type:'abertura',kind:'puerta'|'porton'|'ventana'|'vano',wall:'top'|'bottom'|'left'|'right',
              t (0..1, centro sobre la pared), ancho (m), inv (puerta: bisagra del otro lado)} */
const AB_NOM={puerta:'Puerta',porton:'Portón',ventana:'Ventana',vano:'Vano'};
const AB_ANCHO={puerta:0.9,porton:4,ventana:1.5,vano:1.2};
function aberturaSVG(el,R,on,P){
  let B={x:R.x,y:R.y,w:R.w,h:R.h,wm:R.wm,hm:R.hm};   // el local, o el sector donde está la abertura
  if(el.sid){ const z=(P&&P.sectores||[]).find(q=>q.id===el.sid); if(!z||z.oculto) return '';
    const d=secDims(z); B={x:R.x+(+z.x||0)*R.SC, y:R.y+(+z.y||0)*R.SC, w:d.w*R.SC, h:d.h*R.SC, wm:d.w, hm:d.h}; }
  const W=(el.wall==='left'||el.wall==='right')?B.h:B.w, Lm=(el.wall==='left'||el.wall==='right')?B.hm:B.wm;
  const t=clamp(+el.t||0.5,0,1), c=t*W;
  const px=el.wall==='top'||el.wall==='bottom'?B.x+c:(el.wall==='left'?B.x:B.x+B.w);
  const py=el.wall==='left'||el.wall==='right'?B.y+c:(el.wall==='top'?B.y:B.y+B.h);
  const ang=WALL_ANG[el.wall]||0, w=clamp(+el.ancho||AB_ANCHO[el.kind]||1,0.2,Lm)*R.SC, h=w/2, k=on?'#2563EB':'#334155';
  // marco local: la pared sobre el eje x, el interior hacia +y
  let g=rect(-h,-4,w,8,0,'#fff')+line(-h,-7,-h,7,k,2)+line(h,-7,h,7,k,2);
  if(el.kind==='puerta'){
    const hx=el.inv?h:-h, ox=el.inv?-h:h;
    g+=line(hx,0,hx,w,k,1.8)+`<path d="M${n1(hx)},${n1(w)} A${n1(w)},${n1(w)} 0 0 ${el.inv?1:0} ${n1(ox)},0" fill="none" stroke="${k}" stroke-width="1" stroke-dasharray="4 3"/>`;
  } else if(el.kind==='porton'){
    g+=line(-h,0,h,0,k,2.4,'8 5')+rect(-h,2,w,Math.min(10,w*0.08),0,'none',k,0.8,' stroke-dasharray="3 3"');
  } else if(el.kind==='ventana'){
    g+=line(-h,-2,h,-2,k,1.2)+line(-h,2,h,2,k,1.2)+line(-h,0,h,0,k,0.6);
  }   // vano: solo el hueco en la pared
  const hit=rect(-h-4,-12,w+8,(el.kind==='puerta'?w:0)+24,0,'transparent');
  const a=toAbs(px,py,ang,0,-17), vert=el.wall==='left'||el.wall==='right';
  const lbl=text(a.x,a.y,`${AB_NOM[el.kind]||'Abertura'} ${fmtM(+el.ancho||AB_ANCHO[el.kind]||1)}`,8,k,{rot:vert?-90:0,w:600});
  return `<g class="e" data-eid="${esc(el.id)}"><g transform="translate(${n1(px)},${n1(py)}) rotate(${ang})">${hit}${g}</g>${lbl}</g>`;
}
function aberturasPlan(P,R,sel){
  return (P.elems||[]).filter(e=>e.type==='abertura'&&!e.lat&&WALLS.includes(e.wall)).map(e=>aberturaSVG(e,R,e.id===sel,P)).join('');
}
/* ── Sectores anexos ────────────────────────────────────────────────────────────
   Espacio contiguo que sirve el mismo sistema por conducto (vestidores, depósitos…).
   sector: {id, nom, largo, ancho, alto, x, y (m: esquina sup. izq. respecto del local), rot (0|90), oculto} */
function secDims(x){ const r=(+x.rot||0)%180===90; return {w:r?(+x.ancho||1):(+x.largo||1), h:r?(+x.largo||1):(+x.ancho||1)}; }
function sectoresPlan(P,R,sel){
  const L=R.wm, A=R.hm, SC=R.SC, st=gridStep(SC), e=0.02;
  let borra='';
  return (P.sectores||[]).filter(x=>!x.oculto).map(x=>{
    const d=secDims(x), X=R.x+(+x.x||0)*R.SC, Y=R.y+(+x.y||0)*R.SC, w=d.w*R.SC, h=d.h*R.SC, on=x.id===sel;
    const fs=clamp(Math.min(w,h)*0.13,8,12);
    let g;
    if(x.unido){   // parte del mismo local (galpón en L, en T…)
      const x0=+x.x||0, y0=+x.y||0;
      g=rect(X,Y,w,h,0,'#f8fafc');
      for(let gx=Math.ceil((x0+e)/st)*st; gx<x0+d.w-e; gx+=st) g+=line(R.x+gx*SC,Y,R.x+gx*SC,Y+h,'#e2e8f0',0.6);
      for(let gy=Math.ceil((y0+e)/st)*st; gy<y0+d.h-e; gy+=st) g+=line(X,R.y+gy*SC,X+w,R.y+gy*SC,'#e2e8f0',0.6);
      g+=rect(X,Y,w,h,0,'none',on?'#ca8a04':'#1a2030',3);
      // la pared que comparte con el local no existe: se borra (queda un solo contorno)
      const seg=(a,b,f,hz)=>{ const lo=Math.max(a,0), hi=Math.min(b,hz?L:A); if(hi-lo<=e) return;
        borra+=hz?line(R.x+lo*SC+4,R.y+f*SC,R.x+hi*SC-4,R.y+f*SC,'#f8fafc',5):line(R.x+f*SC,R.y+lo*SC+4,R.x+f*SC,R.y+hi*SC-4,'#f8fafc',5); };
      if(Math.abs(y0+d.h)<e) seg(x0,x0+d.w,0,true);
      if(Math.abs(y0-A)<e) seg(x0,x0+d.w,A,true);
      if(Math.abs(x0+d.w)<e) seg(y0,y0+d.h,0,false);
      if(Math.abs(x0-L)<e) seg(y0,y0+d.h,L,false);
    } else g=rect(X,Y,w,h,0,'#f1f5f9',on?'#ca8a04':'#1a2030',on?3:2);
    g+=text(X+w/2,Y+h/2-fs*0.7,x.nom||'Sector anexo',fs,'#475569');
    g+=text(X+w/2,Y+h/2+fs*0.7,`${fmtNum(+x.largo||0)} × ${fmtNum(+x.ancho||0)} m`,Math.max(7,fs*0.85),'#64748b',{w:600});
    return `<g class="s" data-sid="${esc(x.id)}">${g}</g>`;
  }).join('')+borra+entreUnidos(P,R);
}
// Pared entre dos sectores "parte del mismo local" que se tocan: tampoco existe
function entreUnidos(P,R){
  const e=0.02, SC=R.SC, X=v=>R.x+v*SC, Y=v=>R.y+v*SC;
  const us=(P.sectores||[]).filter(z=>!z.oculto&&z.unido).map(z=>{ const d=secDims(z), x=+z.x||0, y=+z.y||0; return {x0:x,y0:y,x1:x+d.w,y1:y+d.h}; });
  let out='';
  us.forEach((a,i)=>us.slice(i+1).forEach(b=>{
    [[a.x1,b.x0],[a.x0,b.x1]].forEach(([p,q])=>{ if(Math.abs(p-q)>e) return; const lo=Math.max(a.y0,b.y0), hi=Math.min(a.y1,b.y1);
      if(hi-lo>e) out+=line(X(p),Y(lo)+4,X(p),Y(hi)-4,'#f8fafc',5); });
    [[a.y1,b.y0],[a.y0,b.y1]].forEach(([p,q])=>{ if(Math.abs(p-q)>e) return; const lo=Math.max(a.x0,b.x0), hi=Math.min(a.x1,b.x1);
      if(hi-lo>e) out+=line(X(lo)+4,Y(p),X(hi)-4,Y(p),'#f8fafc',5); });
  }));
  return out;
}
// Paredes de los sectores donde se puede colgar o abrir algo: {sid, side, x0,y0,x1,y1 (m), len}.
// No cuentan las que coinciden con una pared del local (es la compartida). soloUnidos: solo los "parte del mismo local"
function paredesSectores(P,soloUnidos){
  const L=+P.room.largo||10, A=+P.room.ancho||6, e=0.02, out=[];
  const rs=(P.sectores||[]).filter(z=>!z.oculto).map(z=>{ const d=secDims(z), x=+z.x||0, y=+z.y||0; return {z,x0:x,y0:y,x1:x+d.w,y1:y+d.h}; });
  rs.filter(r=>!soloUnidos||r.z.unido).forEach(r=>{
    const lados={top:[r.y0,true,r.x0,r.x1], bottom:[r.y1,true,r.x0,r.x1], left:[r.x0,false,r.y0,r.y1], right:[r.x1,false,r.y0,r.y1]};
    Object.entries(lados).forEach(([side,[f,hz,p0,p1]])=>{
      const tapa=[];   // tramos de esta pared que no son pared (los comparte con el local o con otro sector unido)
      if(hz?(Math.abs(f)<e||Math.abs(f-A)<e):(Math.abs(f)<e||Math.abs(f-L)<e)) tapa.push(hz?[0,L]:[0,A]);
      if(r.z.unido) rs.forEach(o=>{ if(o===r||!o.z.unido) return;
        if(hz){ if(Math.abs(o.y0-f)<e||Math.abs(o.y1-f)<e) tapa.push([o.x0,o.x1]); }
        else if(Math.abs(o.x0-f)<e||Math.abs(o.x1-f)<e) tapa.push([o.y0,o.y1]); });
      let tr=[[p0,p1]];
      tapa.forEach(([a,b])=>{ tr=tr.flatMap(([c,d])=>{ if(b<=c+e||a>=d-e) return [[c,d]]; const r2=[]; if(a>c+e) r2.push([c,a]); if(b<d-e) r2.push([b,d]); return r2; }); });
      tr.filter(([c,d])=>d-c>0.3).forEach(([c,d])=>out.push({sid:r.z.id, side,
        x0:hz?c:f, y0:hz?f:c, x1:hz?d:f, y1:hz?f:d, len:d-c, off:c-p0, full:p1-p0}));
    });
  });
  return out;
}
// Hasta dónde llega el aire (px) desde p en la dirección (dx,dy): el local y sus sectores unidos son un solo espacio;
// un sector aparte (vestidor) es su propio espacio. null = p está fuera de todo
function alcanceUnion(P,R,p,dx,dy){
  const room={x:R.x,y:R.y,w:R.w,h:R.h};
  let rs=[room];
  if(P){
    const sr=z=>{ const d=secDims(z); return {x:R.x+(+z.x||0)*R.SC, y:R.y+(+z.y||0)*R.SC, w:d.w*R.SC, h:d.h*R.SC}; };
    const q={x:(p.x-R.x)/R.SC, y:(p.y-R.y)/R.SC}, e=0.05, L=+P.room.largo||10, A=+P.room.ancho||6;
    const enLocal=q.x>=-e&&q.x<=L+e&&q.y>=-e&&q.y<=A+e, z=enLocal?null:sectorEn(P,q);
    rs=z&&!z.unido?[sr(z)]:[room,...(P.sectores||[]).filter(x=>!x.oculto&&x.unido).map(sr)];
  }
  const dentro=(r,pt,t)=>pt.x>=r.x-t&&pt.x<=r.x+r.w+t&&pt.y>=r.y-t&&pt.y<=r.y+r.h+t;
  let cur={x:p.x,y:p.y}, tot=0;
  for(let k=0;k<8;k++){
    let best=null;
    rs.forEach(r=>{ if(!dentro(r,cur,1)) return; const d=hastaPared(cur,dx,dy,r); if(d!=null&&(best==null||d>best)) best=d; });
    if(best==null) return k?tot:null;
    tot+=best; cur={x:cur.x+dx*best, y:cur.y+dy*best};
    const sig={x:cur.x+dx*2, y:cur.y+dy*2};
    if(!rs.some(r=>dentro(r,sig,0))) return tot;
    tot+=2; cur=sig;
  }
  return tot;
}
// ¿En qué sector anexo cae un punto de la planta (m, desde la esquina del local)? null = en ninguno
function sectorEn(P,q){
  const e=1e-6;
  return (P.sectores||[]).filter(z=>!z.oculto).find(z=>{ const d=secDims(z), x=+z.x||0, y=+z.y||0;
    return q.x>=x-e&&q.x<=x+d.w+e&&q.y>=y-e&&q.y<=y+d.h+e; })||null;
}
const dentroLocal=(P,q)=>q.x>=0&&q.x<=(+P.room.largo||10)&&q.y>=0&&q.y<=(+P.room.ancho||6);
// El espacio (local o sector) donde está un punto del dibujo, en px: hasta ahí llega el aire de un portátil
function espacioPx(P,R,p){
  if(P){ const q={x:(p.x-R.x)/R.SC, y:(p.y-R.y)/R.SC};
    if(!dentroLocal(P,q)){ const z=sectorEn(P,q); if(z){ const d=secDims(z); return {x:R.x+(+z.x||0)*R.SC, y:R.y+(+z.y||0)*R.SC, w:d.w*R.SC, h:d.h*R.SC}; } } }
  return {x:R.x, y:R.y, w:R.w, h:R.h};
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
  return {x:R.x+R.w*(u.fx==null?0.5:+u.fx), y:R.y+R.h*(u.fy==null?0.5:+u.fy)};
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
    const profDe=(base)=>{ const d=alcanceUnion(o.P,R,p,dirx,diry);
      if(d==null) return libre?Math.max(R.w,R.h)*2:(vertical?R.w:R.h)-base; return Math.max(10,d-base); };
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
    const ang=poAng(u), ar=ang*Math.PI/180;
    const bW=Math.max(u.bodyW*SC,14), bD=Math.max(u.bodyH*SC,10);
    // hasta la pared hacia la que sopla (del local o del sector donde está), en cualquier ángulo
    const hp=alcanceUnion(o.P,R,p,Math.sin(ar),-Math.cos(ar)), hasta=(hp==null?Math.max(R.w,R.h):hp)-bD/2-4;
    const faLen=alc>0?clamp(alc*SC,10,Math.max(10,hasta)):roomMin*0.3;
    let s=rect(-bW/2,-bD/2,bW,bD,4,m.fill,m.col,2);
    s+=lamas(-bW/2+3,-bD/2+3,bW-6,bD*0.3,m.col,Math.max(2,Math.round(bW/9)),true);   // frente (rejilla)
    s+=rect(-bW/2+3,bD/2-bD*0.38,bW-6,bD*0.3,2,'url(#h_po)',m.col,0.6);               // panel trasero
    // las flechas salen por el frente (−y local): se espejan
    if(!sinFl) s+=`<g transform="translate(0,${n1(-bD/2-2)}) scale(1,-1)">${flujo(0,0,bW,faLen,AIR_PO,2,est,'gFan_po')}</g>`;
    g+=`<g transform="translate(${n1(p.x)},${n1(p.y)}) rotate(${ang})">${s}</g>`;
    if(!sinFl&&alc>0&&verAlc){   // el texto del alcance, a lo largo del aire y siempre legible
      const a=toAbs(p.x,p.y,ang,0,-(bD/2+2+faLen*0.55)); let th=ang-90; if(th>90) th-=180; if(th<=-90) th+=180;
      alcLbl=text(a.x,a.y,`Alcance ≈ ${fmtNum(alc)} m`,9,'#0f766e',{rot:Math.round(th),w:600}); }
    const a=toAbs(p.x,p.y,ang,0,bD/2+11);
    lbl=text(a.x,a.y,u.name.replace('Portatil ','').replace('ROTO ','R'),8,m.col);
  }
  // La etiqueta va aparte (encima de todo) y se puede arrastrar: corrimiento lblDx/lblDy.
  const cod=o.cod&&o.cod[u.uid];
  if(cod&&lbl){ const mm=lbl.match(/<text x="([-\d.]+)" y="([-\d.]+)"/);
    if(mm){ let lx=+mm[1], ly=+mm[2]; const dx=lx-p.x, dy=ly-p.y, d=Math.hypot(dx,dy); if(d>1){ lx+=dx/d*6; ly+=dy/d*6; } lbl=globito(lx,ly,cod,m.col); } }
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
/* ── Rótulos con código (R-01 inyección, E-01 extracción) y cuadro de referencias ──
   P.rotulos: 'codigo' = globito con el código en el dibujo + cuadro con los modelos · otro = nombre */
const conCodigos=P=>!!P&&P.rotulos==='codigo';
function codigos(P){
  const byUid={}, idx={}, rows=[]; let nR=0, nE=0;
  (P.units||[]).filter(u=>u.placed).forEach(u=>{
    const k=u.cat+'|'+(u.eid||u.name);
    if(!(k in idx)){ const iny=isInFlow(u); idx[k]=rows.length;
      rows.push({code:(iny?'R-':'E-')+String(iny?++nR:++nE).padStart(2,'0'), name:u.name, n:0, cat:u.cat, iny}); }
    const r=rows[idx[k]]; r.n++; byUid[u.uid]=r.code;
  });
  rows.sort((a,b)=>(b.iny-a.iny)||a.code.localeCompare(b.code));
  return {byUid, rows};
}
const GLOB_R=12;
function globito(x,y,code,col){ return circle(x,y,GLOB_R,'#fff',col,1.6)+text(x,y,code,7.5,col,{halo:false}); }
const CUADRO_W=180;
const REF_MAX=44;   // caracteres del nombre antes de cortarlo
const cuadroW=rows=>clamp(Math.max(0,...rows.map(r=>Math.min(r.name.length,REF_MAX)+(r.n>1?3+String(r.n).length:0)))*5.6+GLOB_R*2+30,CUADRO_W,360);
const cuadroAncho=P=>{ if(!conCodigos(P)) return 0; const rows=codigosLat(P).rows; return rows.length?cuadroW(rows)+24:0; };
function cuadroRef(rows,y0){
  if(!rows.length) return '';
  const W=cuadroW(rows), x=VW-W-12, rh=26, h=26+rows.length*rh;
  let s=rect(x,y0,W,h,6,'rgba(255,255,255,.94)','#cbd5e1',1.2)
    +text(x+10,y0+13,'REFERENCIAS',8,'#64748b',{anchor:'start',halo:false});
  rows.forEach((r,i)=>{
    const cy=y0+26+i*rh+rh/2-2, col=(PAL[r.cat]||PAL.pw).col, nom=r.name.length>REF_MAX?r.name.slice(0,REF_MAX-1)+'…':r.name;
    s+=globito(x+10+GLOB_R,cy,r.code,col)+text(x+16+GLOB_R*2,cy,nom+(r.n>1?' × '+r.n:''),9,'#1e293b',{anchor:'start',halo:false});
  });
  return s;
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
function balance(us,lado,P,H){
  H=H||VH;
  let inj=0,ext=0;
  us.forEach(u=>{ if(isInFlow(u)) inj+=(+u.q||0); else ext+=(+u.q||0); });
  if(!inj&&!ext) return '';
  // con sectores anexos, arriba va el volumen total (local + anexos), el mismo que usa el cotizador
  const vt=P?volTotal(P):{n:0}, dv=vt.n?16:0;
  const bx=lado==='right'?VW-BAL_W-12:12, by=H-82-dv, f=v=>v.toLocaleString('es-AR'), bal=inj-ext;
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
    (el.abajo?[q.ux>=0?1:-1]:[-1,1]).forEach(sd=>{ g+= ret ? arrow(0,sd*(G/2+len),0,sd*(G/2+2),ca,1.6) : arrow(0,sd*(G/2+2),0,sd*(G/2+len),ca,1.6); });
    s+=`<g transform="translate(${n1(x)},${n1(y)}) rotate(${n1(ang)})">${g}</g>`;
  });
  // largo total + sección sobre el tramo más largo
  if(!borrador){
    let bi=1, bl=0; for(let i=1;i<M.length;i++){ const L=Math.hypot(M[i].x-M[i-1].x,M[i].y-M[i-1].y); if(L>bl){bl=L;bi=i;} }
    const a=M[bi-1], b=M[bi], ux=(b.x-a.x)/(bl||1), uy=(b.y-a.y)/(bl||1), ang=angLegible(ux,uy);
    const r=ang*Math.PI/180, nx=Math.sin(r), ny=-Math.cos(r), off=W/2+9;
    const t=el.auto?(el.seccion||''):`${fmtNum(pathLen(el.pts))} m${el.seccion?' · '+el.seccion:''}`;
    if(t) s+=text((a.x+b.x)/2+nx*off,(a.y+b.y)/2+ny*off,t,9,k.col,{rot:ang,w:700});
  }
  if(el.auto) return `<g pointer-events="none">${s}</g>`;   // ducto armado solo desde la planta: no se selecciona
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
  const set=new Set(), ds=(P.elems||[]).filter(e=>e.type==='ducto'&&!e.lat&&e.kind!=='agua'&&(e.pts||[]).length>=2);
  if(!ds.length) return set;
  us.filter(u=>u.cat==='si_siroco'||u.cat==='si_central'||u.cat==='tc'||u.cat==='pw').forEach(u=>{
    const q=unitPos(u,R), mx=(q.x-R.x)/R.SC, my=(q.y-R.y)/R.SC, tol=Math.max(0.4,(u.bodyW||1)/2);
    if(ds.some(d=>[d.pts[0],d.pts[d.pts.length-1]].some(p=>Math.hypot(p.x-mx,p.y-my)<=tol))) set.add(u.uid);
  });
  return set;
}
// lat: clave de la vista lateral (vistaKey) o nada para la planta. Cada vista lateral tiene sus elementos;
// los viejos (lat:true) son del corte a lo largo.
const deVista=(e,lat)=>lat?((e.lat===true?'long':e.lat)===lat):!e.lat;
function ductosPlan(P,R,sel,lat){ return (P.elems||[]).filter(e=>e.type==='ducto'&&deVista(e,lat)).map(e=>ductoSVG(e,R,e.id===sel)).join(''); }
// Manijas de los puntos del elemento seleccionado (solo en el editor)
function manijasPts(el,R,hs){
  if(!el||!el.pts) return '';
  return el.pts.map((p,i)=>`<rect data-vh="${i}" data-eid="${esc(el.id)}" x="${n1(R.x+p.x*R.SC-hs/2)}" y="${n1(R.y+p.y*R.SC-hs/2)}" width="${n1(hs)}" height="${n1(hs)}" fill="#fff" stroke="#ca8a04" stroke-width="2" style="cursor:move"><title>Arrastrá el punto · doble clic lo borra</title></rect>`).join('');
}

/* ── Piezas sobre la planta: imágenes sueltas (subidas) y canchas de pádel dibujadas ──
   P.piezas=[{id, kind:'img'|'padel', x,y (m, centro, desde la esquina sup. izq. del local), rot (0|90|180|270),
              nom, len (m: ancho de la imagen sin girar), key,url,pw,ph (la imagen), op}]
   Las copias de una imagen comparten key y url: se guarda (y se dibuja) una sola vez. */
const PADEL={w:10,h:20};
function piezaDims(z){ if(z.kind==='padel') return {...PADEL}; const L=Math.max(0.2,+z.len||5); return {w:L, h:L*((+z.ph||1)/(+z.pw||1))}; }
function piezaBox(z){
  const d=piezaDims(z), r=(((+z.rot||0)%180)+180)%180===90, w=r?d.h:d.w, h=r?d.w:d.h, x=+z.x||0, y=+z.y||0;
  return {x0:x-w/2, y0:y-h/2, x1:x+w/2, y1:y+h/2, w, h};
}
const pzId=k=>'pz_'+String(k).replace(/[^\w-]/g,'');
// cancha de 10 × 20 m: césped azul, líneas de saque a 6,95 m de la red, línea central y la red
function padelSVG(W,H,SC){
  const sv=6.95*SC, lw=Math.max(1,0.06*SC);
  return rect(-W/2,-H/2,W,H,0,'#93c5fd','#1e3a8a',2)
    +line(-W/2,-sv,W/2,-sv,'#fff',lw)+line(-W/2,sv,W/2,sv,'#fff',lw)+line(0,-sv,0,sv,'#fff',lw)
    +line(-W/2-3,0,W/2+3,0,'#1e293b',Math.max(2,0.09*SC));
}
function piezasPlan(P,R,sel){
  const ps=P.piezas||[]; if(!ps.length) return '';
  const SC=R.SC, ya=new Set(); let defs='', s='', lbl='';
  ps.forEach(z=>{
    const d=piezaDims(z), W=d.w*SC, H=d.h*SC, cx=R.x+(+z.x||0)*SC, cy=R.y+(+z.y||0)*SC, on=z.id===sel, rot=+z.rot||0;
    let g;
    if(z.kind==='padel') g=padelSVG(W,H,SC);
    else if(z.url){
      const id=pzId(z.key||z.id);
      if(!ya.has(id)){ ya.add(id); defs+=`<image id="${id}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" href="${z.url}"/>`; }
      g=`<use href="#${id}" transform="translate(${n1(-W/2)} ${n1(-H/2)}) scale(${W.toFixed(2)} ${H.toFixed(2)})" opacity="${z.op==null?0.9:z.op}"/>`;
    } else g=rect(-W/2,-H/2,W,H,0,'#f1f5f9','#94a3b8',1.2,' stroke-dasharray="6 4"')+text(0,0,'imagen no disponible',10,'#64748b');
    g+=rect(-W/2,-H/2,W,H,0,'transparent','none',0);
    if(on){
      g+=rect(-W/2-3,-H/2-3,W+6,H+6,0,'none','#F5C400',2,' stroke-dasharray="7 4"');
      if(z.kind!=='padel') [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([a,b],i)=>{ g+=`<rect data-pzh="${i}" x="${n1(a*W/2-7)}" y="${n1(b*H/2-7)}" width="14" height="14" fill="#fff" stroke="#F5C400" stroke-width="2"/>`; });
    }
    s+=`<g class="pz" data-pid="${esc(z.id)}" transform="translate(${n1(cx)} ${n1(cy)}) rotate(${rot})">${g}</g>`;
    if(z.nom){ // el nombre derecho, en el medio de una mitad de la cancha (o al centro de la imagen)
      const a=rot*Math.PI/180, ly=z.kind==='padel'?-H/4:0;
      lbl+=text(cx-ly*Math.sin(a),cy+ly*Math.cos(a),z.nom,Math.max(10,Math.min(14,SC*0.9)),'#1e3a8a',{w:700});
    }
  });
  return (defs?`<defs>${defs}</defs>`:'')+s+lbl;
}
function elemsPlan(P,R,sel,lat){
  let s='';
  (P.elems||[]).filter(e=>deVista(e,lat)).forEach(el=>{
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

/* ── Vista lateral: corte a escala ──────────────────────────────────────────────
   P.corte: 'long' (a lo largo: el eje horizontal es el largo del local, como en planta)
            'trans' (a lo ancho: el eje horizontal es el ancho).
   Cada equipo se ubica en el corte donde está en planta (proporcional); se puede correr en el
   corte sin tocar la planta: u.lx_long / u.lx_trans (m desde la pared de inicio).
   Los sectores anexos que quedan a un costado sobre el eje del corte se dibujan con su altura.
   Elementos propios del corte (texto, flechas, ductos, cotas): P.elems con lat:true, en metros
   desde la esquina superior izquierda del local en el corte (y hacia abajo). */
const altoEquipo=u=>Math.max(u.apH||0,u.apW||0,0.3);
const altDefault=(u,alto)=>Math.round(Math.max(0,alto*0.62-altoEquipo(u)/2)*10)/10;
let LAT=null;   // geometría de la última vista lateral (el editor la usa para arrastrar)
const corteDe=P=>P.corte==='trans'?'trans':'long';
// Desde qué lado se mira: P.corte + P.espejo. long = desde la pared de abajo de la planta (espejo: desde la de arriba);
// trans = desde la izquierda (espejo: desde la derecha). Con espejo, el eje del dibujo va al revés.
const espejo=P=>!!P.espejo;
const vistaKey=P=>corteDe(P)+(espejo(P)?'_r':'');
const largoCorte=P=>corteDe(P)==='trans'?(+P.room.ancho||6):(+P.room.largo||10);
function axDe(P,q){ const a=corteDe(P)==='trans'?q.y:q.x; return espejo(P)?largoCorte(P)-a:a; }
// u.lx_* se guarda medido sin espejar: esto pasa de lo guardado al dibujo y al revés (es su propia inversa)
const latEje=(P,v)=>espejo(P)?largoCorte(P)-v:v;
// Hacia dónde sopla en planta (vector unitario, y hacia abajo)
function dirPlan(u){ const ang=suelto(u)?(+u.rot||0):(WALL_ANG[u.wall]||0), r=ang*Math.PI/180; return {x:-Math.sin(r), y:Math.cos(r)}; }
// Cuánto del soplido va a lo largo del corte (+: hacia la derecha del dibujo; 0: hacia vos o hacia el fondo)
function dirEje(P,u){ const d=dirPlan(u), v=corteDe(P)==='trans'?d.y:d.x; return espejo(P)?-v:v; }
// El fondo de la lateral (el corte del arquitecto) es de una vista: solo se muestra en esa
const bgLatDe=P=>(P.bgLat&&P.bgLat.vista===vistaKey(P))?P.bgLat:null;
// Ducto de la planta que sale de la boca del equipo (orientado desde el equipo)
function ductoPlanDe(P,u){
  const q=posPlanM(u,P), tol=Math.max(0.4,(u.bodyW||1)/2);
  for(const d of (P.elems||[])){
    if(d.type!=='ducto'||d.lat||d.kind==='agua'||(d.pts||[]).length<2) continue;
    const a=d.pts[0], b=d.pts[d.pts.length-1];
    if(Math.hypot(a.x-q.x,a.y-q.y)<=tol) return {el:d, pts:d.pts, rev:false};
    if(Math.hypot(b.x-q.x,b.y-q.y)<=tol){ const L=pathLen(d.pts); return {el:d, pts:[...d.pts].reverse(), rev:true, L}; }
  }
  return null;
}
// Alto del ducto (m): lo segundo de la sección "800 × 600", o su ancho
function altoDucto(el){ const m=String(el.seccion||'').match(/(\d+)\s*[x×X*]\s*(\d+)/); return m?(+m[2]/1000):(+el.ancho||0.6); }
const hDuctoDef=(P,el)=>Math.round(((+P.room.alto||3)-0.15-altoDucto(el)/2)*20)/20;
// Posición en planta, en metros
function posPlanM(u,P){
  const L=+P.room.largo||10, A=+P.room.ancho||6;
  if(suelto(u)) return {x:+u.mx||0, y:+u.my||0};
  if(onWall(u)){ const t=u.t==null?0.5:+u.t;
    switch(u.wall){ case 'top': return {x:t*L,y:0}; case 'bottom': return {x:t*L,y:A}; case 'left': return {x:0,y:t*A}; default: return {x:L,y:t*A}; } }
  return {x:(u.fx==null?0.5:+u.fx)*L, y:(u.fy==null?0.5:+u.fy)*A};
}
// Posición sobre el eje del corte (m). propia: true si se corrió a mano en el corte
function latPos(u,P){
  const k='lx_'+corteDe(P), q=posPlanM(u,P);
  let a=axDe(P,q), sec=null;
  const z=!onWall(u)&&!dentroLocal(P,q)?sectorEn(P,q):null;   // también los sueltos y los colgados en un sector
  if(z){ const ls=latSectores(P).find(x=>x.z===z);
    if(ls){ const c=corteDe(P), d=secDims(z), Lc=largoCorte(P), b0=c==='trans'?(+z.y||0):(+z.x||0), b1=b0+(c==='trans'?d.h:d.w);
      a=ls.a0+(a-(espejo(P)?Lc-b1:b0)); sec={h:ls.h, a0:ls.a0, a1:ls.a1, unido:!!z.unido}; } }
  if(u[k]!=null&&u[k]!=='') return {a:latEje(P,+u[k]), propia:true, sec};
  return {a, propia:false, sec};
}
// ¿Está en una de las dos paredes que corta el corte? 'ini' (izquierda del dibujo) | 'fin' (derecha) | null
function latEnd(u,P){
  if(!onWall(u)) return null;
  const c=corteDe(P);
  const r=c==='long'?(u.wall==='left'?'ini':u.wall==='right'?'fin':null):(u.wall==='top'?'ini':u.wall==='bottom'?'fin':null);
  return r&&espejo(P)?(r==='ini'?'fin':'ini'):r;
}
// Sectores anexos en el corte: [{z, a0, a1, h, nz, lado}]
// Todos van a un costado del local (lado 'cost'), pegados y con su cota. nz: cuán cerca del que mira está
function latSectores(P){
  const c=corteDe(P), Lc=largoCorte(P), Lp=c==='trans'?(+P.room.largo||10):(+P.room.ancho||6), e=0.01;
  const lejosCero=(c==='long')!==espejo(P), cerca=v=>lejosCero?v:-v;
  const raw=(P.sectores||[]).filter(x=>!x.oculto).map(z=>{
    const d=secDims(z), b0=c==='trans'?(+z.y||0):(+z.x||0), b1=b0+(c==='trans'?d.h:d.w);
    const p0=c==='trans'?(+z.x||0):(+z.y||0), p1=p0+(c==='trans'?d.w:d.h);
    const [a0,a1]=espejo(P)?[Lc-b1,Lc-b0]:[b0,b1];
    return {z, a0, a1, w:a1-a0, cen:(a0+a1)/2, h:+z.alto||(+P.room.alto||3), nz:cerca((p0+p1)/2), lado:'cost'};
  });
  // Siempre en fila, pegados al local, cada uno con su ancho: del lado donde están en la planta
  // (aunque en la planta queden uno detrás del otro, en la lateral se ven todos)
  // Los que en esta vista quedan detrás o delante del local van juntos, del lado donde está la mayoría
  // (su centro promedio). Cada lado, de izquierda a derecha en el orden de la planta.
  const orden=(p,q)=>p.cen-q.cen||q.nz-p.nz, centro=cerca(Lp/2);
  // parte del mismo local, detrás o delante: queda en su lugar (no se lo saca al costado)
  raw.forEach(s=>{ if(s.z.unido&&s.a1>e&&s.a0<Lc-e) s.lado=s.nz>centro?'adelante':'atras'; });
  const medio=raw.filter(s=>s.lado==='cost'&&s.a1>e&&s.a0<Lc-e), prom=medio.reduce((t,s)=>t+s.cen,0)/(medio.length||1);
  const medioIzq=medio.length>0&&prom<Lc/2;
  const izq=[...raw.filter(s=>s.a1<=e), ...(medioIzq?medio:[])].sort(orden);
  const der=[...raw.filter(s=>s.a0>=Lc-e), ...(medioIzq?[]:medio)].sort(orden);
  let x=-izq.reduce((t,s)=>t+s.w,0); izq.forEach(s=>{ s.a0=x; s.a1=x+s.w; x=s.a1; });
  x=Lc; der.forEach(s=>{ s.a0=x; s.a1=x+s.w; x=s.a1; });
  return raw;
}
// Geometría del corte: escala y ubicación, para que entre todo (local, sectores, equipos de afuera)
// Hasta dónde llega el dibujo de una planta en el corte (m, desde su piso y su pared de inicio)
function latExt(P,us){
  const c=corteDe(P), Lc=c==='trans'?(+P.room.ancho||6):(+P.room.largo||10), H=+P.room.alto||3;
  let x0=0, x1=Lc, top=H;
  const todos=latSectores(P), secs=todos.filter(s=>s.lado==='cost'), otros=todos.filter(s=>s.lado!=='cost');
  todos.forEach(s=>{ x0=Math.min(x0,s.a0); x1=Math.max(x1,s.a1); top=Math.max(top,s.h); });
  us.forEach(u=>{
    const end=latEnd(u,P), ext=isExternal(u);
    if(end){ const d=ext?1.2+(u.bodyW||1):(u.bodyH||0.5)+0.5;
      if(end==='ini') x0=Math.min(x0,-d); else x1=Math.max(x1,Lc+d); }
    else { const a=latPos(u,P).a, w=(u.bodyW||1)/2+0.3; x0=Math.min(x0,a-w); x1=Math.max(x1,a+w); }
    if(ext&&u.hM!=null&&u.hM!=='') top=Math.max(top,+u.hM+(u.bodyH||1));
    if(ext&&u.hDucto!=null&&u.hDucto!=='') top=Math.max(top,+u.hDucto+0.6);
  });
  // el corte del arquitecto de fondo entra entero (y puede seguir debajo del piso)
  let bot=0; const bg=bgLatDe(P);
  if(bg&&bg.url){ const mpp=+bg.mpp>0?+bg.mpp:Lc/(bg.w||1), bx=+bg.x||0, by=+bg.y||0;
    x0=Math.min(x0,bx); x1=Math.max(x1,bx+bg.w*mpp); top=Math.max(top,H-by); bot=Math.max(0,by+bg.h*mpp-H); }
  // lo que asoma sobre el techo (equipos de techo, extractores con su flecha): las cotas de arriba van por encima
  let ctop=top; us.forEach(u=>{ if(u.cat==='tc') ctop=Math.max(ctop,H+(u.bodyH||0.5)+0.5); else if(u.wall==='ceiling') ctop=Math.max(ctop,H+(u.bodyH||0.3)+1.3); });
  return {Lc,H,x0,x1,top,ctop,bot,secs,otros};
}
// Geometría de una planta en el lienzo, a una escala y con su piso en FY
function latGeo(e,SC,LX,FY){
  const LY=FY-e.H*SC, LW=e.Lc*SC, LH=e.H*SC;
  return {LX,LY,LW,LH,SC,FY,Lc:e.Lc,H:e.H,x0:e.x0,x1:e.x1,top:e.top,ctop:e.ctop,bot:e.bot||0,secs:e.secs,otros:e.otros,
    R:{x:LX,y:LY,w:LW,h:LH,SC,wm:e.Lc,hm:e.H,out:{top:0,bottom:0,left:0,right:0}}};
}
/* Otra planta en el mismo corte (planta alta o baja): el esquema de otro ambiente del presupuesto.
   P.otraPlanta: {esqId, amb, pos:'arriba'|'abajo', nivel (m: su piso respecto de este; vacío = alto + losa), dx (m: corrimiento), proj}
   Se mira desde el mismo lado (por la brújula de cada uno) y a la misma escala; su fondo no se usa. */
const PARED_VISTA={long:'bottom',long_r:'top',trans:'left',trans_r:'right'};
const VISTA_PARED={bottom:['long',false],top:['long',true],left:['trans',false],right:['trans',true]};
const LOSA=0.2;
function otraNivelDef(P){ const o=P.otraPlanta, q=o&&o.proj; if(!q||!q.room) return 0;
  return o.pos==='abajo'?-Math.round(((+q.room.alto||3)+LOSA)*100)/100:Math.round(((+P.room.alto||3)+LOSA)*100)/100; }
function otraLat(P){
  const o=P&&P.otraPlanta, q=o&&o.proj; if(!q||!q.room) return null;
  let w=PARED_VISTA[vistaKey(P)];
  if(!P.sinNorte&&!q.sinNorte){
    const a=normA(WALL_ANG[w]-(+P.norte||0)), d=k=>Math.abs((normA(WALL_ANG[k]-(+q.norte||0))-a+540)%360-180);
    w=WALLS.reduce((b,k)=>d(k)<d(b)?k:b,w);
  }
  const [corte,esp]=VISTA_PARED[w];
  const Pb={...q, corte, espejo:esp, bg:null, bgLat:null, otraPlanta:null, colores:P.colores, rotulos:P.rotulos, verAlcance:P.verAlcance, flujo:P.flujo};
  const vkb=vistaKey(Pb), us=(Pb.units||[]).filter(u=>u.placed&&!u['lo_'+vkb]);
  const nivel=o.nivel!=null&&o.nivel!==''?+o.nivel:otraNivelDef(P);
  return {P:Pb, us, e:latExt(Pb,us), nivel, dx:+o.dx||0};
}
// Códigos de la vista lateral: con otra planta, una sola numeración (los de esta planta quedan igual)
function codigosLat(P){
  const q=P.otraPlanta&&P.otraPlanta.proj;
  return q&&q.units?codigos({units:[...(P.units||[]),...q.units]}):codigos(P);
}
function latLayout(P,us,extraMb){
  const e=latExt(P,us), ot=otraLat(P);
  let {x0,x1,top,bot}=e, nSecAbajo=e.secs.length;
  if(ot){ const b=ot.e;
    x0=Math.min(x0,ot.dx+b.x0); x1=Math.max(x1,ot.dx+b.x1);
    top=Math.max(top,ot.nivel+b.top); bot=Math.max(bot,b.bot-ot.nivel);
    if(ot.nivel<0) nSecAbajo=b.secs.length;
    top=Math.max(top,ot.nivel<0?e.ctop:ot.nivel+b.ctop); }   // la de arriba lleva las cotas por encima de lo que asoma del techo
  const ml=96, mr=Math.max(50,cuadroAncho(P)), mt=110, mb=(nSecAbajo?128:96)+(extraMb||0);
  const Wm=x1-x0, SC=Math.min((VW-ml-mr)/Wm,(VH-mt-mb)/(top+bot));
  const LX=ml+((VW-ml-mr)-Wm*SC)/2-x0*SC;
  const FY=VH-mb-bot*SC-((VH-mt-mb)-(top+bot)*SC)/2;           // piso
  const G=latGeo(e,SC,LX,FY); G.mb=mb;
  if(ot){ G.otra=latGeo(ot.e,SC,LX+ot.dx*SC,FY-ot.nivel*SC); G.otra.P=ot.P; G.otra.us=ot.us; }
  return G;
}
/* Cuadro de caudales en la lateral: va abajo a la izquierda. Si el dibujo (con sus cotas) llega ahí,
   devuelve cuántos px hay que subirlo. */
/* Recorte de la imagen del presupuesto: P.recorte[clave] = {x,y,w,h} en px del lienzo (VW×VH).
   Clave: 'plan' o 'lat_'+vista (cada lado de la lateral tiene el suyo). La imagen sale con ese recorte,
   llevada a VW de ancho; el título, la brújula y los cuadros van en las esquinas del recorte. */
const recorteKey=(P,view)=>view==='lateral'?'lat_'+vistaKey(P):'plan';
function recorteDe(P,view){
  const c=(P.recorte||{})[recorteKey(P,view)];
  if(!c||!(+c.w>20)||!(+c.h>20)) return null;
  const x=clamp(+c.x||0,-VW/2,VW*1.5-20), y=clamp(+c.y||0,-VH/2,VH*1.5-20);
  return {x, y, w:Math.min(+c.w,VW*1.5-x), h:Math.min(+c.h,VH*1.5-y)};
}
// ¿Qué esquina de abajo del recorte tapa menos el dibujo (local + lo que sale de sus paredes)?
function ladoEnRecorte(R,C,k,HO,P){
  const dv=volTotal(P).n?16:0, y0=C.y+(HO-82-dv)/k, y1=C.y+(HO-12)/k;
  const D={x0:R.x-R.out.left, x1:R.x+R.w+R.out.right, y0:R.y-R.out.top, y1:R.y+R.h+R.out.bottom};
  const tapa=(a,b)=>Math.max(0,Math.min(b,D.x1)-Math.max(a,D.x0))*Math.max(0,Math.min(y1,D.y1)-Math.max(y0,D.y0));
  const iz=tapa(C.x+12/k,C.x+(12+BAL_W)/k), de=tapa(C.x+(VW-BAL_W-12)/k,C.x+(VW-12)/k);
  return iz===de?null:(iz<de?'left':'right');
}
function balAlto(P,us,view,opts){
  if(opts.sinBalance||P.sinCaudal||(P.ocultaBal||{})[view==='lateral'?'lateral':'plan']) return 0;
  if(!us.some(u=>+u.q)) return 0;
  return 70+(volTotal(P).n?16:0);
}
function latChoca(G,bh){
  const bx1=12+BAL_W+10, by0=VH-12-bh-10;
  let need=0;
  [G,G.otra].filter(Boolean).forEach(g=>{
    if(g.LX+g.x0*g.SC-70>=bx1) return;                       // el dibujo (con la cota del alto) arranca a la derecha del cuadro
    const yB=g.FY+Math.max(g.bot*g.SC,g.secs.length?92:60);   // piso + cotas de abajo (o el corte de fondo)
    need=Math.max(need,yB-by0);
  });
  return need;
}
function lateral(P,us,opts){
  opts=opts||{};
  const G=opts.G||latLayout(P,us), {LX,LY,LW,LH,SC,FY,Lc,H}=G, c=corteDe(P);
  const o={verAlc:P.verAlcance!==false, conDucto:conDucto(P,layout(P),us), cod:opts.cod||(conCodigos(P)?codigosLat(P).byUid:null)};
  let s='';
  // corte del arquitecto de fondo: el local y los sectores quedan solo como contorno encima
  const bg=bgLatDe(P), conBg=!!(bg&&bg.url);
  if(conBg){ const b=bgRect(bg,G.R); s+=`<image href="${bg.url}" x="${n1(b.x)}" y="${n1(b.y)}" width="${n1(b.w)}" height="${n1(b.h)}" preserveAspectRatio="none" opacity="${bg.op==null?0.35:bg.op}"/>`; }
  // la otra planta (alta o baja): se ve, pero se edita en su propio esquema
  const Go=!opts.sub&&G.otra, arriba=opts.sub?!!opts.arriba:!!(Go&&Go.FY>FY);
  if(Go) s+='<g pointer-events="none">'+lateral(Go.P,Go.us,{G:Go,sub:true,cod:o.cod,arriba:Go.FY<FY})+'</g>';
  LAT={LX,LY,LW,LH,SC,FY,Lc,corte:c,G};
  // Etiquetas de sectores: si dos caen en el mismo tramo (uno detrás del otro), se apilan en vez de pisarse
  const usadas=[];
  const etiqueta=(a0,a1,h,nom,extra)=>{
    const X=LX+a0*SC, W=(a1-a0)*SC, Y=FY-h*SC, fs=clamp(Math.min(W,h*SC)*0.12,8,12);
    const k=usadas.filter(q=>Math.min(q[1],a1)-Math.max(q[0],a0)>0.5*Math.min(q[1]-q[0],a1-a0)).length;
    usadas.push([a0,a1]);
    const y=Y+Math.min(h*SC/2,26)+k*fs*2.5;
    return text(X+W/2,y-fs*0.6,nom+(extra?' '+extra:''),fs,'#475569')
          +text(X+W/2,y+fs*0.7,`alto ${fmtNum(h)} m`,Math.max(7,fs*0.85),'#64748b',{w:600});
  };
  // sectores pegados al local sobre el eje del corte: del más lejano al más cercano (el de adelante tapa)
  const cost=[...G.secs].sort((p,q)=>p.nz-q.nz);
  const tapado=sx=>cost.some(q=>q!==sx&&q.nz>sx.nz&&q.a0<=sx.a0+0.01&&q.a1>=sx.a1-0.01&&q.h>=sx.h-0.01);
  cost.forEach(({z,a0,a1,h})=>{
    const X=LX+a0*SC, W=(a1-a0)*SC, Y=FY-h*SC;
    s+=conBg?rect(X,Y,W,h*SC,0,'none','#64748b',1.2,' stroke-dasharray="6 4"'):rect(X,Y,W,h*SC,0,z.unido?'#f8fafc':'#f1f5f9','#1a2030',z.unido?3:2);
  });
  [...cost].reverse().forEach(sx=>{ s+=etiqueta(sx.a0,sx.a1,sx.h,sx.z.nom||'Sector anexo',tapado(sx)?'(detrás)':''); });
  const pisoX0=LX+Math.min(0,G.x0)*SC, pisoX1=LX+Math.max(Lc,G.x1)*SC;
  if(conBg) s+=rect(LX,LY,LW,LH,0,'none','#334155',1.5,' stroke-dasharray="8 5"');
  else {
    s+=rect(LX,LY,LW,LH,0,'#f8fafc','#1a2030',3);
    for(let x=LX;x<LX+LW;x+=20) s+=line(x,LY,x-12,LY-12,'#cbd5e1',1);
    for(let x=pisoX0;x<pisoX1;x+=14) s+=line(x,FY,x+10,FY+10,'#cbd5e1',1);
    s+=line(pisoX0,FY,pisoX1,FY,'#1a2030',1.5);
    // sector unido pegado a un costado: sin pared entre el local y él
    G.secs.filter(x=>x.z.unido).forEach(x=>{ const hh=Math.min(x.h,H)*SC;
      if(Math.abs(x.a1)<0.02) s+=line(LX,FY-4,LX,FY-hh+4,'#f8fafc',5);
      if(Math.abs(x.a0-Lc)<0.02) s+=line(LX+LW,FY-4,LX+LW,FY-hh+4,'#f8fafc',5); });
    const su=G.secs.filter(x=>x.z.unido);
    su.forEach(a=>su.forEach(b=>{ if(a!==b&&Math.abs(a.a1-b.a0)<0.02){ const hh=Math.min(a.h,b.h)*SC; s+=line(LX+a.a1*SC,FY-4,LX+a.a1*SC,FY-hh+4,'#f8fafc',5); } }));
  }
  // sectores detrás o delante del local (no quedan a un costado en esta vista): contorno punteado
  [...G.otros].sort((p,q)=>q.nz-p.nz).forEach(sx=>{
    const X=LX+sx.a0*SC, W=(sx.a1-sx.a0)*SC, Y=FY-sx.h*SC;
    s+=rect(X,Y,W,sx.h*SC,0,'none','#94a3b8',1.3,' stroke-dasharray="7 4"');
    s+=etiqueta(sx.a0,sx.a1,sx.h,sx.z.nom||'Sector anexo',sx.lado==='atras'?'(atrás)':'(adelante)');
  });
  const fs=Math.max(11,Math.min(14,Math.round(SC*0.18)));
  // cotas: abajo el local y los sectores en cadena (y el total); a la izquierda, el alto
  const ch=[[0,Lc],...G.secs.map(x=>[x.a0,x.a1])].sort((a,b)=>a[0]-b[0])
    .filter((r,i,arr)=>!arr.slice(0,i).some(q=>Math.abs(q[0]-r[0])<0.02&&Math.abs(q[1]-r[1])<0.02));
  // en la planta de arriba de un corte con dos plantas, las cotas van por encima (abajo está la otra)
  const yc1=arriba?FY-(G.ctop||G.top)*SC-30:FY+44, yc2=arriba?yc1-32:FY+76;
  ch.forEach(([a,b])=>{ s+=cota(LX+a*SC,yc1,LX+b*SC,yc1,fmtM(b-a),fs,false); });
  if(ch.length>1){ const a=ch[0][0], b=Math.max(...ch.map(i=>i[1])); s+=cota(LX+a*SC,yc2,LX+b*SC,yc2,'Total '+fmtM(b-a),fs,false); }
  if((Go||opts.sub)&&P.amb) s+=text(LX+8,FY-10,P.amb,10,'#475569',{anchor:'start'});
  s+=cota(Math.max(24,LX+G.x0*SC-34),LY,Math.max(24,LX+G.x0*SC-34),FY,fmtM(H),fs,true);
  const [wIni,wFin]=(c==='long'?['left','right']:['top','bottom'])[espejo(P)?'reverse':'slice']();
  if(!P.sinNorte) s+=text(LX+26,LY+12,wallName(P,wIni).toUpperCase(),8,'#94a3b8')+text(LX+LW-26,LY+12,wallName(P,wFin).toUpperCase(),8,'#94a3b8');
  const vk=vistaKey(P);
  s+=ductosPlan(P,G.R,opts.sel,vk);
  // equipos: de costado o de frente según hacia dónde soplan en la planta (o como se eligió en cada uno)
  // el local y los sectores unidos pegados a sus costados: un solo espacio para el aire
  let u0=0, u1=Lc; const uni=G.secs.filter(x=>x.z.unido);
  [...uni].sort((p,q)=>q.a1-p.a1).forEach(x=>{ if(Math.abs(x.a1-u0)<0.02) u0=x.a0; });
  [...uni].sort((p,q)=>p.a0-q.a0).forEach(x=>{ if(Math.abs(x.a0-u1)<0.02) u1=x.a1; });
  const idx={}, tot={}, rs=[];
  us.forEach(u=>{ const k=latEnd(u,P)||('f'+u.uid); tot[k]=(tot[k]||0)+1; });
  us.forEach(u=>{
    const end=latEnd(u,P), k=end||('f'+u.uid); idx[k]=idx[k]||0;
    const lp=latPos(u,P), x=LX+lp.a*SC;
    const enUni=!lp.sec||(lp.sec.unido&&lp.sec.a0>=u0-0.02&&lp.sec.a1<=u1+0.02);
    const Gu={...G, E0:LX+(enUni?u0:lp.sec.a0)*SC, E1:LX+(enUni?u1:lp.sec.a1)*SC};
    if(lp.sec){ Gu.LY=FY-lp.sec.h*SC; Gu.LH=lp.sec.h*SC; }   // en un sector: su techo es otro
    rs.push({u,lp,r:unitLateral(u,x,end,Gu,idx[k],tot[k],o,P)});
    idx[k]++;
  });
  rs.forEach(({r})=>{ if(r.ducto) s+=r.ducto; });     // los ductos que salen de los Siroco, debajo de los equipos
  rs.forEach(({u,lp,r})=>{
    const on=u.uid===opts.sel;
    s+=`<g class="u" data-uid="${esc(u.uid)}"${r.base!=null?` data-base="${n1(r.base)}"`:''}${r.lx?` data-lx="${n1(lp.a)}"`:''}${on?' filter="url(#selGlow)"':''}>${r.s}</g>`;
  });
  s+=elemsPlan(P,G.R,opts.sel,vk);
  if(!opts.sub){ const Gl=Go&&Go.FY>FY?Go:G;   // la escala, debajo de la planta de abajo
    s+=scaleBar(Gl.LX+Gl.LW-(SC>80?1:SC>30?2:SC>15?5:SC>6?10:20)*SC,Gl.FY+(Gl.secs.length?104:70),SC); }
  return s;
}
// Un equipo en el corte. Devuelve {s, base (altura de montaje si se puede subir/bajar), lx (si se puede correr)}
function unitLateral(u,x,end,G,i,n,o,P){
  const {LX,LY,LW,LH,SC,FY,Lc,H}=G;
  const m=PAL[u.cat]||PAL.pw, bW=Math.min(u.bodyW*SC,LW*0.3), bH=u.bodyH*SC;
  const cod=o&&o.cod&&o.cod[u.uid];
  const lbl=cod||u.name.replace('Extractor ','').replace(' Touch','').replace(' Std','');
  const lbl2=cod||lbl.split(' ').slice(0,2).join(' ');
  let s='', base=null, lx=false, ducto='';
  switch(u.cat){
    case 'tc':{
      lx=true;
      s+=rect(x-bW/2,LY-bH,bW,bH,3,`url(#h_tc)`,m.col,1.5);
      const r=Math.min(u.apR>0?u.apR*SC:bW*0.3,bW*0.45,18);
      s+=rect(x-r,LY-2,2*r,6,1,m.col);
      const fa=LH*0.6;
      if(!u.sinFlecha&&!(o.conDucto&&o.conDucto.has(u.uid))) s+=arrow(x,LY+6,x,LY+6+fa,AIR_IN,2)+arrow(x-r,LY+6,x-r-fa*0.35,LY+6+fa*0.8,AIR_IN,1.6)+arrow(x+r,LY+6,x+r+fa*0.35,LY+6+fa*0.8,AIR_IN,1.6);
      s+=text(x,LY-bH-9,cod||u.name.replace('Techo','').trim(),8,m.col);
      break;
    }
    case 'pw':case 'ext_exa':{
      const air=u.cat==='pw';
      if(u.wall==='ceiling'){   // extractor en el techo (con adaptador)
        lx=true;
        const w2=Math.min(u.bodyW*SC,LW*0.15), depth=Math.max(bH,6), ap=Math.max(u.apW,u.apH)*SC;
        s+=rect(x-w2/2,LY-depth,w2,depth,3,m.fill,m.col,1.5)+rect(x-ap/2,LY-5,ap,5,2,m.col);
        s+=arrow(x,LY-depth-2,x,LY-depth-30,AIR_OUT,2)+text(x,LY-depth-40,lbl,8,m.col);
        break;
      }
      const uHm=altoEquipo(u), uH=uHm*SC;
      // De costado o de frente: según hacia dónde sopla en la planta, o lo elegido en el equipo para esta vista (u.lv_<vista>).
      // 'pared' = de perfil en una pared cortada · 'perfil' = de costado donde está · 'frente' = de frente
      const vis=u['lv_'+vistaKey(P)]||'auto'; let modo, d=0;
      if(vis==='frente') modo='frente';
      else if(vis==='izq'||vis==='der'){ d=vis==='izq'?-1:1; modo=(end==='ini'&&d>0)||(end==='fin'&&d<0)?'pared':'perfil'; }
      else if(end) modo='pared';
      else { const de=dirEje(P,u); if(Math.abs(de)>0.7){ modo='perfil'; d=de>0?1:-1; } else modo='frente'; }
      // Altura de montaje: hM = m del piso a la base del equipo. Sin dato: la de siempre
      // (centro al 62% del alto), escalonando si hay varios en la misma pared cortada.
      const sp=uH+10, desf=modo==='pared'?(i*sp-(n-1)*sp/2)/SC:0;
      base=clamp(u.hM!=null&&u.hM!==''?+u.hM:altDefault(u,H)-desf, 0, Math.max(0,H-uHm));
      const my=FY-base*SC-uH/2;
      const cotaAlt=(cx)=>{ if(base<0.2) return ''; const y1=FY, y2=my+uH/2, c='#64748b';
        return line(cx,y1,cx,y2,c,0.9,'3 2')+line(cx-4,y2,cx+4,y2,c,1.2)+line(cx-4,y1,cx+4,y1,c,1.2)
          +text(cx-7,(y1+y2)/2,`${fmtNum(base)} m`,8,c,{rot:-90,w:700}); };
      const sinFl=!!u.sinFlecha||!!(o.conDucto&&o.conDucto.has(u.uid)), depth=Math.max(bH,6);
      const yIn=v=>clamp(v,LY+5,FY-5);   // las flechas de los costados abren sin atravesar piso ni techo
      const flechas=(x0,dd,fa)=>arrow(x0,my,x0+dd*fa,my,AIR_IN,2)+arrow(x0,my-uH*0.3,x0+dd*fa*0.8,yIn(my-uH*0.3+fa*0.12),AIR_IN,1.6)+arrow(x0,my+uH*0.3,x0+dd*fa*0.8,yIn(my+uH*0.3+fa*0.18),AIR_IN,1.6);
      if(modo==='pared'){   // de perfil, en la pared cortada
        const N=end==='ini', bx=N?LX-depth:LX+LW;
        s+=rect(bx,my-uH/2,depth,uH,3,air?'url(#h_pw)':m.fill,m.col,1.5);
        s+=rect(N?LX-6:LX+LW,my-uH/2,6,uH,2,m.col);
        if(air&&!sinFl){
          const dd=N?1:-1, x0=N?LX+3:LX+LW-3, lim=(N?(G.E1!=null?G.E1:LX+LW)-x0:x0-(G.E0!=null?G.E0:LX))-3;   // el aire sigue en un sector unido
          const alc=alcDe(u), fa=alc>0?Math.min(alc*SC,lim):Math.min(LW*0.3,lim);
          s+=flechas(x0,dd,fa);
          if(alc>0&&o.verAlc) s+=text(x0+dd*fa*0.5,my-9,`Alcance ≈ ${fmtNum(alc)} m`,8,'#1d4ed8',{w:600});
        } else if(!air){ const dd=N?-1:1, x0=N?LX-depth-3:LX+LW+depth+3; s+=arrow(x0,my,x0+dd*30,my,AIR_OUT,2); }
        s+=text(bx+depth/2,my,lbl2,7,m.col,{rot:-90});
        s+=cotaAlt(N?bx-10:bx+depth+18);
      } else if(modo==='perfil'){   // de costado donde está (suelto y girado a lo largo del corte, o elegido así)
        lx=true;
        const bx=x-depth/2;
        s+=rect(bx,my-uH/2,depth,uH,3,air?'url(#h_pw)':m.fill,m.col,1.5);
        s+=rect(d>0?x+depth/2-6:bx,my-uH/2,6,uH,2,m.col);   // boca
        if(air&&!sinFl){
          const e0=G.E0!=null?G.E0:LX, e1=G.E1!=null?G.E1:LX+LW;   // hasta la pared del espacio (local + sectores unidos)
          const x0=x+d*(depth/2+3), dentro=x0>e0&&x0<e1, lib=Math.max(12,dentro?(d>0?e1-x0:x0-e0)-4:LW*0.5);
          const alc=alcDe(u), fa=alc>0?Math.min(alc*SC,lib):Math.min(LW*0.3,lib);
          s+=flechas(x0,d,fa);
          if(alc>0&&o.verAlc) s+=text(x0+d*fa*0.5,my-9,`Alcance ≈ ${fmtNum(alc)} m`,8,'#1d4ed8',{w:600});
        } else if(!air){ const x0=x-d*(depth/2+3); s+=arrow(x0,my,x0-d*30,my,AIR_OUT,2); }
        s+=text(x,my,lbl2,7,m.col,{rot:-90});
        s+=cotaAlt(d>0?bx-10:bx+depth+18);
      } else {   // de frente: en la pared del fondo o de adelante, o suelto donde está
        lx=true;
        const w=Math.max(bW,10), dash=suelto(u)?' stroke-dasharray="4 3"':'';
        s+=rect(x-w/2,my-uH/2,w,uH,3,m.fill,m.col,1.5,dash);
        const r=Math.min(w,uH)*0.36;
        s+= air ? ventilador(x,my,r,m.col) : helice(x,my,r,m.col);
        s+=cotaAlt(x+w/2+12);
        s+=text(x,my-uH/2-9,lbl2,7,m.col);
      }
      break;
    }
    case 'si_siroco':case 'si_central':{
      const bw=Math.max(u.bodyW*SC,20), bh=Math.max(bH,20), GAP=Math.max(20,1.0*SC);
      base=Math.max(0,u.hM!=null&&u.hM!==''?+u.hM:0);   // apoyado en el piso, o más arriba (techo)
      const by=FY-base*SC-bh;
      // Boca de salida de costado (como el ROTO 155), arriba del medio del cuerpo
      const bs=clamp(Math.max(u.apW||0,u.apH||0,0.5)*SC,8,Math.min(bw,bh)*0.7), yb=by+bh*0.4, st=Math.max(5,0.15*SC);
      const dp=ductoPlanDe(P,u), conD=!!dp&&u.ductoLat!=='no';
      let modo, d=0;
      if(end) modo='pared';
      else if(suelto(u)&&Math.abs(dirEje(P,u))>0.7){ modo='perfil'; d=dirEje(P,u)>0?1:-1; }
      else modo='frente';
      let bocaX, bocaY=yb;
      if(modo!=='frente'){   // de costado: la boca asoma del lado del local
        let bx;
        if(modo==='pared'){ const N=end==='ini'; d=N?1:-1; bx=N?LX-GAP-bw:LX+LW+GAP; }
        else { lx=true; bx=x-bw/2; }
        bocaX=d>0?bx+bw+st:bx-st;
        if(modo==='pared'&&!conD){   // sin ducto de la planta: el aire entra por la pared
          const wx=end==='ini'?LX:LX+LW, yc=clamp(yb,LY+8,FY-8);
          s+=line(bocaX,yb,wx,yc,m.col,Math.max(6,bs*0.8),'',' opacity=".25"')+line(bocaX,yb,wx,yc,m.col,1.5,'5 4');
          if(!u.sinFlecha&&!(o.conDucto&&o.conDucto.has(u.uid))){ const fa=Math.min(LW*0.3,LH*0.6); s+=arrow(wx+d*5,yc,wx+d*(5+fa),yc,AIR_IN,2); }
        }
        s+=rect(bx,by,bw,bh,4,`url(#h_${u.cat})`,m.col,2);
        s+=rect(d>0?bx+bw:bx-st,yb-bs/2,st,bs,1,m.fill,m.col,1.5);   // boca
        s+=text(bx+bw/2,by-9,lbl2,7,m.col);
      } else {   // de frente: se ve la boca; si queda detrás del corte (patio, pared del fondo), punteado
        lx=true;
        const q=posPlanM(u,P), cr=corteDe(P)==='trans'?q.x:q.y, Lx=corteDe(P)==='trans'?(+P.room.largo||10):(+P.room.ancho||6);
        const pos=latPos(u,P).a;
        // el lado del fondo depende de desde dónde se mira (en planta: y=0 o x=0 con 'lejosCero')
        const lejosCero=(corteDe(P)==='long')!==espejo(P);
        const detras=pos>0&&pos<Lc&&(lejosCero?cr<=0.01:cr>=Lx-0.01);
        const dash=detras?' stroke-dasharray="5 4"':'';
        s+=rect(x-bw/2,by,bw,bh,4,detras?m.fill:`url(#h_${u.cat})`,m.col,2,dash);
        s+=rect(x-bs/2,yb-bs/2,bs,bs,2,'#fff',m.col,1.5,dash)+caracol(x,yb,bs*0.32,m.col);
        s+=text(x,by-9,lbl2+(detras?' (atrás)':''),7,m.col);
        bocaX=x; bocaY=yb-bs/2;
      }
      // Ducto que sale de la boca y sigue el recorrido de la planta, a la altura elegida (u.hDucto)
      if(conD){
        const hd=u.hDucto!=null&&u.hDucto!==''?+u.hDucto:hDuctoDef(P,dp.el), yd=FY-hd*SC;
        const pts=[{x:bocaX,y:bocaY}];
        if(modo!=='frente'){ const xe=bocaX+d*Math.max(8,modo==='pared'?(GAP-st)/2:0.4*SC); pts.push({x:xe,y:bocaY},{x:xe,y:yd}); }
        else pts.push({x:bocaX,y:yd});
        dp.pts.forEach(q=>{ const X=LX+axDe(P,q)*SC, b=pts[pts.length-1]; if(Math.abs(X-b.x)>1||Math.abs(yd-b.y)>1) pts.push({x:X,y:yd}); });
        const M=pts.map(p=>({x:(p.x-LX)/SC, y:(p.y-LY)/SC}));
        const rej=(dp.el.rej||[]).map(sm=>{ const pp=pointAt(dp.el.pts,sm), pr=projOnPath(M,axDe(P,pp),(yd-LY)/SC); return pr?pr.s:null; }).filter(v=>v!=null);
        ducto=ductoSVG({kind:dp.el.kind||'iny', ancho:altoDucto(dp.el), pts:M, rej, seccion:dp.el.seccion, abajo:true, auto:true}, G.R, false);
      }
      break;
    }
    case 'ext_si':{
      lx=true;
      const r=Math.max(12,Math.min(u.apR>0?u.apR*SC:16,24)), y=LY+LH*0.6;
      s+=`<g transform="translate(${n1(x)},${n1(y)})">${caracol(0,0,r,m.col)}</g>`;
      s+=arrow(x,y-r,x,y-r-26,AIR_OUT,1.8)+text(x,y+r+10,lbl,7,m.col);
      break;
    }
    case 'po':{
      lx=true;
      const w=Math.max(bW,14), h=Math.max(bH,10);
      const c=corteDe(P), ar=poAng(u)*Math.PI/180, pr=(c==='trans'?-Math.cos(ar):Math.sin(ar))*(espejo(P)?-1:1), d=pr<-1e-6?-1:1;
      // el aire llega hasta la pared del espacio donde está (el local o su sector)
      const e0=G.E0!=null?G.E0:LX, e1=G.E1!=null?G.E1:LX+LW, lib=Math.max(12,(d>0?e1-(x+w/2):(x-w/2)-e0)-4);
      const fa=Math.min((alcDe(u)>0?alcDe(u)*SC:LW*0.3)*Math.max(Math.abs(pr),0.3),lib);
      s+=rect(x-w/2,FY-h-4,w,h,3,m.fill,m.col,1.5)+circle(x-w/2+4,FY-2,2.5,m.col)+circle(x+w/2-4,FY-2,2.5,m.col);
      if(!u.sinFlecha) s+=arrow(x+d*w/2,FY-h/2-4,x+d*(w/2+fa),FY-h/2-4,AIR_PO,2);
      s+=text(x,FY-h-14,cod||u.name.replace('Portatil ','R').replace('ROTO ','R'),7,m.col);
      break;
    }
  }
  return {s, base, lx, ducto};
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
  let R=opts.R||layout(P);   // opts.R: escala congelada mientras se arrastra algo
  const us=(P.units||[]).filter(u=>u.placed);
  let s=defs()+rect(-VW/2,-VH/2,VW*2,VH*2,0,'#fff');   // más grande que la hoja: el recorte puede salir de ella
  if(view==='lateral'){
    const vkL=vistaKey(P), usL=us.filter(u=>!u['lo_'+vkL]);
    let G=opts.G;
    if(!G){ G=latLayout(P,usL); const bh=balAlto(P,us,view,opts);
      if(bh){ let ex=0; for(let i=0;i<6;i++){ const n=latChoca(G,bh); if(n<=1) break; ex+=n; G=latLayout(P,usL,ex); } } }
    s+=lateral(P,usL,Object.assign({},opts,{G}));
    R=LAT.G.R;               // en el corte, las coordenadas de los elementos son las del corte
    const bgl=bgLatDe(P);
    if(opts.bgEdit&&bgl&&bgl.url) s+=bgManijas(bgl,R,opts.hs||10);
    if(opts.cal){ const c=opts.cal, k="#ea580c"; s+=line(c.x1,c.y1,c.x2,c.y2,k,2,"6 4")+circle(c.x1,c.y1,5,"#fff",k,2)+circle(c.x2,c.y2,5,"#fff",k,2); }
    if(opts.ddraft) s+=ductoSVG(opts.ddraft,R,false,true);
    if(opts.draft){ const d=opts.draft; s+=arrow(d.x1,d.y1,d.x2,d.y2,'#94a3b8',1.6,true); }
    if(opts.cdraft) s+=cotaSVG(opts.cdraft,R,false,true);
    if(opts.vh){ const el=(P.elems||[]).find(e=>e.id===opts.vh); s+=manijasPts(el,R,opts.hs||10); }
    if(opts.iman){ const m=opts.iman; s+=circle(m.x,m.y,(opts.hs||10)*0.9,'none','#16a34a',2)+circle(m.x,m.y,2.5,'#16a34a'); }
  } else {
    s+=roomPlan(R,opts.bg!==undefined?opts.bg:P.bg,P);
    s+=sectoresPlan(P,R,opts.sel);                // sectores anexos pegados al local
    s+=piezasPlan(P,R,opts.sel);                  // imágenes sueltas y canchas (debajo de los equipos)
    s+=aberturasPlan(P,R,opts.sel);               // puertas, portones y ventanas sobre las paredes
    s+=ductosPlan(P,R,opts.sel);                  // los ductos van debajo de los equipos
    if(opts.ddraft) s+=ductoSVG(opts.ddraft,R,false,true);
    // primero los exteriores (detrás), después el resto; las etiquetas, arriba de todo
    const labels=[], o={P, flujo:P.flujo||'flechas', verAlc:P.verAlcance!==false, conDucto:conDucto(P,R,us), cod:conCodigos(P)?codigos(P).byUid:null};
    us.filter(isExternal).forEach(u=>{ s+=unitPlan(u,R,u.uid===opts.sel,labels,o); });
    us.filter(u=>!isExternal(u)).forEach(u=>{ s+=unitPlan(u,R,u.uid===opts.sel,labels,o); });
    s+=labels.join('');
    s+=elemsPlan(P,R,opts.sel);
    if(opts.draft){ const d=opts.draft; s+=arrow(d.x1,d.y1,d.x2,d.y2,'#94a3b8',1.6,true); }
    if(opts.cdraft) s+=cotaSVG(opts.cdraft,R,false,true);
    if(opts.vh){ const el=(P.elems||[]).find(e=>e.id===opts.vh); s+=manijasPts(el,R,opts.hs||10); }
    if(opts.iman){ const m=opts.iman; s+=circle(m.x,m.y,(opts.hs||10)*0.9,'none','#16a34a',2)+circle(m.x,m.y,2.5,'#16a34a'); }  // punto imantado
    // Editando el plano de fondo: contorno y manijas en las esquinas (solo en el editor, no en la imagen)
    if(opts.bgEdit&&P.bg&&P.bg.url) s+=bgManijas(P.bg,R,opts.hs||10);
    if(opts.cal){ const c=opts.cal, k="#ea580c"; s+=line(c.x1,c.y1,c.x2,c.y2,k,2,"6 4")+circle(c.x1,c.y1,5,"#fff",k,2)+circle(c.x2,c.y2,5,"#fff",k,2); }
  }
  // Cuadro de caudales abajo, del lado donde no pisa equipos de la pared Sur; la escala, del otro.
  const C=opts.sinRecorte?null:recorteDe(P,view), k=C?VW/C.w:1, HO=C?Math.round(C.h*k):VH;
  let lado=view==='lateral'?'left':ladoBalance(us,R);
  if(C&&view!=='lateral') lado=ladoEnRecorte(R,C,k,HO,P)||lado;
  if(view!=='lateral'){
    const sx=lado==='left'?R.x+R.w-gridBarPx(R.SC):R.x;
    s+=scaleBar(sx,Math.min(VH-16,R.y+R.h+R.out.bottom+18),R.SC);
  }
  // recorte (si hay): la imagen sale con ese pedazo, a VW de ancho (C, k y HO se calculan arriba)
  // título, brújula y cuadros: en las esquinas de la imagen (o del recorte). El de caudales se puede sacar (P.sinCaudal)
  const sinBal=!balAlto(P,us,view,opts);
  let ov=(view==="lateral"?"":compass(P))+(sinBal?'':balance(us,lado,P,HO));
  if(!opts.sinBalance&&conCodigos(P)) ov+=cuadroRef((view==='lateral'?codigosLat(P):codigos(P)).rows,view!=='lateral'&&!P.sinNorte?80:36);
  if(P.amb) ov+=text(16,22,P.amb+(view==='lateral'?' — vista lateral':' — planta'),12,'#0D1B2E',{anchor:'start',halo:false});
  // out: lo que va en la imagen (VW × HO) · inner: lo que se ve en el editor (lienzo entero, con los cuadros sobre el recorte)
  const out=C?`<svg x="0" y="0" width="${VW}" height="${HO}" viewBox="${n1(C.x)} ${n1(C.y)} ${n1(C.w)} ${n1(C.h)}" preserveAspectRatio="none">${s}</svg>`+ov:s+ov;
  const inner=C?s+`<g transform="translate(${n1(C.x)} ${n1(C.y)}) scale(${(1/k).toFixed(5)})">${ov}</g>`:s+ov;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${HO}" width="${VW}" height="${HO}">${out}</svg>`;
  return {inner, out, svg, R, RL:view==='lateral'?LAT:null, W:VW, H:HO, C};
}
// Editando el plano de fondo: contorno y manijas en las esquinas (solo en el editor, no en la imagen)
function bgManijas(bg,R,hs){
  const b=bgRect(bg,R), k='#ea580c';
  let s=rect(b.x,b.y,b.w,b.h,0,'none',k,1.5,' stroke-dasharray="7 5"');
  [['tl',b.x,b.y],['tr',b.x+b.w,b.y],['bl',b.x,b.y+b.h],['br',b.x+b.w,b.y+b.h]].forEach(([c,x,y])=>{
    s+=`<rect data-bgh="${c}" x="${n1(x-hs/2)}" y="${n1(y-hs/2)}" width="${hs}" height="${hs}" fill="#fff" stroke="${k}" stroke-width="2" style="cursor:${c==='tl'||c==='br'?'nwse':'nesw'}-resize"/>`;
  });
  return s;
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
  const a=build(P,{view:'plan'}), b=build(P,{view:'lateral',sinBalance:true}), H=a.H+b.H;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${H}" width="${VW}" height="${H}">${a.out}<g transform="translate(0,${a.H})">${b.out}</g>${line(40,a.H,VW-40,a.H,'#cbd5e1',1,'6 5')}</svg>`;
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

G.EsqRender={VW,VH,META,DKIND,WALL_CATS,WALLS,isExternal,isInFlow,onWall,suelto,layout,unitPos,bgRect,pathLen,pointAt,projOnPath,altoEquipo,altDefault,secDims,conDucto,wallName,corteDe,latPos,latEnd,vistaKey,recorteKey,piezaDims,piezaBox,recorteDe,largoCorte,latEje,dirEje,bgLatDe,ductoPlanDe,hDuctoDef,codigos,sectorEn,paredesSectores,AB_ANCHO,otraLat,otraNivelDef,build,imagenModo,imagenSVG,toPNG,version:24};
})(window);
