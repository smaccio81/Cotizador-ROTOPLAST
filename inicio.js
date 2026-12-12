// ================================================================
// INICIO — portada del cotizador.
// Arrancar un presupuesto (en blanco, cliente del CRM, cliente guardado)
// o retomar / usar de base uno guardado. Se carga después del script
// principal y usa sus globales (S, _cloudGetAll, loadBudget,
// loadClientToQuote, importFromCRMText, _cloudGetAllClients, _allClients...).
// HTML en index.html (#dIN) y CSS en el <style> (.ini-*).
// ================================================================
const INI_PEND_KEY='sc_inicio_pend';   // acción pendiente después de recargar
const INI_MODO_KEY='sc_inicio_modo';   // último tipo elegido en la portada
let _iniModo='p';
try{ const m=localStorage.getItem(INI_MODO_KEY); if(['p','pt','al'].includes(m)) _iniModo=m; }catch(e){}
let _iniUsado=false;    // el formulario ya tiene algo: para arrancar limpio hay que recargar
let _iniCambios=false;  // hay cambios sin guardar: pedir confirmación antes de descartarlos
let _iniPresup=[];      // todos los presupuestos (para la lista y el buscador)

// Cualquier edición en el área de trabajo (no en Clientes ni Lista Portátiles) ensucia el estado
['input','change','click'].forEach(ev=>document.addEventListener(ev,e=>{
  const t=e.target; if(!t||!t.closest) return;
  if(!t.closest('#dP,#dPT,#dAL')||t.closest('#sec_clientes,#sec_portatiles')) return;
  if(ev==='click'&&!t.closest('button,input,select,label,[onclick]')) return;
  _iniUsado=true; _iniCambios=true;
},true));

// Lo llama el script principal al guardar o cargar un presupuesto
function iniGuardado(){ _iniUsado=true; _iniCambios=false; }

function goInicio(){
  ['dP','dPT','dAL','dFT'].forEach(id=>{ const e=document.getElementById(id); if(e) e.style.display='none'; });
  document.getElementById('dIN').style.display='block';
  _setSidebarActive('sbi_inicio');
  toggleMobileSb(false);
  window.scrollTo(0,0);
  iniRender();
}

function iniRender(){
  iniSetModo(_iniModo);
  const q=document.getElementById('ini_cli_q'); if(q) q.value='';
  const b=document.getElementById('ini_pres_q'); if(b) b.value='';
  document.getElementById('ini_crm_box').style.display='none';
  iniCargarClientes();
  iniCargarPresupuestos();
}

function iniSetModo(m){
  _iniModo=m;
  try{ localStorage.setItem(INI_MODO_KEY,m); }catch(e){}
  document.querySelectorAll('#ini_tipo button').forEach(b=>b.classList.toggle('active',b.dataset.m===m));
}

// ── Arrancar: si ya hay algo cargado, recarga la página limpia y sigue ───────────
function _iniArrancar(acc){
  if(_iniUsado){
    if(_iniCambios&&!confirm('Lo que tenés cargado y no guardaste se va a perder. ¿Seguimos?')) return;
    try{ sessionStorage.setItem(INI_PEND_KEY,JSON.stringify(acc)); }catch(e){}
    location.reload();
    return;
  }
  _iniEjecutar(acc);
}
async function _iniEjecutar(acc){
  _iniUsado=true; _iniCambios=false;
  const modo=acc.modo||'p';
  try{
    if(acc.tipo==='nuevo'){
      if(modo==='p') goStep(1); else setMode(modo);
    } else if(acc.tipo==='cliente'){
      if(!_allClients.length) _allClients=await _cloudGetAllClients();
      S._modoPrev=modo;   // loadClientToQuote vuelve a este modo
      loadClientToQuote(acc.id);
    } else if(acc.tipo==='crm'){
      S._modoPrev=modo;
      await importFromCRMText(acc.txt);
    } else if(acc.tipo==='retomar'||acc.tipo==='base'){
      await _iniAbrir(acc.id,acc.tipo==='base');
    }
  }catch(e){ alert('No se pudo abrir: '+e.message); goInicio(); }
}

