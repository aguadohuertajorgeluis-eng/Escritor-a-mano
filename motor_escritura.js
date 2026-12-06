/* ============================================================
   motor_escritura.js — Motor de escritura: texto → hoja de cuaderno
   Contiene: parser LaTeX ($...$), medición/alineación de cajas, paginación, papel y dibujo de glifos.
   Para cambiar el aspecto de la hoja: constantes de arriba (W,H,LH,T) y paper().
   ============================================================ */
const $=id=>document.getElementById(id);
const S={sheet:'cuadros',ink:'azul',size:30,margin:70,jit:1,modo:'digital',bgEsc:1,bgDy:0};   // modo: 'papel' (grano/textura) o 'digital' (trazo limpio)
const INK={azul:'#1f3fbf',negro:'#1c1c1c',rojo:'#c0262d'};
const W=820,H=1160,SC=2,BOT=60;
let LH=40,T=60;   // interlineado y margen superior (cambian con los sliders o al detectar los renglones de tu fondo)
const SYM={pi:'π',theta:'θ',infty:'∞',neq:'≠',approx:'≈',leq:'≤',geq:'≥',le:'≤',ge:'≥',cdot:'·',times:'×',pm:'±',to:'→',rightarrow:'→',alpha:'α',beta:'β',Delta:'Δ',sum:'∑',int:'∫'};
const OPS='=<>+-−≠≈≤≥±→·×';
const m=document.createElement('canvas').getContext('2d');
let G=m,R=Math.random,fontOK=false;
const font=s=>`${s}px Caveat,"Segoe Print","Bradley Hand",cursive`;
/** Generador pseudoaleatorio con semilla: la hoja se ve igual cada vez que se redibuja (sin parpadeo). */
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/* ---- parser LaTeX básico ---- */
/** PARSER LaTeX: convierte lo que va entre $...$ en un árbol de nodos (letras, \frac, \sqrt, ^ superíndice, _ subíndice, \int, \sum). Para agregar un comando nuevo, edita aquí y en nbox(). */
function parse(s){let i=0;
  const seq=stop=>{const o=[];while(i<s.length&&s[i]!==stop){if(s[i]===' '){i++;continue}o.push(item())}return o};
  const group=()=>{if(s[i]==='{'){i++;const r=seq('}');i++;return r}return[atom()]};
  function atom(){const c=s[i];
    if(c==='\\'){i++;let n='';while(i<s.length&&/[a-zA-Z]/.test(s[i]))n+=s[i++];
      if(!n)return{t:'c',c:s[i++]||''};
      if(n==='frac'){const a=group(),b=group();return{t:'frac',a,b}}
      if(n==='sqrt'){return{t:'sqrt',a:group()}}
      return{t:'c',c:SYM[n]||n,name:n,op:n==='sum'||n==='lim'}}
    if(c==='{')return{t:'grp',a:group()};
    i++;return{t:'c',c}}
  function item(){const a=atom();while(s[i]==='^'||s[i]==='_'){const k=s[i++];a[k==='^'?'sup':'sub']=group()}return a}
  return seq()}

/* ---- cajas de layout ---- */
/** Mide el ancho en píxeles de un texto. Usa el ancho de tus glifos; si falta alguno usa la fuente de respaldo. */
function tw(t,sz){m.font=font(sz);let w=0;for(const ch of t){const b=ch.normalize('NFD')[0];const a=adv(b,sz);w+=a!=null?a:m.measureText(b).width}return w}
/** Dibuja un texto letra por letra con rotación y desfase vertical aleatorios (trazo natural). Arma tildes y ñ poniendo ´ o ~ sobre la letra base. */
function jtext(t,x,y,sz){G.font=font(sz);for(const ch of t){const n=ch.normalize('NFD'),b=n[0],a=adv(b,sz);
  if(a!=null){drawCh(b,x,a,y,sz);const mk=n[1]==='\u0301'?'´':n[1]==='\u0303'?'~':'';
    if(mk&&GL[mk]){const k=K(sz),up=b!==b.toLowerCase();blit(mk,x,a,y-(up?M.cap:M.xh*1.25)*k-sz*.04,sz,true)}x+=a}
  else{const w=G.measureText(b).width;G.save();G.translate(x+w/2,y+(R()-.5)*2*S.jit);G.rotate((R()-.5)*.06*S.jit);G.fillText(b,-w/2,0);G.restore();x+=w}}}
