/* ============================================================
   glifos.js — Tu letra: plantillas → extractor → normalización → guardado
   Flujo: subes hojas llenas → findCorners/cellsOf/glyphOf recortan cada carácter → normAll iguala grosor y tamaño → se guarda en IndexedDB.
   ============================================================ */
let PG=[];            // hojas subidas pendientes de procesar
let GROSOR=1;         // multiplicador de grosor (lo mueve el slider)
/* ===== Tu letra: plantillas, extractor, glifos ===== */
/** SHEETS: qué carácter va en cada fila de cada hoja de la plantilla (mismo orden que los PDF). Si cambias las plantillas, cambia esto. */
const SHEETS=['abcdefghijk','lmnopqrstuv','wxyzABCDEFG','HIJKLMNOPQR','STUVWXYZ012','3456789+-=≠',"()[]{}.,:;'",[...'|<>×÷π∫∞','RAYA1','RAYA2','PALOMITA'],'?!¿¡/*%"´~'].map(s=>[...s]);
const PDF_ARCHIVOS={t1:'plantilla_letras_digital.pdf',t2:'plantilla_extra.pdf'};   // archivos dentro de plantillas/
const GRP=['acemnorsuvwxz','bdfhklt','ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789','gpqy'];
/** Mediana de una lista de números. */
const medOf=a=>{a=a.slice().sort((p,q)=>p-q);return a.length?a[a.length>>1]:0};
/** Lee el canal alfa de un glifo como arreglo de decimales 0–1, con un margen (pad) para que el trazo pueda 'engordar'. */
function alphaOf(g,pad){const w=g.w+2*pad,h=g.h+2*pad,c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.drawImage(g.c,pad,pad);const d=x.getImageData(0,0,w,h).data,a=new Float32Array(w*h);for(let i=0;i<a.length;i++)a[i]=d[i*4+3]/255;return{a,w,h}}
/** Estima el grosor del trazo de un glifo: 2 × área / perímetro. */
function estW(a,w,h){let A=0,P=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(a[i]>.5){A++;if(a[i-1]<=.5||a[i+1]<=.5||a[i-w]<=.5||a[i+w]<=.5)P++}}return P?2*A/P:0}
/** Desenfoque 3×3 separable. Se aplica varias veces para suavizar antes de umbralizar. */
function box3(a,w,h){const b=new Float32Array(a.length),c=new Float32Array(a.length);
  for(let y=0;y<h;y++)for(let x=1;x<w-1;x++){const i=y*w+x;b[i]=(a[i-1]+a[i]+a[i+1])/3}
  for(let y=1;y<h-1;y++)for(let x=0;x<w;x++){const i=y*w+x;c[i]=(b[i-w]+b[i]+b[i+w])/3}return c}
/**
 * Normaliza el grosor de UN glifo. Desenfoca el trazo y, con búsqueda binaria,
 * encuentra el umbral alfa que deja el trazo con el grosor objetivo (erosión/dilatación suave).
 * Además el resultado queda con opacidad pareja, para que toda la tinta tenga el mismo tono.
 */
function normW(g,target,al){const{a,w,h}=al;let bl=box3(box3(box3(a,w,h),w,h),w,h),lo=.03,hi=.97,o;
  const mk=t=>{const r=new Float32Array(a.length);for(let i=0;i<r.length;i++){const v=(bl[i]-t)/.25+.5;r[i]=v<0?0:v>1?1:v}return r};
  for(let it=0;it<6;it++){const t=(lo+hi)/2;o=mk(t);if(estW(o,w,h)>target)lo=t;else hi=t}
  let x0=w,x1=-1,y0=h,y1=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(o[y*w+x]>.3){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  if(x1<x0)return;const cw=x1-x0+1,ch=y1-y0+1,c=document.createElement('canvas');c.width=cw;c.height=ch;const id=new ImageData(cw,ch);
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)id.data[(y*cw+x)*4+3]=o[(y+y0)*w+x+x0]*255;
  c.getContext('2d').putImageData(id,0,0);g.c=c;g.w=cw;g.h=ch;delete g.t}
/**
 * Normaliza TODOS los glifos: (1) mismo tamaño por grupo (minúsculas bajas, altas, mayúsculas y números, con cola)
 * y (2) mismo grosor = mediana medida × GROSOR (el slider de la interfaz).
 * Siempre parte del ORIGINAL (g.raw), así puedes mover el slider las veces que quieras sin degradar nada.
 */