async function _iniAbrir(id,base){
  const ok=await loadBudget(id,{sinConfirmar:true});
  if(!ok) return;
  if(base){
    const orig=S._budgetName;
    // Mismo contenido, pero es otro presupuesto: sin número, con fecha de hoy y sin vínculo al original
    S._budgetId=null; S._budgetName=''; S._clienteId=null;
    ['cl_r','pt_r','al_nro'].forEach(k=>{ const e=document.getElementById(k); if(e) e.value=''; });
    const hoy=new Date().toISOString().split('T')[0];
    ['cl_f','pt_f'].forEach(k=>{ const e=document.getElementById(k); if(e) e.value=hoy; });
    _iniCambios=true;
    schedulePreviewUpdate();
    showToast('📄 Nuevo a partir de "'+orig+'" · cambiá el cliente y guardá');
  }
  if(S.modo==='p') goStep(1);
}

// ── Acciones de la portada ───────────────────────────────────────────────────────
function iniNuevo(){ _iniArrancar({tipo:'nuevo',modo:_iniModo}); }

async function iniCRM(){
  let txt='';
  try{ txt=await navigator.clipboard.readText(); }catch(e){ /* sin permiso: pegado manual */ }
  if(txt&&_iniEsCRM(txt)){ iniCRMTexto(txt); return; }
  const box=document.getElementById('ini_crm_box');
  box.style.display='';
  const ta=document.getElementById('ini_crm_txt'); ta.value=''; ta.focus();
}
function _iniEsCRM(txt){
  try{ return JSON.parse(String(txt).trim()).simpleclima==='cliente-v1'; }catch(e){ return false; }
}
function iniCRMTexto(txt){
  if(!_iniEsCRM(txt)){ alert('Eso no parece un cliente del CRM. En la ficha del CRM usá "Pasar al cotizador" y pegalo acá.'); return; }
  _iniArrancar({tipo:'crm',txt:String(txt).trim(),modo:_iniModo});
}

function iniUsarCliente(id){ _iniArrancar({tipo:'cliente',id,modo:_iniModo}); }

function iniRetomar(id){
  // Si es el que ya está abierto, solo volver a él
  if(id===S._budgetId){ if(S.modo==='p') goStep(1); else setMode(S.modo); return; }
  _iniArrancar({tipo:'retomar',id});
}
function iniBase(id){ _iniArrancar({tipo:'base',id}); }

// ── Clientes guardados ───────────────────────────────────────────────────────────
async function iniCargarClientes(){
  const el=document.getElementById('ini_cli_res');
  el.innerHTML='<div class="ini-vacio">Cargando...</div>';
  try{
    _allClients=await _cloudGetAllClients();
    iniFiltrarClientes(document.getElementById('ini_cli_q').value);
  }catch(e){ el.innerHTML='<div class="ini-vacio" style="color:var(--r);">Error: '+escH(e.message)+'</div>'; }
}
function iniFiltrarClientes(q){
  const el=document.getElementById('ini_cli_res');
  q=String(q||'').trim().toLowerCase();
  let lista;
  if(q){
    lista=_allClients.filter(c=>[c.nombre,c.empresa,c.ciudad].filter(Boolean).join(' ').toLowerCase().includes(q)).slice(0,8);
  } else {
    // Sin búsqueda: los últimos que se cargaron o editaron
    lista=[..._allClients].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))).slice(0,5);
  }
  if(!lista.length){ el.innerHTML='<div class="ini-vacio">'+(q?'No hay clientes con ese nombre.':'Todavía no hay clientes guardados.')+'</div>'; return; }
  el.innerHTML=(q?'':'<div class="ini-sub">Últimos clientes</div>')+lista.map(c=>{
    const extra=[c.empresa&&c.empresa!==c.nombre?c.empresa:'',c.ciudad].filter(Boolean).join(' · ');
    return '<button class="ini-cli-it" onclick="iniUsarCliente(\''+escH(c.id)+'\')">'+escH(c.nombre||'Sin nombre')+
      (c.crmId?' <span class="ibadge" style="font-size:7px;margin-left:4px;">CRM</span>':'')+
      (extra?'<small>'+escH(extra)+'</small>':'')+'</button>';
  }).join('');
}