/** Crea una 'caja' de texto: objeto con ancho w, alto sobre la línea a, alto bajo la línea d y su función draw(x,y). */
function tbox(c,sz,pad){const w=tw(c,sz)+(pad?sz*.35:0);return{w,a:sz*.78,d:sz*.28,draw(x,y){jtext(c,x+(pad?sz*.17:0),y,sz)}}}
/** Dibuja una línea recta con ligera irregularidad (respaldo cuando no hay glifo de raya). */
function line(x1,y1,x2,y2){G.lineWidth=1.7;G.lineCap='round';G.beginPath();G.moveTo(x1,y1+(R()-.5)*S.jit);G.lineTo(x2,y2+(R()-.5)*S.jit);G.stroke()}
/** Barra de fracción: estira tu glifo —RAYA al ancho necesario. Si no existe, usa line(). */
function bar(x1,y,x2){const v=useMine&&(GL.RAYA1||GL.RAYA2);if(!v)return line(x1,y,x2,y);const g=v[(R()*v.length)|0];
  G.drawImage(tint(g,INK[S.ink]),x1,y-Math.min(5,Math.max(2,g.h*K(S.size)))/2,x2-x1,Math.min(5,Math.max(2,g.h*K(S.size))))}
/** Junta una lista de nodos en UNA caja, alineándolos por la línea base. */
function build(ns,sz){const bs=ns.map(n=>nbox(n,sz));let w=0,a=0,d=0;bs.forEach(b=>{b.x=w;w+=b.w;a=Math.max(a,b.a);d=Math.max(d,b.d)});
  return{w,a,d,draw(x,y){bs.forEach(b=>b.draw(x+b.x,y))}}}
/** Convierte UN nodo del parser en caja: fracción, raíz, símbolo normal, y agrega superíndices/subíndices o límites de ∑ y ∫. */
function nbox(n,sz){let b;
  if(n.t==='frac'){const A=build(n.a,sz*.85),B=build(n.b,sz*.85),w=Math.max(A.w,B.w)+12,ax=sz*.3;
    b={w,a:ax+4+A.d+A.a,d:Math.max(0,B.a+B.d+4-ax),draw(x,y){A.draw(x+(w-A.w)/2,y-ax-4-A.d);B.draw(x+(w-B.w)/2,y-ax+4+B.a);bar(x+2,y-ax,x+w-2)}}}
  else if(n.t==='sqrt'){const A=build(n.a,sz),o=sz*.45,w=A.w+o+6;
    b={w,a:A.a+8,d:A.d,draw(x,y){const t=y-A.a-5,pg=useMine&&GL.PALOMITA;if(pg){const q=pg[(R()*pg.length)|0];G.drawImage(tint(q,INK[S.ink]),x,t,o,y+A.d+3-t);bar(x+o*.8,t,x+w);A.draw(x+o,y);return}G.lineWidth=1.7;G.lineJoin='round';G.beginPath();G.moveTo(x+2,y-sz*.3);G.lineTo(x+o*.4,y+1);G.lineTo(x+o*.85,t);G.lineTo(x+w,t);G.stroke();A.draw(x+o,y)}}}
  else if(n.t==='grp'){b=build(n.a,sz)}
  else{const big=n.name==='int'||n.name==='sum';b=tbox(n.c,big?sz*(n.name==='int'?1.5:1.3):sz,OPS.includes(n.c))}
  if(!n.sup&&!n.sub)return b;
  const U=n.sup&&build(n.sup,sz*.65),D=n.sub&&build(n.sub,sz*.65);
  if(n.op||n.name==='sum'){const w=Math.max(b.w,U?U.w:0,D?D.w:0);
    return{w,a:b.a+(U?U.a+U.d+4:0),d:b.d+(D?D.a+D.d+4:0),draw(x,y){b.draw(x+(w-b.w)/2,y);U&&U.draw(x+(w-U.w)/2,y-b.a-4-U.d);D&&D.draw(x+(w-D.w)/2,y+b.d+4+D.a)}}}
  const isInt=n.name==='int',sy=isInt?-b.a*.72:-Math.max(b.a*.55,sz*.45),by=isInt?sz*.4:sz*.25;
  const w=b.w+Math.max(U?U.w:0,D?D.w:0)+2;
  return{w,a:Math.max(b.a,U?-sy+U.a:0),d:Math.max(b.d,D?by+D.d:0),draw(x,y){b.draw(x,y);U&&U.draw(x+b.w,y+sy);D&&D.draw(x+b.w-(isInt?4:0),y+by)}}}

