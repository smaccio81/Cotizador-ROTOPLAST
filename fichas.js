// ================================================================
// FICHAS TÉCNICAS — consultar los datos de un equipo y pasarlos.
// Elegís 1 equipo (ficha) o 2-3 (comparativa), nivel Cliente o Completa,
// y sale como imagen PNG (descargar / copiar / compartir) o texto WhatsApp.
// Datos en fichas-datos.js (FICHAS, FT_CAMPOS). Se carga después del script
// principal y usa sus globales (EQI_BASE, EXT_BASE, getImg, showToast,
// _setSidebarActive, toggleMobileSb, escH). HTML y CSS los arma este archivo.
// ================================================================
const FT_MAX=3;
const FT_GRUPOS=[
  ['pw','Pared'],['tc','Techo'],['si','Siroco / Central'],['po','Portátiles'],['ext','Extractores'],
];
let _ftSel=[];          // ids elegidos, en orden
let _ftNivel='c';       // c = cliente, t = completa

function _ftEquipos(g){
  const l=g==='ext'?EXT_BASE:(EQI_BASE[g]||[]);
  return l.filter(e=>FICHAS[e.id]);
}
function _ftEq(id){
  return [...Object.values(EQI_BASE).flat(),...EXT_BASE].find(e=>e.id===id);
}
function _ftCampos(ids){
  return FT_CAMPOS.filter(([k,,niv])=>(_ftNivel==='t'||niv==='c')&&ids.some(id=>FICHAS[id].f[k]));
}

// ── Montaje: CSS, sección y botón del menú ───────────────────────────────────────
(function ftMontar(){
  const css=document.createElement('style');
  css.textContent=`
.ft-busq{width:100%;padding:9px 12px;border:1.5px solid var(--br);border-radius:6px;font-family:var(--f);font-size:13px;margin-bottom:12px;}
.ft-grupo{margin-bottom:10px;}
.ft-grupo>b{display:block;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#888;margin-bottom:5px;}
.ft-chips{display:flex;flex-wrap:wrap;gap:5px;}
.ft-chip{font-family:var(--f);font-size:11px;font-weight:600;color:var(--n);background:var(--gc);border:1.5px solid var(--br);border-radius:16px;padding:5px 11px;cursor:pointer;}
.ft-chip:hover{border-color:var(--v);}
.ft-chip.on{background:var(--n);border-color:var(--n);color:#fff;}
.ft-chip .ft-o{display:inline-block;min-width:15px;height:15px;line-height:15px;border-radius:50%;background:var(--am);color:var(--n);font-size:9px;text-align:center;margin-right:4px;}
.ft-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;}
.ft-bar>span{font-size:10px;font-weight:700;color:#888;text-transform:uppercase;letter-spacing:.6px;}
.ft-nivel{display:flex;gap:3px;background:var(--gc);border:1px solid var(--br);padding:3px;border-radius:7px;}
.ft-nivel button{border:none;background:none;font-family:var(--f);font-size:11px;font-weight:600;color:#778;padding:6px 12px;border-radius:5px;cursor:pointer;}
.ft-nivel button.active{background:#fff;color:var(--n);box-shadow:0 1px 3px rgba(0,0,0,.12);}
.ft-para{flex:1;min-width:180px;padding:7px 10px;border:1.5px solid var(--br);border-radius:6px;font-family:var(--f);font-size:12px;}
.ft-vacio{text-align:center;color:#99a;font-size:12px;padding:30px 10px;}
.ft-prev{overflow:auto;background:#e9eef3;border-radius:8px;padding:12px;}
.ft-prev-in{transform-origin:top left;}
.ft-hint{font-size:10px;color:#99a;margin-top:6px;}`;
  document.head.appendChild(css);

  const sec=document.createElement('div');
  sec.id='dFT'; sec.style.display='none';
  sec.innerHTML=`<div class="main">
  <div class="panel">
    <div class="ph"><div class="ic">&#128203;</div><h2>Fichas técnicas — elegí el equipo</h2></div>
    <div class="pb">
      <input class="ft-busq" id="ft_q" placeholder="Buscar modelo (ej: 80, siroco, portátil 52)…" oninput="ftRenderLista()">
      <div id="ft_lista"></div>
      <div class="ft-hint">1 equipo = ficha · 2 o 3 = comparativa lado a lado. Tocá de nuevo para sacarlo.</div>
    </div>
  </div>
  <div class="panel">
    <div class="ph"><div class="ic">&#128444;</div><h2>Para pasar</h2></div>
    <div class="pb">
      <div class="ft-bar">
        <span>Datos</span>
        <div class="ft-nivel" id="ft_nivel">
          <button data-n="c" onclick="ftSetNivel('c')">Cliente</button>
          <button data-n="t" onclick="ftSetNivel('t')">Completa (técnica)</button>
        </div>
        <input class="ft-para" id="ft_para" placeholder="Preparado para… (opcional)" oninput="ftRenderPrev()">
      </div>
      <div class="acts" style="margin-bottom:12px;">
        <button class="btn btn-am" onclick="ftImagen('bajar')">&#128444; Descargar imagen</button>
        <button class="btn btn-wa" id="ft_btn_share" onclick="ftImagen('compartir')" style="display:none;">&#128228; Compartir</button>
        <button class="btn btn-n" id="ft_btn_copy" onclick="ftImagen('copiar')">&#128203; Copiar imagen</button>
        <button class="btn btn-o" onclick="ftCopiarTexto()">&#128172; Copiar texto</button>
      </div>
      <div class="ft-prev" id="ft_prev"></div>
    </div>
  </div>
</div>`;
  const din=document.getElementById('dIN');
  din.parentNode.insertBefore(sec,din.nextSibling);

  // Botón en el menú, debajo de "Lista Portátiles"
  const lpt=document.getElementById('sbi_portatiles');
  if(lpt){
    const b=document.createElement('button');
    b.className='sb-item'; b.id='sbi_fichas'; b.onclick=goFichas;
    b.innerHTML='<span class="si-icon">&#128203;</span><span class="si-text">Fichas técnicas</span>';
    lpt.parentNode.insertBefore(b,lpt.nextSibling);
  }
  // Compartir archivos solo existe en celulares (y algunos navegadores)
  try{
    const f=new File([new Blob(['x'],{type:'image/png'})],'x.png',{type:'image/png'});
    if(navigator.canShare&&navigator.canShare({files:[f]})) document.getElementById('ft_btn_share').style.display='';
  }catch(e){}
  if(!(navigator.clipboard&&window.ClipboardItem)) document.getElementById('ft_btn_copy').style.display='none';
})();

