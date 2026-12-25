// node voz.mjs <slug> [n escenas sueltas: 2,5]  → narración con Kokoro-82M y duración de cada escena (tiempos.json)
import {carpeta,lee,pon,KOKORO,letras,fechaLarga,H} from './lib.mjs';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';import {execFileSync} from 'node:child_process';
const P=carpeta(process.argv[2]),V=lee(P+'/video.json'),D=lee(P+'/datos.json'),solo=process.argv[3]?.split(',').map(Number);
if(!fs.existsSync(KOKORO+'/model.onnx')){console.error('Falta Kokoro en '+KOKORO+'. Ver «Instalar Kokoro» en SKILL.md');process.exit(1)}
const ort=createRequire(KOKORO+'/x.js')('onnxruntime-node');
// voz elegida por Alan el 24-dic-2026: mitad Alex, mitad Liam, un poco más aguda
const {mezcla='em_alex:0.5+am_liam:0.5',velocidad=1.206,tono=1.14}=V.voz||{};
const guion=V.escenas.map((s,i)=>[String(i),(s.voz||'').replace(/\{N\}/g,D.mas?(V.femenino?letras(D.mas).replace(/cientos/g,'cientas').replace('quinientos','quinientas'):letras(D.mas)):'').replace(/comp[aá]ralo\.mx/gi,'Compáralo punto eme equis')]).filter(x=>x[1]);
for(const[i,t]of guion)if(/\d|\$|%/.test(t)){console.error(`✗ escena ${+i+1}: escribe los números con letra («${t}»)`);process.exit(1)}
pon(P+'/voz/guion.json',guion);execFileSync('python',[H+'/fonemas.py',P+'/voz/guion.json',P+'/voz/fonemas.json',KOKORO+'/py'],{stdio:'inherit'});const FO=lee(P+'/voz/fonemas.json');
const vocab=lee(KOKORO+'/tokenizer.json').model.vocab,est=new Float32Array(510*256);for(const q of mezcla.split('+')){const[v,w='1']=q.split(':'),b=fs.readFileSync(`${KOKORO}/${v}.bin`),e=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));for(let i=0;i<est.length;i++)est[i]+=e[i]*w}
const s=await ort.InferenceSession.create(KOKORO+'/model.onnx',{intraOpNumThreads:4}),LIG={'t͡ʃ':'ʧ','tʃ':'ʧ','d͡ʒ':'ʤ','dʒ':'ʤ','t͡s':'ʦ','ts':'ʦ','͡':''};
for(const[id,t]of guion){if(solo&&!solo.includes(+id+1))continue;let f=FO[id];for(const[k,v]of Object.entries(LIG))f=f.replaceAll(k,v);const ids=[...f].filter(c=>c in vocab).map(c=>vocab[c]),n=ids.length;
 const r=await s.run({input_ids:new ort.Tensor('int64',BigInt64Array.from([0,...ids,0].map(BigInt)),[1,n+2]),style:new ort.Tensor('float32',est.slice(n*256,n*256+256),[1,256]),speed:new ort.Tensor('float32',[velocidad/tono],[1])}),x=Object.values(r)[0].data;
 let a=0,z=x.length-1;while(Math.abs(x[a])<.01)a++;while(Math.abs(x[z])<.01)z--;a=Math.max(0,a-1200);z=Math.min(x.length,z+3600);const m=z-a,R=Math.round(24000*tono),w=Buffer.alloc(44+m*2);w.write('RIFF',0);w.writeUInt32LE(36+m*2,4);w.write('WAVEfmt ',8);w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(1,22);w.writeUInt32LE(R,24);w.writeUInt32LE(R*2,28);w.writeUInt16LE(2,32);w.writeUInt16LE(16,34);w.write('data',36);w.writeUInt32LE(m*2,40);for(let i=0;i<m;i++)w.writeInt16LE(Math.round(Math.max(-1,Math.min(1,x[a+i]))*32767),44+i*2);fs.writeFileSync(`${P}/voz/${id}.wav`,w);console.log(`✓ ${+id+1}  ${(m/R).toFixed(2)} s  ${t}`)}
// duración = lo que pide la animación o la voz, lo que sea mayor, en pasos de 0.5 s (el compás: 120 bpm)
const MIN={precio:4,lista:4.5,captura:4,veredicto:3.5,comparar:4.5,historial:3.5,aviso:6.5,texto:3,pasos:3.5,cierre:6};
const T=V.escenas.map((s,i)=>{const f=`${P}/voz/${i}.wav`;let v=0;if(s.voz){const b=fs.readFileSync(f);v=(b.length-44)/2/b.readUInt32LE(24)}return Math.ceil(Math.max(MIN[s.tipo]+(s.tipo=='historial'&&s.url?1:0),v+.6)*2)/2});
pon(P+'/tiempos.json',T);D.fechaLarga=fechaLarga(D.hoy,1);pon(P+'/datos.json',D);const tot=T.reduce((a,b)=>a+b);console.log('Duración:',T.join(' + '),'=',tot,'s',tot>60?'⚠ más de 60 s: recorta el guion':'');process.exit(0);
