/* ============================================================
   app.js — Interfaz: conecta botones, sliders, cámara y exportación
   ============================================================ */
/* ---- controles ---- */
/** Redibuja con retraso de 150 ms mientras escribes (para que no se trabe). */
let tmr;const redraw=()=>{clearTimeout(tmr);tmr=setTimeout(render,150)};
/** Muestra un mensaje corto abajo de la pantalla. */
function toast(t){const e=$('toast');e.textContent=t;e.style.display='block';clearTimeout(e._t);e._t=setTimeout(()=>e.style.display='none',3500)}
/** Conecta un grupo de botones tipo selector (hoja, tinta) con una opción de S. */
function group(id,key){$(id).addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  [...$(id).children].forEach(x=>x.setAttribute('aria-pressed',x===b));S[key]=b.dataset.v;render()})}
group('sheet','sheet');group('ink','ink');
$('txt').addEventListener('input',redraw);
[['size','size'],['margin','margin'],['jit','jit']].forEach(([id,k])=>$(id).addEventListener('input',e=>{S[k]=+e.target.value;redraw()}));
/** Exporta las páginas como PNG (menú compartir en el cel; descarga directa si no hay). */
$('export').onclick=async()=>{const cs=[...document.querySelectorAll('#pages canvas')];
  const files=await Promise.all(cs.map((c,i)=>new Promise(r=>c.toBlob(b=>r(new File([b],`apunte-${i+1}.png`,{type:'image/png'})),'image/png'))));
  try{if(navigator.canShare&&navigator.canShare({files})){await navigator.share({files});return}}catch(e){if(e.name==='AbortError')return}
  files.forEach(f=>{const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click()});
  toast('Si no se descargó, mantén presionada la hoja y guárdala.')};

/* ---------- Grosor de trazo (slider) ---------- */
/** Al soltar el slider, vuelve a normalizar todos los glifos con el nuevo grosor y redibuja la hoja. */
$('grosor').addEventListener('change',e=>{GROSOR=+e.target.value;
  if(!Object.keys(GL).length){toast('El grosor aplica a tu letra. Primero crea tu letra con las plantillas.');return}
  toast('Ajustando grosor…');setTimeout(()=>{setGL(GL)},40)});

/* ---------- Modo papel / digital y tamaño de letra ---------- */
/** Cambia entre modo PAPEL (grano, foto de libreta) y DIGITAL (trazo limpio de tablet) con un clic; cada modo tiene su propia letra. */
$('modo').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;toast('Cambiando a modo '+b.dataset.v+'…');setTimeout(()=>cambiarModo(b.dataset.v),30)});
/** Al soltar el slider de tamaño, se vuelve a normalizar el grosor para el nuevo factor de escala (la pluma mantiene el mismo grosor en pantalla). */
$('size').addEventListener('change',()=>{if(Object.keys(GL).length)setTimeout(()=>setGL(GL),30)});

/* ---------- Cámara / galería → OCR → editor ---------- */
$('cam').onclick=()=>$('file').click();
$('galb').onclick=()=>$('gal').click();
/**
 * Recibe la foto, la lee con Tesseract y AGREGA el texto al final del editor.
 * Muestra una barra de progreso mientras lee.
 */
async function procesarFoto(e){const f=e.target.files[0];e.target.value='';if(!f)return;
  const t=$('thumb');t.src=URL.createObjectURL(f);t.style.display='block';
  const barra=$('ocrp');barra.hidden=false;barra.value=0;$('cam').disabled=$('galb').disabled=true;toast('Leyendo el apunte… la primera vez tarda más.');
  try{const txt=await leerTextoDeImagen(f,p=>{barra.value=p*100});if(!txt)throw new Error('No encontré texto en la foto');
    $('txt').value=($('txt').value.trimEnd()+'\n\n'+txt).trim();render();toast('Listo: el texto ya está en el editor.')}
  catch(err){toast('No pude leer la foto: '+err.message)}
  finally{barra.hidden=true;$('cam').disabled=$('galb').disabled=false}}
$('file').onchange=$('gal').onchange=procesarFoto;

/* ---------- Service worker (modo desarrollo) ---------- */
const FORZAR_SIN_CACHE=false;   // pon true para desactivar SIEMPRE el caché mientras desarrollas
const EN_LOCAL=['localhost','127.0.0.1'].includes(location.hostname)||location.search.includes('nocache');
/**
 * En localhost (o con ?nocache) NO se usa caché: borra service workers viejos para que veas tus cambios al recargar.
 * En internet (GitHub Pages, etc.) lo registra para que la app sea instalable y funcione sin conexión.
 */
async function iniciarServiceWorker(){if(!('serviceWorker'in navigator))return;
  if(FORZAR_SIN_CACHE||EN_LOCAL){(await navigator.serviceWorker.getRegistrations()).forEach(r=>r.unregister());
    if(window.caches)(await caches.keys()).forEach(k=>caches.delete(k));console.log('Modo desarrollo: sin caché');return}
  navigator.serviceWorker.register('sw.js').catch(()=>{})}
addEventListener('load',iniciarServiceWorker);

/* ---------- Arranque: espera la fuente de respaldo y dibuja ---------- */
(document.fonts?document.fonts.load('30px Caveat').catch(()=>{}):Promise.resolve()).then(()=>{fontOK=true;render()});
setTimeout(()=>{if(!fontOK){fontOK=true;render()}},2500);
