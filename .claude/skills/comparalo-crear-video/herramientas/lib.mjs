// Base común: carpetas, servidor local y Chrome por CDP. Sin dependencias.
import {spawn} from 'node:child_process';import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
export const H=import.meta.dirname,REPO=path.resolve(H,'../../../..'),BASE=process.env.CMX_VIDEO||path.join(os.homedir(),'comparalo-video'),SITIO=path.join(BASE,'sitio'),KOKORO=path.join(BASE,'kokoro');
export const sleep=ms=>new Promise(r=>setTimeout(r,ms)),_c={},lee=f=>f.startsWith(SITIO)?_c[f]??=JSON.parse(fs.readFileSync(f,'utf8')):JSON.parse(fs.readFileSync(f,'utf8')),pon=(f,o)=>fs.writeFileSync(f,JSON.stringify(o,null,1)+'\n');
export function carpeta(slug){if(!/^[a-z0-9-]+$/.test(slug||'')){console.error('Falta el slug del video (minúsculas, números y guiones).');process.exit(2)}
  const P=path.join(BASE,'videos',slug);for(const d of ['n','voz','fr','cap','out'])fs.mkdirSync(path.join(P,d),{recursive:true});return P}
const MIME={html:'text/html;charset=utf-8',js:'text/javascript',mjs:'text/javascript',css:'text/css',json:'application/json',png:'image/png',svg:'image/svg+xml',jpg:'image/jpeg',webp:'image/webp',wav:'audio/wav',mp4:'video/mp4'};
// raices: {'/p/':carpeta,'/':otra}. POST escribe en la raíz /p/ (así sale el MP4 de Chrome)
export const sirve=raices=>new Promise(ok=>{const s=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]),k=Object.keys(raices).sort((a,b)=>b.length-a.length).find(k=>u.startsWith(k));let f=path.join(raices[k],u.slice(k.length));
  if(!f.startsWith(path.resolve(raices[k]))){r.writeHead(403);return r.end()}
  if(q.method=='POST'){const w=fs.createWriteStream(f);q.pipe(w);w.on('finish',()=>r.end('ok'));return}
  try{if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');const n=fs.statSync(f).size;r.writeHead(200,{'content-type':MIME[f.split('.').pop()]||'application/octet-stream','content-length':n});fs.createReadStream(f).pipe(r)}catch{r.writeHead(404);r.end()}}).listen(0,'127.0.0.1',()=>ok('http://localhost:'+s.address().port))});
const EXE=[process.env.CHROME,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','/usr/bin/google-chrome'].find(f=>f&&fs.existsSync(f));
export async function chrome(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cmxv-'));
  // puerto 0 y perfil nuevo: así dos corridas nunca chocan
  const p=spawn(EXE,['--headless=new','--remote-debugging-port=0','--user-data-dir='+dir,'--no-first-run','--hide-scrollbars','--force-color-profile=srgb','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
  const mata=()=>{try{p.kill()}catch{}};process.on('exit',mata);let port;for(let i=0;i<400&&!port;i++){try{port=fs.readFileSync(path.join(dir,'DevToolsActivePort'),'utf8').split('\n')[0]}catch{await sleep(150)}}if(!port)throw Error('Chrome no arrancó en 60 s (¿memoria libre?)');
  return{async tab(){const t=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json(),ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map();
    ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&w.has(d.id)){const[a,b]=w.get(d.id);w.delete(d.id);d.error?b(new Error(JSON.stringify(d.error))):a(d.result)}};
    const send=(method,params={})=>new Promise((a,b)=>{w.set(++id,[a,b]);ws.send(JSON.stringify({id,method,params}))});
    const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
    const shot=async(f,o={})=>{const r=await send('Page.captureScreenshot',{format:'png',...o});fs.writeFileSync(f,Buffer.from(r.data,'base64'))};
    const wait=async(e,ms=25000)=>{const t0=Date.now();while(Date.now()-t0<ms){try{if(await ev('!!('+e+')'))return}catch{}await sleep(100)}throw new Error('no apareció: '+e)};
    await send('Page.enable');return{send,ev,shot,wait}},
   async close(){mata();await sleep(400);try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:4})}catch{}}}}
export const hoyMx=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City'}).format(new Date());
const MES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
export const fechaLarga=(f,a)=>{const[y,m,d]=f.split('-');return `${+d} de ${MES[m-1]}${a?' de '+y:''}`},fechaCorta=f=>`${+f.slice(8)} ${MES[f.slice(5,7)-1].slice(0,3)}`;
export const diaSemana=f=>new Intl.DateTimeFormat('es-MX',{weekday:'long',timeZone:'UTC'}).format(new Date(f+'T12:00Z'));
// «más de N»: nunca la cifra exacta, porque el catálogo cambia. 145→100, 151→150, 48→40
export const masDe=n=>n>50?Math.floor((n-1)/50)*50:Math.floor((n-1)/10)*10;
export function letras(n){const U=['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez'],D=['','','veinte','treinta','cuarenta','cincuenta'],C=['','ciento','doscientos','trescientos','cuatrocientos','quinientos','seiscientos','setecientos','ochocientos','novecientos'];
  if(n==100)return'cien';if(n>=1000)return(n<2000?'mil':letras(Math.floor(n/1000))+' mil')+(n%1000?' '+letras(n%1000):'');if(n>100)return C[Math.floor(n/100)]+(n%100?' '+letras(n%100):'');return n<=10?U[n]:D[n/10]||String(n)}
// historial de una serie "categoria|id": solo los días medidos por nuestro enlace (30 días, sin rellenar huecos)
export function historial(clave,dias=30){const h=lee(path.join(SITIO,'scripts/historico-precios.json')),s=h.series[clave];if(!s)throw Error('No hay historial para '+clave);
  const F=h.fechas.filter(f=>h.fuentes[f]=='link').slice(-dias),o=[];let i=0,p=null;for(const f of F){while(i<s.p.length&&s.p[i][0]<=f)p=s.p[i++][1];if(p!=null&&s.r.some(([a,b])=>f>=a&&f<=b))o.push([f,p])}return{F,o}}
export function producto(clave){const[c,...r]=clave.split('|'),id=r.join('|'),b=lee(path.join(SITIO,'scripts/merged-admin.json')),l=b[c]||b.categorias?.[c],v=Array.isArray(l)?l:Object.values(l?.productos||l||{});return v.find(p=>String(p.id)==id)}
