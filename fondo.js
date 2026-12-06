/* ============================================================
   fondo.js — Fondo de libreta personalizado (captura limpia o foto real)
   Flujo: subir imagen → (si es foto) 4 puntos / auto-recorte → enderezar con homografía
          → normalizar iluminación → detectar renglones → ajustar con sliders → guardar en IndexedDB.
   Todo con visión clásica, sin IA. Usa homog(), imgCanvas() y grayOf() de glifos.js.
   ============================================================ */
let BG=null;          // fondo ya procesado: {cv: canvas de W×H}
let BGSRC=null;       // imagen original subida (canvas)
let QUAD=null;        // 4 esquinas de la hoja en la foto, orden: sup-izq, sup-der, inf-izq, inf-der
let arrastre=-1;      // índice de la esquina que se está arrastrando

/** Guarda en IndexedDB el fondo procesado y su configuración de renglones (para reutilizarlo sin volver a subirlo). */
function guardarFondo(){if(!BG)return;idbSet({jpg:BG.cv.toDataURL('image/jpeg',.92),cfg:{LH,T,esc:S.bgEsc,dy:S.bgDy}},'fondo')}

/** Marca el botón de hoja activo ('cuadros','rayas','blanca','foto') y redibuja. */
function marcarHoja(v){S.sheet=v;[...$('sheet').children].forEach(x=>x.setAttribute('aria-pressed',x.dataset.v===v));render()}

/** Sincroniza los sliders con los valores actuales (después de detectar o restaurar). */
function sincronizarSliders(){$('lh').value=LH;$('topm').value=T;$('bgesc').value=S.bgEsc;$('bgdy').value=S.bgDy;$('bgcfg').hidden=false}

/** Dibuja la imagen subida y, si hay 4 esquinas, el contorno y los puntos arrastrables. */
function dibujarVisor(){const v=$('bgv'),s=BGSRC;v.width=s.width;v.height=s.height;const c=v.getContext('2d');c.drawImage(s,0,0);
  if(!QUAD||!$('bgfoto').checked)return;c.lineWidth=Math.max(3,s.width/250);c.strokeStyle='#ffd400';c.fillStyle='rgba(255,212,0,.9)';
  c.beginPath();[0,1,3,2].forEach((i,k)=>k?c.lineTo(QUAD[i][0],QUAD[i][1]):c.moveTo(QUAD[i][0],QUAD[i][1]));c.closePath();c.stroke();
  QUAD.forEach(p=>{c.beginPath();c.arc(p[0],p[1],s.width/45,0,7);c.fill()})}

/** Convierte un evento táctil/ratón a coordenadas de la imagen original. */
function posVisor(e){const v=$('bgv'),r=v.getBoundingClientRect();return[(e.clientX-r.left)*v.width/r.width,(e.clientY-r.top)*v.height/r.height]}
$('bgv').addEventListener('pointerdown',e=>{if(!QUAD)return;const p=posVisor(e);let b=-1,bd=1e9;
  QUAD.forEach((q,i)=>{const d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<bd){bd=d;b=i}});
  if(bd<BGSRC.width/6){arrastre=b;e.target.setPointerCapture(e.pointerId)}});
$('bgv').addEventListener('pointermove',e=>{if(arrastre<0)return;QUAD[arrastre]=posVisor(e);dibujarVisor()});
$('bgv').addEventListener('pointerup',()=>{arrastre=-1});

/**
 * AUTO-RECORTE: busca la región clara más grande (la hoja sobre la mesa) con umbral de Otsu y
 * toma sus 4 esquinas extremas. Devuelve false si no encuentra una hoja clara.
 */
function autoRecorte(){const s=BGSRC,k=400/s.width,w=400,h=Math.round(s.height*k),c=document.createElement('canvas');c.width=w;c.height=h;
  c.getContext('2d').drawImage(s,0,0,w,h);const g=grayOf(c),hist=new Array(256).fill(0);g.forEach(v=>hist[v|0]++);
  let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];let sb=0,wb=0,mx=0,th=128;
  for(let i=0;i<256;i++){wb+=hist[i];if(!wb)continue;const wf=g.length-wb;if(!wf)break;sb+=i*hist[i];const mb=sb/wb,mf=(sum-sb)/wf,v=wb*wf*(mb-mf)*(mb-mf);if(v>mx){mx=v;th=i}}
  const lab=new Uint8Array(w*h);let best=null;
  for(let s0=0;s0<w*h;s0++){if(lab[s0]||g[s0]<=th)continue;const st=[s0];lab[s0]=1;let n=0;const e={a:[0,0,1e9],b:[0,0,-1e9],c:[0,0,1e9],d:[0,0,-1e9]};
    while(st.length){const q=st.pop(),x=q%w,y=(q/w)|0;n++;const sm=x+y,df=x-y;
      if(sm<e.a[2])e.a=[x,y,sm];if(df>e.b[2])e.b=[x,y,df];if(df<e.c[2])e.c=[x,y,df];if(sm>e.d[2])e.d=[x,y,sm];
      for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;const l=Y*w+X;if(!lab[l]&&g[l]>th){lab[l]=1;st.push(l)}}}
    if(!best||n>best.n)best={n,e}}
  if(!best||best.n<w*h*.15)return false;
  QUAD=[best.e.a,best.e.b,best.e.c,best.e.d].map(p=>[p[0]/k,p[1]/k]);return true}
