#!/usr/bin/env node
/**
 * honor-ficha.mjs — baja la FICHA OFICIAL de honor.com de cada producto de HONOR que tenemos
 * (publicado o en la bandeja) y guarda sus características crudas en `scripts/honor-fichas.json`.
 *
 * POR QUÉ. El feed de Awin no trae características (ver `_honor-ficha.js`), así que hasta hoy se
 * leían del NOMBRE. Eso funciona en laptops y tablets y no funciona en nada más: «HONOR Watch 2i
 * Black» y «HONOR Earbuds 4» no dicen una sola característica, y por eso las 13 fichas de relojes
 * y audífonos salían en el sitio con «Especificaciones no disponibles». La ficha oficial sí las
 * dice, y el feed nos da su URL en `merchant_deep_link` (en la base, `_fichaHonor`).
 *
 * LO QUE HACE ESTE PASO: resolver la URL, bajarla y guardarla. NO toca `merged-admin.json` ni
 * ninguna página: eso es `honor-especs.mjs`, que lee este archivo. Se parte en dos porque bajar
 * ~120 páginas de un sitio ajeno es lento y conviene no repetirlo cada vez que se afina el mapeo.
 *
 * CÓMO SE RESUELVE LA URL. `_fichaHonor` apunta a la página de compra y casi siempre lleva el
 * slug del producto (`/mx/tablets/honor-pad-9/buy/`): de ahí sale la base. Pero una de cada cinco
 * apunta a `/mx/shop/buy/?skucode=…`, que es la tienda genérica y no dice qué producto es; para
 * esas se busca el slug en el SITEMAP de honor.com (`/mx/sitemap.xml`, 848 URLs) comparando el
 * nombre del feed con el del slug, y si la comparación no es inequívoca NO se adivina: queda
 * `sin_ficha` en el reporte y se resuelve a mano con `--mapear=<id>:<url>`.
 *
 * Es amable con honor.com a propósito: de uno en uno, con pausa, y saltándose lo que ya bajó hoy.
 *
 * Uso:
 *   node scripts/honor-ficha.mjs                       # baja lo que falte y lo cachea
 *   node scripts/honor-ficha.mjs --categoria=tecnologia_smartwatches
 *   node scripts/honor-ficha.mjs --forzar              # vuelve a bajar lo ya cacheado
 *   node scripts/honor-ficha.mjs --mapear=honor-6977887510103:https://www.honor.com/mx/…/
 *
 * Después: node scripts/honor-especs.mjs --aplicar
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { entradas } from './categorias.js';
import { leerSpecHtml, leerSpecJson } from './_honor-ficha.js';

const ROOT = resolve(import.meta.dirname, '..');
const ADMIN = resolve(ROOT, 'scripts/merged-admin.json');
const BANDEJA = resolve(ROOT, 'scripts/bandeja-honor.json');
const CACHE = resolve(ROOT, 'scripts/honor-fichas.json');
const SITEMAP = 'https://www.honor.com/mx/sitemap.xml';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/); return m ? [m[1], m[2] ?? true] : [a, true];
}));
const FORZAR = !!args.forzar;
const PAUSA = Number(args.pausa ?? 900);
const CATS = String(args.categoria ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const MAPEOS = []. concat(args.mapear ?? []).filter((v) => typeof v === 'string').map((v) => {
  const i = v.indexOf(':'); return { id: v.slice(0, i), url: v.slice(i + 1) };
});

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const hoy = new Date().toISOString().slice(0, 10);

async function bajar(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'es-MX,es;q=0.9' } });
  const texto = Buffer.from(await r.arrayBuffer()).toString('utf8');
  return { estado: r.status, texto };
}

/* ── el catálogo de honor.com, para los `/mx/shop/buy/` que no dicen qué producto son ───────── */
async function leerSitemap() {
  const { estado, texto } = await bajar(SITEMAP);
  if (estado !== 200) throw new Error(`el sitemap de honor.com respondió ${estado}`);
  const bases = new Set();
  for (const m of texto.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const u = m[1];
    const p = u.match(/^https:\/\/www\.honor\.com\/mx\/([a-z0-9-]+)\/([a-z0-9-]+)\/(?:spec|buy|reviews)?\/?$/);
    if (!p) continue;
    if (['support', 'shop', 'news', 'blog', 'album', 'notices', 'events'].includes(p[1])) continue;
    bases.add(`https://www.honor.com/mx/${p[1]}/${p[2]}/`);
  }
  return [...bases];
}