function goFichas(){
  ['dP','dPT','dAL','dIN'].forEach(id=>{ const e=document.getElementById(id); if(e) e.style.display='none'; });
  document.getElementById('dFT').style.display='block';
  _setSidebarActive('sbi_fichas');
  toggleMobileSb(false);
  window.scrollTo(0,0);
  ftSetNivel(_ftNivel);
  ftRenderLista();
}

function ftSetNivel(n){
  _ftNivel=n;
  document.querySelectorAll('#ft_nivel button').forEach(b=>b.classList.toggle('active',b.dataset.n===n));
  ftRenderPrev();
}

function ftToggle(id){
  const i=_ftSel.indexOf(id);
  if(i>=0) _ftSel.splice(i,1);
  else{
    if(_ftSel.length>=FT_MAX){ showToast('Máximo '+FT_MAX+' equipos para comparar'); return; }
    _ftSel.push(id);
  }
  ftRenderLista();
}

function ftRenderLista(){
  const q=(document.getElementById('ft_q').value||'').toLowerCase().trim();
  const words=q.split(/\s+/).filter(Boolean);
  const norm=s=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  const html=FT_GRUPOS.map(([g,tit])=>{
    const l=_ftEquipos(g).filter(e=>words.every(w=>norm(e.n+' '+tit+' '+e.t).includes(norm(w))));
    if(!l.length) return '';
    return `<div class="ft-grupo"><b>${tit}</b><div class="ft-chips">${l.map(e=>{
      const o=_ftSel.indexOf(e.id);
      return `<button class="ft-chip${o>=0?' on':''}" onclick="ftToggle('${e.id}')">${_ftSel.length>1&&o>=0?`<span class="ft-o">${o+1}</span>`:''}${escH(e.n)}${/380/.test(e.t)&&_ftHayGemelo(e)?' · 380 V':''}</button>`;
    }).join('')}</div></div>`;
  }).join('');
  document.getElementById('ft_lista').innerHTML=html||'<div class="ft-vacio">Ningún modelo coincide.</div>';
  ftRenderPrev();
}
// Mismo nombre en 220 y 380 V (ej. ROTO 155 Siroco 7,5cv): mostrar la tensión en el botón
function _ftHayGemelo(e){
  return [...Object.values(EQI_BASE).flat(),...EXT_BASE].some(x=>x.id!==e.id&&x.n===e.n&&FICHAS[x.id]);
}

