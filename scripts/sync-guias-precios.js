#!/usr/bin/env node
/* sync-guias-precios.js — lleva el precio de Mercado Libre de merged-admin.json a las guías.
 *
 * Las tablas y fichas de las guías tienen el precio escrito a mano y ml-update.js no las toca
 * (solo parchea los arrays de las páginas de categoría), así que se desfasan sin que nadie lo note.
 *
 * Cómo sabe qué precio va dónde, sin adivinar:
 *   · cada familia del array de la guía declara `dbId: '<id de merged-admin.json>'`
 *   · cada precio del HTML lleva `data-cmx-precio="<modeloBase>"`
 * Nada se empareja por nombre ni por número de id.
 *
 * Tope de seguridad: SOLO para un precio que la base no haya leído del enlace. Los precios salen
 * desde nov-2026 de abrir la publicación a la que lleva nuestro enlace (`_precioLinkFecha`), y
 * ese es ya el que enseña la categoría: frenarlo aquí dejaba dos cifras del mismo producto en el
 * sitio (25-dic-2026: la PS5 a $20,999 en su listado y a $15,563 en tres guías). Un precio
 * confirmado se escribe siempre, y si el salto pasa de MAX_SALTO además se reporta, porque
 * alguna frase de la guía puede haber dejado de ser cierta.
 *
 * También lleva el ENLACE: si al producto se le pegó otro en la base, la guía lo cambia. Y un
 * producto que ya no se vende no deja escrita su última cifra: dice «Ya no se vende».
 *
 * Uso:  node scripts/sync-guias-precios.js [--aplicar]      (sin --aplicar solo informa)
 */

import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { guias, cargarBase, enVenta, fmt, preciosLd } from './_guias.js';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..');
const MAX_SALTO = 0.25; // 25%

/* Las guías se descubren solas (_guias.js). Hasta el 25-dic-2026 esto era una lista escrita a
   mano, y la guía que no estuviera en ella se quedaba con los precios del día que se publicó. */