/**
 * El slug del sitemap que corresponde a este nombre.
 *
 * NO se comparan palabras sueltas: el slug pega las cifras al modelo («honor-magic5-lite») y el
 * nombre del feed las separa («HONOR Magic5 Lite» pero también «Magic 5 Lite»), y un slug que es
 * solo un número («honor-50») no deja ninguna palabra que comparar. Así que del slug se arma un
 * patrón flexible —el guion vale por cualquier separador y entre letra y cifra puede haber
 * espacio— y se exige que calce ENTERO y con límites de palabra dentro del nombre. Eso es lo que
 * separa «HONOR Pad X9» de «HONOR Pad X9a» y «HONOR X7» de «HONOR X7b», que es justo donde una
 * coincidencia floja publicaría la pantalla y la batería de otro aparato.
 *
 * Gana el slug MÁS LARGO que calce (el más específico) y, si dos empatan, no se elige ninguno.
 */
function patronDeSlug(slug) {
  const nucleo = slug.replace(/^honor-/, '');
  if (!nucleo) return null;
  /* Un slug que es una sola palabra sin cifras es el GENÉRICO de la línea («honor-watch»,
     «honor-band»), y su patrón casaría con cualquier reloj de la marca: «Honor Choice Watch 1.92»
     acabaría leyendo la ficha de otro modelo. Para ser un candidato hace falta un modelo: dos
     palabras o una cifra. */
  if (!/\d/.test(nucleo) && !nucleo.includes('-')) return null;
  const partes = nucleo.split('-').filter(Boolean).map((t) => sinAcentos(t)
    .replace(/[^a-z0-9]/gi, '')
    .replace(/([a-z])(\d)/gi, '$1\\s*$2')
    .replace(/(\d)([a-z])/gi, '$1\\s*$2'));
  if (!partes.length) return null;
  try { return new RegExp(`(?:^|[^a-z0-9])${partes.join('[\\s-]*')}(?![a-z0-9])`, 'i'); } catch { return null; }
}

function slugPorNombre(nombre, bases) {
  const texto = sinAcentos(nombre);
  let mejor = null, empate = false;
  for (const base of bases) {
    const slug = base.match(/\/mx\/[a-z0-9-]+\/([a-z0-9-]+)\/$/)[1];
    const re = patronDeSlug(slug);
    if (!re || !re.test(texto)) continue;
    const largo = slug.replace(/^honor-/, '').length;
    if (!mejor || largo > mejor.largo) { mejor = { base, largo }; empate = false; }
    else if (largo === mejor.largo && base !== mejor.base) empate = true;
  }
  return mejor && !empate ? mejor.base : null;
}

