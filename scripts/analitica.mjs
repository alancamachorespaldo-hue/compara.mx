#!/usr/bin/env node
/**
 * analitica.mjs — trae los números de GA4 y de Search Console y escribe
 * `scripts/analitica.json`, el archivo que lee la sección Analítica del
 * Centro de Control (y, de ahí, el Planificador para sus KPI de la semana).
 *
 *   node scripts/analitica.mjs            # escribe scripts/analitica.json
 *   node scripts/analitica.mjs --dry-run  # lo imprime y no escribe nada
 *   node scripts/analitica.mjs --solo=ga4|gsc
 *
 * CREDENCIAL. Las dos APIs piden credencial de servidor (una página en el
 * navegador no puede guardarla sin exponerla), así que esto corre en GitHub
 * Actions con el secret `GOOGLE_SERVICE_ACCOUNT_JSON`: el JSON de una cuenta
 * de servicio de Google Cloud, tal cual o en base64. Para correrlo en la
 * máquina, el mismo JSON en `scripts/.google-sa.json` (está en .gitignore).
 *
 * NO lleva dependencias a propósito: el repo no tiene build step, así que la
 * firma del JWT va con `node:crypto` y las llamadas con `fetch`.
 *
 * QUÉ ESCRIBE. Dos periodos comparados contra el anterior (7 contra 7 días y
 * 28 contra 28), una serie diaria para la gráfica, y los cortes que sirven
 * para decidir: páginas, fuentes, eventos, consultas de búsqueda.
 *
 * SEARCH CONSOLE VA RETRASADO ~3 días, así que sus periodos terminan en
 * hoy-3 y no en hoy; si no, el último tramo siempre se vería cayendo.
 *
 * SOLO MÉXICO (decisión de Alan, 28-nov-2026). Todo lo que sale de aquí —GA4 y
 * Search Console— va filtrado al país: el sitio vende en ML y Amazon México, y
 * las visitas de Estados Unidos, China o India (bots y curiosos, ~15% de las
 * sesiones) solo ensuciaban los números. El filtro se pone en `reporte()` y en
 * `consultaGSC()`, así que ninguna consulta nueva puede olvidarlo.
 *
 * HECHOS (`ga4.hechos`). Para que el Centro filtre como Looker Studio —por
 * fuente, página de entrada, categoría, ciudad, evento y fechas, todo cruzado—
 * no basta con totales: viajan las FILAS de GA4 de los últimos 90 días, con los
 * textos en diccionarios y cada fila como índices, y el navegador suma lo que
 * quede después de filtrar. Dos tablas que comparten diccionario: sesiones
 * (fecha, canal, fuente, página de entrada, ciudad, estado, dispositivo) y
 * eventos (las mismas menos dispositivo, más evento y página donde ocurrió;
 * GA4 admite 9 dimensiones contando la del filtro de país).
 *
 * RECORRIDOS (`ga4.recorridos`, 2-dic-2026). La pregunta de Alan —«¿se puede ver
 * por dónde navegó cada visitante, de dónde llegó y a qué le dio clic?»— no la
 * contesta ninguna cifra agregada, y la API de GA4 **no da identificador de
 * usuario ni de sesión** (eso solo sale del export a BigQuery). Lo que sí da es
 * `dateHourMinute`, o sea el MINUTO de cada evento, y eso basta para reconstruir
 * la visita: las filas de 30 días con minuto, fuente, ciudad, estado,
 * dispositivo, evento y página (7 dimensiones + país + host = 9, el tope justo),
 * ordenadas por minuto. El Centro las agrupa por origen+ciudad+dispositivo y
 * corta cuando aparece un `session_start` o pasan más de 30 minutos, que es como
 * GA4 define una sesión. Por eso aquí viajan `session_start` y `first_visit`,
 * que en `hechos` son ruido: aquí son el marcador de dónde empieza una visita.
 * No es una identidad: dos personas del mismo origen, ciudad y dispositivo en el
 * mismo minuto salen juntas, y el Centro lo dice.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { b64url, cuentaServicio, token, api } from './_google-auth.mjs';
import { ubicar, nombreEstado } from './_geo-mx.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const SALIDA = path.join(DIR, 'analitica.json');

const args = process.argv.slice(2);
const flag = (n) => args.includes('--' + n);
const opt = (n, d = null) => {
  const a = args.find((x) => x.startsWith('--' + n + '='));
  return a ? a.slice(n.length + 3) : d;
};
const DRY = flag('dry-run');
const SOLO = opt('solo', '');

const MEASUREMENT_ID = 'G-9TKZ4ER13X';     // el GA4 del sitio (regla de CLAUDE.md)
const DOMINIO = 'comparalo.mx';
const RETRASO_GSC = 3;                      // días que tarda Search Console en cerrar un día
const PAIS_GA4 = 'MX';                      // countryId de GA4
const PAIS_GSC = 'mex';                     // país de Search Console (ISO 3166-1 alfa-3)
const DIAS_HECHOS = 90;                     // ventana de las filas que filtra el Centro
const DIAS_RECORRIDOS = 30;                 // ventana de las visitas minuto a minuto
/* eventos que no dicen nada por sí solos y solo inflarían las filas */
const EV_RUIDO = ['session_start', 'first_visit', 'user_engagement'];
/* en los recorridos sí valen `session_start` y `first_visit` (marcan dónde empieza
   una visita); lo único que no dice nada ahí es el latido de permanencia */
const EV_RUIDO_REC = ['user_engagement'];
/* hosts que NO son el sitio publicado: la copia servida en la máquina lleva dentro
   el mismo GA4 de producción (ver FILTRO_LOCAL) */
const HOSTS_LOCALES = ['localhost', '127.0.0.1', '::1'];

/* eventos que valen dinero: un clic a tienda es lo más cerca de una venta que
   vemos, porque la conversión ocurre ya dentro de ML o de Amazon */
/* `afiliado_ml_producto` lo disparan solo las páginas de /precios/ (ver
   cmx-precio.js) AL LADO del canónico, no en su lugar, así que aquí NO se
   suma: contaría dos veces el mismo clic y el KPI de clics a tienda saldría
   inflado justo cuando queremos medir si esas páginas sirven. Se deja
   nombrado para que quien lea esta lista sepa que existe y por qué falta.
   OJO AL ESCALÓN DEL 21-dic-2026: hasta ese día, un clic en un producto
   COMPARABLE de una página de /precios/ no disparaba ningún evento de
   afiliado —el manejador se ataba solo al botón de la cabecera—, así que esos
   clics faltaban en esta suma. Desde entonces cuentan. Si el KPI sube ahí, la
   primera explicación a descartar es esa, no una mejora del sitio. */
