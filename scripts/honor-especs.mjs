#!/usr/bin/env node
/**
 * honor-especs.mjs — completa las CARACTERÍSTICAS de los productos de HONOR que YA están
 * publicados, leyéndolas de su nombre con `_honor-especs.js`.
 *
 * POR QUÉ. Hasta dic-2026 el alta de HONOR solo guardaba RAM, almacenamiento y color, así que
 * las 11 tablets y las 5 laptops del feed salían en el sitio con tres datos y «Sin dato» en
 * pantalla, procesador y sistema, aunque su propio nombre los dijera
 * («MagicBook X 15 Intel® Core™ i3-10110U/Windows 10 Home/8GB + 256GB/15.6 pulgadas»). El alta
 * nueva ya las escribe; esto pone al día lo que entró antes.
 *
 * SOLO RELLENA, EN LOS DOS SITIOS. Una clave con valor —en la base o en la página— se respeta
 * siempre; solo se escriben los huecos. Escribe `merged-admin.json` Y el array JS de cada
 * página (que es de donde salen el filtro, la comparativa y la tarjeta), emparejando por `id` en
 * las categorías planas y por `_modeloBase` en las de familias (tablets), donde las
 * características del modelo viven en la familia y no en la variante.
 *
 * Uso:
 *   node scripts/honor-especs.mjs                       # simulación: dice qué cambiaría
 *   node scripts/honor-especs.mjs --aplicar
 *   node scripts/honor-especs.mjs --categoria=laptops,tecnologia_tablets [--aplicar]
 *
 * Después de --aplicar: node scripts/check-site.js (y generar-centro.js si vas a republicarlo).
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { entradas } from './categorias.js';
import { escribirEspecsObjeto } from './_html-precios.js';
import { especsDeNombre, memoriaDe } from './_honor-especs.js';

const ROOT = resolve(import.meta.dirname, '..');
const ADMIN = resolve(ROOT, 'scripts/merged-admin.json');
const APLICAR = process.argv.includes('--aplicar');
/* El repaso normal SOLO RELLENA huecos. `--corregir-memoria` es la excepción, para lo que el
   lector viejo de nombres leyó MAL y no vacío: el HONOR Pad X7 («4GB+128G», sin la B final)
   quedó publicado con `almacenamiento: 4 GB`, que es su RAM. Va aparte y hay que pedirlo porque
   es lo único aquí que pisa un dato que ya estaba. No toca la variante del array de una página
   de familias (`storage`, `etiqueta`): eso se arregla a mano y el script lo dice. */
const CORREGIR = process.argv.includes('--corregir-memoria');
const CATS = (process.argv.find(a => a.startsWith('--categoria=')) || '').split('=').slice(1).join('=')
  .split(',').map(s => s.trim()).filter(Boolean);

const vacio = v => v == null || String(v).trim() === '';
/** Una ficha es de HONOR si la publicó el feed o si tiene una oferta de HONOR. */
const esHonor = p => p.estadoML === 'honor'
  || (Array.isArray(p.ofertas) && p.ofertas.some(o => o && o.tienda === 'honor'));

const db = JSON.parse(readFileSync(ADMIN, 'utf8'));
let totBase = 0, totPagina = 0;
const discordantes = [], corregidos = [];