/** La base de la ficha a partir de la URL que trae el feed, cuando lleva el slug dentro. */
function basePorUrl(url) {
  const m = String(url ?? '').match(/^https:\/\/www\.honor\.com\/mx\/([a-z0-9-]+)\/([a-z0-9-]+)\//);
  if (!m || m[1] === 'shop') return null;
  return `https://www.honor.com/mx/${m[1]}/${m[2]}/`;
}

/* ── los productos de HONOR que tenemos: los publicados y los de la bandeja ──────────────────── */
function productosDeHonor() {
  const lista = [];
  const db = JSON.parse(readFileSync(ADMIN, 'utf8'));
  for (const [clave, cat] of entradas()) {
    if (cat.principal === false) continue;
    const datosKey = cat.datos || clave;
    const arr = db[datosKey];
    if (!Array.isArray(arr)) continue;
    for (const p of arr) {
      /* Cuenta como HONOR lo que publicó el feed, lo que tiene una oferta de la tienda y
         TAMBIÉN lo que vendemos de la marca por Mercado Libre: un «Reloj Inteligente Honor Watch
         X5i» de ML es el mismo aparato y su ficha oficial dice lo mismo, así que no hay razón
         para dejarlo con «Especificaciones no disponibles» por haber entrado por otra puerta. */
      const esHonor = p.estadoML === 'honor'
        || (Array.isArray(p.ofertas) && p.ofertas.some((o) => o && o.tienda === 'honor'))
        || String(p.marca ?? '').trim().toLowerCase() === 'honor';
      if (!esHonor) continue;
      lista.push({ origen: 'base', categoria: datosKey, id: String(p.id), nombre: p.nombre, url: p._fichaHonor || null });
    }
  }
  if (existsSync(BANDEJA)) {
    const b = JSON.parse(readFileSync(BANDEJA, 'utf8'));
    for (const p of b.productos || []) {
      if (p.tipo && p.tipo !== 'producto') continue;
      if (lista.some((x) => x.id === p.id)) continue;
      lista.push({ origen: 'bandeja', categoria: p.categoria || '(sin)', id: String(p.id), nombre: p.nombre, url: p.fichaUrl || null });
    }
  }
  const vistos = new Set();
  return lista.filter((p) => (vistos.has(p.id) ? false : vistos.add(p.id)));
}

/* ── la corrida ─────────────────────────────────────────────────────────────── */
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : { generado: null, fichas: {} };
cache.fichas ||= {};

const todos = productosDeHonor();
const objetivo = CATS.length ? todos.filter((p) => CATS.includes(p.categoria)) : todos;
console.log(`HONOR: ${todos.length} producto(s) conocidos; ${objetivo.length} en esta corrida.`);

const bases = await leerSitemap();
console.log(`Sitemap de honor.com: ${bases.length} ficha(s) de producto.`);

const manual = new Map(MAPEOS.map((m) => [m.id, m.url]));
const resumen = { ok: 0, cacheado: 0, sinFicha: [], sinDatos: [], error: [] };

for (const p of objetivo) {
  const previa = cache.fichas[p.id];
  if (previa && previa.campos && !FORZAR) { resumen.cacheado++; continue; }

  const base = manual.get(p.id) || basePorUrl(p.url) || slugPorNombre(p.nombre, bases);
  if (!base) { resumen.sinFicha.push(`${p.categoria} ${p.id} · ${p.nombre}`); continue; }

  let atributos = null, fuente = null, usada = null;
  try {
    /* 1) la página `…/spec/`, que es la que trae pares etiqueta → valor */
    const spec = await bajar(`${base}spec/`);
    if (spec.estado === 200) {
      const leido = leerSpecHtml(spec.texto);
      if (Object.keys(leido).length >= 3) { atributos = leido; fuente = 'spec'; usada = `${base}spec/`; }
    }
    /* 2) el JSON de la plantilla vieja (laptops, HONOR CHOICE) */
    if (!atributos) {
      await dormir(PAUSA);
      for (const u of [`${base}spec/jcr:content.specs.json`, `${base}jcr:content.specs.json`]) {
        const j = await bajar(u);
        if (j.estado !== 200) { await dormir(PAUSA); continue; }
        let datos = null;
        try { datos = JSON.parse(j.texto); } catch { datos = null; }
        const leido = datos ? leerSpecJson(datos) : {};
        if (Object.keys(leido).length) { atributos = leido; fuente = 'specs.json'; usada = u; break; }
        await dormir(PAUSA);
      }
    }
  } catch (e) {
    resumen.error.push(`${p.categoria} ${p.id}: ${e.message}`);
    await dormir(PAUSA);
    continue;
  }

  if (!atributos) { resumen.sinDatos.push(`${p.categoria} ${p.id} · ${base}`); await dormir(PAUSA); continue; }

  cache.fichas[p.id] = {
    categoria: p.categoria, nombre: p.nombre, base, url: usada, fuente,
    fecha: hoy, campos: Object.keys(atributos).length, atributos,
  };
  resumen.ok++;
  console.log(`  ✓ ${p.id} · ${fuente} · ${Object.keys(atributos).length} campo(s) · ${base}`);
  await dormir(PAUSA);
}

cache.generado = new Date().toISOString();
writeFileSync(CACHE, JSON.stringify(cache, null, 2), 'utf8');

console.log(`\n${resumen.ok} ficha(s) bajadas, ${resumen.cacheado} ya estaban (usa --forzar para rehacerlas).`);
if (resumen.sinFicha.length) {
  console.log(`\n⚠ ${resumen.sinFicha.length} sin ficha que abrir (el feed manda a /shop/ y el nombre no casa con ningún slug):`);
  for (const l of resumen.sinFicha) console.log(`   · ${l}`);
  console.log('   → resuélvelas con --mapear=<id>:<url de la ficha>');
}
if (resumen.sinDatos.length) {
  console.log(`\n⚠ ${resumen.sinDatos.length} con ficha pero sin características publicadas:`);
  for (const l of resumen.sinDatos) console.log(`   · ${l}`);
}
for (const l of resumen.error) console.log(`   ✗ ${l}`);
console.log(`\nCaché: ${CACHE} (${Object.keys(cache.fichas).length} ficha(s))`);