const EV_ML = ['affiliate_click_ml', 'click_ml'];
const EV_AMZ = ['affiliate_click_amazon', 'affiliate_click_amz'];
/* HONOR, la segunda tienda (24-dic-2026). Su botón manda `affiliate_click_honor` desde
   dic-2026 (listados, /buscar/ y /precios/), pero aquí no estaba: el Centro no enseñaba
   ni un clic a HONOR y «clics a tienda» los dejaba fuera. ESCALÓN: desde el 24-dic-2026
   «clics a tienda» = ML + Amazon + HONOR, así que si el KPI sube, descartar esto primero. */
const EV_HONOR = ['affiliate_click_honor'];
/* Temu, la tercera tienda (25-dic-2026). ESCALÓN: desde ese día «clics a tienda» suma también
   Temu (bocinas, audífonos, smartwatches, freidoras y salas). */
const EV_TEMU = ['affiliate_click_temu'];
/* Tienda oficial de Xiaomi (29-dic-2026). ESCALÓN: desde ese día «clics a tienda» también la suma. */
const EV_XIAOMI = ['affiliate_click_xiaomi'];
/* LentesWorld (29-dic-2026). ESCALÓN: igual que Xiaomi, suma a «clics a tienda». */
const EV_LW = ['affiliate_click_lentesworld'];
const EV_LEAD = ['leads_form_submit'];
/* avisos de precio por correo: la única conversión que ocurre DENTRO del sitio, así
   que es la que se puede atribuir a una página. `alerta_alta` es el clic en «Avísame
   si baja» (lo manda assets/js/cmx-alertas.js) y `alerta_confirmada` es el clic del
   correo de doble confirmación (/alertas/confirmar/). Van separadas a propósito: la
   diferencia entre las dos es cuánta gente deja el correo y luego no confirma. */
const EV_ALTA = ['alerta_alta'];
const EV_ALTA_OK = ['alerta_confirmada'];
/* banner de Compáralo eSIM en el inicio (22-dic-2026): cuánta gente llega a /esim/ por ahí.
   Evento clave con contador propio en el Centro; tampoco es un clic a tienda. */
const EV_ESIM_BANNER = ['click_banner_eSIM_inicio'];
/* notificaciones al celular (24-dic-2026): `push_activado` sale solo si aceptaron el permiso
   Y el aviso quedó guardado; `push_toque`, cuando llegan al sitio tocando una. */
const EV_PUSH_OK = ['push_activado'];
const EV_PUSH_TOQUE = ['push_toque'];
const EV_CLAVE = [].concat(EV_ML, EV_AMZ, EV_HONOR, EV_TEMU, EV_XIAOMI, EV_LW, EV_LEAD, EV_ALTA, EV_ALTA_OK, EV_ESIM_BANNER, EV_PUSH_OK, EV_PUSH_TOQUE,
  ['click_ofertas_cta', 'filtro_bajada_precio', 'guide_open', 'compare_start',
   'avisame_si_baja', 'click_comparar_categoria', 'click_comparar_recomendacion',
   /* Compáralo eSIM (dic-2026): clic al proveedor de eSIM. NO se suma a «clics a tienda»
      (ML + Amazon) para no cambiar en silencio la definición de ese KPI; se reporta aparte. */
   'affiliate_click_esim']);

/* ───────── fechas ───────── */
const iso = (d) => d.toISOString().slice(0, 10);
const menos = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() - n); return x; };
/** ventana de `n` días que termina en `fin` (incluido), y la anterior del mismo largo */
function ventanas(fin, n) {
  const hasta = iso(fin), desde = iso(menos(fin, n - 1));
  const pHasta = iso(menos(fin, n)), pDesde = iso(menos(fin, n * 2 - 1));
  return { desde, hasta, prevDesde: pDesde, prevHasta: pHasta };
}

/* ───────── credencial ─────────
   Vive en `_google-auth.mjs` desde el 21-dic-2026: este archivo se ejecuta
   entero al importarlo, así que otro script no podía reusar la firma del JWT
   sin duplicarla. `informe-precios.mjs` es el primero que la reusa. */
