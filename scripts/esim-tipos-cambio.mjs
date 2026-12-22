#!/usr/bin/env node
/**
 * esim-tipos-cambio.mjs — baja los tipos de cambio con los que Compáralo eSIM enseña una
 * conversión ORIENTATIVA (los planes cuestan en EUR o USD) y los deja en
 * assets/data/esim/tipos-cambio.json, con la fecha de la tasa y la hora de la consulta.
 *
 * Uso: node scripts/esim-tipos-cambio.mjs [--fuente=<url>] [--dry-run]
 *      (o la variable ESIM_FX_URL). La respuesta debe tener la forma de Frankfurter:
 *      { base: 'EUR', date: 'AAAA-MM-DD', rates: { USD: 1.07, MXN: 21.3, … } }
 *
 * Fuente por defecto: Frankfurter (https://frankfurter.dev), que publica las tasas de referencia
 * del Banco Central Europeo: sin clave, una vez al día hábil. No hay ninguna tasa escrita en el
 * código: si la consulta falla, se CONSERVA el archivo anterior (con su fecha, que la página
 * enseña y marca como vieja) y se sale con código 0 para no tumbar la corrida de la que forma parte.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SALIDA = join(ROOT, 'assets/data/esim/tipos-cambio.json');
const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').slice(n.length + 3);
const DRY = process.argv.includes('--dry-run');
const URL_FX = arg('fuente') || process.env.ESIM_FX_URL || 'https://api.frankfurter.dev/v1/latest?base=EUR';
const NOMBRE = /frankfurter/i.test(URL_FX) ? 'Frankfurter (tasas de referencia del Banco Central Europeo)' : 'Fuente configurada en ESIM_FX_URL';
// Monedas que la página ofrece. Las de los proveedores (EUR, USD) y las de quien nos visita.
const OFRECIDAS = ['MXN', 'USD', 'EUR', 'GBP', 'CAD', 'CHF', 'AUD', 'BRL', 'JPY'];

function fallo(msg) {
  console.error(`✗ tipos de cambio: ${msg}`);
  console.error(existsSync(SALIDA) ? '  Se conserva el archivo anterior; la página enseña su fecha.' : '  No hay archivo anterior: la página enseñará solo la moneda original.');
  process.exit(0);
}

let j;
try {
  const r = await fetch(URL_FX, { headers: { 'user-agent': 'comparalo-esim-fx/1.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) fallo(`la fuente respondió ${r.status}`);
  j = await r.json();
} catch (e) { fallo(e.message); }

const base = String(j.base || '').toUpperCase();
const fecha = String(j.date || '');
if (!/^[A-Z]{3}$/.test(base)) fallo('respuesta sin moneda base');
if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) fallo('respuesta sin fecha de la tasa');
if (fecha > new Date().toISOString().slice(0, 10)) fallo(`fecha futura: ${fecha}`);
const tasas = { [base]: 1 };
for (const [k, v] of Object.entries(j.rates || {})) if (/^[A-Z]{3}$/.test(k) && typeof v === 'number' && v > 0 && isFinite(v)) tasas[k] = v;
const faltan = ['MXN', 'USD', 'EUR'].filter((m) => !tasas[m]);
if (faltan.length) fallo(`faltan tasas: ${faltan.join(', ')}`);

// Tope de cordura contra el archivo anterior: una tasa que se mueve más de 15% en una consulta es
// más probablemente un error de la fuente que un movimiento real del mercado.
if (existsSync(SALIDA)) {
  try {
    const ant = JSON.parse(readFileSync(SALIDA, 'utf8'));
    if (ant.base === base) for (const m of ['MXN', 'USD']) {
      const a = ant.tasas?.[m], n = tasas[m];
      if (a && Math.abs(n / a - 1) > 0.15) fallo(`${m} saltó de ${a} a ${n} (>15%): no se escribe`);
    }
  } catch { /* archivo anterior ilegible: se reescribe */ }
}

const out = {
  fuente: { nombre: NOMBRE, url: URL_FX.replace(/([?&](?:api_?key|key|token)=)[^&]+/gi, '$1***') },
  base, fecha, obtenido: new Date().toISOString(),
  ofrecidas: OFRECIDAS.filter((m) => tasas[m]),
  tasas: Object.fromEntries(OFRECIDAS.filter((m) => tasas[m]).map((m) => [m, tasas[m]])),
  nota: 'Conversión orientativa. El proveedor cobra en su moneda y puede aplicar impuestos, cargos o su propio tipo de cambio.',
};
console.log(`✓ ${NOMBRE}: 1 ${base} = ${out.tasas.MXN} MXN = ${out.tasas.USD} USD (tasa del ${fecha})`);
if (DRY) process.exit(0);
mkdirSync(dirname(SALIDA), { recursive: true });
writeFileSync(SALIDA, JSON.stringify(out, null, 1) + '\n');
