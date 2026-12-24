/* Diagnóstico SEO de eSIM SIN filtro de país (23-dic-2026).
   analitica.mjs filtra todo a México a propósito; aquí se mira el mundo entero, solo para
   /esim/, /en/esim/ y /de/esim/. Solo lee: no escribe nada en el repo.
   Uso: node scripts/esim-seo-diagnostico.mjs [salida.json] */
import fs from 'node:fs';
import { cuentaServicio, token, api } from './_google-auth.mjs';
const sa = cuentaServicio();
if (!sa) { console.error('Sin credencial de Google'); process.exit(1); }
const iso = (d) => d.toISOString().slice(0, 10);
const hoy = new Date(), menos = (n) => { const x = new Date(hoy); x.setUTCDate(x.getUTCDate() - n); return iso(x); };
const out = {};

/* ── Search Console ── */
const tg = await token(sa, ['https://www.googleapis.com/auth/webmasters.readonly']);
const sites = (await api('https://www.googleapis.com/webmasters/v3/sites', tg)).siteEntry || [];
const sitio = (sites.map((s) => s.siteUrl).filter((s) => s.includes('comparalo.mx')).find((s) => s.startsWith('sc-domain:'))) || sites[0].siteUrl;
out.sitio = sitio;
const gsc = (c) => api('https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(sitio) + '/searchAnalytics/query', tg,
  Object.assign({ startDate: menos(90), endDate: menos(3), rowLimit: 1000 }, c)).then((j) => j.rows || []);
const esim = { dimension: 'page', operator: 'contains', expression: '/esim/' };
const G = (extra) => ({ dimensionFilterGroups: [{ filters: [esim].concat(extra || []) }] });
const fila = (r) => ({ k: r.keys, clics: r.clicks, imp: r.impressions, ctr: +r.ctr.toFixed(4), pos: +r.position.toFixed(1) });
out.gscTotalPais = (await gsc(Object.assign({ dimensions: ['country'] }, G()))).map(fila);
out.gscPaginas = (await gsc(Object.assign({ dimensions: ['page'] }, G()))).map(fila);
out.gscConsultas = (await gsc(Object.assign({ dimensions: ['query', 'country'], rowLimit: 2000 }, G()))).map(fila);
out.gscDispositivo = (await gsc(Object.assign({ dimensions: ['device'] }, G()))).map(fila);
/* todo el sitio por país, para comparar de dónde viene el tráfico orgánico */
out.gscSitioPais = (await gsc({ dimensions: ['country'] })).map(fila);

/* ── GA4, sin país ── */
const ta = await token(sa, ['https://www.googleapis.com/auth/analytics.readonly']);
const res = await api('https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200', ta);
let prop = null;
for (const a of res.accountSummaries || []) for (const p of a.propertySummaries || []) {
  const f = await api('https://analyticsadmin.googleapis.com/v1beta/' + p.property + '/dataStreams?pageSize=50', ta).catch(() => ({}));
  if ((f.dataStreams || []).some((s) => s.webStreamData && s.webStreamData.measurementId === 'G-9TKZ4ER13X')) prop = p.property;
}
out.propiedad = prop;
const noLocal = { notExpression: { filter: { fieldName: 'hostName', inListFilter: { values: ['localhost', '127.0.0.1', '::1'] } } } };
const ga = async (dims, mets, extra, limit = 250) => {
  const exprs = [noLocal].concat(extra || []);
  const j = await api('https://analyticsdata.googleapis.com/v1beta/' + prop + ':runReport', ta, {
    dateRanges: [{ startDate: '90daysAgo', endDate: 'today' }],
    dimensions: dims.map((name) => ({ name })), metrics: mets.map((name) => ({ name })),
    dimensionFilter: { andGroup: { expressions: exprs } }, limit, orderBys: [{ metric: { metricName: mets[0] }, desc: true }]
  });
  return (j.rows || []).map((r) => r.dimensionValues.map((d) => d.value).concat(r.metricValues.map((m) => Number(m.value))));
};
const rutaEsim = { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'CONTAINS', value: '/esim/' } } };
out.ga4SitioPais = await ga(['country'], ['sessions', 'activeUsers']);
out.ga4SitioPaisCanal = await ga(['country', 'sessionDefaultChannelGroup'], ['sessions'], null, 60);
out.ga4EsimPaginas = await ga(['pagePath'], ['screenPageViews', 'activeUsers'], [rutaEsim]);
out.ga4EsimPaisPagina = await ga(['country', 'pagePath'], ['screenPageViews'], [rutaEsim], 100);
out.ga4EsimFuente = await ga(['sessionDefaultChannelGroup', 'sessionSource'], ['sessions'], [rutaEsim], 60);
out.ga4EsimEntrada = await ga(['landingPage', 'sessionDefaultChannelGroup'], ['sessions'], [{ filter: { fieldName: 'landingPage', stringFilter: { matchType: 'CONTAINS', value: 'esim' } } }], 100);
out.ga4Eventos = await ga(['eventName', 'country'], ['eventCount'], [{ filter: { fieldName: 'eventName', stringFilter: { matchType: 'CONTAINS', value: 'esim' } } }], 60);
out.ga4Eventos2 = await ga(['eventName'], ['eventCount'], [{ filter: { fieldName: 'eventName', stringFilter: { matchType: 'CONTAINS', value: 'esim' } } }], 30);
fs.writeFileSync(process.argv[2] || 'esim-seo-diagnostico.json', JSON.stringify(out, null, 1));
console.log('ok', Object.keys(out).map((k) => k + ':' + (Array.isArray(out[k]) ? out[k].length : '')).join(' '));