// ── Tarjeta (la misma para la vista previa y la imagen) ──────────────────────────
const FT_DEST=['q','alc','kw'];   // los tres datos grandes de la ficha individual
function _ftNombre(e){ return e.n+(_ftHayGemelo(e)?' · '+e.t.replace('M/F','Mono').replace('T/F','Tri'):''); }

function ftTarjeta(){
  const ids=_ftSel.slice(), eqs=ids.map(_ftEq);
  const para=(document.getElementById('ft_para').value||'').trim();
  const logo='<svg viewBox="0 0 230 142" style="width:96px;height:59px;flex-shrink:0;"><rect x="6" y="6" width="218" height="130" fill="none" stroke="#fff" stroke-width="10"/><text x="115" y="68" text-anchor="middle" fill="#fff" font-family="Montserrat,Arial,sans-serif" font-weight="800" font-size="44">SIMPLE</text><text x="122" y="114" text-anchor="middle" fill="#fff" font-family="Montserrat,Arial,sans-serif" font-weight="300" font-size="34" letter-spacing="13">CLIMA</text></svg>';
  const foto=(e,s)=>`<div style="background:#fff;border-radius:10px;width:${s}px;height:${s}px;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><img src="${getImg(e.id)}" style="max-width:${s-16}px;max-height:${s-16}px;object-fit:contain;"></div>`;
  const comp=ids.length>1;
  const campos=_ftCampos(ids).filter(([k])=>comp||!FT_DEST.includes(k));
  const fila=(lab,vals,i)=>`<tr style="background:${i%2?'#F4F7FA':'#fff'};">
      <td style="padding:8px 14px;font-size:13px;font-weight:600;color:#5B6B7C;width:${comp?'26%':'42%'};vertical-align:top;">${lab}</td>
      ${vals.map(v=>`<td style="padding:8px 14px;font-size:13px;font-weight:700;color:#2A4763;vertical-align:top;">${escH(v||'—')}</td>`).join('')}
    </tr>`;
  let cuerpo;
  if(!comp){
    const e=eqs[0], f=FICHAS[e.id].f;
    const dest=FT_CAMPOS.filter(([k])=>FT_DEST.includes(k)&&f[k]);
    cuerpo=`<div style="display:flex;gap:20px;align-items:center;padding:22px 26px;background:#fff;">
        ${foto(e,190)}
        <div style="flex:1;display:grid;grid-template-columns:repeat(${dest.length},1fr);gap:10px;">
          ${dest.map(([k,lab])=>`<div style="background:#F4F7FA;border-radius:10px;padding:14px 12px;border-top:4px solid #5188B8;">
            <div style="font-size:11px;font-weight:700;color:#5B6B7C;text-transform:uppercase;letter-spacing:.5px;">${lab.replace(/ \(.*\)$/,'')}</div>
            <div style="font-size:22px;font-weight:800;color:#2A4763;margin-top:4px;">${escH(f[k].replace(/ \(\d+ W\)$/,''))}</div>
          </div>`).join('')}
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;">${campos.map(([k,lab],i)=>fila(lab,[f[k]],i)).join('')}</table>`;
  } else {
    cuerpo=`<table style="width:100%;border-collapse:collapse;">
      <tr style="background:#fff;"><td style="padding:16px 14px;"></td>${eqs.map(e=>`<td style="padding:16px 14px;vertical-align:top;">
        ${foto(e,130)}<div style="font-size:15px;font-weight:800;color:#2A4763;margin-top:8px;text-transform:uppercase;line-height:1.25;">${escH(_ftNombre(e))}</div></td>`).join('')}</tr>
      ${campos.map(([k,lab],i)=>fila(lab,ids.map(id=>FICHAS[id].f[k]),i)).join('')}
    </table>`;
  }
  const titulo=comp?'Comparativa de equipos':escH(_ftNombre(eqs[0]));
  const hoy=new Date().toLocaleDateString('es-AR');
  return `<div style="font-family:Montserrat,Arial,sans-serif;width:900px;background:#2A4763;box-sizing:border-box;">
    <div style="display:flex;align-items:center;gap:20px;padding:22px 26px;">
      ${logo}
      <div style="flex:1;">
        <div style="font-size:12px;font-weight:700;color:#B9CBDC;letter-spacing:2px;text-transform:uppercase;">Ficha técnica${_ftNivel==='t'?' completa':''}</div>
        <div style="font-size:${comp?24:26}px;font-weight:800;color:#fff;text-transform:uppercase;line-height:1.2;margin-top:2px;">${titulo}</div>
        ${para?`<div style="font-size:13px;color:#E4B94E;margin-top:4px;font-weight:600;">Preparado para: ${escH(para)}</div>`:''}
      </div>
    </div>
    ${cuerpo}
    <div style="padding:12px 26px;font-size:11px;color:#B9CBDC;text-align:center;line-height:1.6;">
      Simple Clima — Sistemas de Climatización · Corrientes · Distribuidor Rotoplast NEA<br>
      Datos de fábrica Rotoplast 2026 · Sujetos a modificación sin previo aviso · ${hoy}
    </div>
  </div>`;
}

