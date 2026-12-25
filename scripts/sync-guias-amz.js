#!/usr/bin/env node
/**
 * sync-guias-amz.js — disponibilidad de las guías de compra de Amazon (Nivel 1, dic-2026).
 *
 * Las guías con la plantilla `cg` de Amazon (las que definen window.CMX_GUIA_AMZ) enlazan a
 * productos CONCRETOS de Amazon (/dp/<ASIN>). Un ASIN se cae cuando el vendedor agota el
 * stock o pausa la publicación, y entonces el enlace deja de llevar al producto. No hay API
 * gratis que lo detecte (la PA-API pide ventas previas y raspar Amazon va contra sus TOS), así
 * que la disponibilidad se marca A MANO: cada producto del arreglo lleva `disponible:true|false`
 * (si falta, se asume disponible → las guías viejas no cambian).
 *
 * Este generador lleva esa bandera al HTML ESTÁTICO, que es lo que ve Google y quien da clic:
 *   · Cada bloque "de compra" de un producto (su tarjeta en la rejilla y su botón de compra en
 *     el análisis) va envuelto en el HTML con <!-- cg-prod:<id>:start --> … <!-- cg-prod:<id>:end -->.
 *   · Si el producto está `disponible:false`, el generador MUEVE ese bloque a un comentario HTML
 *     (`<!-- cg-off … -->`): no se sirve ni se indexa, no queda ni un enlace /dp/ muerto en la
 *     página, y la prosa editorial de alrededor se queda intacta (patrón GTA 6: se va el producto,
 *     se queda el análisis). Marcar `disponible:true` lo RESTAURA letra por letra: no se pierde
 *     nada, porque el bloque sigue en el archivo, solo cambia de vivo a comentado y de vuelta.
 *   · El comparador y la casilla "Comparar" de la tabla los limpia cmx-guia-amz.js en el navegador
 *     (filtra el arreglo por `disponible`), así que esos no se tocan aquí.
 *
 * Candado: un bloque cuyo HTML contenga "--" no se puede meter en un comentario sin romperlo, así
 * que ese se salta y se reporta (nunca se escribe un comentario inválido).
 *
 *   node scripts/sync-guias-amz.js [--check]
 *     (sin flags)  aplica los cambios y reescribe las guías que lo necesiten.
 *     --check      solo reporta; sale con código 1 si alguna guía está desincronizada.
 *
 * Corre en precios-por-link.yml. check-site.js no necesita saber de esto: lo comentado es un
 * comentario HTML normal, invisible para el validador y para el navegador.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const DIRS = ['guias', 'guias-compra'];

/* ── Descubre las guías con CMX_GUIA_AMZ ── */
function listarHtml(dir, acc) {
  const abs = path.join(RAIZ, dir);
  if (!fs.existsSync(abs)) return acc;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, ent.name);
    if (ent.isDirectory()) listarHtml(rel, acc);
    else if (ent.name.endsWith('.html')) acc.push(rel);
  }
  return acc;
}

