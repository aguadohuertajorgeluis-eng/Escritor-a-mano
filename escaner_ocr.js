/* ============================================================
   escaner_ocr.js — FOTO → TEXTO con Tesseract.js
   100% gratis, corre en tu navegador, sin API keys ni servidores.
   Funciones: cargarTesseract, preprocesarParaOCR, leerTextoDeImagen, limpiarTextoOCR
   Necesita internet SOLO la primera vez (descarga el motor y el idioma; luego queda en caché).
   Ojo: Tesseract lee texto normal; NO entiende fórmulas (esas las escribes con $...$).
   ============================================================ */
const TESSERACT_URL='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const OCR_IDIOMAS='spa+eng';   // español + inglés
const OCR_BINARIZAR=true;      // true = blanco y negro adaptativo (mejor con sombras); false = solo grises + contraste

/** Carga la librería Tesseract.js una sola vez, solo cuando se necesita. */
function cargarTesseract(){return window.Tesseract?Promise.resolve():new Promise((ok,no)=>{
  const s=document.createElement('script');s.src=TESSERACT_URL;s.onload=ok;s.onerror=()=>no(new Error('No pude cargar Tesseract (¿hay internet?)'));document.head.appendChild(s)})}

/**
 * Prepara la foto para leerla mejor:
 * 1) ajusta el tamaño (ni muy chica ni enorme), 2) pasa a escala de grises,
 * 3) estira el contraste (percentil 2%–98%), 4) opcional: umbral adaptativo con imagen integral
 *    (compara cada pixel con el promedio de su vecindario, así las sombras no arruinan la lectura).
 * Recibe un canvas y devuelve otro canvas listo para Tesseract.
 */
function preprocesarParaOCR(src){
  const mx=Math.max(src.width,src.height),esc=mx>2600?2600/mx:(mx<1600?Math.min(2,1600/mx):1);
  const w=Math.round(src.width*esc),h=Math.round(src.height*esc),cv=document.createElement('canvas');cv.width=w;cv.height=h;
  const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(src,0,0,w,h);
  const img=ctx.getImageData(0,0,w,h),d=img.data,n=w*h,g=new Float32Array(n),hist=new Uint32Array(256);
  for(let i=0;i<n;i++){const v=d[i*4]*.299+d[i*4+1]*.587+d[i*4+2]*.114;g[i]=v;hist[v|0]++}
  let acc=0,lo=0,hi=255;for(let i=0;i<256;i++){acc+=hist[i];if(acc>=n*.02){lo=i;break}}
  acc=0;for(let i=255;i>=0;i--){acc+=hist[i];if(acc>=n*.02){hi=i;break}}
  const rango=Math.max(30,hi-lo);for(let i=0;i<n;i++)g[i]=Math.min(255,Math.max(0,(g[i]-lo)*255/rango));
  if(OCR_BINARIZAR){const W1=w+1,I=new Float64Array(W1*(h+1));
    for(let y=1;y<=h;y++){let fila=0;for(let x=1;x<=w;x++){fila+=g[(y-1)*w+x-1];I[y*W1+x]=I[(y-1)*W1+x]+fila}}
    const r=Math.max(8,Math.round(Math.min(w,h)/40));
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1),y0=Math.max(0,y-r),y1=Math.min(h,y+r+1);
      const s=I[y1*W1+x1]-I[y0*W1+x1]-I[y1*W1+x0]+I[y0*W1+x0],media=s/((x1-x0)*(y1-y0));g[y*w+x]=g[y*w+x]<media*.9?0:255}}
  for(let i=0;i<n;i++){d[i*4]=d[i*4+1]=d[i*4+2]=g[i];d[i*4+3]=255}
  ctx.putImageData(img,0,0);return cv}

/**
 * Función principal del OCR: recibe el archivo de la foto y devuelve el texto leído.
 * onProgreso(0..1) sirve para mover una barra de progreso.
 */
async function leerTextoDeImagen(archivo,onProgreso){
  const lienzo=preprocesarParaOCR(await imgCanvas(archivo));   // imgCanvas está en glifos.js
  await cargarTesseract();
  const worker=await Tesseract.createWorker(OCR_IDIOMAS,1,{logger:m=>{if(m.status==='recognizing text'&&onProgreso)onProgreso(m.progress)}});
  try{const{data}=await worker.recognize(lienzo);return limpiarTextoOCR(data.text)}finally{await worker.terminate()}}

/** Limpia el texto: une palabras cortadas con guion al final de línea, quita espacios sobrantes y el signo $ (que activaría modo fórmula). */
function limpiarTextoOCR(t){return t.replace(/\r/g,'').replace(/\$/g,'').replace(/-\n(?=[a-záéíóúñ])/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim()}
