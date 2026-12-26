#!/usr/bin/env node
/* precios-temu.mjs <lectura.json> [--aplicar] [--tope=50] [--forzar]  (26-dic-2026)

   La corrida de precios de Temu. Temu no tiene API y su panel firma cada petición con un token
   antibots, así que esto NO corre en GitHub Actions: la lectura se hace a mano cada día en el
   navegador de la app, con la sesión de Alan (skill comparalo-precios-temu), y este script la
   aplica. Lee la lectura del panel —un arreglo con una fila por producto—:

     [{ goodsId, ok, valid, gid, precio, calificacion, resenas, ventas, link, status, err }]

   y por cada producto de scripts/temu/<categoria>.json:
   · ok y el mismo goodsId → nuevo precio, calificación, reseñas, ventas y `fecha` del día
     (la tarjeta dice «Precio del 26 dic»). El enlace solo se cambia si Temu devuelve otro
     `temu.to` válido (hoy devuelve siempre el mismo).
   · Salto de precio mayor al tope (50 %) → NO se escribe y va al reporte, salvo --forzar. Temu
     cambia precios todo el tiempo, pero un salto así casi siempre es otra variante o una lectura
     rara, y un precio equivocado junto a un enlace de afiliado es el peor error posible.
   · Temu ya no lo reconoce (`valid:false`) → `_fallos`+1; a los DOS seguidos, `retirado:true`
     y la tarjeta sale de la página (sync-temu.mjs la salta). Si vuelve, se levanta solo.
     Dos y no uno por la misma regla de precios-por-link: quitar de más también cuesta.
   · Error de red o del panel (`err`: sin respuesta, sin textarea) → no se toca nada.
   · Lo que no viene en la lectura no se toca.

   El histórico va en scripts/temu/historico.json, con el MISMO formato comprimido que
   scripts/historico-precios.json (tramos de días con registro `r` y puntos de cambio `p`), así
   que generar-historico.js lo lee igual y lo publica en assets/data/historico/<categoria>.json
   junto a los de Mercado Libre, con `tienda:'temu'`. Un día sin lectura es un HUECO, no se
   interpola: un tramo solo se alarga si la lectura anterior fue AYER.
   Este histórico NO alimenta alertas por correo: la política de Temu prohíbe su marca en
   correos, y alertas-enviar.mjs lee historico-precios.json, que es solo de Mercado Libre.

   El reporte (scripts/temu/precios-report.json) trae además `resumen` (revisados, bajaron,
   subieron, igual, no reconocidos, retirados, vuelven, salto, error) y `descuentos`: lo que bajó
   al menos 15 % y al menos 40 pesos contra la lectura anterior, que es lo que vale la pena revisar
   para una publicación (Temu mueve centavos todos los días; eso no es una oferta). Después
   resumen-precios-tiendas.mjs lo junta con el de HONOR en scripts/reportes/precios-tiendas.json.

   --ids imprime la lista de goodsId para el panel.
   Con --aplicar escribe las capturas, el histórico y el reporte, y corre sync-temu.mjs en las
   categorías tocadas. Después: generar-historico.js y check-site.js (los hace la skill).
*/
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const RAIZ = path.resolve(import.meta.dirname, '..');
const DIR = path.join(RAIZ, 'scripts/temu');
const HIST = path.join(DIR, 'historico.json');
const REPORTE = path.join(DIR, 'precios-report.json');
const args = process.argv.slice(2);
const APLICAR = args.includes('--aplicar');
const FORZAR = args.includes('--forzar');
const TOPE = (+((args.find(a => a.startsWith('--tope=')) || '').split('=')[1]) || 50) / 100;
const capturas = () => fs.readdirSync(DIR).filter(f => f.endsWith('.json') && !['historico.json', 'precios-report.json'].includes(f) && !f.startsWith('_'));
/* --ids: la lista de goodsId que hay que leer en el panel (incluye los retirados, para saber si
   volvieron). Es lo que la skill le pasa a __leerPrecios(). */
