#!/usr/bin/env node
/* corrida.mjs — la corrida diaria de Temu en dos comandos (31-dic-2026).

   Antes cada lectura pasaba ENTERA por el chat dos veces (salir del navegador y volver a
   escribirse en un archivo), más los 235 ids y los ayudantes. Ahora el panel recuerda la lectura
   anterior (panel-helpers.js) y solo entrega lo que cambió; todo lo demás lo hace esto.

     node scripts/temu/corrida.mjs preparar --dir=<carpeta temporal>
        baja main (commit por commit: esta red corta las descargas grandes), crea una copia aparte
        en <dir>/temu-wt, dice si hoy ya se corrió y escribe la línea que hay que ejecutar en el panel.

     node <dir>/temu-wt/scripts/temu/corrida.mjs publicar "<dif>" <hash> [--enlaces=<hash>]
          [--forzar=id,id] [--ocultar=id,id] [--resenas=<archivo>] [--sin-subir]
        rehace la lectura con la base del repo + los cambios, comprueba el hash, y aplica, publica
        el histórico, valida, hace commit, sube (con reintentos), espera el despliegue y borra la
        copia. Imprime un resumen corto. Si algo no cuadra se detiene sin subir nada.

   scripts/temu/_lectura.json es la base: [[goodsId, último precio leído], …] en el orden del
   panel. NO es el precio publicado: un salto de más del 50 % se leyó y no se publicó. */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const RAIZ = path.resolve(import.meta.dirname, '../..');
const REPO = 'alancamachorespaldo-hue/compara.mx';
const BASE = 'scripts/temu/_lectura.json';
const [accion, ...resto] = process.argv.slice(2);
const op = n => { const a = resto.find(x => x === '--' + n || x.startsWith('--' + n + '=')); return a ? (a.split('=').slice(1).join('=') || true) : null; };
const pos = resto.filter(x => !x.startsWith('--'));
const morir = m => { console.error('✋ ' + m); process.exit(1); };
const espera = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const run = (c, a, o = {}) => { const r = spawnSync(c, a, { cwd: RAIZ, encoding: 'utf8', maxBuffer: 1 << 28, ...o }); return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }; };
const git = (...a) => run('git', a);
const reintenta = (n, f) => { let r; for (let i = 0; i < n; i++) { r = f(); if (r.ok) return r; espera(2500); } return r; };
const gh = (...a) => reintenta(8, () => run('gh', a, { timeout: 45000 }));
const hash = s => { let a = 5381; for (let i = 0; i < s.length; i++) a = ((a * 33) ^ s.charCodeAt(i)) >>> 0; return a; };
const firma = L => hash(L.map(x => x[0] + '=' + x[1]).join());
const json = f => JSON.parse(fs.readFileSync(path.join(RAIZ, f), 'utf8'));
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());

function traer() {
  for (let v = 0; v < 4; v++) {
    const b = git('rev-parse', 'origin/main').out;
    const r = gh('api', `repos/${REPO}/compare/${b}...main?per_page=100`, '--jq', '.commits[].sha');
    if (!r.ok) morir('GitHub no respondió: ' + r.err.slice(0, 200));
    const L = r.out.split(/\s+/).filter(Boolean);
    if (!L.length) return;
    for (const c of L) {
      const f = reintenta(10, () => git('-c', 'http.version=HTTP/1.1', 'fetch', '-q', '--no-tags', '--no-write-fetch-head', 'origin', `${c}:refs/temu/paso`));
      if (!f.ok) morir(`la descarga se cortó en ${c.slice(0, 9)}; vuelve a lanzarlo y sigue desde ahí`);
    }
    git('update-ref', 'refs/remotes/origin/main', L[L.length - 1]);
  }
  git('update-ref', '-d', 'refs/temu/paso');
}