const GUIAS = guias().filter(g => g.cg && /dbId: *'/.test(readFileSync(g.abs, 'utf8'))).map(g => g.rel);

const APLICAR = process.argv.includes('--aplicar');
// --aceptar=<modeloBase>[:<guía>],… — salta el tope SOLO para esos precios, después de revisarlos a
// mano (abrir el enlace, mirar el histórico). Sin `:guía` vale en todas las guías que lo citen.
// Es la salida del tope para una subida real (la PS5 Pro pasó de $21,959 a $42,999 en una semana);
// nunca entra en un workflow, porque entonces el tope ya no protegería de nada.
const ACEPTAR = (process.argv.find(a => a.startsWith('--aceptar=')) || '').slice(10).split(',').filter(Boolean)
  .map(x => { const [mb, g] = x.split(':'); return { mb, g }; });
const aceptado = (mb, rel) => ACEPTAR.some(a => a.mb === mb && (!a.g || rel.includes(a.g)));

/* Los ids numéricos se repiten entre categorías (el 1 de laptops y el 1 de creatina), así que
   la búsqueda es por categoría: cada guía declara  category: '<clave de merged-admin.json>'  en
   su CMX_GUIA. Solo si esa clave no existe en la base se cae al mapa global, que es como se
   comportaba antes (las guías de celulares declaran 'celulares' y la base tiene
   'celulares_android', pero sus dbId son cadenas únicas y no colisionan). */
function procesar(rel, base, reporte) {
  const abs = join(RAIZ, rel);
  let s = readFileSync(abs, 'utf8');
  const original = s;

  // modeloBase → { dbId, precioGuia }
  const familias = new Map();
  /* El precio del array puede traer centavos (`precio: 4559.24`): se captura completo y se
     guarda tal cual, porque la sustitución tiene que coincidir con el texto entero. Si solo
     se leyera la parte entera, al escribir el nuevo precio quedaría "4559.24.24". */
  const re = /modeloBase: *'([^']+)',[\s\S]{0,400}?dbId: *'([^']+)',[\s\S]{0,2000}?precio: *([\d.]+)/g;
  let m;
  while ((m = re.exec(s))) familias.set(m[1], { dbId: m[2], precioGuia: +m[3], precioRaw: m[3] });
  /* Una ficha puede declarar ademas  dbCat: '<clave de merged-admin.json>'  cuando no es de
     la categoria de la guia: en las guias de GTA 6 las consolas son de videojuegos_consolas
     y el juego de videojuegos_juegos. Hace falta porque ese juego tiene el id 1, y un id
     numerico se repite en media base: sin la categoria, la busqueda global lo confundia con
     el 1 de otra categoria y le ponia a GTA 6 un precio de $8,099.
     Con dbCat declarado NO hay caida al mapa global: si no esta ahi, se reporta. */
  const reCat = /modeloBase: *'([^']+)',[\s\S]{0,400}?dbCat: *'([^']+)'/g;
  while ((m = reCat.exec(s))) if (familias.has(m[1])) familias.get(m[1]).dbCat = m[2];

  if (!familias.size) {
    reporte.push({ guia: rel, estado: 'sin familias con dbId' });
    return 0;
  }

  const cat = (s.match(/category: *'([^']+)'/) || [])[1] || null;
  const mapaCat = (cat && base.porCat.get(cat)) || null;
  if (cat && !mapaCat) console.log('  · ' + cat + ' no es una categoría de merged-admin.json: se busca por id global');

  let cambios = 0;
  for (const [mb, info] of familias) {
    const propio = info.dbCat ? base.porCat.get(info.dbCat) : null;
    const p = info.dbCat ? (propio && propio.get(String(info.dbId))) || null
      : (mapaCat && mapaCat.get(String(info.dbId))) || base.global.get(String(info.dbId));
    if (!p) reporte.push({ guia: rel, modeloBase: mb, motivo: 'dbId no existe en la base: el producto se borró', dbId: info.dbId });
    // Los textos marcados con el precio de esta ficha, tenga hoy una cifra o el aviso de agotado.
    const reTexto = new RegExp('(<[^<>]*data-cmx-precio="' + mb + '"[^>]*>)(?:\\$[\\d,.]+|Ya no se vende|un precio que cambia a diario)', 'g');
    if (!enVenta(p)) {
      const sin = s.replace(reTexto, (_, abre) => abre + (/cg-p-inline/.test(abre) ? 'un precio que cambia a diario' : 'Ya no se vende'));
      if (sin !== s) { s = sin; cambios++; console.log('  ⏹ ' + mb + ': ya no se vende'); }
      continue;
    }
    // Enlace: manda el de la base, en el array y en cualquier botón escrito en la página.
    const desde = s.search(new RegExp("modeloBase: *'" + mb + "'"));
    const viejo = (s.slice(desde, desde + 2600).match(/linkML: *'(https:[^']+)'/) || [])[1];
    if (viejo && viejo !== p.linkML) {
      s = s.split(viejo).join(p.linkML);
      cambios++;
      console.log('  ↻ ' + mb + ': enlace nuevo ' + viejo + ' → ' + p.linkML);
    }
    const nuevo = p.precioML;
    if (!nuevo || nuevo <= 0) { reporte.push({ guia: rel, modeloBase: mb, motivo: 'la base no tiene precioML' }); continue; }
    if (nuevo === info.precioGuia) {
      const puesto = s.replace(reTexto, (_, abre) => abre + fmt(nuevo));
      if (puesto !== s) { s = puesto; cambios++; console.log('  ✓ ' + mb + ': texto puesto en ' + fmt(nuevo)); }
      continue;
    }

    const salto = Math.abs(nuevo - info.precioGuia) / info.precioGuia;
    if (salto > MAX_SALTO && p._precioLinkFecha) {
      reporte.push({
        guia: rel, modeloBase: mb, motivo: 'salto grande ya escrito (precio leído del enlace): revisa si algún texto dejó de ser cierto',
        precioGuia: info.precioGuia, precioBase: nuevo, variacion: Math.round(salto * 100) + '%',
      });
    } else if (salto > MAX_SALTO && aceptado(mb, rel)) {
      console.log('  ✔ ' + mb + ': ' + fmt(info.precioGuia) + ' → ' + fmt(nuevo) + ' (' + Math.round(salto * 100) + '%) · aceptado a mano');
    } else if (salto > MAX_SALTO) {
      reporte.push({
        guia: rel, modeloBase: mb, motivo: 'salto mayor a ' + Math.round(MAX_SALTO * 100) + '%, no se escribe',
        precioGuia: info.precioGuia, precioBase: nuevo, variacion: Math.round(salto * 100) + '%',
      });
      console.log('  ⚠ ' + mb + ': ' + fmt(info.precioGuia) + ' → ' + fmt(nuevo) + ' (' + Math.round(salto * 100) + '%) · se deja como está');
      continue;
    }

    // Precio dentro del array de la guía
    const reArr = new RegExp("(modeloBase: *'" + mb + "',[\\s\\S]{0,2200}?precio: *)"
      + info.precioRaw.replace(/\./g, '\\.') + "(?![\\d.])");
    if (!reArr.test(s)) { reporte.push({ guia: rel, modeloBase: mb, motivo: 'no se encontró el precio en el array' }); continue; }
    s = s.replace(reArr, (_, pre) => pre + nuevo);

    // Precios estáticos marcados con data-cmx-precio
    const n = (s.match(reTexto) || []).length;
    s = preciosLd(s.replace(reTexto, (_, abre) => abre + fmt(nuevo)), [[fmt(info.precioGuia), fmt(nuevo)]]);

    console.log('  ✓ ' + mb + ': ' + fmt(info.precioGuia) + ' → ' + fmt(nuevo) + '  (' + n + ' en el HTML + 1 en el array)');
    cambios++;
  }

  if (cambios && APLICAR && s !== original) writeFileSync(abs, s, 'utf8');
  return cambios;
}

function main() {
  const base = cargarBase();
  const reporte = [];
  let total = 0;
  for (const g of GUIAS) {
    console.log(g);
    total += procesar(g, base, reporte);
  }
  writeFileSync(join(AQUI, 'guias-precios-report.json'),
    JSON.stringify({ fecha: new Date().toISOString(), maxSalto: MAX_SALTO, revisar: reporte }, null, 2) + '\n', 'utf8');

  console.log('\n' + total + ' producto(s) con precio nuevo' + (APLICAR ? ' · escrito' : ' · simulación, usa --aplicar'));
  if (reporte.length) console.log(reporte.length + ' caso(s) para revisar a mano en scripts/guias-precios-report.json');
}

main();