/* orden de QUAD: sup-izq (a), sup-der (b), inf-izq (c), inf-der (d) */

/** Estima el fondo de papel (máximo local + desenfoque grande) para parchear sombras. Bordes replicados. */
function difumina(a,w,h){const b=new Float32Array(a.length),c=new Float32Array(a.length);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)b[y*w+x]=(a[y*w+Math.max(0,x-1)]+a[y*w+x]+a[y*w+Math.min(w-1,x+1)])/3;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)c[y*w+x]=(b[Math.max(0,y-1)*w+x]+b[y*w+x]+b[Math.min(h-1,y+1)*w+x])/3;return c}
/**
 * NORMALIZACIÓN DE ILUMINACIÓN: calcula cuánto brilla el papel en cada zona (ignorando renglones y trazos con un
 * filtro de máximo local) y multiplica cada pixel por una ganancia para que todo el papel quede al mismo tono.
 */
function normalizarLuz(cv){const w=cv.width,h=cv.height,s=8,sw=Math.ceil(w/s),sh=Math.ceil(h/s),p=document.createElement('canvas');p.width=sw;p.height=sh;
  const px=p.getContext('2d');px.imageSmoothingEnabled=true;px.drawImage(cv,0,0,sw,sh);const d=px.getImageData(0,0,sw,sh).data,L=new Float32Array(sw*sh);
  for(let i=0;i<L.length;i++)L[i]=d[i*4]*.299+d[i*4+1]*.587+d[i*4+2]*.114;
  let B=new Float32Array(L.length);
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){let m=0;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const X=x+i,Y=y+j;if(X>=0&&Y>=0&&X<sw&&Y<sh&&L[Y*sw+X]>m)m=L[Y*sw+X]}B[y*sw+x]=m}
  for(let i=0;i<4;i++)B=difumina(B,sw,sh);
  const ctx=cv.getContext('2d'),img=ctx.getImageData(0,0,w,h),D=img.data;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const b=Math.max(60,B[Math.min(sh-1,(y/s)|0)*sw+Math.min(sw-1,(x/s)|0)]),gn=Math.min(2.5,238/b),i=(y*w+x)*4;
    D[i]=Math.min(255,D[i]*gn);D[i+1]=Math.min(255,D[i+1]*gn);D[i+2]=Math.min(255,D[i+2]*gn)}
  ctx.putImageData(img,0,0)}

/**
 * DETECCIÓN AUTOMÁTICA DE RENGLONES: promedia lo oscuro de cada fila, quita la tendencia, busca el período con
 * autocorrelación (cada cuántos px se repite una línea) y la fase (dónde cae la primera). Ajusta LH y T.
 * Si el período es corto (cuadrícula), usa un múltiplo para que cada renglón escrito caiga sobre una línea.
 */
function detectarRenglones(){if(!BG)return;const w=W,h=H,d=BG.cv.getContext('2d').getImageData(0,0,w,h).data,p=new Float32Array(h),x0=Math.round(w*.15),x1=Math.round(w*.9);
  for(let y=0;y<h;y++){let s=0;for(let x=x0;x<x1;x++){const i=(y*w+x)*4;s+=255-(d[i]*.299+d[i+1]*.587+d[i+2]*.114)}p[y]=s/(x1-x0)}
  const pre=new Float64Array(h+1);for(let y=0;y<h;y++)pre[y+1]=pre[y]+p[y];const q=new Float32Array(h),r=20;
  for(let y=0;y<h;y++){const a=Math.max(0,y-r),b=Math.min(h,y+r+1);q[y]=p[y]-(pre[b]-pre[a])/(b-a)}
  const sc=[];let best=0;for(let l=12;l<=90;l++){let s=0;for(let y=0;y+l<h;y++)s+=q[y]*q[y+l];sc[l]=s;if(s>best)best=s}
  if(best<=0){toast('No pude detectar los renglones. Ajusta interlineado y margen con los sliders.');return}
  let l0=12;for(let l=12;l<=90;l++){if(sc[l]>=.8*best&&sc[l]>=(sc[l-1]||0)&&sc[l]>=(sc[l+1]||0)){l0=l;break}}
  let ph=0,bs=-1e9;for(let y=0;y<l0;y++){let s=0;for(let k=y;k<h;k+=l0)s+=q[k];if(s>bs){bs=s;ph=y}}
  LH=l0*Math.max(1,Math.round(34/l0));const primera=ph+l0*Math.ceil((50-ph)/l0);T=primera-LH;while(T<0)T+=l0;
  S.bgEsc=1;S.bgDy=0;sincronizarSliders();render();toast('Renglones detectados: cada '+l0+' px. Ajusta con los sliders si hace falta.')}