if (accion === 'preparar') {
  const dir = op('dir'); if (!dir || dir === true) morir('falta --dir=<carpeta temporal>');
  const wt = path.join(path.resolve(dir), 'temu-wt');
  traer(); git('worktree', 'prune');
  if (fs.existsSync(wt)) morir(`ya existe ${wt}: quedó de otra corrida, revísala antes`);
  git('branch', '-D', 'temu-corrida');
  const w = git('worktree', 'add', '-q', '-b', 'temu-corrida', wt, 'origin/main');
  if (!w.ok) morir(w.err);
  const en = f => JSON.parse(fs.readFileSync(path.join(wt, f), 'utf8'));
  const rep = en('scripts/temu/precios-report.json');
  console.log(rep.fecha === hoy ? `HOY YA SE CORRIÓ (${rep.generado})` : `última corrida: ${rep.fecha}`);
  const base = en(BASE), ids = JSON.parse(run(process.execPath, ['scripts/precios-temu.mjs', '--ids'], { cwd: wt }).out);
  const tengo = new Set(base.map(x => x[0])), hay = new Set(ids);
  const mas = ids.filter(i => !tengo.has(i)), menos = base.map(x => x[0]).filter(i => !hay.has(i));
  const q = a => a.length ? '[' + a.map(i => `'${i}'`).join() + ']' : '[]';
  console.log(`productos: ${ids.length}\nen el panel (https://www.temu.com/afc_share_goods.html), ya cargado:`);
  console.log(`(0,eval)(await new Promise((r,x)=>{const q=indexedDB.open('cmxTemu',1);q.onerror=x;q.onupgradeneeded=()=>q.result.createObjectStore('k');q.onsuccess=()=>{const g=q.result.transaction('k').objectStore('k').get('codigo');g.onsuccess=()=>r(g.result||'throw "sin instalar"')}})); await __temuHoy(${firma(base)}${mas.length || menos.length ? `,${q(mas)},${q(menos)}` : ''})`);
  process.exit(0);
}
if (accion !== 'publicar') morir('uso: corrida.mjs preparar --dir=… | publicar "<dif>" <hash>');

/* ── publicar ── */
const [dif, h] = pos;
if (dif === undefined || !h) morir('faltan <dif> y <hash>');
const capturas = {}; const prod = new Map();
for (const f of fs.readdirSync(path.join(RAIZ, 'scripts/temu'))) {
  if (!f.endsWith('.json') || f.startsWith('_')) continue;
  const j = json('scripts/temu/' + f); if (!Array.isArray(j.productos)) continue;
  capturas[f.replace('.json', '')] = j; for (const p of j.productos) prod.set(String(p.goodsId), p);
}
let base = json(BASE); const tengo = new Set(base.map(x => x[0]));
base = base.filter(x => prod.has(x[0])).concat([...prod.keys()].filter(i => !tengo.has(i)).map(i => [i, 0]));
const cambios = new Map(dif.split(/\s+/).filter(Boolean).map(x => { const i = x.indexOf(':'); return [+x.slice(0, i), x.slice(i + 1)]; }));
const nueva = [], lectura = [];
base.forEach(([id, antes], i) => {
  const c = cambios.get(i);
  if (c && c[0] === '!') { nueva.push([id, antes]); lectura.push({ goodsId: id, ok: false, gid: null, err: c === '!n' ? null : 'error de Temu' }); return; }
  const precio = c === undefined ? antes : +c; nueva.push([id, precio]);
  lectura.push({ goodsId: id, ok: true, gid: id, precio, calificacion: null, resenas: null, ventas: null, link: null, err: null });
});
if (firma(nueva) !== +h) morir(`el hash no cuadra (${firma(nueva)} ≠ ${h}): hay un precio mal copiado o la base es otra. No se escribe nada.`);
if (op('resenas')) for (const x of fs.readFileSync(op('resenas'), 'utf8').trim().split(/\s+/)) { const [i, v] = x.split(':'), [c, r, n] = v.split(',').map(Number); Object.assign(lectura[+i], { calificacion: c, resenas: r, ventas: n || null }); }