function ftRenderPrev(){
  const box=document.getElementById('ft_prev');
  if(!box) return;
  if(!_ftSel.length){ box.innerHTML='<div class="ft-vacio">Elegí un equipo arriba para ver la ficha.</div>'; return; }
  box.innerHTML=`<div style="overflow:hidden;"><div class="ft-prev-in">${ftTarjeta()}</div></div>`;
  // Achicar para que entre en pantallas angostas (la imagen sale siempre a 900 px)
  const wrap=box.firstElementChild, inner=wrap.firstElementChild, w=box.clientWidth-24;
  const k=Math.min(1,w/900);
  inner.style.transform=`scale(${k})`;
  inner.style.width='900px';
  wrap.style.width=(900*k)+'px';
  wrap.style.height=(inner.offsetHeight*k)+'px';
}
window.addEventListener('resize',()=>{ const d=document.getElementById('dFT'); if(d&&d.style.display!=='none') ftRenderPrev(); });

// ── Salidas ──────────────────────────────────────────────────────────────────────
function _ftArchivo(){
  const base=_ftSel.length>1?'comparativa_'+_ftSel.map(id=>_ftEq(id).n.replace(/^(ROTO|Portatil ROTO|Extractor)\s*/i,'')).join('_vs_'):'ficha_'+_ftEq(_ftSel[0]).n;
  return base.normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^\w]+/g,'_').replace(/_+$/,'').toLowerCase()+'.png';
}
async function ftImagen(modo){
  if(!_ftSel.length){ alert('Elegí al menos un equipo'); return; }
  const tmp=document.createElement('div');
  tmp.style.cssText='position:absolute;left:-9999px;top:0;width:900px;';
  tmp.innerHTML=ftTarjeta();
  document.body.appendChild(tmp);
  try{
    // Esperar las fotos antes de capturar
    await Promise.all([...tmp.querySelectorAll('img')].map(im=>im.complete?0:new Promise(r=>{im.onload=im.onerror=r;})));
    const canvas=await html2canvas(tmp.firstElementChild,{scale:2,backgroundColor:'#2A4763',useCORS:true});
    const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
    const nombre=_ftArchivo();
    if(modo==='compartir'){
      const file=new File([blob],nombre,{type:'image/png'});
      try{ await navigator.share({files:[file],title:'Ficha técnica'}); }
      catch(e){ if(e.name!=='AbortError') throw e; }
    } else if(modo==='copiar'){
      await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      showToast('📋 Imagen copiada · pegala en WhatsApp Web con Ctrl+V');
    } else {
      const a=document.createElement('a');
      a.download=nombre; a.href=URL.createObjectURL(blob); a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),2000);
      showToast('🖼 Imagen descargada');
    }
  }catch(e){ alert('No se pudo generar la imagen: '+e.message); }
  finally{ tmp.remove(); }
}

function ftTexto(){
  const campos=_ftCampos(_ftSel);
  const bloque=id=>{
    const e=_ftEq(id), f=FICHAS[id].f;
    return `*${_ftNombre(e)}*\n`+campos.filter(([k])=>f[k]).map(([k,lab])=>`• ${lab}: ${f[k]}`).join('\n');
  };
  const para=(document.getElementById('ft_para').value||'').trim();
  return (para?`Para: ${para}\n\n`:'')+_ftSel.map(bloque).join('\n\n')+'\n\n_Datos de fábrica Rotoplast 2026 · Simple Clima_';
}
async function ftCopiarTexto(){
  if(!_ftSel.length){ alert('Elegí al menos un equipo'); return; }
  const t=ftTexto();
  try{ await navigator.clipboard.writeText(t); showToast('💬 Texto copiado para WhatsApp'); }
  catch(e){ prompt('Copiá el texto:',t); }
}