function normAll(){const grp=k=>{const i=GRP.findIndex(s=>s.includes(k));return i<0?k:'G'+i},byG={};
  for(const k in GL)GL[k].forEach(g=>{if(!g.raw)g.raw={c:g.c,w:g.w,h:g.h};g.c=g.raw.c;g.w=g.raw.w;g.h=g.raw.h;g.s=1;delete g.t;(byG[grp(k)]=byG[grp(k)]||[]).push(g.h)});
  const items=[];for(const k in GL){const t=medOf(byG[grp(k)]);GL[k].forEach(g=>{g.s=Math.min(1.4,Math.max(.7,t/g.h));const al=alphaOf(g,8);items.push({g,al,e:estW(al.a,al.w,al.h)})})}
  // La "pluma" mantiene un grosor CONSTANTE en pantalla: se mide a tamaño 30 y se convierte al factor de escala final (K·g.s) del tamaño elegido.
  const tx=medOf(byG['G0']||[])||1,k30=30*.5/tx,kSz=S.size*.5/tx;
  const Wm=medOf(items.map(i=>i.e*i.g.s*k30).filter(v=>v>0));if(!Wm)return;
  items.forEach(({g,al})=>normW(g,Wm*GROSOR/(kSz*g.s),al))}
/** Instala el banco de glifos: normaliza, calcula tamaños medios (M.xh, M.cap) y actualiza el estado en pantalla y el render. */
/** Un banco de glifos independiente por modo (papel / digital), cada uno con su propia clave en IndexedDB. */
const BANCOS={papel:null,digital:null},NORMKEY=new Map();
/** Instala un banco en el modo actual: SIEMPRE normaliza (grosor y tamaño) antes de calcular métricas, y luego actualiza pantalla. */
function setGL(o){GL=o;BANCOS[S.modo]=o;normAll();NORMKEY.set(o,S.size+'|'+GROSOR);finalizar()}
/** Calcula tamaños medios (M.xh, M.cap), actualiza el estado en pantalla y redibuja. */
function finalizar(){const med=s=>{const a=[];for(const c of s)(GL[c]||[]).forEach(g=>a.push(g.h*g.s));a.sort((p,q)=>p-q);return a.length?a[a.length>>1]:0};
  for(const k in GL){const v=GL[k];v.aw=v.reduce((s,g)=>s+g.w*g.s,0)/v.length;v.ah=v.reduce((s,g)=>s+g.h*g.s,0)/v.length}
  M.xh=med('acemnorsuvwxz')||12;M.cap=med('ABCDEFGHKLMNPRTUVXYZ')||M.xh*1.7;
  const n=Object.keys(GL).length,all=SHEETS.flat(),miss=all.filter(k=>!GL[k]);
  $('status').textContent=n?`Tu letra (${S.modo}): ${n} de ${all.length} caracteres.`+(miss.length?` Faltan: ${miss.slice(0,14).join(' ')}${miss.length>14?'…':''}`:' ¡Completa!'):`Aún no hay letra en modo ${S.modo}: se usa una fuente de prueba.`;
  $('clr').hidden=!n;applyMine()}
/** Activa o desactiva el uso de TU letra (casilla 'Usar mi letra') y redibuja. */
function applyMine(){useMine=Object.keys(GL).length>10&&$('mine').checked;render()}
$('mine').onchange=applyMine;

/* almacenamiento */
/** Abre (o crea) la base IndexedDB donde se guarda tu letra en el dispositivo. */
const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open('escritor',1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onsuccess=()=>ok(r.result);r.onerror=no});
/** Guarda (o borra, si v es null) tu banco de glifos en IndexedDB. */
async function idbSet(v,k){try{const d=await idb(),t=d.transaction('k','readwrite');v===null?t.objectStore('k').delete(k):t.objectStore('k').put(v,k)}catch(e){}}
/** Lee tu banco de glifos guardado. Devuelve null si no hay. */
async function idbGet(k){try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('k').objectStore('k').get(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ok(null)})}catch(e){return null}}
/** Convierte el banco de glifos a datos guardables (PNG en base64). Guarda el ORIGINAL sin normalizar. */
const pack=()=>Object.fromEntries(Object.entries(GL).map(([k,v])=>[k,v.map(g=>({u:(g.raw?g.raw.c:g.c).toDataURL()}))]));
/** Hace lo contrario de pack(): reconstruye los canvas de cada glifo desde lo guardado. */
async function unpack(o){const r={};for(const k in o){r[k]=[];for(const s of o[k]){const im=new Image();im.src=s.u;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);r[k].push({c,w:c.width,h:c.height})}}return r}
/** Al abrir: carga los bancos guardados de AMBOS modos (y migra la letra de versiones anteriores al modo digital). */
async function cargarBancos(){for(const m of['papel','digital']){let o=await idbGet('gl_'+m);if(!o&&m==='digital')o=await idbGet('gl');if(o)BANCOS[m]=await unpack(o)}
  const b=BANCOS[S.modo];b?setGL(b):finalizar()}