/* ───────── GA4 ───────── */
async function propiedadGA4(tk) {
  if (process.env.GA4_PROPERTY_ID) {
    const id = String(process.env.GA4_PROPERTY_ID).replace(/^properties\//, '');
    return { id: 'properties/' + id, nombre: null, medicion: MEASUREMENT_ID };
  }
  // sin ID a mano: se busca la propiedad cuyo flujo web tiene el measurement id del sitio
  const res = await api('https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200', tk);
  const props = [];
  for (const a of res.accountSummaries || []) {
    for (const p of a.propertySummaries || []) props.push({ id: p.property, nombre: p.displayName });
  }
  if (!props.length) throw new Error('La cuenta de servicio no ve ninguna propiedad de GA4: falta darle acceso de lectura en Analytics');
  for (const p of props) {
    let flujos;
    try { flujos = await api('https://analyticsadmin.googleapis.com/v1beta/' + p.id + '/dataStreams?pageSize=50', tk); }
    catch { continue; }
    for (const f of flujos.dataStreams || []) {
      const mid = f.webStreamData && f.webStreamData.measurementId;
      if (mid === MEASUREMENT_ID) return { id: p.id, nombre: p.nombre || p.displayName, medicion: mid };
    }
  }
  throw new Error('Ninguna propiedad visible tiene el flujo ' + MEASUREMENT_ID + ' (vistas: ' + props.map((p) => p.nombre).join(', ') + ')');
}

const ga4Url = (prop) => 'https://analyticsdata.googleapis.com/v1beta/' + prop + ':runReport';

const filaGA4 = (f) => ({
  dims: (f.dimensionValues || []).map((d) => d.value),
  mets: (f.metricValues || []).map((m) => (m.value == null ? 0 : Number(m.value)))
});

const FILTRO_PAIS = { filter: { fieldName: 'countryId', stringFilter: { value: PAIS_GA4 } } };

/* Las páginas llevan dentro el GA4 de PRODUCCIÓN, así que una copia del sitio
 * servida en local manda eventos reales a esta misma propiedad. El 1-dic-2026 una
 * auditoría local metió ~1,000 clics de afiliado falsos.
 *
 * El Centro ya descartaba «lo local», pero mirando la FUENTE de la sesión, y eso
 * NO funciona: comprobado contra la API ese día, TODO el tráfico con
 * hostName=localhost entra con sessionSource «(direct)» y canal «Direct», o sea
 * indistinguible del tráfico directo de verdad. Lo que sí lo distingue es el
 * HOST, y por eso se descarta aquí, en la consulta, y no más adelante: así
 * ninguna cifra del Centro puede olvidarse de hacerlo, igual que con el país.
 *
 * El interruptor de scripts/sync-ga-local.js evita que esto vuelva a entrar, pero
 * lo ya recogido no se puede borrar de GA4, así que el filtro tiene que quedarse. */
const SOLO_LOCAL = { filter: { fieldName: 'hostName', inListFilter: { values: HOSTS_LOCALES } } };
const FILTRO_LOCAL = { notExpression: SOLO_LOCAL };

const FILTRO_MX = { andGroup: { expressions: [FILTRO_PAIS, FILTRO_LOCAL] } };

/* GA4 cuenta como dimensión CADA campo citado, también los de los filtros: el
 * tope de 9 incluye el de país y el de host («this request is for 10
 * dimensions»). Así que el filtro de host se pone donde quepa, y donde no, la
 * consulta sale solo con el de país y se avisa: callarlo sería dar por limpia
 * una cifra que no lo está. Si algún día esa consulta pierde una dimensión, el
 * filtro entra solo.
 *
 * Lo que cuenta son los campos DISTINTOS (2-dic-2026): un filtro por `eventName`
 * cuando `eventName` ya es una dimensión de la consulta no gasta presupuesto. La
 * cuenta de antes sumaba +1 por cualquier filtro y dejaba sin limpiar consultas
 * que sí cabían, como la de recorridos (7 dimensiones, una de ellas filtrada). */
const TOPE_DIMS = 9;
const sinFiltrarHost = [];
/** los campos que cita un filtro, a cualquier profundidad */
function camposFiltro(f, out = []) {
  if (!f || typeof f !== 'object') return out;
  if (f.filter && f.filter.fieldName) out.push(f.filter.fieldName);
  for (const g of [f.andGroup, f.orGroup]) (g && g.expressions || []).forEach((e) => camposFiltro(e, out));
  if (f.notExpression) camposFiltro(f.notExpression, out);
  return out;
}
function filtroBase(cuerpo, etiqueta) {
  const campos = new Set((cuerpo.dimensions || []).map((d) => d.name));
  camposFiltro(cuerpo.dimensionFilter).forEach((c) => campos.add(c));
  campos.add('countryId');
  if (campos.size + 1 <= TOPE_DIMS) return FILTRO_MX;   // +1: hostName
  if (etiqueta && !sinFiltrarHost.includes(etiqueta)) sinFiltrarHost.push(etiqueta);
  return FILTRO_PAIS;
}

/** una corrida de runReport ya desarmada en filas simples, siempre solo México
 *  y, con `paginar`, completa (GA4 corta en `limit` y dice en `rowCount` cuántas había) */
async function reporte(tk, prop, cuerpo) {
  const c = Object.assign({}, cuerpo);
  delete c.paginar;
  const base = filtroBase(c, cuerpo.etiqueta || (c.dimensions || []).map((d) => d.name).join('+'));
  delete c.etiqueta;
  c.dimensionFilter = c.dimensionFilter ? { andGroup: { expressions: [base, c.dimensionFilter] } } : base;
  let filas = [], offset = 0;
  for (;;) {
    const j = await api(ga4Url(prop), tk, Object.assign({}, c, offset ? { offset } : {}));
    const r = (j.rows || []).map(filaGA4);
    filas = filas.concat(r);
    offset += r.length;
    if (!cuerpo.paginar || !r.length || offset >= (j.rowCount || 0)) break;
  }
  return filas;
}

const fechaGA4 = (d) => d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);

/* ───────── lo que entró desde un host local ─────────
 * La tabla de eventos de `hechos` gasta 8 dimensiones y con país + host serían
 * 10, o sea una por encima del tope: es la ÚNICA consulta que no puede
 * descartar el tráfico local dentro de la propia pregunta a GA4 (ver
 * `filtroBase`). Y es justo donde se ve: el 1-dic-2026 una auditoría de los
 * enlaces de afiliado abrió la copia local del sitio y dejó 434 clics a tienda
 * falsos ese día, 454 en total con los de otras páginas, mientras el resto del
 * tablero —que sí filtra por host— enseñaba 42.
 *
 * Así que se piden aparte y se RESTAN fila por fila. Caben seis dimensiones
 * (fecha, canal, fuente, entrada, evento, página = 8 con país y host), que son
 * las de la tabla menos ciudad y estado; eso deja la resta ambigua solo entre
 * las ciudades de una misma combinación, que en la práctica es una sola
 * (comprobado: todo el tráfico local de los 90 días viene de una ciudad). Lo
 * que no encuentre fila a la que restarse se reporta en `noEmparejados` en vez
 * de perderse: dar por limpia una cifra que no lo está es peor que decirlo. */
async function eventosLocales(tk, prop, desde, hasta) {
  const soloLocal = { andGroup: { expressions: [FILTRO_PAIS, SOLO_LOCAL] } };
  const evs = await api(ga4Url(prop), tk, {
    dateRanges: [{ startDate: desde, endDate: hasta }],
    dimensions: ['date', 'sessionDefaultChannelGroup', 'sessionSource', 'landingPage', 'eventName', 'pagePath'].map((name) => ({ name })),
    metrics: [{ name: 'eventCount' }, { name: 'activeUsers' }],
    dimensionFilter: soloLocal, limit: 50000
  });
  const donde = await api(ga4Url(prop), tk, {
    dateRanges: [{ startDate: desde, endDate: hasta }],
    dimensions: ['hostName', 'city', 'region'].map((name) => ({ name })),
    metrics: [{ name: 'eventCount' }],
    dimensionFilter: soloLocal, limit: 500
  });
  return {
    filas: (evs.rows || []).map(filaGA4).map((f) => ({
      fecha: fechaGA4(f.dims[0]), canal: f.dims[1], fuente: f.dims[2],
      entrada: f.dims[3] || '(not set)', evento: f.dims[4], pagina: f.dims[5] || '(not set)',
      conteo: f.mets[0], usuarios: f.mets[1]
    })),
    hosts: Array.from(new Set((donde.rows || []).map(filaGA4).map((f) => f.dims[0]))),
    ciudades: Array.from(new Set((donde.rows || []).map(filaGA4).map((f) => f.dims[1] + ', ' + f.dims[2])))
  };
}

/** resta de `filasEv` (índices de diccionario) los eventos del host local y
 *  cuenta lo quitado; devuelve el reporte y las filas que sobreviven */
