#!/usr/bin/env node
/* resumen-precios-tiendas.mjs [--md] [--dias=14]  (26-dic-2026)

   Junta en UN archivo lo que hicieron las corridas de precios de las tiendas que no son Mercado
   Libre, para leer de un vistazo el día:

     scripts/reportes/precios-tiendas.json
     {
       actualizado,
       hoy: { fecha, honor: {corridas, ultima, revisadas, bajaron, subieron, igual, …}, temu: {…} },
       descuentos_hoy: [ { tienda, nombre, antes, ahora, pct, categoria, link, generado } ],
       corridas: [ { tienda, generado, fecha, aplicado, resumen, descuentos } ]   // últimos N días
     }

   Lee los reportes que dejan las corridas:
   · HONOR: scripts/precios-honor-report.json (precios-honor.mjs, workflow «Precios de HONOR»).
     Ese reporte no se sube (.gitignore); lo que se conserva de cada corrida queda aquí.
   · Temu:  scripts/temu/precios-report.json (precios-temu.mjs, que corre a mano con la skill
     comparalo-precios-temu, porque el panel de Temu no deja leerse desde GitHub).

   Cada corrida entra UNA vez (por su `generado`), así que se puede correr cuantas veces se quiera.
   Solo cuenta corridas aplicadas (un simulacro no cambió precios). Los totales de «hoy» suman
   todas las corridas del día por tienda; un producto que cambió dos veces cuenta dos.

   No toca la base ni ninguna página. --md imprime el resumen del día en Markdown (para el resumen
   del workflow).
*/
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(import.meta.dirname, '..');
const SALIDA = path.join(RAIZ, 'scripts/reportes/precios-tiendas.json');
const FUENTES = {
  honor: path.join(RAIZ, 'scripts/precios-honor-report.json'),
  temu: path.join(RAIZ, 'scripts/temu/precios-report.json'),
};
const args = process.argv.slice(2);
const DIAS = Math.max(1, +((args.find((a) => a.startsWith('--dias=')) || '').split('=')[1]) || 14);
const MD = args.includes('--md');

/* El día en la hora de Ciudad de México, como precios-temu.mjs y el resto del sitio. */
const diaMx = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date(d));
const leer = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

/* Los reportes de Temu de antes del 26-dic-2026 no traen `resumen`: se saca de las categorías. */
function resumenTemuViejo(r) {
  const out = { revisados: 0, bajaron: 0, subieron: 0, igual: 0, no_reconocidos: 0, retirados: 0, vuelven: 0, fuera_por_salto: 0, error: (r.totales || {}).error || 0 };
  for (const c of Object.values(r.categorias || {})) {
    for (const x of c.cambios || []) (x.ahora < x.antes ? out.bajaron++ : out.subieron++);
    out.igual += c.igual || 0;
    out.no_reconocidos += (c.fallos || []).length;
    out.retirados += (c.retirados || []).length;
    out.vuelven += (c.vuelven || []).length;
    out.fuera_por_salto += (c.saltos || []).length;
  }
  out.revisados = out.bajaron + out.subieron + out.igual + out.no_reconocidos + out.retirados + out.fuera_por_salto + out.error;
  return out;
}

function corridaDe(tienda, r) {
  if (!r || !r.generado) return null;
  const aplicado = tienda === 'temu' ? true : r.aplicado === true; // Temu solo escribe su reporte al aplicar
  if (!aplicado) return null;
  let resumen = r.resumen;
  if (!resumen && tienda === 'temu') resumen = resumenTemuViejo(r);
  if (!resumen && tienda === 'honor') {
    const t = r.totales || {};
    resumen = { revisadas: r.revisadas || 0, bajaron: t.bajo ?? null, subieron: t.subio ?? null, igual: t.sin_cambio || 0, agotadas: t.agotado || 0, reactivadas: t.reactivada || 0, fuera_por_salto: t.salto || 0, sin_sku: t.sin_sku || 0, error: t.error || 0 };
  }
  return { tienda, generado: r.generado, fecha: diaMx(r.generado), aplicado, resumen, descuentos: Array.isArray(r.descuentos) ? r.descuentos : [] };
}