/** Cambia entre modo papel y digital: usa el banco de ese modo (lo normaliza solo si hace falta). */
function cambiarModo(m){S.modo=m;[...$('modo').children].forEach(x=>x.setAttribute('aria-pressed',x.dataset.v===m));
  GL=BANCOS[m]||{};if(Object.keys(GL).length&&NORMKEY.get(GL)!==S.size+'|'+GROSOR)setGL(GL);else finalizar()}
cargarBancos();
$('clr').onclick=()=>{if(confirm('¿Borrar tu letra del modo '+S.modo+'?')){idbSet(null,'gl_'+S.modo);setGL({})}};

/* plantillas */
/**
 * Descarga una plantilla PDF desde la carpeta plantillas/ de la app.
 * (Los PDF viven como archivos normales: puedes reemplazarlos por los tuyos.)
 */
async function giveTpl(id){const nombre=PDF_ARCHIVOS[id];
  try{const r=await fetch('plantillas/'+nombre);if(!r.ok)throw 0;const blob=await r.blob();
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nombre;document.body.appendChild(a);a.click();a.remove()}
  catch(e){toast('No pude bajar la plantilla. Revisa que exista plantillas/'+nombre)}}
$('t1').onclick=()=>giveTpl('t1');$('t2').onclick=()=>giveTpl('t2');

/* subir hojas */
/** Carga una imagen (foto o captura) a un canvas, limitando su tamaño. También la usa el OCR. */
async function imgCanvas(f){const b=await createImageBitmap(f),s=Math.min(1,2400/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*s);c.height=Math.round(b.height*s);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(b,0,0,c.width,c.height);return c}
const PJ='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf';
/** Carga pdf.js solo cuando el usuario sube un PDF. */
const loadPdfjs=()=>window.pdfjsLib?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src=PJ+'.min.js';s.onload=()=>{pdfjsLib.GlobalWorkerOptions.workerSrc=PJ+'.worker.min.js';ok()};s.onerror=no;document.head.appendChild(s)});
/** Convierte cada página de un PDF en un canvas para poder extraer los cuadros. */
async function pdfPages(f){await loadPdfjs();const d=await pdfjsLib.getDocument({data:await f.arrayBuffer()}).promise,o=[];
  for(let i=1;i<=d.numPages;i++){const pg=await d.getPage(i),vp=pg.getViewport({scale:2000/pg.view[2]}),c=document.createElement('canvas');c.width=vp.width;c.height=vp.height;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);await pg.render({canvasContext:x,viewport:vp}).promise;o.push(c)}return o}
$('up').onclick=()=>$('upf').click();
$('upf').onchange=async e=>{for(const f of e.target.files){try{
  if(f.type==='application/pdf'||/\.pdf$/i.test(f.name))for(const c of await pdfPages(f))PG.push({cv:c});else PG.push({cv:await imgCanvas(f)})}
  catch(err){toast('No pude leer '+f.name+'. Prueba con una captura o una foto.')}}
  e.target.value='';const used=new Set(PG.filter(p=>p.s!=null&&p.s>=0).map(p=>p.s));
  PG.forEach(p=>{if(p.s==null){let i=0;while(used.has(i)&&i<9)i++;p.s=i<9?i:-1;used.add(i)}});listPg()};
/** Muestra la lista de hojas subidas, con un selector para indicar a qué hoja de la plantilla corresponde cada una. */
function listPg(){const L=$('pglist');L.innerHTML='';PG.forEach(p=>{const r=document.createElement('div'),c=document.createElement('canvas');r.className='pg';
  c.width=44;c.height=58;c.getContext('2d').drawImage(p.cv,0,0,44,58);const s=document.createElement('select');s.setAttribute('aria-label','Qué hoja es');
  for(let k=0;k<8;k++)s.add(new Option('Hoja '+(k+1),k));s.add(new Option('Hoja extra',8));s.add(new Option('Ignorar',-1));s.value=p.s;s.onchange=()=>p.s=+s.value;r.append(c,s);L.appendChild(r)});$('mk').hidden=!PG.length}