function restarLocales(filasEv, local, idx) {
  const clave = (a) => a.join('|');
  const mapa = new Map();
  filasEv.forEach((r) => {
    const k = clave([r[0], r[1], r[2], r[3], r[6], r[7]]);
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push(r);
  });
  const rep = { hosts: local.hosts, ciudades: local.ciudades, eventos: 0, usuarios: 0, filas: 0, porEvento: {}, porFecha: {}, noEmparejados: [] };
  for (const L of local.filas) {
    if (EV_RUIDO.includes(L.evento)) continue;     // esos nunca entran a la tabla
    const ids = [idx.fecha.get(L.fecha), idx.canal.get(L.canal), idx.fuente.get(L.fuente),
      idx.entrada.get(L.entrada), idx.evento.get(L.evento), idx.pagina.get(L.pagina)];
    const cand = ids.some((x) => x === undefined) ? [] : (mapa.get(clave(ids)) || []);
    let falta = L.conteo, faltaU = L.usuarios;
    for (const r of cand) {
      if (falta <= 0) break;
      const q = Math.min(r[8], falta);
      r[8] -= q; falta -= q; rep.eventos += q;
      const qu = Math.min(r[9], faltaU);
      r[9] -= qu; faltaU -= qu; rep.usuarios += qu;
      rep.porEvento[L.evento] = (rep.porEvento[L.evento] || 0) + q;
      rep.porFecha[L.fecha] = (rep.porFecha[L.fecha] || 0) + q;
    }
    if (falta > 0) rep.noEmparejados.push({ fecha: L.fecha, evento: L.evento, pagina: L.pagina, restante: falta });
  }
  const vivas = filasEv.filter((r) => r[8] > 0);
  rep.filas = filasEv.length - vivas.length;
  return { rep, filas: vivas };
}

/* ───────── recorridos: la visita minuto a minuto ─────────
 * Las filas de 30 días con el MINUTO de cada evento. GA4 no da identificador de
 * usuario ni de sesión (eso es BigQuery), así que la visita se reconstruye en el
 * Centro agrupando por origen + ciudad + dispositivo y cortando en cada
 * `session_start` o tras 30 minutos sin nada, que es la regla de sesión de GA4.
 * Siete dimensiones + país + host = 9, el tope exacto: por eso aquí no cabe el
 * canal (se deduce de la fuente) ni la página de entrada (es la primera del
 * recorrido). */
async function recorridosGA4(tk, prop, hoy) {
  const v = ventanas(hoy, DIAS_RECORRIDOS);
  const filas = await reporte(tk, prop, {
    dateRanges: [{ startDate: v.desde, endDate: v.hasta }],
    dimensions: ['dateHourMinute', 'sessionSource', 'city', 'region', 'deviceCategory', 'eventName', 'pagePath'].map((name) => ({ name })),
    metrics: [{ name: 'eventCount' }],
    dimensionFilter: { notExpression: { filter: { fieldName: 'eventName', inListFilter: { values: EV_RUIDO_REC } } } },
    orderBys: [{ dimension: { dimensionName: 'dateHourMinute' } }],
    limit: 50000, paginar: true, etiqueta: 'recorridos'
  });
  const nombres = ['fuente', 'ciudad', 'estado', 'dispositivo', 'evento', 'pagina'];
  const dic = {}, idx = {};
  nombres.forEach((n) => { dic[n] = []; idx[n] = new Map(); });
  const id = (n, val) => {
    const m = idx[n];
    if (!m.has(val)) { m.set(val, dic[n].length); dic[n].push(val); }
    return m.get(val);
  };
  const out = filas.map((f) => {
    const t = f.dims[0];   // AAAAMMDDHHMM
    return [fechaGA4(t.slice(0, 8)), Number(t.slice(8, 10)) * 60 + Number(t.slice(10, 12)),
      id('fuente', f.dims[1]), id('ciudad', f.dims[2] === '(not set)' ? '(sin ciudad)' : f.dims[2]),
      id('estado', nombreEstado(f.dims[3])), id('dispositivo', f.dims[4]),
      id('evento', f.dims[5]), id('pagina', f.dims[6] || '(not set)'), f.mets[0]];
  });
  const fechas = [];
  const iF = new Map();
  out.forEach((r) => { if (!iF.has(r[0])) { iF.set(r[0], fechas.length); fechas.push(r[0]); } r[0] = iF.get(r[0]); });
  return {
    desde: v.desde, hasta: v.hasta, pais: PAIS_GA4, dias: DIAS_RECORRIDOS,
    fechas, dic,
    columnas: ['fecha', 'minuto', 'fuente', 'ciudad', 'estado', 'dispositivo', 'evento', 'pagina', 'conteo'],
    filas: out,
    corteMin: 30,                                  // la regla de sesión de GA4
    marcaInicio: ['session_start', 'first_visit']  // los eventos que abren una visita
  };
}

