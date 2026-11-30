/**
 * sync-especs-plana.mjs — lleva las CARACTERÍSTICAS de la base al array JS de la página, SOLO
 * donde la tarjeta las tiene vacías. La contraparte de specs de `sync-html.js`, que solo sincroniza
 * precios, enlaces y `activo`.
 *
 * POR QUÉ. En las categorías `especsPlanas` (microondas, refrigeradores, lavadoras, ollas,
 * televisiones) las características viven como CAMPOS del producto. La base es la fuente de verdad,
 * pero nada las empujaba a la página: un alta vieja o incompleta dejaba tarjetas sin funciones,
 * dimensiones ni panel aunque la base ya los tuviera. Esto las completa.
 *
 * CÓMO. Por cada producto de la página, para cada campo que la tarjeta tiene vacío (null, [], {}),
 * si la base tiene un valor, se escribe. Nunca pisa un valor puesto a mano ni inventa campos que la
 * tarjeta no pinta (lo garantiza `escribirEspecs`, que además re-parsea el array antes de escribir).
 * Empareja por id, luego por linkML, luego por nombre normalizado —el id de la página no siempre es
 * el de la base—.
 *
 * Uso: node scripts/sync-especs-plana.mjs [--categoria=microondas,lavadoras | --todas] [--aplicar]
 *   sin --aplicar: simula y reporta.
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import { leerArray, escribirEspecs } from './_html-precios.js';
import { CATEGORIAS } from './categorias.js';

const ROOT = resolve(import.meta.dirname, '..');
const APLICAR = process.argv.includes('--aplicar');
const TODAS = process.argv.includes('--todas');
const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || '';
const CATS = arg('categoria').split(',').map(s => s.trim()).filter(Boolean);

// Campos que NO se tocan aquí: identidad, precios y enlaces (de otros scripts) y lo visual.
const EXCLUIR = new Set(['id', 'mlId', 'nombre', 'marca', 'tipo', 'precio', 'precioML', 'precioAmz',
  'linkML', 'linkAmz', 'img', 'imagen', 'activo', 'pausaML', 'pausaAmz', 'badges', 'estadoML']);

const vacio = v => v == null || v === '' || (Array.isArray(v) && !v.length)
  || (typeof v === 'object' && !Array.isArray(v) && v && !Object.keys(v).length);
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

function sincronizar(clave) {
  const cat = CATEGORIAS[clave];
  if (!cat) return console.log(`· ${clave}: no existe en categorias.js`);
  if (!cat.descubrir?.especsPlanas) return console.log(`· ${clave}: no es especsPlanas (sus specs van en otro lado)`);

  const base = JSON.parse(readFileSync(resolve(ROOT, 'scripts/merged-admin.json'), 'utf8'))[clave] || [];
  const file = resolve(ROOT, cat.file);
  const page = leerArray(file, cat.varName);
  if (!page.ok) return console.log(`· ${clave}: ${page.motivo}`);

  const byId = new Map(), byLink = new Map(), byNom = new Map();
  for (const b of base) { byId.set(String(b.id), b); if (b.linkML) byLink.set(b.linkML, b); byNom.set(norm(b.nombre), b); }

  const productos = [];
  let huecosTotales = 0;
  for (const pg of page.datos) {
    const b = byId.get(String(pg.id)) || (pg.linkML && byLink.get(pg.linkML)) || byNom.get(norm(pg.nombre));
    if (!b) continue;
    const campos = {};
    for (const [k, v] of Object.entries(pg)) {
      if (EXCLUIR.has(k)) continue;
      if (vacio(v) && !vacio(b[k])) campos[k] = b[k];
    }
    const n = Object.keys(campos).length;
    if (n) { productos.push({ id: pg.id, linkML: pg.linkML, campos }); huecosTotales += n; }
  }

  const r = escribirEspecs(file, cat.varName, cat.tipo ?? 'plano', productos, { dryRun: !APLICAR });
  const estado = r.ok ? `${r.campos} campos ${APLICAR ? 'escritos' : 'por escribir'} en ${r.cambios} tarjetas` : `ERROR: ${r.motivo}`;
  console.log(`· ${clave}: ${productos.length} tarjetas con huecos (${huecosTotales} campos) → ${estado}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const claves = TODAS
    ? Object.keys(CATEGORIAS).filter(k => CATEGORIAS[k].descubrir?.especsPlanas)
    : CATS;
  if (!claves.length) {
    console.error('Usa --categoria=microondas o --todas. especsPlanas: ' +
      Object.keys(CATEGORIAS).filter(k => CATEGORIAS[k].descubrir?.especsPlanas).join(', '));
    process.exit(1);
  }
  for (const c of claves) sincronizar(c);
  if (!APLICAR) console.log('\n(simulación — nada escrito; agrega --aplicar)');
}