/* extractor */
/** Convierte un canvas a escala de grises (arreglo de bytes). */
const grayOf=cv=>{const d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data,n=cv.width*cv.height,g=new Uint8Array(n);for(let i=0;i<n;i++)g[i]=d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11;return g};
/** Busca los 4 cuadros negros de las esquinas de la plantilla (aguanta fotos algo chuecas). Devuelve null si no los encuentra. */
function findCorners(cv){const sw=800,s=sw/cv.width,sh=Math.round(cv.height*s),c=document.createElement('canvas');c.width=sw;c.height=sh;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,sw,sh);x.drawImage(cv,0,0,sw,sh);
  const g=grayOf(c),hist=new Array(256).fill(0);g.forEach(v=>hist[v|0]++);let acc=0,p95=255;for(let i=0;i<256;i++){acc+=hist[i];if(acc>=g.length*.95){p95=i;break}}
  const I=integral(g,sw,sh),mk=new Uint8Array(sw*sh);   // umbral ADAPTATIVO: oscuro respecto a su vecindario (aguanta sombras)
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++)mk[y*sw+x]=g[y*sw+x]<mediaLocal(I,sw,sh,x,y,30)*.6?1:0;
  const wx=Math.floor(sw*.3),wy=Math.floor(sh*.3),res=[];
  for(const[ox,oy,cx,cy]of[[0,0,0,0],[sw-wx,0,sw,0],[0,sh-wy,0,sh],[sw-wx,sh-wy,sw,sh]]){const seen=new Uint8Array(wx*wy);let best=null,bd=1e9;
    for(let yy=0;yy<wy;yy++)for(let xx=0;xx<wx;xx++){const li=yy*wx+xx;if(seen[li]||!mk[(oy+yy)*sw+ox+xx])continue;
      const st=[li];seen[li]=1;let n=0,x0=xx,x1=xx,y0=yy,y1=yy,sx=0,sy=0;
      while(st.length){const q=st.pop(),qx=q%wx,qy=(q/wx)|0;n++;sx+=qx;sy+=qy;x0=Math.min(x0,qx);x1=Math.max(x1,qx);y0=Math.min(y0,qy);y1=Math.max(y1,qy);
        for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const nx=qx+dx,ny=qy+dy;if(nx<0||ny<0||nx>=wx||ny>=wy)continue;const nl=ny*wx+nx;if(seen[nl]||!mk[(oy+ny)*sw+ox+nx])continue;seen[nl]=1;st.push(nl)}}
      const bw=x1-x0+1,bh=y1-y0+1;
      if(bw>sw*.01&&bw<sw*.06&&bh>sw*.01&&bh<sw*.06&&bw/bh>.7&&bw/bh<1.4&&n/(bw*bh)>.75){const px=ox+sx/n,py=oy+sy/n,d=Math.hypot(px-cx,py-cy);if(d<bd){bd=d;best=[px/s,py/s]}}}
    res.push(best)}
  return res.every(Boolean)?res:null}
/** Calcula la homografía (transformación de perspectiva) que lleva coordenadas de la plantilla a coordenadas de la foto. */
function homog(src,dst){const A=[];for(let i=0;i<4;i++){const[x,y]=src[i],[u,v]=dst[i];A.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v])}
  for(let c=0;c<8;c++){let p=c;for(let r=c+1;r<8;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;[A[c],A[p]]=[A[p],A[c]];
    for(let r=0;r<8;r++){if(r===c)continue;const f=A[r][c]/A[c][c];for(let k=c;k<9;k++)A[r][k]-=f*A[c][k]}}
  return A.map((r,i)=>r[8]/r[i]).concat(1)}