const prev = leer(SALIDA) || {};
const corridas = Array.isArray(prev.corridas) ? prev.corridas : [];
const vistas = new Set(corridas.map((c) => `${c.tienda}|${c.generado}`));
let nuevas = 0;
for (const [tienda, f] of Object.entries(FUENTES)) {
  const c = corridaDe(tienda, leer(f));
  if (c && !vistas.has(`${tienda}|${c.generado}`)) { corridas.push(c); nuevas++; }
}
corridas.sort((a, b) => a.generado.localeCompare(b.generado));

const HOY = diaMx(Date.now());
const limite = diaMx(Date.now() - (DIAS - 1) * 864e5);
const guardadas = corridas.filter((c) => c.fecha >= limite);

const sumar = (lista) => {
  if (!lista.length) return { corridas: 0, ultima: null };
  const tot = { corridas: lista.length, ultima: lista[lista.length - 1].generado };
  for (const c of lista) for (const [k, v] of Object.entries(c.resumen || {})) if (typeof v === 'number') tot[k] = (tot[k] || 0) + v;
  // Lo que se revisó es lo mismo en cada corrida: «revisadas» es el de la última, no la suma.
  const ult = lista[lista.length - 1].resumen || {};
  if ('revisadas' in ult) tot.revisadas = ult.revisadas;
  if ('revisados' in ult) tot.revisados = ult.revisados;
  return tot;
};
const deHoy = guardadas.filter((c) => c.fecha === HOY);
const hoy = { fecha: HOY };
for (const t of Object.keys(FUENTES)) hoy[t] = sumar(deHoy.filter((c) => c.tienda === t));
const descuentosHoy = deHoy.flatMap((c) => c.descuentos.map((d) => ({ tienda: c.tienda, ...d, generado: c.generado }))).sort((a, b) => b.pct - a.pct);

const salida = { actualizado: new Date().toISOString(), hoy, descuentos_hoy: descuentosHoy, corridas: guardadas };
fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 1) + '\n');
console.log(`precios-tiendas: ${nuevas} corrida(s) nueva(s); hoy ${HOY}: HONOR ${hoy.honor.corridas} · Temu ${hoy.temu.corridas} · descuentos ${descuentosHoy.length}`);

if (MD && process.env.GITHUB_STEP_SUMMARY) {
  const pesos = (n) => (n == null ? 's/p' : '$' + Number(n).toLocaleString('es-MX'));
  const limpio = (s) => String(s || '').replace(/[|<>\r\n]/g, ' ').slice(0, 70);
  const l = [`## Precios de tiendas — ${HOY}`, ''];
  for (const [t, nombre] of [['honor', 'HONOR'], ['temu', 'Temu']]) {
    const h = hoy[t];
    if (!h.corridas) { l.push(`**${nombre}:** sin corridas hoy.`, ''); continue; }
    l.push(`**${nombre}** (${h.corridas} corrida(s) hoy): revisados ${h.revisadas ?? h.revisados ?? '?'} · bajaron ${h.bajaron ?? '?'} · subieron ${h.subieron ?? '?'} · igual ${h.igual ?? '?'}` +
      (t === 'honor' ? ` · agotadas ${h.agotadas || 0} · reactivadas ${h.reactivadas || 0} · sin oferta ${h.sin_oferta || 0}` : ` · no reconocidos ${h.no_reconocidos || 0} · retirados ${h.retirados || 0}`) +
      ` · fuera por salto ${h.fuera_por_salto || 0} · error ${h.error || 0}`, '');
  }
  if (descuentosHoy.length) {
    l.push('| Descuento | Tienda | Antes | Hoy | % |', '|---|---|---|---|---|');
    descuentosHoy.slice(0, 20).forEach((d) => l.push(`| ${limpio(d.nombre)} | ${d.tienda} | ${pesos(d.antes)} | ${pesos(d.ahora)} | −${d.pct}% |`));
  }
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, l.join('\n') + '\n');
}
