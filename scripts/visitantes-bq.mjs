#!/usr/bin/env node
/* visitantes-bq.mjs — el Historial de visitantes del Centro, desde BigQuery.
 *
 * La Data API de GA4 (analitica.mjs) no da identificador de persona ni de sesión,
 * así que el Centro solo podía APROXIMAR un visitante juntando origen + ciudad +
 * dispositivo. El export de GA4 a BigQuery (activado el 7-dic-2026, proyecto
 * `comparalo-analitica`, dataset `analytics_550716422`) sí trae `user_pseudo_id`
 * y `ga_session_id` en cada evento. Este script los lee y escribe
 * `scripts/visitantes.json`, que el Centro usa en lugar de la aproximación.
 *
 * Tres cosas que no son capricho:
 *
 * · **NADA de esto va al repo.** El repo es el sitio: un JSON commiteado queda
 *   descargable en comparalo.mx, y esto es el recorrido de cada visitante con su
 *   ciudad. `visitantes.json` y el registro de alias están en .gitignore; se
 *   generan en la máquina (la credencial local es `scripts/.google-sa.json`) y se
 *   publican solo al lado del Centro, que es privado. Por eso NO corre en Actions.
 * · **El identificador de GA4 no sale de aquí.** `user_pseudo_id` se usa para
 *   agrupar y se tira: en el JSON cada visitante es un número de fila y un alias.
 * · **El alias no cambia nunca** («Culiacán 3» es el mismo navegador la semana que
 *   viene). Las tablas del export caducan a los 60 días —el proyecto no tiene
 *   facturación—, así que numerar por orden dentro de la ventana haría que los
 *   alias se recorrieran cada día. El orden se guarda en
 *   `scripts/.visitantes-alias.json`: por ciudad, la lista de huellas (los 12
 *   primeros caracteres del sha256 del identificador) en el orden en que llegaron.
 *   La ciudad del alias es la de la PRIMERA visita y se queda aunque cambie.
 *
 * Solo México y solo el sitio publicado (`hostname = comparalo.mx`), igual que
 * analitica.mjs. Es anónimo: identifica un navegador, no a una persona; quien
 * borra cookies o cambia de dispositivo sale como visitante nuevo.
 *
 * Uso: node scripts/visitantes-bq.mjs [--dry-run] [--salida=ruta] [--alias=ruta]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { cuentaServicio, token } from './_google-auth.mjs';
import { nombreEstado } from './_geo-mx.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n) => args.includes('--' + n);
const opt = (n, d) => { const a = args.find((x) => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const DRY = flag('dry-run');
const SALIDA = path.resolve(opt('salida', path.join(DIR, 'visitantes.json')));
const ALIAS = path.resolve(opt('alias', path.join(DIR, '.visitantes-alias.json')));

const DATASET = 'analytics_550716422';
const ZONA = 'America/Mexico_City';
const HOST = 'comparalo.mx';
/* el latido de permanencia no es un paso del recorrido; su tiempo sí se suma */
const EV_FUERA = ['user_engagement'];
const EV_TIENDA = ['affiliate_click_ml', 'click_ml', 'affiliate_click_amazon', 'affiliate_click_amz', 'affiliate_click_honor',
  'affiliate_click_temu', 'affiliate_click_xiaomi', 'affiliate_click_lentesworld'];