/** las filas que filtra el Centro: sesiones y eventos de los últimos DIAS_HECHOS días */
async function hechosGA4(tk, prop, hoy) {
  const v = ventanas(hoy, DIAS_HECHOS);
  const rango = [{ startDate: v.desde, endDate: v.hasta }];
  const DIMS = ['date', 'sessionDefaultChannelGroup', 'sessionSource', 'landingPage', 'city', 'region'];
  const ses = await reporte(tk, prop, {
    dateRanges: rango,
    dimensions: DIMS.concat(['deviceCategory']).map((name) => ({ name })),
    metrics: ['sessions', 'activeUsers', 'screenPageViews', 'engagedSessions', 'newUsers'].map((name) => ({ name })),
    limit: 50000, paginar: true
  });
  const evs = await reporte(tk, prop, {
    dateRanges: rango,
    dimensions: DIMS.concat(['eventName', 'pagePath']).map((name) => ({ name })),
    metrics: [{ name: 'eventCount' }, { name: 'activeUsers' }],
    dimensionFilter: { notExpression: { filter: { fieldName: 'eventName', inListFilter: { values: EV_RUIDO } } } },
    limit: 50000, paginar: true, etiqueta: 'hechos:eventos'
  });
  // un diccionario COMPARTIDO: el mismo índice significa lo mismo en las dos
  // tablas, así que un filtro del Centro se aplica igual a sesiones y a eventos
  const nombres = ['fecha', 'canal', 'fuente', 'entrada', 'ciudad', 'estado', 'dispositivo', 'evento', 'pagina'];
  const dic = {}, idx = {};
  nombres.forEach((n) => { dic[n] = []; idx[n] = new Map(); });
  const id = (n, val) => {
    const m = idx[n];
    if (!m.has(val)) { m.set(val, dic[n].length); dic[n].push(val); }
    return m.get(val);
  };
  const comunes = (f) => [id('fecha', fechaGA4(f.dims[0])), id('canal', f.dims[1]), id('fuente', f.dims[2]),
    id('entrada', f.dims[3] || '(not set)'), id('ciudad', f.dims[4] + '|' + f.dims[5]), id('estado', f.dims[5])];
  const filasSes = ses.map((f) => comunes(f).concat([id('dispositivo', f.dims[6])], f.mets));
  let filasEv = evs.map((f) => comunes(f).concat([id('evento', f.dims[6]), id('pagina', f.dims[7] || '(not set)')], f.mets));

  /* la tabla de sesiones ya salió filtrada por host en la consulta; la de eventos
     no cabe (ver `eventosLocales`), así que se le resta aquí */
  const local = await eventosLocales(tk, prop, v.desde, v.hasta);
  const quitado = restarLocales(filasEv, local, idx);
  filasEv = quitado.filas;
  /* ya está limpia: que no siga anunciándose como «sin filtrar por host» */
  const iEtq = sinFiltrarHost.indexOf('hechos:eventos');
  if (iEtq >= 0) sinFiltrarHost.splice(iEtq, 1);

  // la ciudad viaja como 'ciudad|estado' (Guadalupe hay dos); aquí se resuelve
  // su punto en el mapa y su nombre para mostrar
  const geo = dic.ciudad.map((k) => {
    const [c, e] = k.split('|');
    const u = ubicar(c, e);
    return {
      ciudad: c === '(not set)' ? '(sin ciudad)' : c, estado: nombreEstado(e),
      lat: u ? u[0] : null, lon: u ? u[1] : null, precision: u ? u[2] : null
    };
  });
  dic.estado = dic.estado.map(nombreEstado);
  return {
    desde: v.desde, hasta: v.hasta, pais: PAIS_GA4,
    dic, geo, excluidoLocal: quitado.rep,
    sesiones: {
      columnas: ['fecha', 'canal', 'fuente', 'entrada', 'ciudad', 'estado', 'dispositivo', 'sesiones', 'usuarios', 'vistas', 'conInteraccion', 'nuevos'],
      filas: filasSes
    },
    eventos: {
      columnas: ['fecha', 'canal', 'fuente', 'entrada', 'ciudad', 'estado', 'evento', 'pagina', 'conteo', 'usuarios'],
      filas: filasEv
    },
    eventosTienda: { ml: EV_ML, amazon: EV_AMZ, honor: EV_HONOR, temu: EV_TEMU, xiaomi: EV_XIAOMI, lentesworld: EV_LW, leads: EV_LEAD, altas: EV_ALTA, altasOk: EV_ALTA_OK, esimBanner: EV_ESIM_BANNER, pushOk: EV_PUSH_OK, pushToque: EV_PUSH_TOQUE }
  };
}

/* CAMPAÑAS (30-dic-2026). Un enlace con UTM —el de una historia de Instagram, el
 * de un correo de aviso— llega a GA4 con su campaña, su fuente, su medio y su
 * contenido, pero `hechos` no puede llevarlos: va en el tope de dimensiones. Así
 * que viajan aparte, por día, con las sesiones y los clics a tienda de cada una.
 * Solo lo que trae campaña de verdad: «(not set)», «(direct)», «(organic)» y
 * «(referral)» son lo que GA4 escribe cuando NO hay utm_campaign. */
const SIN_CAMPANA = ['(not set)', '(direct)', '(organic)', '(referral)', ''];
/* y cualquier nombre entre paréntesis lo puso GA4, no un enlace nuestro: «(ai-assistant)» es ChatGPT */
const sinCampana = (n) => SIN_CAMPANA.includes(n) || /^\(.*\)$/.test(n);
async function campanasGA4(tk, prop, hoy) {
  const v = ventanas(hoy, DIAS_HECHOS);
  const rango = [{ startDate: v.desde, endDate: v.hasta }];
  const DIMS = ['date', 'sessionCampaignName', 'sessionSource', 'sessionMedium', 'sessionManualAdContent'];
  const conCampana = { notExpression: { filter: { fieldName: 'sessionCampaignName', inListFilter: { values: SIN_CAMPANA.filter(Boolean) } } } };
  const ses = await reporte(tk, prop, {
    dateRanges: rango,
    dimensions: DIMS.map((name) => ({ name })),
    metrics: ['sessions', 'activeUsers', 'engagedSessions'].map((name) => ({ name })),
    dimensionFilter: conCampana,
    limit: 50000, paginar: true, etiqueta: 'campanas:sesiones'
  });
  const tienda = EV_ML.concat(EV_AMZ, EV_HONOR, EV_TEMU, EV_XIAOMI, EV_LW);
  const evs = await reporte(tk, prop, {
    dateRanges: rango,
    dimensions: DIMS.concat(['eventName']).map((name) => ({ name })),
    metrics: [{ name: 'eventCount' }],
    dimensionFilter: { andGroup: { expressions: [conCampana, { filter: { fieldName: 'eventName', inListFilter: { values: tienda } } }] } },
    limit: 50000, paginar: true, etiqueta: 'campanas:clics'
  });
  const limpio = (x) => (x === '(not set)' ? '' : x || '');
  const por = new Map();
  const fila = (d) => {
    const k = d.slice(0, 5).join('\u0001');
    if (!por.has(k)) por.set(k, [fechaGA4(d[0]), d[1], limpio(d[2]), limpio(d[3]), limpio(d[4]), 0, 0, 0, 0]);
    return por.get(k);
  };
  ses.forEach((f) => { if (sinCampana(f.dims[1])) return; const r = fila(f.dims); r[5] += f.mets[0]; r[6] += f.mets[1]; r[7] += f.mets[2]; });
  evs.forEach((f) => { if (sinCampana(f.dims[1])) return; fila(f.dims)[8] += f.mets[0]; });
  return {
    desde: v.desde, hasta: v.hasta,
    columnas: ['fecha', 'campana', 'fuente', 'medio', 'contenido', 'sesiones', 'usuarios', 'conInteraccion', 'clics'],
    filas: Array.from(por.values()).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : b[5] - a[5]))
  };
}