/** Recorta los 11×5 cuadros de una hoja ya enderezada y devuelve la luminosidad de cada uno. */
function cellsOf(cv){const cr=findCorners(cv),H=homog(cr?[[25,25],[587,25],[25,767],[587,767]]:[[0,0],[612,0],[0,792],[612,792]],cr||[[0,0],[cv.width,0],[0,cv.height],[cv.width,cv.height]]);
  const gray=grayOf(cv),W=cv.width,HH=cv.height,P=4,ins=3.5,out=[];
  for(let r=0;r<11;r++)for(let c=0;c<5;c++){const x0=102+94*c+ins,y0=92+58*r+ins,w=Math.round((94-2*ins)*P),h=Math.round((58-2*ins)*P),L=new Uint8Array(w*h);
    for(let v=0;v<h;v++)for(let u=0;u<w;u++){const X=x0+u/P,Y=y0+v/P,z=H[6]*X+H[7]*Y+1,ix=(H[0]*X+H[1]*Y+H[2])/z,iy=(H[3]*X+H[4]*Y+H[5])/z,fx=Math.floor(ix),fy=Math.floor(iy);
      if(fx<0||fy<0||fx>=W-1||fy>=HH-1){L[v*w+u]=255;continue}
      const ax=ix-fx,ay=iy-fy,i0=fy*W+fx;L[v*w+u]=gray[i0]*(1-ax)*(1-ay)+gray[i0+1]*ax*(1-ay)+gray[i0+W]*(1-ax)*ay+gray[i0+W+1]*ax*ay}
    out.push({r,c,w,h,L})}
  out.esq=!!cr;return out}   // esq=false: no se vieron las 4 esquinas (se asumió hoja completa)
/** Imagen integral (sumas acumuladas): permite calcular el promedio de cualquier ventana en tiempo constante. */
function integral(g,w,h){const W1=w+1,I=new Float64Array(W1*(h+1));for(let y=1;y<=h;y++){let f=0;for(let x=1;x<=w;x++){f+=g[(y-1)*w+x-1];I[y*W1+x]=I[(y-1)*W1+x]+f}}return I}
/** Promedio local en una ventana de radio r alrededor de (x,y), usando la imagen integral. */
function mediaLocal(I,w,h,x,y,r){const W1=w+1,x0=Math.max(0,x-r),x1=Math.min(w,x+r+1),y0=Math.max(0,y-r),y1=Math.min(h,y+r+1);return(I[y1*W1+x1]-I[y0*W1+x1]-I[y1*W1+x0]+I[y0*W1+x0])/((x1-x0)*(y1-y0))}
/** Dilata una máscara binaria 1 px (vecindad 3×3). */
function dil(m,w,h){const o=new Uint8Array(m.length);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(let j=-1;j<=1&&!v;j++)for(let i=-1;i<=1;i++){const X=x+i,Y=y+j;if(X>=0&&Y>=0&&X<w&&Y<h&&m[Y*w+X]){v=1;break}}o[y*w+x]=v}return o}
/**
 * Convierte un cuadro recortado en glifo (fondo transparente, trazo en el canal alfa):
 * 1) tinta = pixeles más oscuros que su vecindario (umbral adaptativo tipo Bradley, aguanta sombras y papel amarillento);
 * 2) componentes conexos: se descartan polvo, restos de la línea de la plantilla (en bordes superior/inferior/laterales),
 *    subrayados sueltos y manchas lejanas, pero se conservan los puntos de i, j, ¿ ¡ ? ! (están cerca del cuerpo);
 * 3) se recorta al borde de la letra.
 */
