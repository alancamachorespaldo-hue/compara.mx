/* _guias.js — la regla única de QUÉ es una guía y QUÉ producto de la base anuncia.
 *
 * Hasta el 25-dic-2026 cada script llevaba su propia lista escrita a mano y una guía nueva se
 * quedaba fuera sin que nada lo dijera: la de regalos de tecnología y las dieciséis viejas no
 * recibían precios. Aquí se DESCUBREN: cualquier index.html con window.CMX_GUIA o con un
 * producto anotado (`data-cmx-prod`, `data-cmx-pl`, `cmx:`) es una guía, esté donde esté.
 */
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { principalDe } from './categorias.js';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
/* `precios` son las páginas de historial (una por producto): las escribe su propio generador. */
const FUERA = new Set(['node_modules', 'scripts', 'precios', 'assets', 'supabase', 'fotos', 'historico-export']);
const ES_CG = /window\.CMX_GUIA *=/;
const ANOTADA = /data-cmx-prod="|data-cmx-pl="|data-cmx-tramo="|[{\s]["']?cmx["']?: *["'][a-z0-9_]+:/;
/* Una página editorial que todavía no está anotada: check-site la usa para avisar. */
const EN_CARPETA = /^guias\//;

let memo = null;
export function guias() {
  if (memo) return memo;
  const out = [];
  (function andar(rel) {
    for (const e of readdirSync(join(RAIZ, rel), { withFileTypes: true })) {
      if (e.name.startsWith('.') || (!rel && FUERA.has(e.name))) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) andar(r);
      else if (e.name === 'index.html') {
        const html = readFileSync(join(RAIZ, r), 'utf8');
        const cg = ES_CG.test(html), anotada = ANOTADA.test(html);
        if (cg || anotada || (EN_CARPETA.test(r) && html.includes('https://meli.la/'))) out.push({ rel: r, abs: join(RAIZ, r), cg, anotada });
      }
    }
  })('');
  return (memo = out);
}

export function cargarBase() {
  const db = JSON.parse(readFileSync(join(RAIZ, 'scripts/merged-admin.json'), 'utf8'));
  const porCat = new Map(), global = new Map();
  for (const cat of Object.keys(db)) {
    if (!Array.isArray(db[cat])) continue;
    const m = new Map();
    for (const p of db[cat]) if (p.id != null) { m.set(String(p.id), p); global.set(String(p.id), p); }
    porCat.set(cat, m);
  }
  return { porCat, global };
}

/** ¿Se puede comprar hoy por nuestro enlace de Mercado Libre? */
export const enVenta = p => !!(p && p.linkML && p.precioML > 0 && !p.pausaML && !p._eliminado
  && p.activo !== false && p._publicar !== false);

/** "<categoria>:<id>" → { cat, p }. El id puede llevar cualquier cosa, menos la categoría. */
export function deClave(base, clave) {
  const i = clave.indexOf(':');
  const cat = clave.slice(0, i), id = clave.slice(i + 1);
  return { cat, p: base.porCat.get(cat)?.get(id) || null };
}

/** La página donde están los demás productos de esa categoría. */
export function urlCategoria(cat) {
  const f = principalDe(cat)?.file || null;
  return f && existsSync(join(RAIZ, f)) ? '/' + f.replace(/index\.html$/, '') : '/ofertas/';
}

/* Redondeado a pesos, igual que money() de cmx-guia.js. */
export const fmt = n => '$' + Math.round(Number(n)).toLocaleString('es-MX');

/* Las preguntas frecuentes van dos veces: en la página y en el JSON-LD que leen los buscadores,
 * donde no se puede poner una marca. Se lleva ahí la misma cifra que acaba de cambiar en el
 * texto, y solo si esa cifra era de UN producto: con dos que costaban igual no se adivina. */
export function preciosLd(html, cambios) {
  const mapa = new Map();
  for (const [viejo, nuevo] of cambios) mapa.set(viejo, mapa.has(viejo) && mapa.get(viejo) !== nuevo ? null : nuevo);
  return html.replace(/(<script[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script>)/g, (_, a, ld, z) =>
    a + ld.replace(/\$\d{1,3}(?:,\d{3})+(?!\d|,\d)/g, v => mapa.get(v) || v) + z);
}