/* ---- composición de páginas ---- */
/** Reparte el texto del editor en líneas y páginas: corta por ancho, mide cada palabra/fórmula y asigna cada línea a un renglón de la hoja. */
function layoutAll(){
  const sz=S.size,x0=S.margin+(S.sheet==='rayas'?16:0),maxW=W-x0-40,spW=sz*.3,rows=Math.floor((H-T-BOT)/LH);
  const pages=[{lines:[]}];let row=0;
  const place=ln=>{const n=Math.max(1,Math.ceil(ln.a/LH)+Math.max(0,Math.ceil((ln.d-.3*LH)/LH)));
    if(row+n>rows&&row>0){pages.push({lines:[]});row=0}
    ln.row=row;ln.n=n;pages[pages.length-1].lines.push(ln);row+=n};
  for(const para of $('txt').value.split('\n')){
    let ln={items:[],a:0,d:0},x=0,pend=false;
    const add=(box,sp)=>{const gap=sp&&ln.items.length?spW:0;
      if(ln.items.length&&x+gap+box.w>maxW){place(ln);ln={items:[],a:0,d:0};x=0;gap&&0}
      const g=ln.items.length?gap:0;ln.items.push({box,x:x+g});x+=g+box.w;ln.a=Math.max(ln.a,box.a);ln.d=Math.max(ln.d,box.d)};
    para.split(/\$([^$]*)\$/).forEach((seg,k)=>{
      if(k%2){let bx;try{bx=build(parse(seg),sz)}catch(e){bx=tbox(seg,sz)}bx.a=Math.max(bx.a,sz*.78);add(bx,pend);pend=false}
      else seg.split(/(\s+)/).forEach(tok=>{if(!tok)return;if(/^\s+$/.test(tok)){pend=true;return}
        add({w:tw(tok,sz),a:sz*.78,d:sz*.3,draw(x,y){jtext(tok,x,y,sz)}},pend);pend=false})});
    if(!ln.items.length){ln.a=sz*.78}
    place(ln)}
  return{pages,x0}}

/** Dibuja el fondo de la hoja: cuadros, rayas (con margen rojo) o blanca. */
function paper(c){c.fillStyle='#fdfdfb';c.fillRect(0,0,W,H);
  if(S.sheet==='foto'&&BG){const e=S.bgEsc,w=W*e,h=H*e;c.drawImage(BG.cv,(W-w)/2,(H-h)/2+S.bgDy,w,h);return}   // tu fondo (foto/captura ya procesado)
  if(S.sheet==='blanca'||S.sheet==='foto')return;
  c.lineWidth=1;c.strokeStyle='#bccbe6';c.beginPath();
  const st=S.sheet==='cuadros'?LH/2:LH;
  for(let y=T%st;y<=H;y+=st){c.moveTo(0,y+.5);c.lineTo(W,y+.5)}
  if(S.sheet==='cuadros')for(let x=0;x<=W;x+=st){c.moveTo(x+.5,0);c.lineTo(x+.5,H)}
  c.stroke();
  if(S.sheet==='rayas'){c.strokeStyle='#e6a3a3';c.beginPath();c.moveTo(S.margin-8.5,0);c.lineTo(S.margin-8.5,H);c.stroke()}}

let _grano=null;
/** Crea (una sola vez) un mosaico de ruido: casi todos los puntos borran poco y algunos borran más → grano de grafito/tinta sobre papel. */
function textura(){if(_grano)return _grano;const n=256,c=document.createElement('canvas');c.width=c.height=n;const x=c.getContext('2d'),id=x.createImageData(n,n),r=rng(99);
  for(let i=0;i<n*n;i++)id.data[i*4+3]=Math.min(255,Math.pow(r(),2.2)*230);
  x.putImageData(id,0,0);return _grano=c}