const par = (k, tipo) => `(SELECT value.${tipo}_value FROM UNNEST(event_params) WHERE key='${k}')`;
const SQL = (proyecto) => `
WITH e AS (
  SELECT user_pseudo_id AS uid,
    ${par('ga_session_id', 'int')} AS sid,
    ${par('ga_session_number', 'int')} AS snum,
    ${par('engagement_time_msec', 'int')} AS ms,
    DATETIME(TIMESTAMP_MICROS(event_timestamp), '${ZONA}') AS t,
    event_timestamp AS ts, event_name AS ev,
    REGEXP_EXTRACT(${par('page_location', 'string')}, r'^https?://[^/?#]+([^?#]*)') AS pag,
    COALESCE(${par('product_name', 'string')}, ${par('item_name', 'string')}, ${par('event_label', 'string')}) AS prod,
    COALESCE(NULLIF(session_traffic_source_last_click.cross_channel_campaign.source, '(not set)'),
             NULLIF(session_traffic_source_last_click.manual_campaign.source, '(not set)'), '(direct)') AS src,
    geo.city AS city, geo.region AS region, device.category AS dev
  FROM \`${proyecto}.${DATASET}.events_*\`
  WHERE REGEXP_CONTAINS(_TABLE_SUFFIX, r'^[0-9]{8}$')
    AND geo.country = 'Mexico' AND device.web_info.hostname = '${HOST}' AND user_pseudo_id IS NOT NULL
)
SELECT uid, sid, FORMAT_DATETIME('%F', t) AS f, EXTRACT(HOUR FROM t) * 60 + EXTRACT(MINUTE FROM t) AS m, ev, pag, prod,
  COUNT(*) AS n, SUM(IFNULL(ms, 0)) AS ms, MAX(snum) AS snum, ANY_VALUE(src) AS src,
  ANY_VALUE(city) AS city, ANY_VALUE(region) AS region, ANY_VALUE(dev) AS dev, MIN(ts) AS ts
FROM e GROUP BY 1, 2, 3, 4, 5, 6, 7 ORDER BY ts`;

