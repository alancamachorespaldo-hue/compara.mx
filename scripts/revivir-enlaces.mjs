#!/usr/bin/env node
/**
 * revivir-enlaces.mjs — vuelve a abrir los enlaces de afiliado que se retiraron y devuelve al sitio
 * el producto cuyo enlace abre OTRA VEZ su publicación.
 *
 *   node scripts/revivir-enlaces.mjs                       # solo reporte
 *   node scripts/revivir-enlaces.mjs --aplicar
 *   node scripts/revivir-enlaces.mjs --categoria=a,b --aplicar [--max-salto=25] [--concurrencia=5]
 *
 * Por qué (26-dic-2026): `precios-por-link.mjs` solo abre lo que tiene `linkML`, así que un enlace
 * retirado (`_linkMuerto`, ver _link-muerto.js) no lo volvía a mirar nadie. Ese día 9 de los 12 que
 * revivieron llevaban DOS días ocultos: vendedores que se quedaron sin stock y lo repusieron. Y no
 * hacía falta sacar un enlace nuevo, porque el generador de afiliados devuelve el mismo meli.la.
 *
 * Vuelve SOLO si se cumple todo:
 *   · el enlace abre el mismo `mlId` que tiene la ficha (o, sin catálogo, su misma publicación);
 *   · no está pausado y trae precio;
 *   · el nombre se parece (PARECIDO_MIN): el mismo ID puede ser hoy otro artículo —un Roku pasó a
 *     ser una caja H313— o ser un modelo distinto del que dice nuestra ficha;
 *   · el precio no se aleja del último más que el tope de salto;
 *   · no hay a la venta otro producto con ese mismo ID o ese mismo enlace.
 * Si abre el suyo pero falla alguna de las demás, NO se toca: va a la lista `decidir` del reporte.
 *
 * Nunca vuelve lo eliminado, lo inactivo ni lo pausado a mano. Un fallo de red no cambia nada.
 *
 * Escribir en la base y devolver la tarjeta lo hace `aplicar-productos.mjs --automatico`, que es
 * quien ya sabe rescatar un producto; aquí no se repite esa regla. Después: sync-pausas.js.
 * Reporte: scripts/enlaces-revividos-report.json
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'fs';
import { resolve, join } from 'path';
import { tmpdir } from 'os';
import { execFileSync } from 'child_process';
import { clavesDeDatos, tituloDe } from './categorias.js';
import { abrir, mismaPublicacion, parecido, pool } from './precios-por-link.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const REPORTE = resolve(ROOT, 'scripts/enlaces-revividos-report.json');
const arg = (n, def) => process.argv.find(a => a.startsWith('--' + n + '='))?.split('=')[1] ?? def;
const APLICAR = process.argv.includes('--aplicar');
const CATS = arg('categoria', '').split(',').filter(Boolean);
const MAX_SALTO = Math.max(1, Number(arg('max-salto', 25)));
const CONCURRENCIA = Math.max(1, Math.min(8, Number(arg('concurrencia', 5))));
/** Más alto que en la corrida de precios: allá se duda de un producto a la venta, aquí se publica uno. */
const PARECIDO_MIN = 60;

const fuera = p => p._eliminado === true || p.activo === false;

/** ¿Vuelve, lo decide una persona, o sigue muerto? Sin red ni disco, para poder probarla. */
export function decidir(p, r, { maxSalto = MAX_SALTO, repetido = null } = {}) {
  if (!r?.ok) return { estado: 'sin_abrir', motivo: r?.motivo ?? null };
  if (!mismaPublicacion(p, r) && (!r.mlId || r.mlId !== p.mlId)) return { estado: 'sigue_muerto' };
  if (r.pausada) return { estado: 'pausado' };
  if (!(r.precio > 0)) return { estado: 'pausado', motivo: 'no trae precio' };
  if (repetido) return { estado: 'decidir', motivo: 'ya está a la venta como ' + repetido };
  const sim = Math.round(100 * parecido((p.marca || '') + ' ' + p.nombre, r.titulo));
  if (sim < PARECIDO_MIN) return { estado: 'decidir', motivo: 'el nombre del anuncio no coincide (' + sim + '%)' };
  if (!(p.precioML > 0)) return { estado: 'decidir', motivo: 'no hay precio anterior con el cual comparar' };
  const salto = Math.round(Math.abs(r.precio - p.precioML) / p.precioML * 100);
  if (salto > maxSalto) return { estado: 'decidir', motivo: 'el precio cambió ' + salto + '%' };
  return { estado: 'revive' };
}

