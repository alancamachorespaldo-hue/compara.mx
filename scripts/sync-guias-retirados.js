#!/usr/bin/env node
/**
 * sync-guias-retirados.js — marca en las guías los productos que ya no se venden.
 *
 * POR QUÉ EXISTE (22-dic-2026). La corrida de precios borra un producto cuando su enlace
 * acaba en la tarjeta por defecto del perfil o cuando el catálogo ya no existe: sale de
 * `merged-admin.json` y del array de su página. Si alguna guía lo anunciaba, su ficha se
 * quedaba apuntando a un `modeloBase` que ya no es un id del listado, y `check-site.js`
 * fallaba con «el botón "Comparar" no abriría nada». Como el check corre al final de
 * `precios-por-link.yml`, el workflow terminaba en rojo y NO commiteaba: se perdían los
 * precios del día enteros por un producto muerto. Pasó con la Wellthy vegana de
 * /guias/suplementos/proteina-menos-700/.
 *
 * QUÉ HACE. Compara cada ficha de cada guía contra el listado contra el que esa guía dice
 * comparar (`compare.url`) y le pone o le quita `retirado: true`. Nada más.
 *
 * QUÉ NO HACE, Y ES A PROPÓSITO: no borra la ficha ni una línea de la guía. El análisis
 * escrito de un producto sigue valiendo aunque ese producto se haya acabado —es el
 * precedente de las guías de GTA 6: se quitó el producto, se quedó el análisis— y decidir
 * con qué se sustituye es trabajo editorial, no de una corrida de las 6 de la mañana.
 * Una ficha retirada la sigue enseñando su sección, con el aviso de que ya no se vende;
 * lo que pierde es el botón de comparar, el de compra, el aviso de precio, su sitio en
 * «Precios de hoy» y su precio anunciado (`cmx-guia.js`).
 *
 * Se deshace solo: si el producto vuelve al listado, la marca se quita en la siguiente corrida.
 *
 * Uso: node scripts/sync-guias-retirados.js [--aplicar] [--guia=<trozo de la ruta>]
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, resolve, dirname, relative } from 'path';
import { fileURLToPath } from 'url';
import { entradas } from './categorias.js';
import { guias as todas, cargarBase, enVenta } from './_guias.js';
import { leerArray, locateArray, topBlocks } from './_html-precios.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APLICAR = process.argv.includes('--aplicar');
const SOLO = (process.argv.find(a => a.startsWith('--guia=')) || '').split('=')[1] || '';

const MOD_RX = /(?:^|[{,\s])["']?modeloBase["']?\s*:\s*["'`]?([^,"'`\s}]+)/;

const base = cargarBase();
/** La ficha de la base que declara la guía (dbCat, o la categoría de la guía). */
function enBase(f, cat) {
  if (f.dbId == null) return undefined;
  if (f.dbCat) return base.porCat.get(f.dbCat)?.get(String(f.dbId)) || null;
  return base.porCat.get(cat)?.get(String(f.dbId)) || base.global.get(String(f.dbId)) || null;
}

