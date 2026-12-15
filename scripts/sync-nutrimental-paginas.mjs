#!/usr/bin/env node
/**
 * sync-nutrimental-paginas.mjs — lleva la ETIQUETA NUTRIMENTAL verificada de la base
 * (merged-admin.json, bloque `nutri`) a las páginas de suplementos, escrita INLINE entre
 * marcadores como `var CMX_NUTRI = {...}`.
 *
 * Por qué inline y no un fetch: así los valores por porción quedan como TEXTO en el HTML
 * (indexable por buscadores y por ChatGPT — es la base de la Fase 4 de SEO) y la tarjeta los
 * pinta sin esperar a la red. La tarjeta los consume con los hooks `badge`/`extra` de cmx-list.
 *
 * SOLO se publican los VERIFICADOS (`nutri.verificado === true`): es el candado de la casa —
 * «solo lo que tiene etiqueta legible y tu visto bueno se enseña». Los incompletos y los
 * «sin etiqueta» no entran, así que la página no cambia para ellos.
 *
 * NO toca el array de productos, ni precios, ni enlaces: solo reescribe el bloque CMX_NUTRI.
 * Empareja la página con la base por `id` y, si no coincide, por `linkML` (el id de la página
 * no siempre es el de la base), igual que _html-precios.js.
 *
 *   node scripts/sync-nutrimental-paginas.mjs [--categoria=omega3,creatina | --todas] [--aplicar]
 *
 * Sin --aplicar solo informa (dry-run). Corre después de aplicar-nutrimental.mjs.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIAS } from './categorias.js';
import { leerArray } from './_html-precios.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(__dirname, '..');
const BASE = JSON.parse(readFileSync(join(__dirname, 'merged-admin.json'), 'utf8'));

const args = process.argv.slice(2);
const aplicar = args.includes('--aplicar');
const todas = args.includes('--todas');
const catArg = (args.find(a => a.startsWith('--categoria=')) || '').split('=')[1];

const INI = '/*NUTRI:inicio*/', FIN = '/*NUTRI:fin*/';
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Lo que viaja a la página: sin `observaciones` (son notas internas de revisión). */
function publico(nutri) {
  return {
    etiquetaImg: nutri.etiquetaImg || '',
    porcion: nutri.porcion || '',
    unidades: nutri.unidades || '',
    valores: nutri.valores || {},
    vitaminas: nutri.vitaminas || [],
    ingredientes: nutri.ingredientes || [],
  };
}

const cats = Object.entries(CATEGORIAS).filter(([clave, c]) => {
  if (!c.nutrimental) return false;
  if (catArg) return catArg.split(',').map(s => s.trim()).includes(clave);
  return true; // por defecto, todas las nutrimental
});
void todas;

if (!cats.length) { console.log('Nada que hacer: ninguna categoría nutrimental coincide.'); process.exit(0); }

let huboCambio = false, fallo = false;
for (const [clave, c] of cats) {
  const abs = join(RAIZ, c.file);
  const r = leerArray(abs, c.varName);
  if (!r.ok) { console.log('⚠ ' + clave + ': ' + r.motivo); fallo = true; continue; }

  const baseArr = BASE[clave] || [];
  const porId = {}, porLink = {};
  baseArr.forEach(b => { porId[String(b.id)] = b; if (b.linkML) porLink[b.linkML] = b; });

  const NUTRI = {};
  let n = 0, saltados = 0;
  r.datos.forEach(p => {
    const b = porId[String(p.id)] || (p.linkML && porLink[p.linkML]);
    if (!b || !b.nutri) return;
    if (!b.nutri.verificado) { saltados++; return; } // solo lo verificado se publica
    NUTRI[p.id] = publico(b.nutri);
    n++;
  });

  const html = readFileSync(abs, 'utf8');
  if (html.indexOf(INI) < 0 || html.indexOf(FIN) < 0) {
    console.log('⚠ ' + clave + ': faltan los marcadores ' + INI + ' … ' + FIN + ' en ' + c.file);
    fallo = true; continue;
  }
  const bloque = INI + 'var CMX_NUTRI=' + JSON.stringify(NUTRI) + ';' + FIN;
  const re = new RegExp(escapeRe(INI) + '[\\s\\S]*?' + escapeRe(FIN));
  const out = html.replace(re, () => bloque); // función: evita que $ de la data se interprete

  if (out === html) { console.log('= ' + clave + ': sin cambios (' + n + ' verificados, ' + saltados + ' sin verificar)'); continue; }
  huboCambio = true;
  if (aplicar) {
    writeFileSync(abs, out);
    console.log('✓ ' + clave + ': ' + n + ' productos verificados escritos (' + saltados + ' sin verificar fuera)');
  } else {
    console.log('• ' + clave + ': ' + n + ' verificados listos para escribir (dry-run)');
  }
}

if (!aplicar && huboCambio) console.log('\nDry-run. Vuelve a correr con --aplicar para escribir.');
process.exit(fallo ? 1 : 0);
