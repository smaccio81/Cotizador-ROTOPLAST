// Modo Alquiler (eventos) del cotizador. Se carga despues del script principal de index.html
// y usa sus globales (S, _db, _clone, allEqs, getP, TIMG, _ars, fn, _esc, ptTipo, getImg, _pptoBody, openPrintWindow...).
// ================================================================
// ALQUILER (eventos) — ex "presupuestador-simpleclima"
// Config de la flota/costos/precio/escala: global (localStorage + Firestore config/alquiler).
// Presupuesto (S.alq.items + campos al_*): se guarda con cada presupuesto.
// Valor de cada equipo para amortizar = costo de lista del catálogo, salvo valor cargado a mano.
// ================================================================
const ALQ_LS='sc_alq_cfg';
const ALQ_ESCALA_DEF=[
  {label:'1–2 días',desde:1,hasta:2,desc:0},
  {label:'3–4 días',desde:3,hasta:4,desc:10},
  {label:'5–9 días',desde:5,hasta:9,desc:20},
  {label:'10–14 días',desde:10,hasta:14,desc:30},
  {label:'15+ días',desde:15,hasta:99,desc:38},
];
const ALQ_DEF={
  flota:[{id:'roto55',lx:0},{id:'roto58',lx:0},{id:'roto52',lx:0},{id:'roto46',lx:0},{id:'roto140t',lx:15000}],
  tc:1400,vida:5,ev:10,mnt:5,flete:19000,cap:4,mano:40000,insumos:10000,
  modo:'margen',margen:60,prm:80000,escala:ALQ_ESCALA_DEF
};
const _clone=o=>JSON.parse(JSON.stringify(o));
let ALQ=_clone(ALQ_DEF);
let _alqTab='pres',_alqSelP=0,_alqSelE=0;
S.alq={items:[]};
const _esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const _ars=n=>'$ '+Math.round(n||0).toLocaleString('es-AR');
const _alqVal=id=>((document.getElementById(id)||{}).value||'').trim();

// --- persistencia de la config ---
function alqLoadCfg(){
  try{const s=localStorage.getItem(ALQ_LS);if(s)ALQ={..._clone(ALQ_DEF),...JSON.parse(s)};}catch(e){}
  if(_db)_db.collection('config').doc('alquiler').get().then(d=>{
    if(!d.exists)return;
    const c=d.data()||{};
    const loc=ALQ._savedAt||'';
    if((c._savedAt||'')>loc){ALQ={..._clone(ALQ_DEF),...c};try{localStorage.setItem(ALQ_LS,JSON.stringify(ALQ));}catch(e){}
      if(S.modo==='al')alqRender();}
  }).catch(e=>console.warn('[Alquiler] config nube:',e.message));
}
let _alqSaveT=null;
function alqSaveCfg(){
  ALQ._savedAt=new Date().toISOString();
  try{localStorage.setItem(ALQ_LS,JSON.stringify(ALQ));}catch(e){}
  clearTimeout(_alqSaveT);
  _alqSaveT=setTimeout(()=>{if(_db)_db.collection('config').doc('alquiler').set(ALQ).catch(e=>console.warn('[Alquiler] no se pudo guardar config en la nube:',e.message));},1200);
}
function alqSet(k,v){
  ALQ[k]=(k==='modo')?v:(parseFloat(v)||0);
  alqSaveCfg();
  if(k==='modo')alqRenderPrecio();
  alqRenderCostos();alqRenderPrecio(true);alqRenderEscala();alqRenderPres();
}

