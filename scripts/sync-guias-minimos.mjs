#!/usr/bin/env node
/**
 * Escribe en las guías el MÍNIMO DE 30 DÍAS de cada producto, igual que
 * `sync-guias-precios.js` escribe el precio de hoy.
 *
 * Por qué hace falta un script y no se teclea: el mínimo cambia solo. Una guía de
 * Reyes que diga «lo más barato que lo hemos visto son $9,800» y lleve tres semanas
 * sin tocarse está mintiendo, y es justo la cifra que da la razón para esperar o
 * comprar hoy. Es el mismo problema que CLAUDE.md ya resolvió con los precios de las
 * guías, con la misma forma: una marca en el HTML y una corrida diaria que la rellena.
 *
 * La marca:
 *     <span data-cmx-min="CON-NS2-001" data-cmx-min-cat="videojuegos_consolas">$10,382</span>
 *
 * `data-cmx-min` es el id de `merged-admin.json` (el mismo `dbId` de la guía) y
 * `data-cmx-min-cat` su categoría, porque los ids se repiten entre categorías: la clave
 * del histórico es "<categoria>|<id>".
 *
 * Reglas de transparencia, las mismas de la skill de guías:
 *   · menos de MIN_DIAS registros en la ventana → no se publica cifra, se escribe
 *     «Sin histórico suficiente». Un mínimo sacado de tres días no es un mínimo.
 *   · los días sin registro NO se interpolan: un hueco es una publicación pausada o sin
 *     stock, no un precio.
 *   · el elemento recibe `data-cmx-min-dias` con cuántos días se observaron, para que la
 *     página pueda decirlo y nadie tenga que creerse la cifra a ciegas.
 *
 * Uso: node scripts/sync-guias-minimos.mjs [--aplicar] [--dias=30] [--check]
 * Sin --aplicar solo informa. Corre en precios-por-link.yml, después del histórico.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'fs';
import { join, dirname, relative } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HIST = join(ROOT, 'scripts/historico-precios.json');
const GUIAS = join(ROOT, 'guias');
const MIN_DIAS = 7;                 // por debajo de esto no se publica cifra
const SIN = 'Sin histórico suficiente';

const arg = (n, d) => {
  const m = process.argv.find((a) => a.startsWith('--' + n + '='));
  return m ? m.slice(n.length + 3) : d;
};
const APLICAR = process.argv.includes('--aplicar');
const CHECK = process.argv.includes('--check');
const DIAS = Math.max(1, Number(arg('dias', 30)) || 30);

/** Expande una serie comprimida a { fecha → precio }, solo los días CON registro. */
function expandir(serie, fechas) {
  const out = new Map();
  const tramos = serie.r ?? [];
  const puntos = serie.p ?? [];
  let i = 0, precio = null;
  for (const f of fechas) {
    while (i < puntos.length && puntos[i][0] <= f) precio = puntos[i++][1];
    if (precio != null && tramos.some(([a, b]) => f >= a && f <= b)) out.set(f, precio);
  }
  return out;
}

function htmls(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) htmls(p, out);
    else if (n === 'index.html') out.push(p);
  }
  return out;
}

if (!existsSync(HIST)) { console.error('No está scripts/historico-precios.json'); process.exit(1); }
const hist = JSON.parse(readFileSync(HIST, 'utf8'));
const todas = hist.fechas ?? [];
if (!todas.length) { console.error('historico-precios.json no tiene fechas'); process.exit(1); }
const ventana = todas.slice(-DIAS);
const desde = ventana[0], hasta = ventana[ventana.length - 1];

/* Las series de un producto que cambió de catálogo van como "cat|id", "cat|id#2"…
   Son publicaciones DISTINTAS y no se empalman: para el mínimo se usa la última,
   que es la que corresponde al enlace que la guía publica hoy. */
const serieDe = (cat, id) => {
  const base = cat + '|' + id;
  const claves = Object.keys(hist.series ?? hist).filter((k) => k === base || k.startsWith(base + '#'));
  if (!claves.length) return null;
  claves.sort();
  return (hist.series ?? hist)[claves[claves.length - 1]];
};

const money = (n) => '$' + Math.round(n).toLocaleString('es-MX');
const RE = /<([a-z]+)([^>]*\sdata-cmx-min="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/g;

let tocados = 0, puestos = 0, sinDatos = 0, desfasados = 0;
const aviso = [];

for (const file of existsSync(GUIAS) ? htmls(GUIAS) : []) {
  const html = readFileSync(file, 'utf8');
  if (!html.includes('data-cmx-min=')) continue;
  const rel = relative(ROOT, file).replace(/\\/g, '/');

  const nuevo = html.replace(RE, (todo, tag, attrs, id, dentro) => {
    const mc = attrs.match(/data-cmx-min-cat="([^"]+)"/);
    if (!mc) { aviso.push(`${rel}: ${id} no declara data-cmx-min-cat`); return todo; }
    const serie = serieDe(mc[1], id);
    const precios = serie ? expandir(serie, ventana) : new Map();
    const n = precios.size;

    let texto, dias = n;
    if (n < MIN_DIAS) { texto = SIN; sinDatos++; }
    else { texto = money(Math.min(...precios.values())); puestos++; }

    let a = attrs.replace(/\s*data-cmx-min-dias="[^"]*"/, '');
    a += ` data-cmx-min-dias="${dias}"`;
    const salida = `<${tag}${a}>${texto}</${tag}>`;
    if (dentro.trim() !== texto) desfasados++;
    return salida;
  });

  if (nuevo !== html) {
    tocados++;
    if (APLICAR) writeFileSync(file, nuevo);
    else aviso.push(`${rel}: cambiaría (corre con --aplicar)`);
  }
}

console.log(`Mínimo de ${DIAS} días (${desde} → ${hasta}): ${puestos} cifras, ${sinDatos} sin histórico suficiente, ${tocados} guías${APLICAR ? ' escritas' : ' por escribir'}`);
aviso.slice(0, 20).forEach((a) => console.log('  · ' + a));
if (CHECK && tocados) { console.error('Mínimos desactualizados: corre node scripts/sync-guias-minimos.mjs --aplicar'); process.exit(1); }