async function consulta(tk, proyecto, sql) {
  const base = `https://bigquery.googleapis.com/bigquery/v2/projects/${proyecto}`;
  const pide = async (url, cuerpo) => {
    const r = await fetch(url, { method: cuerpo ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + tk, 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('BigQuery ' + r.status + ': ' + ((j.error && j.error.message) || 'sin detalle'));
    return j;
  };
  let j = await pide(base + '/queries', { useLegacySql: false, query: sql, timeoutMs: 120000, maxResults: 20000 });
  const job = j.jobReference;
  for (let i = 0; !j.jobComplete && i < 30; i++) j = await pide(`${base}/queries/${job.jobId}?location=${job.location}&timeoutMs=20000&maxResults=20000`);
  if (!j.jobComplete) throw new Error('BigQuery no terminó la consulta a tiempo');
  const campos = j.schema.fields.map((c) => c.name);
  const filas = [];
  const mete = (rows) => (rows || []).forEach((r) => { const o = {}; r.f.forEach((c, i) => { o[campos[i]] = c.v; }); filas.push(o); });
  mete(j.rows);
  let pt = j.pageToken;
  while (pt) {
    const p = await pide(`${base}/queries/${job.jobId}?location=${job.location}&maxResults=20000&pageToken=${encodeURIComponent(pt)}`);
    mete(p.rows); pt = p.pageToken;
  }
  return { filas, bytes: +j.totalBytesProcessed || 0 };
}

const huella = (uid) => crypto.createHash('sha256').update(String(uid)).digest('hex').slice(0, 12);

function leeAlias() {
  if (!fs.existsSync(ALIAS)) return { v: 1, ciudades: {} };
  const j = JSON.parse(fs.readFileSync(ALIAS, 'utf8'));
  if (!j || typeof j.ciudades !== 'object') throw new Error('El registro de alias (' + ALIAS + ') no tiene la forma esperada; no lo piso');
  return j;
}

async function main() {
  const sa = cuentaServicio();
  if (!sa) { console.log('Falta la credencial (scripts/.google-sa.json o GOOGLE_SERVICE_ACCOUNT_JSON). No se escribe nada.'); return; }
  const tk = await token(sa, ['https://www.googleapis.com/auth/bigquery.readonly']);
  const { filas, bytes } = await consulta(tk, sa.project_id, SQL(sa.project_id));
  if (!filas.length) { console.log('BigQuery respondió sin filas. No se escribe nada.'); return; }

  const reg = leeAlias();
  const sitio = {};                                   // huella → [ciudad, número]
  Object.keys(reg.ciudades).forEach((c) => reg.ciudades[c].forEach((h, i) => { sitio[h] = [c, i + 1]; }));
  let aliasNuevos = 0;

  const dic = { fuente: [], ciudad: [], estado: [], dispositivo: [], evento: [], pagina: [], producto: [] };
  const idx = {};
  const id = (k, v) => { const m = idx[k] || (idx[k] = new Map()); if (!m.has(v)) { m.set(v, dic[k].length); dic[k].push(v); } return m.get(v); };
  const fechas = [...new Set(filas.map((x) => x.f))].sort();
  const fIdx = new Map(fechas.map((f, i) => [f, i]));

  const vis = new Map(), ses = new Map(), salida = [];
  for (const x of filas) {                            // vienen en orden de tiempo
    const ciudad = x.city && x.city !== '(not set)' ? x.city : '(sin ciudad)';
    let v = vis.get(x.uid);
    if (!v) {
      const h = huella(x.uid);
      if (!sitio[h]) {
        const base = ciudad === '(sin ciudad)' ? 'Sin ciudad' : ciudad;
        const lista = reg.ciudades[base] || (reg.ciudades[base] = []);
        lista.push(h); sitio[h] = [base, lista.length]; aliasNuevos++;
      }
      v = { i: vis.size, alias: sitio[h][0] + ' ' + sitio[h][1], ciudad: id('ciudad', ciudad), estado: id('estado', nombreEstado(x.region || '')),
        disp: id('dispositivo', x.dev || '(not set)'), snumMin: Infinity, snumMax: 0, ms: 0 };
      vis.set(x.uid, v);
    }
    const sn = +x.snum || 0;
    if (sn) { v.snumMin = Math.min(v.snumMin, sn); v.snumMax = Math.max(v.snumMax, sn); }
    v.ms += +x.ms || 0;
    const ks = x.uid + '|' + (x.sid || x.f);          // sin id de sesión (raro): una por día
    let s = ses.get(ks);
    if (!s) { s = { i: ses.size, vis: v.i, fuente: id('fuente', x.src || '(direct)'), ms: 0, snum: sn }; ses.set(ks, s); }
    s.ms += +x.ms || 0;
    if (EV_FUERA.includes(x.ev)) continue;
    salida.push([s.i, fIdx.get(x.f), +x.m, id('evento', x.ev), id('pagina', x.pag || '(not set)'), x.prod ? id('producto', x.prod) : -1, +x.n]);
  }

  const out = {
    generado: new Date().toISOString(), origen: 'bigquery', pais: 'MX', zona: ZONA,
    desde: fechas[0], hasta: fechas[fechas.length - 1], dias: fechas.length, fechas, dic,
    eventosTienda: EV_TIENDA, marcaInicio: ['session_start', 'first_visit'],
    /* snumMin === 1: su primera sesión de la vida cae en la ventana (visitante nuevo de verdad) */
    colVisitantes: ['alias', 'ciudad', 'estado', 'dispositivo', 'sesionesDeVida', 'segundos', 'nuevoEnVentana'],
    visitantes: [...vis.values()].map((v) => [v.alias, v.ciudad, v.estado, v.disp, v.snumMax || null, Math.round(v.ms / 1000), v.snumMin === 1 ? 1 : 0]),
    colSesiones: ['visitante', 'fuente', 'segundos', 'numero'],
    sesiones: [...ses.values()].map((s) => [s.vis, s.fuente, Math.round(s.ms / 1000), s.snum || null]),
    columnas: ['sesion', 'fecha', 'minuto', 'evento', 'pagina', 'producto', 'conteo'],
    filas: salida
  };
  const txt = JSON.stringify(out);
  console.log(`BigQuery: ${filas.length} filas (${(bytes / 1e6).toFixed(1)} MB leídos) · ${fechas[0]} a ${fechas[fechas.length - 1]} (${fechas.length} días)`);
  console.log(`Visitantes: ${out.visitantes.length} · sesiones: ${out.sesiones.length} · pasos: ${salida.length} · alias nuevos: ${aliasNuevos} · ${(txt.length / 1024).toFixed(0)} KB`);
  if (DRY) { console.log('(simulacro: no se escribió nada)'); return; }
  fs.writeFileSync(ALIAS, JSON.stringify(reg));
  fs.writeFileSync(SALIDA, txt);
  console.log('Escrito: ' + SALIDA);
}
main().catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
