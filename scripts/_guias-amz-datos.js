/**
 * _guias-amz-datos.js — la lectura única de los productos de Amazon que anuncian las guías.
 *
 * Una guía de Amazon declara sus productos en window.CMX_GUIA_AMZ. De aquí los leen
 * sync-guias-amz.js (qué bloque se ve), generar-centro.js (el apartado «Enlaces de Amazon» del
 * Centro) y aplicar-amazon-guias.mjs (lo que Alan marcó ahí). Las guías se descubren solas: una
 * guía nueva entra sin apuntarla en ninguna lista.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIRS_GUIAS = ['guias', 'guias-compra'];

export function listarHtml(dir, acc = []) {
  const abs = path.join(RAIZ, dir);
  if (!fs.existsSync(abs)) return acc;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, ent.name);
    if (ent.isDirectory()) listarHtml(rel, acc);
    else if (ent.name.endsWith('.html')) acc.push(rel);
  }
  return acc;
}

/** Extrae el objeto literal de window.CMX_GUIA_AMZ con conteo de llaves (respeta comillas). */
export function extraerObjeto(html) {
  const iMarca = html.indexOf('window.CMX_GUIA_AMZ');
  if (iMarca < 0) return null;
  const iLlave = html.indexOf('{', iMarca);
  if (iLlave < 0) return null;
  let prof = 0, comilla = null, esc = false;
  for (let i = iLlave; i < html.length; i++) {
    const c = html[i];
    if (comilla) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === comilla) comilla = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { comilla = c; continue; }
    if (c === '{') prof++;
    else if (c === '}') { prof--; if (prof === 0) return html.slice(iLlave, i + 1); }
  }
  return null;
}

export const asinDe = (u) => (String(u || '').match(/amazon\.com\.mx\/(?:[^"'\s]*\/)?dp\/([A-Z0-9]{10})/) || [])[1] || null;

/**
 * [{ archivo, url, titulo, productos:[{ id, nombre, asin, disponible }] }]
 * Un /dp/ que esté en la página y no en su arreglo también sale (id null): se puede consultar,
 * pero no se puede quitar solo.
 */
export function leerGuiasAmz() {
  const guias = [];
  for (const archivo of DIRS_GUIAS.flatMap((d) => listarHtml(d))) {
    const html = fs.readFileSync(path.join(RAIZ, archivo), 'utf8');
    const enPagina = new Set([...html.matchAll(/amazon\.com\.mx\/(?:[^"'\s]*\/)?dp\/([A-Z0-9]{10})/g)].map((m) => m[1]));
    if (!enPagina.size) continue;
    const lit = extraerObjeto(html);
    let obj = null;
    if (lit) {
      try { obj = Function('"use strict";return (' + lit + ')')(); }
      catch (e) { console.error(`  ✗ ${archivo}: no pude leer CMX_GUIA_AMZ (${e.message})`); }
    }
    const productos = [];
    for (const p of (obj && obj.productos) || []) {
      const asin = asinDe(p.link);
      if (!asin) continue;
      productos.push({ id: String(p.id), nombre: p.nombre, asin, disponible: p.disponible !== false });
      enPagina.delete(asin);
    }
    for (const asin of enPagina) productos.push({ id: null, nombre: `Producto ${asin}`, asin, disponible: true });
    const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
    guias.push({
      archivo: archivo.replace(/\\/g, '/'),
      url: '/' + archivo.replace(/\\/g, '/').replace(/index\.html$/, ''),
      titulo: h1.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() || archivo,
      productos,
    });
  }
  return guias;
}