/** Pone o quita `retirado: true` en el bloque de una ficha, conservando el formato. */
function marcar(bloque, retirar) {
  const tiene = /(^|[{,\s])["']?retirado["']?\s*:/.test(bloque);
  if (retirar && tiene) return bloque;
  if (!retirar && !tiene) return bloque;
  if (!retirar) return bloque.replace(/\n?[^\S\n]*["']?retirado["']?\s*:\s*(?:true|false)\s*,?/, '');
  // Se escribe justo después de `modeloBase`, que es la llave de la ficha y siempre está.
  const m = bloque.match(/([^\S\n]*)["']?modeloBase["']?\s*:[^\n]*\n/);
  if (!m) return null;
  const sangria = m[1];
  const fin = m[0].endsWith('\r\n') ? '\r\n' : '\n';  // la guía puede estar en CRLF
  return bloque.replace(m[0], m[0] + sangria + 'retirado: true,' + fin);
}

// Lo mismo que hace el bucle /*PAUSAS*/ de cada página: una pausa de ML o de Amazon apaga esa
// tienda, y lo que se queda sin ninguna (ni oferta de HONOR vendible) no se pinta.
function leerPausas(html) {
  const m = html.match(/<script type="application\/json" id="pausas">([\s\S]*?)<\/script>/);
  if (!m) return {};
  try { return JSON.parse(m[1] || '{}'); } catch { return {}; }
}
const honorVivo = o => Array.isArray(o.ofertas) && o.ofertas.some(x => x && x.tienda === 'honor' && x.link
  && typeof x.precio === 'number' && !['pausada', 'agotado', 'omitida', 'no_existe'].includes(x.estado));
function conTienda(o, pausas) {
  const z = pausas[o.id] || {};
  return !!((o.linkML && !z.ml) || (o.linkAmz && !z.amz) || honorVivo(o));
}

let totalGuias = 0, totalMarcados = 0, totalDevueltos = 0, problemas = 0;

for (const { abs } of todas().filter(g => g.cg)) {
  const file = relative(ROOT, abs).replace(/\\/g, '/');
  if (SOLO && !file.includes(SOLO)) continue;
  const html = readFileSync(abs, 'utf8');

  const nomFam = (html.match(/familias: *([A-Za-z0-9_$]+)/) || [])[1];
  if (!nomFam) continue;
  const url = (html.match(/compare: *{[^}]*url: *'([^']+)'/) || [])[1];
  if (!url) continue;
  const pagina = url.replace(/^\//, '').replace(/\/$/, '') + '/index.html';
  const reg = entradas().find(([, c]) => c.file === pagina);
  if (!reg) continue;

  const catGuia = (html.match(/category: *'([^']+)'/) || [])[1];
  const fam = leerArray(abs, nomFam);
  const arr = leerArray(join(ROOT, pagina), reg[1].varName);
  if (!fam.ok || !arr.ok) {
    console.log(`  ⚠ ${file}: no se pudo leer ${fam.ok ? pagina : nomFam} (${(fam.ok ? arr : fam).motivo}) — se deja como está`);
    problemas++;
    continue;
  }
  totalGuias++;
  // «Vivo» es lo que el visitante VE, no lo que está escrito en el array: el bloque de pausas
  // de la página (sync-pausas.js) quita al cargar lo que se queda sin tienda, y en una página de
  // familias una familia sin ninguna variante comprable desaparece entera. Contar solo el array
  // dejó el 23-dic-2026 las guías de iPhone anunciando el 16 Pro y el 16e, que el listado ya
  // escondía porque sus enlaces caían en la tarjeta por defecto del perfil.
  const pausas = leerPausas(readFileSync(join(ROOT, pagina), 'utf8'));
  const vivos = new Set(arr.datos.filter(p => Array.isArray(p.variantes)
    ? p.variantes.some(v => conTienda(v, pausas))
    : conTienda(p, pausas)).flatMap(p => [p.id, p.modeloBase]).filter(v => v != null).map(String));

  // Qué debería decir cada ficha. Una `noComparar` (los juegos de las guías de GTA 6) no
  // vive en ese listado por definición, así que de ella no se puede decir nada aquí.
  const quiere = new Map();
  for (const f of fam.datos) {
    if (f.modeloBase == null) continue;
    // Dos preguntas: ¿sigue en el listado? y ¿se puede comprar por NUESTRO enlace? La segunda
    // cubre lo que la primera no ve: los `noComparar` (viven en otro listado) y el modelo que
    // sigue publicado en otra capacidad mientras la que anuncia la guía ya murió.
    const b = enBase(f, catGuia);
    if (f.noComparar && b === undefined) continue;
    quiere.set(String(f.modeloBase), (b !== undefined && !enVenta(b)) || (!f.noComparar && !vivos.has(String(f.modeloBase))));
  }

  const loc = locateArray(html, nomFam);
  const texto = html.slice(loc.start, loc.end);
  const bloques = topBlocks(texto);
  let nuevo = texto, marcados = [], devueltos = [];
  for (let i = bloques.length - 1; i >= 0; i--) {  // de atrás hacia delante: los índices no se mueven
    const b = bloques[i];
    const cuerpo = nuevo.slice(b.s, b.e);
    const mb = cuerpo.match(MOD_RX)?.[1];
    if (mb == null || !quiere.has(String(mb))) continue;
    const retirar = quiere.get(String(mb));
    const ficha = fam.datos.find(f => String(f.modeloBase) === String(mb));
    if (!!ficha.retirado === retirar) continue;
    const reescrito = marcar(cuerpo, retirar);
    if (reescrito == null) { console.log(`  ⚠ ${file}: la ficha ${mb} no tiene una línea \`modeloBase\` que se pueda anotar`); problemas++; continue; }
    nuevo = nuevo.slice(0, b.s) + reescrito + nuevo.slice(b.e);
    (retirar ? marcados : devueltos).push(mb);
  }
  if (!marcados.length && !devueltos.length) continue;

  // Candado: el array tiene que seguir leyéndose y diciendo exactamente lo que se quería.
  // Una guía con el JS roto no enseña ningún producto, que es mucho peor que una ficha de más.
  let comprobado;
  try { comprobado = new Function('return ' + nuevo)(); } catch (e) {
    console.log(`  ✗ ${file}: el array quedaría roto (${e.message}) — no se escribe nada`);
    problemas++; continue;
  }
  const mal = comprobado.length !== fam.datos.length
    || comprobado.some((f, i) => String(f.modeloBase) !== String(fam.datos[i].modeloBase)
      || (quiere.has(String(f.modeloBase)) && !!f.retirado !== quiere.get(String(f.modeloBase))));
  if (mal) { console.log(`  ✗ ${file}: el array no quedó como se pedía — no se escribe nada`); problemas++; continue; }

  console.log(`  ${file}`);
  if (marcados.length) console.log(`     ⏹ retirado(s): ${marcados.join(', ')} (ya no se venden)`);
  if (devueltos.length) console.log(`     ▶ de vuelta: ${devueltos.join(', ')}`);
  totalMarcados += marcados.length;
  totalDevueltos += devueltos.length;
  if (APLICAR) writeFileSync(abs, html.slice(0, loc.start) + nuevo + html.slice(loc.end));
}

console.log(`\n${APLICAR ? '✓' : '(ensayo)'} ${totalGuias} guía(s) revisada(s) · ${totalMarcados} ficha(s) retirada(s) · ${totalDevueltos} de vuelta${problemas ? ` · ⚠ ${problemas} sin tocar` : ''}`);
if (!APLICAR && (totalMarcados || totalDevueltos)) console.log('  Corre con --aplicar para escribirlo.');