/** totales de un rango: usuarios, sesiones, vistas y los eventos que importan */
async function totalesGA4(tk, prop, desde, hasta) {
  const base = await reporte(tk, prop, {
    dateRanges: [{ startDate: desde, endDate: hasta }],
    metrics: [{ name: 'activeUsers' }, { name: 'sessions' }, { name: 'screenPageViews' }, { name: 'eventCount' }],
    keepEmptyRows: true
  });
  const m = base[0] ? base[0].mets : [0, 0, 0, 0];
  const evs = await reporte(tk, prop, {
    dateRanges: [{ startDate: desde, endDate: hasta }],
    dimensions: [{ name: 'eventName' }],
    metrics: [{ name: 'eventCount' }],
    limit: 200
  });
  const porEvento = {};
  evs.forEach((f) => { porEvento[f.dims[0]] = f.mets[0]; });
  const suma = (lista) => lista.reduce((a, n) => a + (porEvento[n] || 0), 0);
  const clicsML = suma(EV_ML), clicsAmz = suma(EV_AMZ), clicsHonor = suma(EV_HONOR), clicsTemu = suma(EV_TEMU), clicsXiaomi = suma(EV_XIAOMI), clicsLentesworld = suma(EV_LW);
  return {
    desde, hasta,
    usuarios: m[0], sesiones: m[1], vistas: m[2], eventos: m[3],
    clicsML, clicsAmz, clicsHonor, clicsTemu, clicsXiaomi, clicsLentesworld, clicsTienda: clicsML + clicsAmz + clicsHonor + clicsTemu + clicsXiaomi + clicsLentesworld,
    leads: suma(EV_LEAD),
    altas: suma(EV_ALTA), altasOk: suma(EV_ALTA_OK),
    porEvento
  };
}

/* EXACTOS (28-nov-2026). Las filas de `hechos` se suman en el navegador, y los
 * usuarios NO se pueden sumar: quien volvió otro día, o entró por dos páginas,
 * cuenta dos veces. Por eso el tablero salía ~15-20% arriba de GA4. Aquí se le
 * pregunta a GA4 el número de verdad para cada periodo que el Centro sabe
 * nombrar —7 y 28 días (y los anteriores), los 90 días, cada semana lunes-domingo
 * y cada mes— en total y por canal, fuente, estado y dispositivo. Con un filtro
 * de una de esas dimensiones (o ninguno) el Centro enseña la cifra de GA4; con
 * más filtros, la suma por fila corregida por el cociente exacto/suma de ese
 * periodo. "Usuarios" es `activeUsers`, el que enseña GA4 en sus informes. */
const MET_EXACTAS = ['activeUsers', 'newUsers', 'sessions', 'engagedSessions', 'screenPageViews'];
const DIMS_EXACTAS = { canal: 'sessionDefaultChannelGroup', fuente: 'sessionSource', estado: 'region', dispositivo: 'deviceCategory' };