// --- cálculo ---
// Costos separados según cómo ocurren:
//  · por día de uso y por equipo: amortización + mantenimiento (repartidos en los días de alquiler
//    de la temporada, ALQ.ev) + insumos
//  · por evento (una sola vez): flete por viaje (ALQ.cap equipos por viaje) + mano de obra de
//    instalación/retiro + logística extra de cada equipo que la tenga
// El precio base por día sale del caso de referencia "1 equipo, 1 día" (igual que el presupuestador
// original); la escala de descuentos por días baja ese precio en eventos largos.
function alqEq(id){return allEqs().find(e=>e.id===id);}
function alqUsd(f){return (f.usd!=null&&f.usd!=='')?+f.usd:getP(f.id,'c');}
function alqDiario(f){
  const ars=alqUsd(f)*(ALQ.tc||0),vida=ALQ.vida||5,ev=ALQ.ev||10;
  return (ars/vida)/ev+(ars*(ALQ.mnt||0)/100)/ev+(ALQ.insumos||0);
}
function alqViajes(q){return Math.max(1,Math.ceil(q/(ALQ.cap||1)));}
// Costo real de un evento: items [{f,dias,qty}]
function alqCostoEvento(items){
  const q=items.reduce((s,x)=>s+x.qty,0);
  if(!q)return {total:0,dias:0,evento:0,viajes:0};
  const dias=items.reduce((s,x)=>s+alqDiario(x.f)*x.dias*x.qty,0);
  const viajes=alqViajes(q);
  const evento=viajes*(ALQ.flete||0)+(ALQ.mano||0)+items.reduce((s,x)=>s+(+x.f.lx||0)*x.qty,0);
  return {total:dias+evento,dias,evento,viajes};
}
function alqCostoRef(f){return alqCostoEvento([{f,dias:1,qty:1}]).total;} // 1 equipo, 1 día
function alqPrecioBase(f){return ALQ.modo==='margen'?alqCostoRef(f)*(1+(ALQ.margen||0)/100):(ALQ.prm||0);}
function alqDesc(d){for(const e of ALQ.escala){if(d>=e.desde&&d<=e.hasta)return +e.desc||0;}return 0;}
function alqDescTot(dias,adj){return Math.min(alqDesc(dias)+(+adj||0),60);}
function alqPrecioFinal(f,dias,adj){return alqPrecioBase(f)*(1-alqDescTot(dias,adj)/100);}
function alqFlota(id){return ALQ.flota.find(f=>f.id===id);}
const _alqCls=m=>m>=40?'g':m>=20?'a':'r';

// --- navegación ---
function alqTab(t){
  _alqTab=t;
  document.querySelectorAll('.al-tabs .etab').forEach(b=>b.classList.toggle('active',b.dataset.t===t));
  document.querySelectorAll('#dAL .al-sec').forEach(s=>s.style.display=s.id==='al_'+t?'block':'none');
  alqRender();
}
function alqRender(){
  if(!S.alq.items.length&&ALQ.flota.length)S.alq.items.push({id:ALQ.flota[0].id,dias:1,qty:1,adj:0});
  alqRenderFlota();alqRenderCostos();alqRenderPrecio();alqRenderEscala();alqRenderPres();
}

// --- flota ---
function alqRenderFlota(){
  const tb=document.getElementById('al_flota_body');if(!tb)return;
  tb.innerHTML=ALQ.flota.map((f,i)=>{const e=alqEq(f.id);if(!e)return '';
    return `<tr><td><b>${e.n}</b> <span style="color:#aaa;font-size:10px;">${fn(e.q)} m³/h</span></td>
      <td style="text-align:right;"><input type="number" min="0" value="${f.usd!=null&&f.usd!==''?f.usd:''}" placeholder="${fn(getP(f.id,'c'))} (lista)" oninput="alqFlotaSet(${i},'usd',this.value)"></td>
      <td style="text-align:right;"><input type="number" min="0" value="${f.lx||0}" oninput="alqFlotaSet(${i},'lx',this.value)"></td>
      <td>${ALQ.flota.length>1?`<button class="al-del" title="Quitar de la flota" onclick="alqFlotaDel(${i})">✕</button>`:''}</td></tr>`;}).join('');
  const sel=document.getElementById('al_flota_add');
  if(sel){
    const cats=[['po','Portátiles y ventiladores'],['pw','Pared'],['tc','Techo'],['si','Siroco']];
    sel.innerHTML=cats.map(([c,l])=>`<optgroup label="${l}">`+EQI_BASE[c].filter(e=>!alqFlota(e.id)).map(e=>`<option value="${e.id}">${e.n}</option>`).join('')+`</optgroup>`).join('');
  }
}
function alqFlotaSet(i,k,v){
  if(k==='usd')ALQ.flota[i].usd=(v===''?null:parseFloat(v)||0);else ALQ.flota[i].lx=parseFloat(v)||0;
  alqSaveCfg();alqRenderCostos();alqRenderPrecio(true);alqRenderEscala();alqRenderPres();
}
function alqFlotaAdd(){const id=_alqVal('al_flota_add');if(!id||alqFlota(id))return;ALQ.flota.push({id,lx:0});alqSaveCfg();alqRender();}
function alqFlotaDel(i){
  const id=ALQ.flota[i].id;
  if(S.alq.items.some(it=>it.id===id)&&!confirm('Ese equipo está en el presupuesto actual. ¿Quitarlo igual?'))return;
  ALQ.flota.splice(i,1);S.alq.items=S.alq.items.filter(it=>it.id!==id);
  _alqSelP=Math.min(_alqSelP,ALQ.flota.length-1);_alqSelE=Math.min(_alqSelE,ALQ.flota.length-1);
  alqSaveCfg();alqRender();
}