/* El enlace no viaja: si su hash cambió es que Temu renovó alguno y hay que pedir __temuEnlaces(). */
if (op('enlaces') && hash(lectura.filter(x => x.ok).map(x => x.goodsId + prod.get(x.goodsId).linkTemu).join()) !== +op('enlaces'))
  console.log('⚠ Temu cambió algún enlace: pide __temuEnlaces() en el panel y compáralo.');

const tmp = path.join(path.dirname(RAIZ), 'temu-lectura.json');
const node = (...a) => { const r = run(process.execPath, a); if (!r.ok) morir(`${a[0]} falló:\n${(r.out + '\n' + r.err).slice(-1500)}`); return r.out; };
fs.writeFileSync(tmp, JSON.stringify(lectura));
node('scripts/precios-temu.mjs', tmp, '--aplicar');
const REP = 'scripts/temu/precios-report.json';
const forzar = typeof op('forzar') === 'string' ? op('forzar').split(',') : [];
if (forzar.length) {
  const dia = json(REP);
  fs.writeFileSync(tmp, JSON.stringify(lectura.filter(x => forzar.includes(x.goodsId))));
  node('scripts/precios-temu.mjs', tmp, '--aplicar', '--forzar');
  for (const c of Object.values(dia.categorias)) c.saltos = c.saltos.filter(s => { if (!forzar.includes(String(s.goodsId))) return true; c.cambios.push({ goodsId: s.goodsId, antes: s.antes, ahora: s.ahora }); return false; });
  fs.writeFileSync(path.join(RAIZ, REP), JSON.stringify(dia, null, 1) + '\n');
}
const ocultar = typeof op('ocultar') === 'string' ? op('ocultar').split(',') : [];
if (ocultar.length) {
  const cats = [];
  for (const c of Object.keys(capturas)) {
    const f = `scripts/temu/${c}.json`, j = json(f); let toco = false;
    for (const p of j.productos) if (ocultar.includes(String(p.goodsId)) && !p.retirado) { p.retirado = true; p._retiradoFecha = hoy; toco = true; }
    if (toco) { fs.writeFileSync(path.join(RAIZ, f), JSON.stringify(j, null, 1) + '\n'); cats.push(c); }
  }
  if (cats.length) node('scripts/sync-temu.mjs', '--categoria=' + cats.join(), '--aplicar');
}
fs.writeFileSync(path.join(RAIZ, BASE), JSON.stringify(nueva) + '\n');
node('scripts/generar-historico.js'); node('scripts/sync-hub-counts.js');
const validar = () => { node('scripts/check-site.js'); node('scripts/validar-datos.js'); };
validar();

/* Solo deben cambiar páginas con Temu, sus capturas, el resumen de tiendas y el histórico. */
const paginas = new Set(run(process.execPath, ['-e', "const s=require('fs').readFileSync('scripts/sync-temu.mjs','utf8');console.log([...new Set(s.match(/[\\w/-]+\\/index\\.html/g)||[])].join('\\n'))"]).out.split('\n'));
const tocados = git('-c', 'core.quotepath=false', 'status', '--porcelain', '-uall').out.split('\n').filter(Boolean).map(l => l.replace(/^.{1,2}\s+/, ''));
const raros = tocados.filter(f => !/^(scripts\/temu\/|scripts\/reportes\/precios-tiendas\.json|assets\/data\/historico\/)/.test(f) && !paginas.has(f) && !(f.endsWith('/index.html') && fs.readFileSync(path.join(RAIZ, f), 'utf8').includes('TEMU:start')));
if (raros.length) morir('cambiaron archivos que no son de Temu, no se sube:\n' + raros.join('\n'));