function periodosExactos(hoy, desdeHechos) {
  const out = [], fin = iso(hoy);
  const pon = (id, desde, hasta) => { if (desde <= hasta) out.push({ id, desde, hasta }); };
  for (const n of [7, 28]) {
    const v = ventanas(hoy, n);
    pon('d' + n, v.desde, v.hasta);
    pon('d' + n + 'prev', v.prevDesde, v.prevHasta);
  }
  pon('d90', desdeHechos, fin);
  // semanas de lunes a domingo; la que va en curso termina hoy
  const d = new Date(fin + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  for (;;) {
    const lun = iso(d), dom = iso(menos(d, -6));
    if (lun < desdeHechos) break;
    pon('s' + lun, lun, dom > fin ? fin : dom);
    d.setUTCDate(d.getUTCDate() - 7);
  }
  // meses; el que va en curso termina hoy
  let m = new Date(fin.slice(0, 8) + '01T00:00:00Z');
  for (;;) {
    const ini = iso(m);
    if (ini < desdeHechos) break;
    const sig = new Date(m); sig.setUTCMonth(sig.getUTCMonth() + 1);
    const ult = iso(menos(sig, 1));
    pon('m' + ini.slice(0, 7), ini, ult > fin ? fin : ult);
    m.setUTCMonth(m.getUTCMonth() - 1);
  }
  return out;
}

/** runReport con varios rangos de fechas a la vez (GA4 admite 4): devuelve,
 *  por índice de rango, un mapa valor-de-dimensión → métricas */
async function porRangos(tk, prop, rangos, dim) {
  const cuerpo = {
    dateRanges: rangos.map((r) => ({ startDate: r.desde, endDate: r.hasta })),
    metrics: MET_EXACTAS.map((name) => ({ name })),
    dimensionFilter: filtroBase({ dimensions: dim ? [{ name: dim }] : [] }, 'exactos:' + (dim || "total")), limit: 10000
  };
  if (dim) cuerpo.dimensions = [{ name: dim }];
  const j = await api(ga4Url(prop), tk, cuerpo);
  const hs = (j.dimensionHeaders || []).map((h) => h.name);
  const iR = hs.indexOf('dateRange'), iD = dim ? hs.indexOf(dim) : -1;
  const res = rangos.map(() => ({}));
  (j.rows || []).forEach((f) => {
    const dv = (f.dimensionValues || []).map((x) => x.value);
    const ri = iR >= 0 ? Number(String(dv[iR]).replace('date_range_', '')) : 0;
    const k = iD >= 0 ? dv[iD] : '_';
    res[ri][k] = (f.metricValues || []).map((m) => Number(m.value) || 0);
  });
  return res;
}

async function exactosGA4(tk, prop, hoy, desdeHechos) {
  const per = periodosExactos(hoy, desdeHechos);
  for (let i = 0; i < per.length; i += 4) {
    const lote = per.slice(i, i + 4);
    const tot = await porRangos(tk, prop, lote, null);
    lote.forEach((p, k) => { p.t = tot[k]._ || [0, 0, 0, 0, 0]; p.d = {}; });
    for (const [clave, dim] of Object.entries(DIMS_EXACTAS)) {
      const r = await porRangos(tk, prop, lote, dim);
      lote.forEach((p, k) => {
        const m = {};
        Object.entries(r[k]).forEach(([val, mets]) => { m[clave === 'estado' ? nombreEstado(val) : val] = mets; });
        p.d[clave] = m;
      });
    }
  }
  return { metricas: ['usuarios', 'nuevos', 'sesiones', 'conInteraccion', 'vistas'], periodos: per };
}

async function traerGA4(tk, hoy) {
  const prop = await propiedadGA4(tk);
  const out = {
    propiedad: prop.id, nombre: prop.nombre, medicion: MEASUREMENT_ID,
    pais: PAIS_GA4, periodos: {}, serie: [], paginas: [], fuentes: [], eventos: [], hechos: null
  };

  for (const n of [7, 28]) {
    const v = ventanas(hoy, n);
    const act = await totalesGA4(tk, prop.id, v.desde, v.hasta);
    const ant = await totalesGA4(tk, prop.id, v.prevDesde, v.prevHasta);
    out.periodos[n + 'd'] = { dias: n, actual: act, previo: ant };
  }

  // serie diaria exacta de los 90 días de `hechos`: el Centro la usa para la gráfica sin filtros y
  // para ajustar las sumas por fila de cada día (ver `exactosGA4`)
  const vs = ventanas(hoy, DIAS_HECHOS);
  const serie = await reporte(tk, prop.id, {
    dateRanges: [{ startDate: vs.desde, endDate: vs.hasta }],
    dimensions: [{ name: 'date' }],
    metrics: ['activeUsers', 'sessions', 'screenPageViews', 'newUsers', 'engagedSessions'].map((name) => ({ name })),
    orderBys: [{ dimension: { dimensionName: 'date' } }],
    limit: 400
  });
  const serieEv = await reporte(tk, prop.id, {
    dateRanges: [{ startDate: vs.desde, endDate: vs.hasta }],
    dimensions: [{ name: 'date' }, { name: 'eventName' }],
    metrics: [{ name: 'eventCount' }],
    dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: [].concat(EV_ML, EV_AMZ, EV_HONOR, EV_TEMU, EV_XIAOMI, EV_LW) } } },
    limit: 1000
  });
  const clicsDia = {};
  serieEv.forEach((f) => { clicsDia[f.dims[0]] = (clicsDia[f.dims[0]] || 0) + f.mets[0]; });
  out.serie = serie.map((f) => {
    const d = f.dims[0];
    return {
      fecha: d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8),
      usuarios: f.mets[0], sesiones: f.mets[1], vistas: f.mets[2], nuevos: f.mets[3], conInteraccion: f.mets[4],
      clicsTienda: clicsDia[d] || 0
    };
  });

  const v28 = ventanas(hoy, 28);
  const pags = await reporte(tk, prop.id, {
    dateRanges: [{ startDate: v28.desde, endDate: v28.hasta }],
    dimensions: [{ name: 'pagePath' }],
    metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }],
    orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
    limit: 30
  });
  out.paginas = pags.map((f) => ({ ruta: f.dims[0], vistas: f.mets[0], usuarios: f.mets[1] }));

  const fuentes = await reporte(tk, prop.id, {
    dateRanges: [{ startDate: v28.desde, endDate: v28.hasta }],
    dimensions: [{ name: 'sessionDefaultChannelGroup' }],
    metrics: [{ name: 'sessions' }, { name: 'activeUsers' }],
    orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
    limit: 15
  });
  out.fuentes = fuentes.map((f) => ({ fuente: f.dims[0], sesiones: f.mets[0], usuarios: f.mets[1] }));

  // eventos: el periodo actual contra el anterior, para ver qué se movió
  const a = out.periodos['28d'].actual.porEvento, b = out.periodos['28d'].previo.porEvento;
  const nombres = Array.from(new Set(Object.keys(a).concat(Object.keys(b))));
  out.eventos = nombres.map((n) => ({ evento: n, conteo: a[n] || 0, previo: b[n] || 0, clave: EV_CLAVE.indexOf(n) >= 0 }))
    .sort((x, y) => y.conteo - x.conteo);

  out.hechos = await hechosGA4(tk, prop.id, hoy);
  out.exactos = await exactosGA4(tk, prop.id, hoy, out.hechos.desde);
  out.recorridos = await recorridosGA4(tk, prop.id, hoy);
  /* las campañas son un extra: si esa consulta falla, el resto de la analítica sale igual */
  try { out.campanas = await campanasGA4(tk, prop.id, hoy); } catch (e) { out.campanasError = String(e && e.message || e).slice(0, 300); }

  // el desglose completo ya viajó en `eventos`; no hace falta duplicarlo
  for (const k of Object.keys(out.periodos)) {
    delete out.periodos[k].actual.porEvento;
    delete out.periodos[k].previo.porEvento;
  }
  return out;
}

/* ───────── Search Console ───────── */
async function sitioGSC(tk) {
  if (process.env.GSC_SITE) return process.env.GSC_SITE;
  const j = await api('https://www.googleapis.com/webmasters/v3/sites', tk);
  const sitios = (j.siteEntry || []).map((s) => s.siteUrl);
  if (!sitios.length) throw new Error('La cuenta de servicio no ve ningún sitio en Search Console: falta agregarla como usuario de la propiedad');
  const mios = sitios.filter((s) => s.indexOf(DOMINIO) >= 0);
  if (!mios.length) throw new Error('Ningún sitio visible es ' + DOMINIO + ' (vistos: ' + sitios.join(', ') + ')');
  // la propiedad de dominio cubre www y http, así que gana si existe
  return mios.find((s) => s.startsWith('sc-domain:')) || mios[0];
}

/** siempre solo México, como GA4 (ver la cabecera) */
async function consultaGSC(tk, sitio, cuerpo) {
  const url = 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(sitio) + '/searchAnalytics/query';
  const c = Object.assign({}, cuerpo, {
    dimensionFilterGroups: [{ filters: [{ dimension: 'country', operator: 'equals', expression: PAIS_GSC }] }]
  });
  const j = await api(url, tk, c);
  return j.rows || [];
}

function totalGSC(filas, desde, hasta) {
  let clics = 0, imp = 0, posPond = 0;
  filas.forEach((r) => { clics += r.clicks; imp += r.impressions; posPond += r.position * r.impressions; });
  return {
    desde, hasta, clics, impresiones: imp,
    ctr: imp ? clics / imp : 0,
    posicion: imp ? posPond / imp : 0
  };
}