// --- costos ---
function alqRenderCostos(){
  const set=(id,v)=>{const el=document.getElementById(id);if(el&&document.activeElement!==el)el.value=v;};
  ['tc','vida','ev','mnt','flete','cap','mano','insumos','margen','prm'].forEach(k=>set('al_'+k,ALQ[k]));
  const box=document.getElementById('al_costos_mod');if(!box)return;
  box.innerHTML=ALQ.flota.map(f=>{const e=alqEq(f.id);if(!e)return '';
    return `<div class="al-mc"><div class="l">${e.n}</div><div class="v">${_ars(alqDiario(f))}<span style="font-size:10px;font-weight:600;color:#888;"> /día</span></div>
      <div class="s">Ref. 1 día: ${_ars(alqCostoRef(f))}</div>
      <div class="s">USD ${fn(alqUsd(f))}${f.usd!=null&&f.usd!==''?' (manual)':' (lista)'}${f.lx>0?' · log. +'+_ars(f.lx):''}</div></div>`;}).join('');
}
async function alqFetchBNA(btn){
  const est=document.getElementById('al_bna_est');est.textContent='Consultando...';est.style.color='#888';
  try{
    const r=await fetch('https://api.bluelytics.com.ar/v2/latest');
    if(!r.ok)throw new Error('HTTP '+r.status);
    const val=(await r.json())?.oficial?.value_sell;if(!val)throw new Error('Sin datos');
    S.cotizBNA=val;const cb=document.getElementById('cotiz_bna');if(cb)cb.value=val.toFixed(2);
    document.getElementById('al_tc').value=Math.round(val);alqSet('tc',Math.round(val));
    est.textContent='✓ $'+val+' — '+new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});est.style.color='#16a34a';
  }catch(e){est.textContent='No se pudo obtener ('+e.message+'). Ingresalo a mano.';est.style.color='#e74c3c';}
}

// --- precio ---
function _alqPills(boxId,sel,fnName){
  const el=document.getElementById(boxId);if(!el)return;
  el.innerHTML=ALQ.flota.map((f,i)=>{const e=alqEq(f.id);return e?`<button class="${i===sel?'on':''}" onclick="${fnName}(${i})">${e.n}</button>`:'';}).join('');
}
function alqSelP(i){_alqSelP=i;alqRenderPrecio();}
function alqSelE(i){_alqSelE=i;alqRenderEscala();}
function alqRenderPrecio(soloCard){
  if(!soloCard){
    _alqPills('al_sel_precio',_alqSelP,'alqSelP');
    document.getElementById('al_bmg').className=ALQ.modo==='margen'?'on':'';
    document.getElementById('al_bpr').className=ALQ.modo==='precio'?'on':'';
    document.getElementById('al_fmg').style.display=ALQ.modo==='margen'?'':'none';
    document.getElementById('al_fpr').style.display=ALQ.modo==='precio'?'':'none';
  }
  const pc=document.getElementById('al_precio_card');const f=ALQ.flota[_alqSelP];if(!pc||!f){if(pc)pc.innerHTML='';return;}
  const c=alqCostoRef(f),p=alqPrecioBase(f),mr=c>0?(p-c)/c*100:0,gan=p-c;
  const inv=alqUsd(f)*(ALQ.tc||0),evR=gan>0?Math.ceil(inv/gan):null,aR=evR?(evR/(ALQ.ev||10)).toFixed(1):null;
  pc.innerHTML=`<div class="al-row"><span>Costo de referencia (1 equipo, 1 día)</span><b>${_ars(c)}</b></div>
    <div class="al-row"><span style="padding-left:10px;">· por día de uso</span><span>${_ars(alqDiario(f))}</span></div>
    <div class="al-row"><span style="padding-left:10px;">· del evento (flete, M.O.${f.lx>0?', logística':''})</span><span>${_ars(c-alqDiario(f))}</span></div>
    <div class="al-row"><span>${ALQ.modo==='margen'?'Margen':'Precio ingresado'}</span><b>${ALQ.modo==='margen'?(ALQ.margen||0)+'%':_ars(p)}</b></div>
    <div class="al-res ${_alqCls(mr)}"><div class="k">${ALQ.modo==='margen'?'Precio sugerido / equipo / día':'Margen sobre costo'}</div><div class="n">${ALQ.modo==='margen'?_ars(p):Math.round(mr)+'%'}</div></div>
    <div class="al-row" style="margin-top:6px;"><span>Ganancia (evento de 1 día)</span><b>${_ars(gan)}</b></div>
    <div class="al-row"><span>Recupero de la inversión</span><b>${aR?aR+' temporadas ('+evR+' eventos de 1 día)':'—'}</b></div>`;
}