function glyphOf({w,h,L}){
  const I=integral(L,w,h),r=Math.round(w/6),e=5,hist=new Uint32Array(256);L.forEach(v=>hist[v]++);
  let acc=0,bg=255;for(let i=0;i<256;i++){acc+=hist[i];if(acc>=w*h*.9){bg=i;break}}
  const A=new Float32Array(w*h),Mk=new Uint8Array(w*h);
  for(let y=e;y<h-e;y++)for(let x=e;x<w-e;x++){const i=y*w+x,mu=Math.max(mediaLocal(I,w,h,x,y,r),bg*.9),a=Math.min(1,Math.max(0,(mu*.9-L[i])/(mu*.3)));if(a>.04){A[i]=a;if(a>.5)Mk[i]=1}}
  const lab=new Int32Array(w*h),comps=[];
  for(let s=0;s<w*h;s++){if(!Mk[s]||lab[s])continue;const id=comps.length+1,st=[s],px=[];lab[s]=id;let x0=w,x1=0,y0=h,y1=0;
    while(st.length){const q=st.pop(),qx=q%w,qy=(q/w)|0;px.push(q);if(qx<x0)x0=qx;if(qx>x1)x1=qx;if(qy<y0)y0=qy;if(qy>y1)y1=qy;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=qx+dx,ny=qy+dy;if(nx<0||ny<0||nx>=w||ny>=h)continue;const nl=ny*w+nx;if(Mk[nl]&&!lab[nl]){lab[nl]=id;st.push(nl)}}}
    comps.push({px,x0,x1,y0,y1,n:px.length})}
  if(!comps.length)return null;
  const borde=c=>c.x0<e+8||c.x1>w-e-9||c.y0<e+8||c.y1>h-e-9,linea=c=>{const bw=c.x1-c.x0+1,bh=c.y1-c.y0+1;return(bw>.45*w&&bh<.14*h)||(bh>.45*h&&bw<.14*w)};
  const esLinea=c=>borde(c)&&linea(c),cand=comps.filter(c=>!esLinea(c));   // primero se apartan los restos de línea: nunca pueden ser "la letra"
  if(!cand.length)return null;
  const main=cand.reduce((a,b)=>b.n>a.n?b:a),tam=Math.max(main.y1-main.y0+1,main.x1-main.x0+1),keep=[];
  if(main.n<40)return null;   // cuadro vacío (solo quedó la línea de la plantilla o polvo)
  for(const c of comps){if(c.n<18)continue;
    if(esLinea(c))continue;
    if(c!==main&&(c.x1-c.x0+1)>.5*w&&(c.y1-c.y0+1)<.1*h)continue;
    const gx=Math.max(0,c.x0-main.x1,main.x0-c.x1),gy=Math.max(0,c.y0-main.y1,main.y0-c.y1);
    if(c!==main&&c.n<.04*main.n&&Math.hypot(gx,gy)>.9*tam)continue;
    keep.push(c)}
  let km=new Uint8Array(w*h),x0=w,x1=0,y0=h,y1=0;
  for(const c of keep){for(const q of c.px)km[q]=1;x0=Math.min(x0,c.x0);x1=Math.max(x1,c.x1);y0=Math.min(y0,c.y0);y1=Math.max(y1,c.y1)}
  km=dil(dil(dil(km,w,h),w,h),w,h);   // conserva el borde suave del trazo
  x0=Math.max(0,x0-3);y0=Math.max(0,y0-3);x1=Math.min(w-1,x1+3);y1=Math.min(h-1,y1+3);
  const cw=x1-x0+1,ch=y1-y0+1,c=document.createElement('canvas');c.width=cw;c.height=ch;const id=new ImageData(cw,ch);
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){const q=(y+y0)*w+x+x0;if(km[q])id.data[(y*cw+x)*4+3]=A[q]*255}
  c.getContext('2d').putImageData(id,0,0);return{c,w:cw,h:ch}}
/**
 * Botón "Crear mi letra": procesa cada hoja subida, recorta sus cuadros, arma los glifos y los guarda en el banco del modo actual.
 * Todo va en try/catch/finally: si algo falla se muestra el error en #status y la barra de progreso siempre se oculta.
 */
$('mk').onclick=async()=>{const use=PG.filter(p=>p.s>=0),out={},avisos=[];let n=0;
  $('mk').disabled=true;$('prog').hidden=false;$('prog').value=0;
  try{if(!use.length)throw new Error('Sube al menos una hoja y elige a cuál corresponde.');
    for(const p of use){$('status').textContent='Procesando hoja '+(p.s<8?p.s+1:'extra')+'…';await new Promise(r=>setTimeout(r,30));
      const keys=SHEETS[p.s],celdas=cellsOf(p.cv);if(!celdas.esq)avisos.push(p.s<8?p.s+1:'extra');
      for(const cl of celdas){const k=keys[cl.r];if(!k)continue;const g=glyphOf(cl);if(g)(out[k]=out[k]||[]).push(g)}
      $('prog').value=++n/use.length*100}
    if(Object.keys(out).length<1)throw new Error('No encontré letras. Revisa que la hoja esté completa y que se vean las 4 esquinas negras.');
    setGL({...GL,...out});$('mine').checked=true;applyMine();await idbSet(pack(),'gl_'+S.modo);PG=[];listPg();
    toast('¡Listo! Ya escribe con tu letra ('+S.modo+').'+(avisos.length?' Ojo: en la hoja '+avisos.join(', ')+' no vi las 4 esquinas.':''))}
  catch(err){$('status').textContent='Error: '+err.message;toast('No se pudo crear tu letra: '+err.message)}
  finally{$('prog').hidden=true;$('mk').disabled=false}};