// ── Presupuestos guardados ───────────────────────────────────────────────────────
async function iniCargarPresupuestos(){
  const el=document.getElementById('ini_recientes');
  el.innerHTML='<div class="ini-vacio">'+(_db?'☁️ ':'')+'Cargando...</div>';
  try{
    _iniPresup=(await _cloudGetAll()).sort((a,b)=>String(b.savedAt||'').localeCompare(String(a.savedAt||'')));
    iniFiltrarPresupuestos(document.getElementById('ini_pres_q').value);
  }catch(e){ el.innerHTML='<div class="ini-vacio" style="color:var(--r);">Error al cargar: '+escH(e.message)+'</div>'; }
}
function iniFiltrarPresupuestos(q){
  const el=document.getElementById('ini_recientes');
  q=String(q||'').trim().toLowerCase();
  const lista=(q?_iniPresup.filter(b=>[b.name,b.clientName,b.ref].filter(Boolean).join(' ').toLowerCase().includes(q)):_iniPresup).slice(0,8);
  if(!lista.length){
    el.innerHTML='<div class="ini-vacio">'+(q?'No hay presupuestos que coincidan.':'Todavía no hay presupuestos guardados.')+'</div>';
    return;
  }
  const TIPO={proyecto:['p','PROYECTO'],portatil:['pt','PORTÁTIL'],alquiler:['al','ALQUILER']};
  el.innerHTML=lista.map(b=>{
    const [cls,lbl]=TIPO[b.tipo]||TIPO.proyecto;
    const ref=b.tipo==='portatil'?(b.form?.pt_r||b.ref):b.ref;
    const meta=[b.clientName&&b.clientName!=='—'?b.clientName:'',ref,_iniFecha(b.savedAt)].filter(Boolean).map(escH).join(' · ');
    const id=escH(b.id);
    return '<div class="budget-item">'+
      '<div class="budget-info">'+
        '<div class="budget-name" title="'+escH(b.name||'')+'"><span class="ini-tag '+cls+'">'+lbl+'</span>'+escH(b.name||'Sin nombre')+
          (b.id===S._budgetId?'<span class="ini-abierto">● abierto</span>':'')+'</div>'+
        '<div class="budget-meta">'+meta+'</div>'+
      '</div>'+
      '<div class="budget-actions">'+
        '<button class="btn btn-v" style="padding:6px 11px;font-size:10px;" onclick="iniRetomar(\''+id+'\')" title="Seguir con este presupuesto">Retomar</button>'+
        '<button class="btn btn-o" style="padding:6px 11px;font-size:10px;" onclick="iniBase(\''+id+'\')" title="Copia equipos, ambientes y económico en uno nuevo, con número nuevo">Usar de base</button>'+
      '</div></div>';
  }).join('');
}
function _iniFecha(iso){
  if(!iso) return '';
  const d=new Date(iso); if(isNaN(d)) return '';
  const hoy=new Date(); hoy.setHours(0,0,0,0);
  const dia=new Date(d); dia.setHours(0,0,0,0);
  const dif=Math.round((hoy-dia)/86400000);
  const hora=d.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
  if(dif===0) return 'hoy '+hora;
  if(dif===1) return 'ayer '+hora;
  return d.toLocaleDateString('es-AR');
}

// ── Arranque: ejecutar la acción pendiente (si se recargó para arrancar limpio) o mostrar la portada
(function(){
  let acc=null;
  try{ acc=JSON.parse(sessionStorage.getItem(INI_PEND_KEY)||'null'); sessionStorage.removeItem(INI_PEND_KEY); }catch(e){}
  if(acc) _iniEjecutar(acc); else goInicio();
})();