// --- escala y ajuste ---
function alqResetEscala(){ALQ.escala=_clone(ALQ_ESCALA_DEF);alqSaveCfg();alqRenderEscala(true);alqRenderPres();}
function alqAddTramo(){ALQ.escala.push({label:'Nuevo tramo',desde:0,hasta:0,desc:0});alqSaveCfg();alqRenderEscala(true);}
function alqTramoSet(i,k,v){ALQ.escala[i][k]=k==='label'?v:(parseFloat(v)||0);alqSaveCfg();alqRenderEscala();alqRenderPres();}
function alqTramoDel(i){ALQ.escala.splice(i,1);alqSaveCfg();alqRenderEscala(true);alqRenderPres();}
function alqRenderEscala(editor){
  const tb=document.getElementById('al_esc_body');if(!tb)return;
  if(editor||!tb.children.length||tb.children.length!==ALQ.escala.length){
    tb.innerHTML=ALQ.escala.map((e,i)=>`<tr>
      <td><input type="text" value="${_esc(e.label)}" oninput="alqTramoSet(${i},'label',this.value)"></td>
      <td><input type="number" min="0" value="${e.desde}" oninput="alqTramoSet(${i},'desde',this.value)"></td>
      <td><input type="number" min="0" value="${e.hasta}" oninput="alqTramoSet(${i},'hasta',this.value)"></td>
      <td><input type="number" min="0" max="80" value="${e.desc}" oninput="alqTramoSet(${i},'desc',this.value)"></td>
      <td>${ALQ.escala.length>1?`<button class="al-del" onclick="alqTramoDel(${i})">✕</button>`:''}</td></tr>`).join('');
  }
  _alqPills('al_sel_escala',_alqSelE,'alqSelE');
  const f=ALQ.flota[_alqSelE];const tab=document.getElementById('al_esc_tabla');
  if(!f){tab.innerHTML='';document.getElementById('al_aj_res').innerHTML='';return;}
  const p=alqPrecioBase(f);
  // Margen sobre el costo real del evento (1 equipo, d días): los costos del evento se reparten en los días
  tab.innerHTML=`<thead><tr><th>Días</th><th>Desc.</th><th style="text-align:right;">Precio/día</th><th style="text-align:right;">Total equipo</th><th style="text-align:right;">Costo real</th><th style="text-align:right;">Margen</th></tr></thead><tbody>`+
    [1,2,3,4,5,6,7,8,10,12,15,20].map(d=>{const ds=alqDesc(d),pd=p*(1-ds/100),ce=alqCostoEvento([{f,dias:d,qty:1}]).total,mr=ce>0?(pd*d-ce)/ce*100:0;
      return `<tr><td>${d}d</td><td>${ds?'-'+ds+'%':'—'}</td><td style="text-align:right;">${_ars(pd)}</td><td style="text-align:right;">${_ars(pd*d)}</td><td style="text-align:right;color:#888;">${_ars(ce)}</td><td style="text-align:right;"><span class="al-bdg ${_alqCls(mr)}">${Math.round(mr)}%</span></td></tr>`;}).join('')+`</tbody>`;
  // Ajuste por caso especial (costo real con viajes según cantidad)
  const dias=+_alqVal('al_aj_dias')||1,qty=+_alqVal('al_aj_qty')||1,extra=+_alqVal('al_aj_extra')||0;
  const dstd=alqDesc(dias),dtot=Math.min(dstd+extra,60),pd=p*(1-dtot/100),tot=pd*dias*qty,totStd=p*(1-dstd/100)*dias*qty;
  const ce=alqCostoEvento([{f,dias,qty}]).total,mr=ce>0?(tot-ce)/ce*100:0,piso=ce*1.25/(dias*qty);
  const mot={feria:'Feria / exposición',cliente:'Cliente estratégico',volumen:'Volumen',prueba:'Primera vez',otro:'Ajuste especial'}[_alqVal('al_aj_motivo')];
  document.getElementById('al_aj_res').innerHTML=`<div class="al-row"><span>Desc. por escala</span><b>-${dstd}%</b></div>
    ${extra>0?`<div class="al-row"><span>Ajuste${mot?' ('+mot+')':''}</span><b>-${extra}%</b></div>`:''}
    <div class="al-res ${_alqCls(mr)}"><div class="k">${extra>0?'Precio con ajuste':'Precio estándar'} — ${qty} equipo${qty>1?'s':''} · ${dias}d</div><div class="n">${_ars(tot)}</div>
    <div style="font-size:11px;">Precio/día: ${_ars(pd)} · Costo real: ${_ars(ce)} · Margen: ${Math.round(mr)}%${extra>0?' · Ahorro cliente: '+_ars(totStd-tot):''}</div></div>
    <div class="hint" style="margin-top:6px;color:${pd<piso?'#b45309':'#999'};">${pd<piso?'⚠️ Precio por debajo del piso recomendado':'Piso de rentabilidad (margen 25%)'}: ${_ars(piso)}/día por equipo para ${qty} × ${alqEq(f.id)?.n||''} · ${dias}d.</div>`;
}