async function traerGSC(tk, hoy) {
  const sitio = await sitioGSC(tk);
  const fin = menos(hoy, RETRASO_GSC);
  const out = { sitio, pais: PAIS_GSC, retrasoDias: RETRASO_GSC, periodos: {}, semanas: [], serieDias: [], consultas: [], paginas: [] };

  for (const n of [7, 28]) {
    const v = ventanas(fin, n);
    const act = await consultaGSC(tk, sitio, { startDate: v.desde, endDate: v.hasta, dimensions: ['date'], rowLimit: 100 });
    const ant = await consultaGSC(tk, sitio, { startDate: v.prevDesde, endDate: v.prevHasta, dimensions: ['date'], rowLimit: 100 });
    out.periodos[n + 'd'] = {
      dias: n,
      actual: totalGSC(act, v.desde, v.hasta),
      previo: totalGSC(ant, v.prevDesde, v.prevHasta)
    };
  }

  // 12 semanas de serie diaria, agrupadas por semana que empieza en lunes
  const v84 = ventanas(fin, 84);
  const dias = await consultaGSC(tk, sitio, { startDate: v84.desde, endDate: v84.hasta, dimensions: ['date'], rowLimit: 200 });
  const lunes = (f) => {
    const d = new Date(f + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return iso(d);
  };
  const sem = {};
  dias.forEach((r) => {
    const k = lunes(r.keys[0]);
    const s = sem[k] || (sem[k] = { semana: k, clics: 0, impresiones: 0, posPond: 0 });
    s.clics += r.clicks; s.impresiones += r.impressions; s.posPond += r.position * r.impressions;
  });
  out.semanas = Object.keys(sem).sort().map((k) => {
    const s = sem[k];
    return {
      semana: s.semana, clics: s.clics, impresiones: s.impresiones,
      ctr: s.impresiones ? s.clics / s.impresiones : 0,
      posicion: s.impresiones ? s.posPond / s.impresiones : 0
    };
  });
  out.serieDias = dias.map((r) => ({ fecha: r.keys[0], clics: r.clicks, impresiones: r.impressions }))
    .sort((a, b) => (a.fecha < b.fecha ? -1 : 1));

  const v28 = ventanas(fin, 28);
  const base = { startDate: v28.desde, endDate: v28.hasta, rowLimit: 40 };
  const cons = await consultaGSC(tk, sitio, Object.assign({}, base, { dimensions: ['query'] }));
  out.consultas = cons.map((r) => ({ consulta: r.keys[0], clics: r.clicks, impresiones: r.impressions, ctr: r.ctr, posicion: r.position }));
  const pags = await consultaGSC(tk, sitio, Object.assign({}, base, { dimensions: ['page'] }));
  out.paginas = pags.map((r) => ({
    url: r.keys[0], ruta: r.keys[0].replace(/^https?:\/\/[^/]+/, ''),
    clics: r.clicks, impresiones: r.impressions, ctr: r.ctr, posicion: r.position
  }));
  return out;
}

/* ───────── corrida ───────── */
const hoy = new Date(iso(new Date()) + 'T00:00:00Z');
const salida = { generado: new Date().toISOString(), estado: 'ok', ga4: null, gsc: null, errores: [] };

let sa = null;
try { sa = cuentaServicio(); }
catch (e) { salida.errores.push({ donde: 'credencial', mensaje: e.message }); }

if (!sa) {
  salida.estado = 'sin-credencial';
  if (!salida.errores.length) {
    salida.errores.push({ donde: 'credencial', mensaje: 'Falta GOOGLE_SERVICE_ACCOUNT_JSON (o scripts/.google-sa.json en la máquina)' });
  }
} else {
  if (SOLO !== 'gsc') {
    try {
      const tk = await token(sa, ['https://www.googleapis.com/auth/analytics.readonly']);
      salida.ga4 = await traerGA4(tk, hoy);
    } catch (e) { salida.errores.push({ donde: 'ga4', mensaje: e.message }); }
  }
  if (SOLO !== 'ga4') {
    try {
      const tk = await token(sa, ['https://www.googleapis.com/auth/webmasters.readonly']);
      salida.gsc = await traerGSC(tk, hoy);
    } catch (e) { salida.errores.push({ donde: 'gsc', mensaje: e.message }); }
  }
  if (!salida.ga4 && !salida.gsc) salida.estado = 'error';
  else if (salida.errores.length) salida.estado = 'parcial';
}

/* Qué consultas se quedaron sin el filtro de host por el tope de 9 dimensiones.
   Viaja en el JSON para que el Centro pueda decirlo en pantalla en vez de
   enseñar una cifra sucia como si estuviera limpia. */
if (sinFiltrarHost.length) salida.sinFiltrarHost = sinFiltrarHost.slice();

/* resumen corto: es lo que el Planificador usa como KPI de la semana sin tener
   que volver a sumar nada */
const pct = (a, b) => (b ? (a - b) / b : null);
if (salida.ga4 || salida.gsc) {
  const g = salida.ga4 && salida.ga4.periodos['7d'];
  const s = salida.gsc && salida.gsc.periodos['7d'];
  salida.semana = {
    desde: (g && g.actual.desde) || (s && s.actual.desde) || null,
    hasta: (g && g.actual.hasta) || (s && s.actual.hasta) || null,
    usuarios: g ? g.actual.usuarios : null,
    sesiones: g ? g.actual.sesiones : null,
    vistas: g ? g.actual.vistas : null,
    clicsTienda: g ? g.actual.clicsTienda : null,
    clicsML: g ? g.actual.clicsML : null,
    clicsAmz: g ? g.actual.clicsAmz : null,
    clicsHonor: g ? g.actual.clicsHonor : null,
    clicsTemu: g ? g.actual.clicsTemu : null,
    altas: g ? g.actual.altas : null,
    altasOk: g ? g.actual.altasOk : null,
    impresiones: s ? s.actual.impresiones : null,
    clicsBusqueda: s ? s.actual.clics : null,
    ctr: s ? s.actual.ctr : null,
    posicion: s ? s.actual.posicion : null,
    cambio: {
      usuarios: g ? pct(g.actual.usuarios, g.previo.usuarios) : null,
      clicsTienda: g ? pct(g.actual.clicsTienda, g.previo.clicsTienda) : null,
      altas: g ? pct(g.actual.altas, g.previo.altas) : null,
      altasOk: g ? pct(g.actual.altasOk, g.previo.altasOk) : null,
      impresiones: s ? pct(s.actual.impresiones, s.previo.impresiones) : null,
      clicsBusqueda: s ? pct(s.actual.clics, s.previo.clics) : null
    }
  };
}

/* legible, pero cada fila de `hechos` en UNA línea: con sangría completa el
   archivo pesaría diez veces más y el diff de cada día sería ilegible */
const txt = JSON.stringify(salida, null, 2)
  .replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g, (m, d) => '[' + d.replace(/\s+/g, '') + ']');
if (DRY) console.log(txt);
else {
  fs.writeFileSync(SALIDA, txt + '\n');
  console.log('Escrito ' + path.relative(RAIZ, SALIDA) + ' · estado ' + salida.estado);
}
salida.errores.forEach((e) => console.error('  ! ' + e.donde + ': ' + e.mensaje));
process.exit(salida.estado === 'error' ? 1 : 0);