if (args.includes('--ids')) {
  const ids = new Set();
  for (const f of capturas()) for (const p of JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')).productos || []) ids.add(String(p.goodsId));
  console.log(JSON.stringify([...ids])); process.exit(0);
}
const entrada = args.find(a => !a.startsWith('--'));
if (!entrada) { console.error('Uso: node scripts/precios-temu.mjs <lectura.json> [--aplicar] [--tope=50] [--forzar]'); process.exit(1); }

/* Fecha en hora de Ciudad de México: la lectura se hace en la noche y en UTC ya sería mañana. */
const hoyMx = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(d);
const HOY = hoyMx();
const AYER = hoyMx(new Date(Date.now() - 864e5));

/* Acepta la forma larga (objetos) y la compacta que da __lectCompacta() del panel:
   [goodsId, ok(1/0), precio, calificacion, resenas, ventas, link, err] — la mitad de largo, que
   es lo que hay que sacar del navegador a mano. */
const lectura = JSON.parse(fs.readFileSync(path.resolve(entrada), 'utf8')).map(x => Array.isArray(x)
  ? { goodsId: String(x[0]), ok: !!x[1], gid: x[1] ? String(x[0]) : null, precio: x[2], calificacion: x[3], resenas: x[4], ventas: x[5], link: x[6], err: x[7] || null }
  : x);
if (!Array.isArray(lectura) || !lectura.length) { console.error('La lectura está vacía o no es un arreglo.'); process.exit(1); }
const porId = new Map(lectura.map(x => [String(x.goodsId), x]));

/* Freno de emergencia: si casi nada salió bien, el panel cambió o la sesión se cayó, y aplicar
   contaría fallos que no son del producto. No se escribe nada. */
const buenas = lectura.filter(x => x.ok).length;
if (buenas < lectura.length * 0.5) {
  console.error(`✋ Solo ${buenas} de ${lectura.length} lecturas salieron bien: no se escribe nada (¿se cerró la sesión del panel?).`);
  process.exit(1);
}

const hist = fs.existsSync(HIST) ? JSON.parse(fs.readFileSync(HIST, 'utf8')) : { generado: null, fechas: [], series: {} };

function anotar(clave, precio) {
  const s = hist.series[clave];
  if (!s) { hist.series[clave] = { desde: HOY, ultimo: HOY, n: 1, r: [[HOY, HOY]], p: [[HOY, precio]] }; return; }
  if (s.ultimo === HOY) {
    // Segunda lectura del día: manda la última. Solo se corrige el punto de hoy.
    const ult = s.p[s.p.length - 1];
    if (ult[0] === HOY) { ult[1] = precio; if (s.p.length > 1 && s.p[s.p.length - 2][1] === precio) s.p.pop(); }
    else if (ult[1] !== precio) s.p.push([HOY, precio]);
    return;
  }
  if (s.ultimo === AYER) s.r[s.r.length - 1][1] = HOY; else s.r.push([HOY, HOY]);
  if (s.p[s.p.length - 1][1] !== precio) s.p.push([HOY, precio]);
  s.ultimo = HOY; s.n += 1;
}

const rep = { tienda: 'temu', fecha: HOY, generado: new Date().toISOString(), tope: TOPE, categorias: {}, totales: {} };
const ES_DESCUENTO = (antes, ahora) => antes > 0 && ahora < antes && (antes - ahora) / antes >= 0.15 && antes - ahora >= 40;
const descuentos = [];
const cuenta = k => { rep.totales[k] = (rep.totales[k] || 0) + 1; };
const tocadas = [];

for (const f of capturas()) {
  const cat = f.replace(/\.json$/, '');
  const file = path.join(DIR, f);
  const cap = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(cap.productos)) continue;
  const rc = rep.categorias[cat] = { cambios: [], saltos: [], fallos: [], retirados: [], vuelven: [], sinLectura: 0, igual: 0 };
  let cambio = false;

  for (const p of cap.productos) {
    const x = porId.get(String(p.goodsId));
    if (!x) { rc.sinLectura++; cuenta('sin_lectura'); continue; }
    if (x.err && !x.ok) { cuenta('error'); continue; }               // red o panel: no es del producto
    if (!x.ok || String(x.gid) !== String(p.goodsId)) {
      p._fallos = (p._fallos || 0) + 1; cambio = true;
      if (p._fallos >= 2 && !p.retirado) { p.retirado = true; p._retiradoFecha = HOY; rc.retirados.push(p.goodsId); cuenta('retirado'); }
      else { rc.fallos.push(p.goodsId); cuenta('fallo'); }
      continue;
    }
    if (typeof x.precio !== 'number' || !(x.precio > 0)) { cuenta('sin_precio'); continue; }
    const salto = p.precio > 0 ? Math.abs(x.precio - p.precio) / p.precio : 0;
    if (salto > TOPE && !FORZAR) { rc.saltos.push({ goodsId: p.goodsId, antes: p.precio, ahora: x.precio, pct: Math.round(salto * 100) }); cuenta('salto'); continue; }

    if (p.retirado) { delete p.retirado; delete p._retiradoFecha; rc.vuelven.push(p.goodsId); cuenta('vuelve'); }
    if (p._fallos) delete p._fallos;
    if (x.precio !== p.precio) {
      rc.cambios.push({ goodsId: p.goodsId, antes: p.precio, ahora: x.precio });
      cuenta('cambio'); cuenta(x.precio < p.precio ? 'bajo' : 'subio');
      if (ES_DESCUENTO(p.precio, x.precio)) descuentos.push({ categoria: cat, goodsId: String(p.goodsId), nombre: String(p.nombre || '').slice(0, 120), antes: p.precio, ahora: x.precio, pct: Math.round((p.precio - x.precio) / p.precio * 100), link: p.linkTemu || null });
    }
    else { rc.igual++; cuenta('igual'); }
    p.precio = x.precio;
    if (x.calificacion != null) p.calificacion = x.calificacion;
    if (x.resenas != null) p.resenas = x.resenas;
    if (x.ventas != null) p.ventas = x.ventas;
    if (x.link && /^https:\/\/temu\.to\/k\//.test(x.link)) p.linkTemu = x.link;
    p.fecha = HOY;
    anotar(`${cat}|temu-${p.goodsId}`, x.precio);
    cambio = true;
  }
  if (cambio) { cap.actualizado = new Date().toISOString(); tocadas.push(cat); if (APLICAR) fs.writeFileSync(file, JSON.stringify(cap, null, 1) + '\n'); }
  const n = (k) => rc[k].length;
  console.log(`${cat}: ${n('cambios')} cambian · ${rc.igual} igual · ${n('saltos')} salto · ${n('fallos')} no reconocidos · ${n('retirados')} retirados · ${n('vuelven')} vuelven${rc.sinLectura ? ` · ${rc.sinLectura} sin lectura` : ''}`);
}

const T = (k) => rep.totales[k] || 0;
rep.resumen = {
  revisados: lectura.length, bajaron: T('bajo'), subieron: T('subio'), igual: T('igual'),
  no_reconocidos: T('fallo'), retirados: T('retirado'), vuelven: T('vuelve'),
  fuera_por_salto: T('salto'), error: T('error') + T('sin_precio'),
};
rep.descuentos = descuentos.sort((a, b) => b.pct - a.pct);
if (descuentos.length) console.log(`Descuentos para revisar: ${descuentos.length}`);

if (!hist.fechas.includes(HOY)) hist.fechas.push(HOY);
hist.fechas.sort();
hist.generado = new Date().toISOString();
console.log('Totales:', JSON.stringify(rep.totales));

if (!APLICAR) { console.log('(simulacro: --aplicar para escribir)'); process.exit(0); }
fs.writeFileSync(HIST, JSON.stringify(hist) + '\n');
fs.writeFileSync(REPORTE, JSON.stringify(rep, null, 1) + '\n');
// El resumen del día junto con HONOR (scripts/reportes/precios-tiendas.json). No toca páginas.
spawnSync(process.execPath, [path.join(RAIZ, 'scripts/resumen-precios-tiendas.mjs')], { stdio: 'inherit' });
if (tocadas.length) {
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'scripts/sync-temu.mjs'), `--categoria=${tocadas.join(',')}`, '--aplicar'], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}
console.log('escrito');
