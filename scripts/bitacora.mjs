#!/usr/bin/env node
/**
 * bitacora.mjs — un aviso en GitHub por cada corrida de datos, con su resultado (1-ene-2027, pedido por Alan).
 *
 * Cada mes hay un issue «Bitácora de corridas» asignado a Alan; cada corrida deja ahí un comentario y GitHub
 * le manda la notificación. Lo llama .github/workflows/bitacora.yml al TERMINAR cada workflow de su lista, así
 * que también avisa si falló. Las cuentas salen de comparar la base antes y después del commit de esa corrida:
 * sirve igual para todas las tiendas y no depende del reporte de cada script.
 * Sin enlaces de afiliado: esto llega por correo.
 *
 *   NOMBRE=… CONCLUSION=success INICIO=ISO FIN=ISO URL=… node scripts/bitacora.mjs [--aplicar]
 *   node scripts/bitacora.mjs --temu [--aplicar]     (Temu se corre en la PC; su aviso sale al subirse)
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { limpio, fichaDe, pendientes } from './revision-precios.mjs';
import { TIENDAS } from './tiendas.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ETIQUETA = 'bitacora';
const ZONA = 'America/Ciudad_Juarez';
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
const gh = (...a) => execFileSync('gh', a, { cwd: ROOT, encoding: 'utf8' }).trim();
const pesos = n => '$' + Math.round(n).toLocaleString('es-MX');
const num = n => Number(n || 0).toLocaleString('es-MX');
const plural = (n, uno, varios) => `${num(n)} ${n === 1 ? uno : varios}`;

/** Cómo empieza el commit de cada workflow: así se encuentra lo que cambió esa corrida y no otra. */
export const COMMITS = {
  'Precios por enlace de afiliado': 'chore(precios): precios por enlace',
  'Precios de HONOR, Xiaomi y LentesWorld': 'chore(honor):',
  'Publicar productos nuevos': 'feat(productos): alta',
  'Aplicar cambios de producto (Centro)': 'fix(productos): cambios',
  'Publicar ofertas de HONOR': 'feat(tiendas): publicar',
};

/** clave → { nombre, precio } de lo que el visitante puede comprar hoy, por tienda. */
function aLaVenta(db) {
  const t = {};
  const pon = (tienda, clave, nombre, precio, ficha) => ((t[tienda] ??= new Map()).set(clave, { nombre, precio, ficha }));
  for (const [cat, lista] of Object.entries(db)) {
    if (!Array.isArray(lista)) continue;
    for (const p of lista) {
      if (p.activo === false || p._eliminado) continue;
      const clave = cat + ':' + p.id;
      if (p.linkML && !p.pausaML) pon('mercadolibre', clave, p.nombre, p.precioML, fichaDe({ mlId: p.mlId }, p));
      for (const o of p.ofertas || []) if (o.estado === 'disponible') pon(o.tienda, clave + ':' + o.idExterno, p.nombre, o.precio);
    }
  }
  return t;
}

export function comparar(antes, despues) {
  const a = aLaVenta(antes), d = aLaVenta(despues), r = {};
  const existia = new Set(Object.entries(antes).flatMap(([c, l]) => (Array.isArray(l) ? l.map(p => c + ':' + p.id) : [])));
  for (const tienda of new Set([...Object.keys(a), ...Object.keys(d)])) {
    const A = a[tienda] || new Map(), D = d[tienda] || new Map();
    const x = { total: D.size, subieron: 0, bajaron: 0, ocultos: 0, regresaron: 0, nuevos: 0, bajadas: [] };
    for (const [k, v] of D) {
      const u = A.get(k);
      if (!u) { x[existia.has(k.split(':').slice(0, 2).join(':')) ? 'regresaron' : 'nuevos']++; continue; }
      if (!(u.precio > 0 && v.precio > 0) || u.precio === v.precio) continue;
      if (v.precio > u.precio) x.subieron++;
      else { x.bajaron++; x.bajadas.push({ nombre: v.nombre, ficha: v.ficha, antes: u.precio, hoy: v.precio, pct: Math.round(100 * (u.precio - v.precio) / u.precio) }); }
    }
    for (const k of A.keys()) if (!D.has(k)) x.ocultos++;
    r[tienda] = x;
  }
  return r;
}