// --- presupuesto ---
function alqAddItem(){const f=ALQ.flota[0];if(!f){alert('Agregá equipos a la flota primero');return;}S.alq.items.push({id:f.id,dias:1,qty:1,adj:0});alqRenderPres();}
function alqItemSet(i,k,v){S.alq.items[i][k]=k==='id'?v:Math.max(k==='adj'?0:1,parseFloat(v)||0);alqRenderPres(i,k);}
function alqItemDel(i){S.alq.items.splice(i,1);alqRenderPres();}
function _alqItemsCalc(){
  return S.alq.items.map(it=>{const f=alqFlota(it.id),e=alqEq(it.id);if(!f||!e)return null;
    const pf=alqPrecioFinal(f,it.dias,it.adj),sub=pf*it.dias*it.qty;
    return {it,f,e,pf,sub,desc:alqDescTot(it.dias,it.adj)};}).filter(Boolean);
}
// IVA del alquiler: es un servicio → 21%. Los precios por equipo son siempre netos;
// si S.alq.iva está tildado se suma al final como línea aparte.
const ALQ_IVA=21;
function _alqTotales(rows){
  const neto=rows.reduce((s,r)=>s+r.sub,0),iva=S.alq.iva?neto*ALQ_IVA/100:0;
  return {neto,iva,final:neto+iva};
}
function alqRenderPres(editIdx,editK){
  const tb=document.getElementById('al_items');if(!tb)return;
  const rows=_alqItemsCalc();
  // Al tipear en un input no se re-dibuja la fila (perdería el foco): solo se actualizan los montos
  if(editIdx!=null&&editK!=='id'&&tb.children.length===S.alq.items.length){
    S.alq.items.forEach((it,i)=>{const r=rows.find(x=>x.it===it),tr=tb.children[i];if(!r||!tr)return;
      tr.querySelector('.pf').innerHTML=_ars(r.pf)+(r.desc>0?`<span class="al-tag">-${r.desc}%</span>`:'');tr.querySelector('.sub').textContent=_ars(r.sub);});
  }else{
    const opts=sel=>ALQ.flota.map(f=>{const e=alqEq(f.id);return e?`<option value="${f.id}"${f.id===sel?' selected':''}>${e.n}</option>`:'';}).join('');
    tb.innerHTML=S.alq.items.map((it,i)=>{const r=rows.find(x=>x.it===it);
      return `<tr><td><select onchange="alqItemSet(${i},'id',this.value)">${opts(it.id)}</select></td>
        <td data-l="Días" style="text-align:center;"><input type="number" min="1" value="${it.dias}" oninput="alqItemSet(${i},'dias',this.value)"></td>
        <td data-l="Cant." style="text-align:center;"><input type="number" min="1" value="${it.qty}" oninput="alqItemSet(${i},'qty',this.value)"></td>
        <td data-l="Ajuste %" style="text-align:center;"><input type="number" min="0" max="40" value="${it.adj}" oninput="alqItemSet(${i},'adj',this.value)"></td>
        <td class="pf" data-l="Precio/día" style="text-align:right;white-space:nowrap;">${r?_ars(r.pf)+(r.desc>0?`<span class="al-tag">-${r.desc}%</span>`:''):'—'}</td>
        <td class="sub" data-l="Subtotal" style="text-align:right;font-weight:700;white-space:nowrap;">${r?_ars(r.sub):'—'}</td>
        <td><button class="al-del" onclick="alqItemDel(${i})">✕</button></td></tr>`;}).join('');
  }
  const chk=document.getElementById('al_chk_iva');if(chk)chk.checked=!!S.alq.iva;
  const T=_alqTotales(rows),tot=T.neto;
  const ce=alqCostoEvento(rows.map(r=>({f:r.f,dias:r.it.dias,qty:r.it.qty}))),gan=tot-ce.total;
  document.getElementById('al_total').innerHTML=rows.length?`<div class="al-tot"><div><div class="tl">Total del alquiler${S.alq.iva?' (con IVA)':' (neto, sin IVA)'}</div><div class="tv">${_ars(T.final)}</div>
    ${S.alq.iva?`<div style="font-size:11px;color:#555;">Neto ${_ars(T.neto)} + IVA ${ALQ_IVA}% ${_ars(T.iva)}</div>`:''}</div>
    <div class="tg"><span class="ibadge" style="margin:0;">Interno</span><br>Costo real: ${_ars(ce.total)} <span style="color:#999;">(días ${_ars(ce.dias)} + evento ${_ars(ce.evento)}, ${ce.viajes} viaje${ce.viajes>1?'s':''})</span><br>Ganancia estimada: <b>${_ars(gan)}</b> · ${tot>0?Math.round(gan/tot*100):0}% sobre venta</div></div>`:'';
}
function _alqFechaTxt(){const v=_alqVal('al_fecha');return v?new Date(v+'T00:00:00').toLocaleDateString('es-AR',{day:'2-digit',month:'long',year:'numeric'}):'';}
function genPptoAl(){
  const rows=_alqItemsCalc();
  if(!rows.length){alert('Agregá al menos un equipo');return;}
  const T=_alqTotales(rows);
  const cli=_alqVal('al_cliente')||'Cliente',nro=_alqVal('al_nro'),obs=_alqVal('al_obs');
  const hoy=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'long',year:'numeric'});
  const tit={evap:'Alquiler de Climatizadores Evaporativos',vent:'Alquiler de Ventiladores Industriales',mix:'Alquiler de Equipos de Climatización'}[ptTipo(rows.map(r=>r.e))];
  let h=`<div class="pp-enc"><img src="${TIMG.enc_header}" alt="Simple Clima" class="pp-enc-img"></div>`;
  h+=`<div class="pp-body">
    <div class="pp-fecha">*Corrientes, ${hoy}</div>
    <div class="pp-tit">PRESUPUESTO</div>
    ${nro?`<div class="pp-nro">N° ${_esc(nro)}</div>`:''}
    <div class="pp-dest">SR A/C ${_esc(cli)}</div>
    <div class="pp-sec">${tit} Rotoplast</div>`;
  const ev=[['Evento',_alqVal('al_evento')],['Lugar',_alqVal('al_lugar')],['Fecha',_alqFechaTxt()],['Horario',_alqVal('al_horario')]].filter(x=>x[1]);
  if(ev.length)h+=`<table class="pp-esp"><tbody>${ev.map(([k,v])=>`<tr><td class="hc" style="width:120px;text-align:left;">${k}</td><td style="text-align:left;">${_esc(v)}</td></tr>`).join('')}</tbody></table>`;
  h+=`<div class="pp-sec">Equipos Propuestos</div>`;
  const vistos=new Set();
  rows.forEach(r=>{
    const eq=r.e;if(vistos.has(eq.id))return;vistos.add(eq.id);
    const qty=rows.filter(x=>x.e.id===eq.id).reduce((s,x)=>s+x.it.qty,0);
    const img=getImg(eq.id),dim=(eq.dh&&eq.dl&&eq.dp)?`${eq.dh} × ${eq.dl} × ${eq.dp} mm`:'';
    h+=`<div class="ficha-h" data-eq="${eq.id}">
      <div class="ficha-h-img">${img?`<img src="${img}" alt="${eq.n}">`:'<div class="ficha-h-ph">Sin imagen</div>'}</div>
      <div class="ficha-h-data">
        <div class="fh-name">${eq.n}</div>
        <div class="fh-tipo">${eq.vent?'Ventilador Industrial · No utiliza agua':'Climatizador Evaporativo'}</div>
        <table class="fh-table">
          <tr><td>Caudal</td><td>${fn(eq.q)} m³/h</td><td>Tensión</td><td>${eq.t}</td></tr>
          ${dim?`<tr><td>Dimensiones</td><td colspan="3">${dim}</td></tr>`:''}
        </table>
        <div class="fq">Cantidad: ${qty}</div>
      </div></div>`;
  });
  h+=`<div class="pp-sec">Detalle del Presupuesto</div>
    <table class="pp-tabla"><thead><tr><th>Equipo</th><th style="text-align:center;">Cant.</th><th style="text-align:center;">Días</th><th style="text-align:right;">Precio/día</th><th style="text-align:right;">Subtotal</th></tr></thead><tbody>`;
  rows.forEach(r=>{h+=`<tr><td>${r.e.n}${r.desc>0?` <span style="color:#16a34a;font-size:10px;font-weight:700;">(-${r.desc}%)</span>`:''}</td><td style="text-align:center;">${r.it.qty}</td><td style="text-align:center;">${r.it.dias}</td><td style="text-align:right;">${_ars(r.pf)}</td><td style="text-align:right;">${_ars(r.sub)}</td></tr>`;});
  if(S.alq.iva){
    h+=`<tr><td colspan="4" style="text-align:right;font-weight:700;">Subtotal neto</td><td style="text-align:right;font-weight:700;">${_ars(T.neto)}</td></tr>`;
    h+=`<tr class="pp-iva-row"><td colspan="4" style="text-align:right;">IVA ${ALQ_IVA}%</td><td style="text-align:right;">${_ars(T.iva)}</td></tr>`;
  }
  h+=`<tr class="tot"><td colspan="4">TOTAL${S.alq.iva?' + IVA':''}</td><td style="text-align:right;">${_ars(T.final)}</td></tr></tbody></table>`;
  h+=`<p class="pp-nota">${S.alq.iva
    ?`Valores en pesos argentinos. El total incluye IVA ${ALQ_IVA}%. Precio por equipo y por día de evento, neto (sin IVA).`
    :`Valores en pesos argentinos, netos: no incluyen IVA (${ALQ_IVA}%). Precio por equipo y por día de evento.`}</p>`;
  if(obs)h+=`<div class="pp-conc">${_esc(obs)}</div>`;
  h+=`<div class="pp-conds">
    <div class="pp-cond"><h4>El servicio incluye</h4><ul><li>Traslado de los equipos</li><li>Instalación y puesta en marcha</li><li>Retiro al finalizar el evento</li></ul></div>
    <div class="pp-cond"><h4>Condiciones</h4><p>100% al confirmar la reserva.<br><strong>Validez:</strong> 10 días hábiles.</p></div>
  </div>`;
  h+=`</div><div class="pp-footer"><img src="${TIMG.enc_footer}" alt="footer" class="pp-footer-img"></div>`;
  document.getElementById('al_page').innerHTML=`
    <table class="pp-print-table">
      <thead><tr><td><img src="${TIMG.enc_header}" alt="header" class="pp-thead-img"></td></tr></thead>
      <tfoot><tr><td><img src="${TIMG.enc_footer}" alt="footer" class="pp-tfoot-img"></td></tr></tfoot>
      <tbody><tr><td class="pp-print-body-cell">${h}</td></tr></tbody>
    </table>`;
  document.getElementById('al_wrap').style.display='block';
  document.getElementById('al_wrap').scrollIntoView({behavior:'smooth'});
}
function printAl(){
  const c=_pptoBody('al_page');
  if(!c){alert('Primero generá el presupuesto de alquiler');return;}
  openPrintWindow(c);
}
function alqTextoWapp(){
  const rows=_alqItemsCalc(),T=_alqTotales(rows);
  const f=[['👤 *Cliente:*',_alqVal('al_cliente')],['🎉 *Evento:*',_alqVal('al_evento')],['📍 *Lugar:*',_alqVal('al_lugar')],['📅 *Fecha:*',_alqFechaTxt()],['🕐 *Horario:*',_alqVal('al_horario')],['📝 *Nota:*',_alqVal('al_obs')]].filter(x=>x[1]);
  let t=`🌬️ *PRESUPUESTO SIMPLE CLIMA*${_alqVal('al_nro')?' N° '+_alqVal('al_nro'):''}\n_Alquiler de climatización para eventos — Rotoplast_\n━━━━━━━━━━━━━━━━━━━━\n\n`;
  t+=f.map(x=>x.join(' ')).join('\n')+`\n\n━━━━━━━━━━━━━━━━━━━━\n*🔧 EQUIPOS*\n\n`;
  rows.forEach((r,i)=>{t+=`*${i+1}. ${r.e.n}*\n   💨 ${fn(r.e.q)} m³/h\n   📦 ${r.it.qty} equipo${r.it.qty>1?'s':''}  📆 ${r.it.dias} día${r.it.dias>1?'s':''}\n   💲 Precio/día: ${_ars(r.pf)}${r.desc>0?` _(desc. -${r.desc}%)_`:''}\n   💰 Subtotal: *${_ars(r.sub)}*\n\n`;});
  t+=`━━━━━━━━━━━━━━━━━━━━\n`+(S.alq.iva
    ?`Subtotal neto: ${_ars(T.neto)}\nIVA ${ALQ_IVA}%: ${_ars(T.iva)}\n💵 *TOTAL (IVA incluido): ${_ars(T.final)}*\n`
    :`💵 *TOTAL: ${_ars(T.neto)} + IVA*\n_Precios netos, no incluyen IVA ${ALQ_IVA}%_\n`)+`━━━━━━━━━━━━━━━━━━━━\n\n✅ *Incluye:* traslado, instalación y retiro\n💳 *Pago:* 100% al confirmar · _Validez: 10 días hábiles_\n\n_Ante cualquier consulta, estamos a disposición_ 🙌`;
  return t;
}
function alqWhatsApp(){window.open('https://wa.me/?text='+encodeURIComponent(alqTextoWapp()),'_blank');}
function alqCopiarWapp(btn){
  const t=alqTextoWapp(),ok=()=>{const o=btn.innerHTML;btn.innerHTML='✓ Copiado';setTimeout(()=>btn.innerHTML=o,1800);};
  navigator.clipboard.writeText(t).then(ok).catch(()=>{const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();ok();});
}
// --- pasar al CRM (Seguimiento Rotoplast → 🚚 Alquileres → Pegar del presupuestador) ---
// Formato "alquiler-v1": ver PARA_CODE_presupuesto-alquiler-crm.md
function alqDatosCRM(){
  const rows=_alqItemsCalc(),T=_alqTotales(rows),g=id=>(document.getElementById(id)?.value||'').trim();
  const empresa=_alqVal('al_cliente'),desde=_alqVal('al_fecha');
  // Retiro tentativo: fecha del evento + los días del renglón más largo
  let hasta='';
  if(desde){const d=new Date(desde+'T00:00:00');d.setDate(d.getDate()+Math.max(1,...rows.map(r=>r.it.dias))-1);
    hasta=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
  const eq={};rows.forEach(r=>{eq[r.e.n]=(eq[r.e.n]||0)+r.it.qty;});
  // Contacto y teléfono: solo si el cliente cargado desde "Clientes" es el mismo de este alquiler
  const k=s=>s.toLowerCase(),mismo=empresa&&[g('cl_n'),g('cl_persona')].some(v=>v&&k(v)===k(empresa));
  const notas=[['Evento',_alqVal('al_evento')],['Lugar',_alqVal('al_lugar')],['Horario',_alqVal('al_horario')]].filter(x=>x[1]).map(x=>x.join(': '))
    .concat(_alqVal('al_obs')||[],S.alq.iva?'Monto con IVA '+ALQ_IVA+'%':'Monto neto, sin IVA').join(' · ');
  const d={simpleclima:'alquiler-v1'};
  if(_alqVal('al_nro'))d.presuId=_alqVal('al_nro');
  d.empresa=empresa;
  if(mismo&&g('cl_persona'))d.nombre=g('cl_persona');
  if(mismo&&g('cl_tel').replace(/\D/g,''))d.tel=g('cl_tel').replace(/\D/g,'');
  d.desde=desde;d.hasta=hasta;
  d.equipos=Object.entries(eq).map(([equipo,cant])=>({equipo,cant}));
  d.monto=Math.round(T.final);
  d.notas=notas;
  return d;
}
function alqPasarCRM(){
  if(!_alqItemsCalc().length){alert('Agregá al menos un equipo');return;}
  if(!_alqVal('al_cliente')){alert('Cargá el cliente antes de pasarlo al CRM');return;}
  const d=alqDatosCRM(),t=JSON.stringify(d,null,2);
  const ok=()=>showToast('Copiado — en el CRM: 🚚 Alquileres → Pegar del presupuestador'+(d.presuId?'':' (sin N°: guardalo antes para que no se duplique)'));
  const fb=()=>{const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();ok();};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(ok).catch(fb);else fb();
}
alqLoadCfg();