/**
 * Aplica el fondo: si es FOTO, endereza con homografía usando las 4 esquinas y normaliza la luz;
 * si es CAPTURA limpia, la ajusta a la hoja (cubriendo) sin tocar nada más. Luego detecta renglones y lo guarda.
 */
function aplicarFondo(){const out=document.createElement('canvas');out.width=W;out.height=H;const c=out.getContext('2d'),s=BGSRC,foto=$('bgfoto').checked;
  if(foto&&QUAD){const Hm=homog([[0,0],[W,0],[0,H],[W,H]],QUAD),D=s.getContext('2d').getImageData(0,0,s.width,s.height).data,id=c.createImageData(W,H),o=id.data,sw=s.width,sh=s.height;
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const z=Hm[6]*x+Hm[7]*y+1,ix=(Hm[0]*x+Hm[1]*y+Hm[2])/z,iy=(Hm[3]*x+Hm[4]*y+Hm[5])/z,fx=Math.floor(ix),fy=Math.floor(iy),oi=(y*W+x)*4;
      if(fx<0||fy<0||fx>=sw-1||fy>=sh-1){o[oi]=o[oi+1]=o[oi+2]=o[oi+3]=255;continue}
      const ax=ix-fx,ay=iy-fy,i0=(fy*sw+fx)*4,i1=i0+4,i2=i0+sw*4,i3=i2+4;
      for(let k=0;k<3;k++)o[oi+k]=D[i0+k]*(1-ax)*(1-ay)+D[i1+k]*ax*(1-ay)+D[i2+k]*(1-ax)*ay+D[i3+k]*ax*ay;o[oi+3]=255}
    c.putImageData(id,0,0)}
  else{const e=Math.max(W/s.width,H/s.height);c.fillStyle='#fff';c.fillRect(0,0,W,H);c.drawImage(s,(W-s.width*e)/2,(H-s.height*e)/2,s.width*e,s.height*e)}
  if(foto)normalizarLuz(out);
  BG={cv:out};$('bgedit').hidden=true;marcarHoja('foto');detectarRenglones();guardarFondo()}

/* ---------- Conexión con la interfaz ---------- */
$('bgb').onclick=()=>$('bgf').click();
$('bgf').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{BGSRC=await imgCanvas(f);QUAD=null;$('bgedit').hidden=false;
    if(!autoRecorte()){const w=BGSRC.width,h=BGSRC.height,m=.06;QUAD=[[w*m,h*m],[w*(1-m),h*m],[w*m,h*(1-m)],[w*(1-m),h*(1-m)]];toast('No pude recortar sola: mueve los 4 puntos a las esquinas.')}
    dibujarVisor()}catch(err){toast('No pude abrir la imagen: '+err.message)}};
$('bgfoto').onchange=dibujarVisor;
$('bgauto').onclick=()=>{if(!BGSRC)return;toast(autoRecorte()?'Recorte automático listo. Ajusta los puntos si hace falta.':'No encontré la hoja. Mueve los puntos a mano.');dibujarVisor()};
$('bgok').onclick=()=>{if(BGSRC)aplicarFondo()};
$('bgdet').onclick=detectarRenglones;
$('bgdel').onclick=()=>{BG=null;idbSet(null,'fondo');$('bgcfg').hidden=true;marcarHoja('cuadros')};
[['lh',v=>LH=v],['topm',v=>T=v],['bgesc',v=>S.bgEsc=v],['bgdy',v=>S.bgDy=v]].forEach(([id,f])=>{
  $(id).addEventListener('input',e=>{f(+e.target.value);render()});$(id).addEventListener('change',guardarFondo)});

/** Al abrir la app: restaura el fondo y la configuración de renglones guardados. */
(async()=>{const o=await idbGet('fondo');if(!o)return;
  try{const im=new Image();im.src=o.jpg;await im.decode();const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').drawImage(im,0,0,W,H);
    BG={cv:c};LH=o.cfg.LH;T=o.cfg.T;S.bgEsc=o.cfg.esc;S.bgDy=o.cfg.dy;sincronizarSliders();marcarHoja('foto')}catch(e){}})();