const fechaHora = iso => new Intl.DateTimeFormat('es-MX', { timeZone: ZONA, day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));

const enlace = (nombre, ficha) => (ficha ? `[${limpio(nombre)}](${ficha})` : limpio(nombre));

/** El comentario. `cambios` = null si la corrida no publicó nada. */
export function armar({ nombre, conclusion, inicio, fin, url, cambios, reporte, casos = [], lista }) {
  const min = Math.max(1, Math.round((new Date(fin) - new Date(inicio)) / 6e4));
  const pie = `${fechaHora(fin)} · ${plural(min, 'minuto', 'minutos')} · [ver la corrida](${url})`;
  if (conclusion !== 'success') {
    const que = conclusion === 'cancelled' ? 'se canceló' : 'falló';
    return [`### ❌ ${nombre}: ${que}`, '',
      cambios ? 'Alcanzó a publicar una parte antes de detenerse.' : '**No se publicó ningún cambio**: el sitio sigue como estaba.',
      '', 'Puedes lanzarla otra vez. Si vuelve a pasar, dile a Claude Code que la revise.', '', pie, ''].join('\n');
  }
  const filas = Object.entries(cambios || {}).filter(([, x]) => x.subieron + x.bajaron + x.ocultos + x.regresaron + x.nuevos);
  const l = [`### ✅ ${nombre}`, ''];
  const suma = k => filas.reduce((n, [, x]) => n + x[k], 0);
  if (filas.length) l.push(`**${plural(suma('subieron') + suma('bajaron'), 'precio actualizado', 'precios actualizados')}**: ${num(suma('bajaron'))} bajaron y ${num(suma('subieron'))} subieron.`, '');
  if (reporte) {
    const t = reporte.totales;
    l.push(`**${plural(t.pausados_ahora, 'producto se pausó', 'productos se pausaron')}**`
      + [[t.borrados, 'se quitó porque ya no existe', 'se quitaron porque ya no existen'], [t.links_retirados, 'perdió su enlace', 'perdieron su enlace'], [t.reactivados_ahora, 'volvió a la venta', 'volvieron a la venta']]
        .filter(([n]) => n).map(([n, a, b]) => '; ' + plural(n, a, b)).join('') + '.', '');
  }
  if (!filas.length) l.push('Terminó bien y no hubo cambios de precio ni de productos.', '');
  else {
    l.push('| Tienda | Subieron | Bajaron | Nuevos | Regresaron | Se ocultaron |', '|---|---|---|---|---|---|',
      ...filas.map(([t, x]) => `| ${TIENDAS[t]?.nombre || t} | ${num(x.subieron)} | ${num(x.bajaron)} | ${num(x.nuevos)} | ${num(x.regresaron)} | ${num(x.ocultos)} |`), '');
    const top = filas.flatMap(([, x]) => x.bajadas).sort((p, q) => q.pct - p.pct).slice(0, 10);
    if (top.length) l.push('**Las ' + top.length + ' que más bajaron**', '', ...top.map((b, i) => `${i + 1}. ${enlace(b.nombre, b.ficha)}: de ${pesos(b.antes)} a **${pesos(b.hoy)}** (−${b.pct}%)`), '');
  }
  if (reporte) {
    const t = reporte.totales;
    l.push(`Se revisaron ${plural(t.revisados, 'enlace', 'enlaces')}; ${num(t.sin_cambio)} siguen igual.`
      + (t.error ? ` ${plural(t.error, 'no se pudo leer', 'no se pudieron leer')} por fallas de red.` : '')
      + (t.salto ? ` ${plural(t.salto, 'precio se frenó', 'precios se frenaron')} por cambiar más de ${Math.round(reporte.maxSalto * 100)}%.` : ''), '');
    if (casos.length) {
      l.push(`**Para revisar: ${plural(casos.length, 'cambió', 'cambiaron')} más de 60% y no se ${casos.length === 1 ? 'escribió' : 'escribieron'}**`, '',
        '| Producto | En el sitio | En Mercado Libre | Cambio |', '|---|---|---|---|',
        ...casos.map(f => `| ${enlace(f.nombre, f.ficha)} | ${pesos(f.precioEnSitio)} | ${pesos(f.precioEnLink)} | ${f.variacion > 0 ? '+' : ''}${f.variacion}% |`), '',
        lista ? `Decide aquí: [aprobar, rechazar o pausar](${lista})` : 'Decide en la lista «Revisar precios».', '');
    } else l.push('Ningún precio por revisar.', '');
    if (reporte.frenado) l.push('⛔ **Se activó el freno de emergencia y no se escribió ningún precio.**', '');
  }
  l.push(pie, '');
  return l.join('\n');
}