/* ── resumen ── */
const rep = json(REP), hist = json('scripts/temu/historico.json').series, R = rep.resumen;
const nom = id => String(prod.get(String(id)).nombre).slice(0, 60), todos = f => Object.entries(rep.categorias).flatMap(([c, v]) => v[f].map(x => ({ c, ...(typeof x === 'object' ? x : { goodsId: x }) })));
console.log(`TEMU ${rep.fecha}: ${R.revisados} revisados · ${R.bajaron} bajan · ${R.subieron} suben · ${R.igual} igual · ${R.error} error · ${R.retirados} retirados · ${R.vuelven} vuelven`);
for (const d of rep.descuentos) { const p = hist[`${d.categoria}|temu-${d.goodsId}`].p.map(x => x[1]); console.log(`  oferta −${d.pct}% ${d.nombre.slice(0, 60)} ${d.antes}→${d.ahora}${d.ahora <= Math.min(...p) ? ' (su mínimo)' : ` (mínimo registrado ${Math.min(...p)})`} [${d.goodsId}]`); }
for (const s of todos('saltos')) console.log(`  SALTO sin publicar ${nom(s.goodsId)} ${s.antes}→${s.ahora} [${s.goodsId}]`);
for (const s of todos('retirados')) console.log(`  retirado ${nom(s.goodsId)} [${s.goodsId}]`);
for (const s of todos('vuelven')) console.log(`  vuelve ${nom(s.goodsId)} [${s.goodsId}]`);
for (const c of Object.keys(capturas)) for (const p of json(`scripts/temu/${c}.json`).productos) if (!p.retirado && p.fecha < hoy) console.log(`  sin leer desde ${p.fecha}, a la venta en $${p.precio}: ${nom(p.goodsId)} (${c}) [${p.goodsId}]`);
if (op('sin-subir')) { console.log('(--sin-subir: queda en ' + RAIZ + ')'); process.exit(0); }

/* ── commit, subida y despliegue ── */
for (let i = 0; i < tocados.length; i += 40) git('add', '--', ...tocados.slice(i, i + 40));
const c = git('commit', '-q', '-m', `data(temu): precios del ${rep.fecha}`, '-m', `${R.revisados} productos leídos en el panel: ${R.bajaron} bajan, ${R.subieron} suben, ${R.igual} siguen igual.\n${R.error} con error de Temu, sin tocar. ${R.fuera_por_salto} con salto de más del 50 %, ${forzar.length} aprobados.`, '-m', 'Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>');
if (!c.ok) morir('commit: ' + c.err.slice(-300));
let subido = false;
for (let i = 0; i < 6 && !subido; i++) {
  traer();
  if (git('merge-base', '--is-ancestor', 'origin/main', 'HEAD').ok === false) { const r = git('rebase', 'origin/main'); if (!r.ok) { git('rebase', '--abort'); morir('el rebase choca; el commit quedó en ' + RAIZ); } validar(); }
  const p = git('-c', 'http.version=HTTP/1.1', '-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', 'push', 'origin', 'HEAD:main');
  subido = p.ok; if (!subido) espera(3000);
}
if (!subido) morir('no se pudo subir; el commit quedó en ' + RAIZ);
const mio = git('rev-parse', 'HEAD').out; let est = 'sin confirmar';
for (let i = 0; i < 25; i++) {
  const r = run('gh', ['run', 'list', '-R', REPO, '-L', '15', '--json', 'name,conclusion,headSha', '--jq', '.[]|select(.name|startswith("pages"))|[.headSha,.conclusion]|@tsv'], { timeout: 20000 });
  const L = r.out.split('\n').map(l => l.split('\t')), k = L.findIndex(x => x[0] === mio);
  /* vienen del más nuevo al más viejo: un despliegue posterior también trae el nuestro */
  if (k >= 0 && L.slice(0, k + 1).some(x => x[1] === 'success')) { est = 'desplegado'; break; }
  if (k >= 0 && L[k][1] === 'failure') { est = 'EL DESPLIEGUE FALLÓ'; break; }
  espera(8000);
}
console.log(`subido ${mio.slice(0, 9)} · ${est}`);
process.chdir(path.dirname(RAIZ)); fs.rmSync(tmp, { force: true });
const principal = path.dirname(path.resolve(RAIZ, run('git', ['rev-parse', '--git-common-dir']).out));
run('git', ['worktree', 'remove', '--force', RAIZ], { cwd: principal }); run('git', ['branch', '-D', 'temu-corrida'], { cwd: principal });