for (const [clave, cat] of entradas()) {
  if (cat.principal === false) continue;                    // páginas espejo: las escribe su principal
  if (CATS.length && !CATS.includes(clave) && !CATS.includes(cat.datos)) continue;
  const datosKey = cat.datos || clave;
  const arr = db[datosKey];
  if (!Array.isArray(arr)) continue;
  const honor = arr.filter(esHonor);
  if (!honor.length) continue;

  const esFamilias = (cat.tipo ?? 'plano') === 'familias';
  const paraPagina = [];
  let enBase = 0, campos = 0;

  for (const p of honor) {
    const mem = memoriaDe(p.nombre);
    const gbDe = t => { const m = String(t ?? '').match(/([\d.]+)\s*(TB|GB)/i); if (!m) return null; const n = parseFloat(m[1]); return /tb/i.test(m[2]) ? n * 1024 : n; };
    const cap = n => (n >= 1024 ? `${n / 1024} TB` : `${n} GB`);
    for (const [clv, val] of [['ram', mem.ram], ['almacenamiento', mem.almacenamiento]]) {
      if (!val) continue;
      const actual = gbDe((p.especs || {})[clv]);
      if (actual == null || actual === val) continue;
      const linea = `${clave} ${p.id}: ${clv} dice "${p.especs[clv]}" y el nombre dice "${cap(val)}"`;
      if (!CORREGIR) { discordantes.push(`${linea} — corrígelo con --corregir-memoria`); continue; }
      p.especs[clv] = cap(val); corregidos.push(linea);
    }
    const leido = especsDeNombre(p.nombre, datosKey);
    if (!Object.keys(leido).length) continue;
    const especs = p.especs && typeof p.especs === 'object' ? p.especs : (p.especs = {});
    const nuevos = {};
    for (const [k, v] of Object.entries(leido)) {
      if (!vacio(especs[k])) continue;                      // lo que ya hay manda, venga de donde venga
      nuevos[k] = v;
    }
    if (Object.keys(nuevos).length) {
      Object.assign(especs, nuevos);
      enBase++; campos += Object.keys(nuevos).length;
    }
    /* A la página va TODO lo leído, no solo lo que faltaba en la base: la página puede tener el
       hueco aunque la base no, y `escribirEspecsObjeto` vuelve a filtrar por lo que esté vacío
       allí. En familias la ficha del modelo es la FAMILIA, así que se empareja por `_modeloBase`. */
    if (esFamilias) {
      if (p._modeloBase) paraPagina.push({ modeloBase: p._modeloBase, especs: leido });
    } else {
      paraPagina.push({ id: String(p.id), especs: leido });
    }
  }

  let pag = { cambios: 0, campos: 0, sinCampo: 0 };
  if (paraPagina.length) {
    const r = escribirEspecsObjeto(resolve(ROOT, cat.file), cat.varName, paraPagina, { dryRun: !APLICAR });
    if (!r.ok) { console.log(`· ${clave}: la página NO se tocó (${r.motivo})`); }
    else pag = r;
  }

  console.log(`· ${clave}: ${honor.length} ficha(s) de HONOR · base ${enBase} con ${campos} dato(s) nuevo(s)`
    + ` · página ${pag.cambios} tarjeta(s) con ${pag.campos} dato(s)`
    + (pag.sinCampo ? ` · ${pag.sinCampo} con tarjeta de campos planos` : ''));
  /* Tarjetas PLANAS (laptops: `procesador`, `pantalla`, `os`… como campos sueltos y la pantalla
     como número, no como '15.6 "'). Esa conversión ya la hace `sync-especs-plana.mjs`, que es su
     dueño; aquí solo se deja la base lista y se dice el paso que falta, en vez de tener dos
     scripts escribiendo el mismo array con dos criterios. */
  if (pag.sinCampo) console.log(`    → tarjetas de campos planos: node scripts/sync-especs-plana.mjs --categoria=${clave} --aplicar`);
  totBase += campos; totPagina += pag.campos;
}

for (const d of discordantes) console.log(`  ⚠ ${d}`);
for (const d of corregidos) console.log(`  ✎ corregido ${d}`);
if (corregidos.length) {
  console.log('  → en una página de FAMILIAS la variante guarda además `storage` y `etiqueta`:');
  console.log('    revísalos a mano en el array de la página, este script no los toca.');
}

if (APLICAR) {
  writeFileSync(ADMIN, JSON.stringify(db, null, 2), 'utf8');
  console.log(`\n✅ ${totBase} dato(s) escritos en la base y ${totPagina} en las páginas.`);
  console.log('   Siguiente: node scripts/check-site.js');
} else {
  console.log(`\n(ensayo) ${totBase} dato(s) entrarían en la base y ${totPagina} en las páginas. Agrega --aplicar.`);
}