export function armarTemu(c) {
  const r = c.resumen;
  return ['### ✅ Precios de Temu', '', '| Revisados | Subieron | Bajaron | Igual | Sin leer |', '|---|---|---|---|---|',
    `| ${num(r.revisados)} | ${num(r.subieron)} | ${num(r.bajaron)} | ${num(r.igual)} | ${num(r.error)} |`, '', fechaHora(c.generado), ''].join('\n');
}

function publicar(texto) {
  const mes = new Intl.DateTimeFormat('es-MX', { timeZone: ZONA, month: 'long', year: 'numeric' }).format(new Date());
  const titulo = 'Bitácora de corridas · ' + mes;
  const abiertas = JSON.parse(gh('issue', 'list', '--label', ETIQUETA, '--state', 'open', '--json', 'number,title,author', '--limit', '20') || '[]');
  let n = abiertas.find(x => x.title === titulo)?.number;
  const tmp = mkdtempSync(join(tmpdir(), 'bit-'));
  const archivo = join(tmp, 'texto.md');
  try {
    if (!n) {
      gh('label', 'create', ETIQUETA, '--color', '006847', '--description', 'Resultado de cada corrida', '--force');
      writeFileSync(archivo, 'Aquí queda el resultado de cada corrida de precios y de productos del mes. GitHub te avisa con cada una.\n\nPara dejar de recibir los avisos, toca **Unsubscribe** en esta página.\n');
      const dueno = process.env.GITHUB_REPOSITORY_OWNER;
      const url = gh('issue', 'create', '--title', titulo, '--body-file', archivo, '--label', ETIQUETA, ...(dueno ? ['--assignee', dueno] : []));
      n = Number(url.split('/').pop());
      // El repo es público: cerrada a comentarios ajenos. El robot sí puede seguir escribiendo.
      gh('issue', 'lock', String(n));
      for (const v of abiertas) gh('issue', 'close', String(v.number));
    }
    writeFileSync(archivo, texto);
    console.log(gh('issue', 'comment', String(n), '--body-file', archivo));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let texto;
  if (process.argv.includes('--temu')) {
    const c = JSON.parse(readFileSync(join(ROOT, 'scripts/temu/precios-report.json'), 'utf8'));
    texto = armarTemu(c);
  } else {
    const { NOMBRE: nombre, CONCLUSION: conclusion, INICIO: inicio, FIN: fin, URL: url } = process.env;
    const prefijo = COMMITS[nombre];
    if (!prefijo) { console.error('Workflow sin registrar en COMMITS: ' + nombre); process.exit(1); }
    // `git log` entrega del más nuevo al más viejo; se usa la fecha del committer, que el rebase renueva.
    const commits = git('log', '-200', '--format=%H%x09%cI%x09%s').trim().split('\n').map(x => x.split('\t'))
      .filter(([, f, s]) => s.startsWith(prefijo) && new Date(f) >= new Date(inicio) && new Date(f) <= new Date(fin));
    const base = ref => JSON.parse(git('show', ref + ':scripts/merged-admin.json'));
    const cambios = commits.length ? comparar(base(commits.at(-1)[0] + '^'), base(commits[0][0])) : null;
    const reporte = commits.length && nombre === 'Precios por enlace de afiliado' ? JSON.parse(git('show', commits[0][0] + ':scripts/precios-link-report.json')) : null;
    const casos = reporte ? pendientes(reporte, base(commits[0][0])) : [];
    let lista = null;
    if (casos.length) {
      try { lista = JSON.parse(gh('issue', 'list', '--label', 'revision-precios', '--state', 'open', '--json', 'url', '--limit', '1'))[0]?.url; }
      catch { /* sin la dirección el aviso sale igual */ }
    }
    texto = armar({ nombre, conclusion, inicio, fin, url, cambios, reporte, casos, lista });
  }
  console.log(texto);
  if (process.argv.includes('--aplicar')) publicar(texto);
}