/* Extrae el objeto literal de window.CMX_GUIA_AMZ con conteo de llaves (respeta comillas). */
function extraerObjeto(html) {
  const marca = 'window.CMX_GUIA_AMZ';
  const iMarca = html.indexOf(marca);
  if (iMarca < 0) return null;
  const iLlave = html.indexOf('{', iMarca);
  if (iLlave < 0) return null;
  let prof = 0, comilla = null, esc = false;
  for (let i = iLlave; i < html.length; i++) {
    const c = html[i];
    if (comilla) {
      if (esc) { esc = false; }
      else if (c === '\\') { esc = true; }
      else if (c === comilla) { comilla = null; }
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { comilla = c; continue; }
    if (c === '{') prof++;
    else if (c === '}') { prof--; if (prof === 0) return html.slice(iLlave, i + 1); }
  }
  return null;
}

function idsNoDisponibles(html, archivo) {
  const lit = extraerObjeto(html);
  if (!lit) return null;
  let obj;
  try { obj = Function('"use strict";return (' + lit + ')')(); }
  catch (e) { console.error(`  ✗ ${archivo}: no pude leer CMX_GUIA_AMZ (${e.message})`); return null; }
  if (!obj || !Array.isArray(obj.productos)) return null;
  const fuera = new Set();
  for (const p of obj.productos) if (p && p.id != null && p.disponible === false) fuera.add(String(p.id));
  return fuera;
}

const RE_OFF = /^<!-- cg-off\b[^\n]*\n([\s\S]*?)\ncg-off -->$/;

/* Devuelve {salida, cambios, saltados} tras sincronizar un archivo en memoria.
 * Reescribe cada región cg-prod a su forma CANÓNICA (viva o comentada), así que correrlo
 * dos veces no cambia nada (idempotente) y los toggles no acumulan espacios. */
function sincronizar(html, fuera) {
  const re = /([ \t]*)<!-- cg-prod:([A-Za-z0-9_-]+):start -->([\s\S]*?)[ \t]*<!-- cg-prod:\2:end -->/g;
  let cambios = 0; const saltados = [];
  const salida = html.replace(re, (todo, ind, id, dentro) => {
    const bruto = dentro.trim();                                   // contenido actual (vivo o comentado)
    const comentado = /^<!-- cg-off\b/.test(bruto);
    const m = comentado ? bruto.match(RE_OFF) : null;
    const contenido = (comentado ? (m ? m[1] : '') : bruto).trim(); // el bloque HTML real, sin envoltura
    const debeIrse = fuera.has(id);
    if (debeIrse && /--/.test(contenido)) { saltados.push(id); return todo; } // no se puede comentar sin romper
    const start = `${ind}<!-- cg-prod:${id}:start -->`;
    const end = `${ind}<!-- cg-prod:${id}:end -->`;
    const deseado = debeIrse
      ? `${start}\n${ind}<!-- cg-off (no disponible en Amazon)\n${contenido}\ncg-off -->\n${end}`
      : `${start}\n${ind}${contenido}\n${end}`;
    if (deseado !== todo) cambios++;
    return deseado;
  });
  /* Otro color del mismo modelo: un botón dentro del bloque de su producto, en una sola línea con
   * data-cg-variante="<id>". No lleva cg-prod porque dos bloques anidados no se pueden comentar;
   * al caer, el <a> pasa a <template> con el enlace en data-href: no se ve ni se sigue. */
  const final = salida.replace(/<(a|template) data-cg-variante="([\w-]+)"([^\n]*)<\/\1>/g, (todo, _tag, id, resto) => {
    const deseado = fuera.has(id)
      ? `<template data-cg-variante="${id}"${resto.replace(/ href="/, ' data-href="')}</template>`
      : `<a data-cg-variante="${id}"${resto.replace(/ data-href="/, ' href="')}</a>`;
    if (deseado !== todo) cambios++;
    return deseado;
  });
  return { salida: final, cambios, saltados };
}

/* ── Corre ── */
const htmls = DIRS.flatMap((d) => listarHtml(d, []));
let tocados = 0, desincronizadas = 0, totalFuera = 0;

for (const archivo of htmls) {
  const abs = path.join(RAIZ, archivo);
  const crudo = fs.readFileSync(abs, 'utf8');
  if (crudo.indexOf('window.CMX_GUIA_AMZ') < 0) continue;
  const crlf = /\r\n/.test(crudo);
  const html = crlf ? crudo.replace(/\r\n/g, '\n') : crudo; // trabajamos en LF; respetamos el fin de línea del archivo al escribir
  const fuera = idsNoDisponibles(html, archivo);
  if (fuera == null) continue;
  totalFuera += fuera.size;
  const { salida, cambios, saltados } = sincronizar(html, fuera);
  if (saltados.length) console.error(`  ⚠ ${archivo}: ${saltados.join(', ')} no se pudo comentar (su HTML contiene "--"); corrígelo a mano.`);
  if (cambios === 0) continue;
  if (CHECK) {
    desincronizadas++;
    console.error(`  ✗ ${archivo}: ${cambios} bloque(s) sin sincronizar con disponible.`);
  } else {
    fs.writeFileSync(abs, crlf ? salida.replace(/\n/g, '\r\n') : salida);
    tocados++;
    console.log(`  ✓ ${archivo}: ${cambios} bloque(s) sincronizado(s) (${fuera.size} producto(s) no disponible(s)).`);
  }
}

if (CHECK) {
  if (desincronizadas) { console.error(`✗ ${desincronizadas} guía(s) de Amazon desincronizada(s). Corre: node scripts/sync-guias-amz.js`); process.exit(1); }
  console.log('✓ Guías de Amazon sincronizadas con su bandera de disponibilidad.');
} else {
  console.log(`Guías de Amazon: ${tocados} reescrita(s) · ${totalFuera} producto(s) marcado(s) no disponible(s) en total.`);
}