async function main() {
  const registradas = clavesDeDatos();
  const malas = CATS.filter(c => !registradas.includes(c));
  if (malas.length) { console.error('❌ Categoría(s) no registrada(s): ' + malas.join(', ')); process.exit(1); }
  const db = JSON.parse(readFileSync(resolve(ROOT, 'scripts/merged-admin.json'), 'utf8'));

  const tareas = [];
  for (const cat of (CATS.length ? CATS : registradas)) {
    for (const p of (db[cat] ?? [])) {
      if (fuera(p) || p.linkML || !p._linkMuerto || !(p.mlId || p.itemId)) continue;
      if (p.pausaML && !p._pausaAuto) continue;          // pausa puesta a mano: no se toca
      tareas.push({ cat, p });
    }
  }
  console.log('\n♻ Enlaces retirados por reabrir: ' + tareas.length + (APLICAR ? '' : ' (solo reporte)'));

  const res = await pool(tareas, CONCURRENCIA, async ({ cat, p }) => {
    const r = await abrir(p._linkMuerto);
    const otro = (db[cat] ?? []).find(x => x !== p && !fuera(x) && x.linkML
      && ((p.mlId && x.mlId === p.mlId) || (p.itemId && x.itemId === p.itemId) || x.linkML === p._linkMuerto));
    return {
      categoria: cat, titulo: tituloDe(cat), id: String(p.id), nombre: p.nombre, mlId: p.mlId,
      link: p._linkMuerto, precioAntes: p.precioML ?? null, precioHoy: r?.precio ?? null,
      tituloEnLink: r?.titulo ?? null, retirado: p._linkMuertoFecha ?? null,
      ...decidir(p, r, { repetido: otro ? otro.nombre : null }),
    };
  });

  // Dos fichas ocultas con el mismo ID: vuelve la primera, la otra la decide una persona.
  const vistos = new Set();
  for (const x of res) {
    if (x.estado !== 'revive') continue;
    const k = x.categoria + ':' + (x.mlId || x.link);
    if (vistos.has(k)) { x.estado = 'decidir'; x.motivo = 'hay otra ficha oculta con el mismo ID'; }
    vistos.add(k);
  }

  const de = e => res.filter(x => x.estado === e);
  const revividos = de('revive'), porDecidir = de('decidir');
  const linea = x => '   · ' + x.titulo + ' · ' + x.nombre.slice(0, 55) + ' (' + x.id + ') · $' + x.precioAntes + ' → $' + x.precioHoy;
  console.log('\n✅ Vuelven: ' + revividos.length); revividos.forEach(x => console.log(linea(x)));
  console.log('\n🤔 Para decidir: ' + porDecidir.length); porDecidir.forEach(x => console.log(linea(x) + ' — ' + x.motivo));
  console.log('\n   Siguen sin servir: ' + (de('sigue_muerto').length + de('pausado').length) + ' · No se pudieron abrir: ' + de('sin_abrir').length);

  if (!APLICAR) { console.log('\n   No se escribió nada. Agrega --aplicar.\n'); return; }

  if (revividos.length) {
    const dir = mkdtempSync(join(tmpdir(), 'revivir-'));
    try {
      const f = join(dir, 'cambios.json');
      writeFileSync(f, JSON.stringify(revividos.map(x => ({
        cat: x.categoria, id: x.id, cambios: { linkML: x.link, precioML: x.precioHoy },
      }))));
      console.log(execFileSync(process.execPath,
        [resolve(ROOT, 'scripts/aplicar-productos.mjs'), f, '--aplicar', '--automatico', ...(MAX_SALTO > 25 ? ['--forzar'] : [])],
        { cwd: ROOT, encoding: 'utf8' }));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  writeFileSync(REPORTE, JSON.stringify({
    generado: new Date().toISOString(),
    categorias: CATS.length ? CATS : 'todas',
    totales: { revisados: res.length, revividos: revividos.length, decidir: porDecidir.length,
      siguen_muertos: de('sigue_muerto').length, pausados: de('pausado').length, sin_abrir: de('sin_abrir').length },
    revividos, decidir: porDecidir,
  }, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  main().catch(e => { console.error('❌', e); process.exit(1); });
}