/** MODO PAPEL: borra parcialmente la tinta con el grano para que parezca trazo real sobre papel (la capa de tinta está separada del fondo). */
function texturaPapel(capa){const x=capa.getContext('2d');x.save();x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='destination-out';
  x.fillStyle=x.createPattern(textura(),'repeat');x.fillRect(0,0,capa.width,capa.height);x.restore()}

/** FUNCIÓN PRINCIPAL: por cada página dibuja el papel y, en una capa aparte, la tinta (con suavizado de alta calidad). Modo papel = grano + ligero desenfoque; modo digital = trazo nítido. */
function render(){if(!fontOK)return;
  R=rng(7);const{pages,x0}=layoutAll(),host=$('pages');host.innerHTML='';
  pages.forEach(p=>{const cv=document.createElement('canvas');cv.width=W*SC;cv.height=H*SC;
    const c=cv.getContext('2d');c.scale(SC,SC);paper(c);
    const capa=document.createElement('canvas');capa.width=W*SC;capa.height=H*SC;const k=capa.getContext('2d');k.scale(SC,SC);
    k.imageSmoothingEnabled=true;k.imageSmoothingQuality='high';G=k;k.fillStyle=k.strokeStyle=INK[S.ink];k.textBaseline='alphabetic';
    p.lines.forEach(ln=>{const y=T+ln.row*LH+Math.ceil(ln.a/LH)*LH-5;ln.items.forEach(it=>it.box.draw(x0+it.x,y))});
    if(S.modo==='papel')texturaPapel(capa);
    c.save();c.setTransform(1,0,0,1,0,0);if(S.modo==='papel')c.filter='blur(0.4px)';c.drawImage(capa,0,0);c.restore();
    host.appendChild(cv)});G=m}



let GL={},M={xh:12,cap:20},useMine=false;
const DESC='gpqy',CEN='-+=×÷<>≠∞',TALL='()[]{}|/∫',TOP='\'"´~*';
/** Factor de escala: convierte píxeles de tu glifo al tamaño de letra elegido (referencia: altura de las minúsculas). */
const K=sz=>sz*.5/M.xh;
/** Cuánto avanza el cursor tras un carácter (ancho promedio de sus muestras). Devuelve null si no tienes ese glifo. */
const adv=(b,sz)=>{const v=useMine&&GL[b];return v?v.aw*K(sz)+sz*.06:null};
/** Pinta un glifo con el color de tinta elegido y lo guarda en caché. Así TODA la tinta tiene exactamente el mismo tono. */
function tint(g,col){g.t=g.t||{};if(!g.t[col]){const c=document.createElement('canvas');c.width=g.w;c.height=g.h;const x=c.getContext('2d');x.drawImage(g.c,0,0);x.globalCompositeOperation='source-in';x.fillStyle=col;x.fillRect(0,0,g.w,g.h);g.t[col]=c}return g.t[col]}
/** Pega UNA muestra aleatoria del carácter en la hoja, con jitter (rotación y desfase mínimos). */
function blit(ch,x,a,bot,sz){const v=GL[ch],g=v[(R()*v.length)|0],k=K(sz)*(g.s||1),w=g.w*k,h=g.h*k;
  G.save();G.globalAlpha=S.modo==='papel'?.8+R()*.2:1;   // papel: micro-variación de presión; digital: opacidad fija
  G.translate(x+a/2,bot-h/2+(R()-.5)*2*S.jit);G.rotate((R()-.5)*.06*S.jit);G.drawImage(tint(g,INK[S.ink]),-w/2,-h/2,w,h);G.restore()}
/** Decide a qué altura cae cada carácter: letras sobre la línea; g,p,q,y bajan; - + = al centro; comillas arriba. */
function drawCh(ch,x,a,y,sz){const k=K(sz),h=GL[ch].ah*k,xh=M.xh*k,cap=M.cap*k;let o=0;
  if(DESC.includes(ch))o=Math.max(0,Math.min(h-xh,h*.5));else if(ch==='j')o=h*.4;else if(',;'.includes(ch))o=h*.3;else if('¿¡'.includes(ch))o=h*.2;
  else if(CEN.includes(ch))o=-xh*.5+h/2;else if(TALL.includes(ch))o=-cap*.45+h/2;else if(TOP.includes(ch))o=-cap+h;
  blit(ch,x,a,y+o,sz)}
