/* informe-precios.mjs — ¿están sirviendo de algo las páginas de /precios/?
 *
 * POR QUÉ EXISTE. Las páginas de producto son una APUESTA, no una previsión:
 * se publicaron 390 contra un punto de partida de 1 clic desde Google en 90
 * días. Una apuesta sin fecha de revisión se convierte sola en una creencia,
 * así que esto es el termómetro, y la regla se escribe ANTES de ver el
 * resultado para no moverla después:
 *
 *   · A los 15 y 30 días se mira y no se decide nada. Search Console tarda en
 *     indexar; leer una caída de la primera quincena como un veredicto sería
 *     leer ruido.
 *   · A los 45 días se decide: si NINGUNA página tiene impresiones, no se
 *     indexaron y hay que entender por qué antes de escribir una más. Si hay
 *     impresiones pero cero clics, se indexaron y no convencen: es cosa de
 *     título y descripción, no de publicar más. Si hay clics, se amplía.
 *
 * QUÉ MIDE, y qué NO puede medir. Search Console solo enseña páginas que
 * tuvieron alguna impresión, así que «páginas con impresiones» es lo más
 * cerca de «indexadas» que se puede estar sin la API de inspección de URLs
 * (que tiene cuota de 2.000 al día y pide una llamada por página). Una página
 * con 0 impresiones puede estar indexada y no haber salido nunca: por eso el
 * informe dice «con impresiones», no «indexadas», que sería afirmar de más.
 *
 * GSC CIERRA CON ~3 DÍAS DE RETRASO, así que la ventana termina en hoy-3; si
 * no, el último tramo siempre se vería cayendo. Todo va filtrado a México,
 * igual que `analitica.mjs`.
 *
 * Guarda cada corrida en `scripts/informe-precios.json` para poder comparar
 * con la anterior: sin eso, cada revisión sería una foto suelta.
 *
 * Uso:  node scripts/informe-precios.mjs [--dias=45] [--guardar]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cuentaServicio, token, api } from './_google-auth.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const SALIDA = path.join(DIR, 'informe-precios.json');
const RETRASO_GSC = 3;
const PAIS_GSC = 'mex';
const PREFIJO = '/precios/';

const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith('--' + n + '=')); return a ? a.split('=')[1] : d; };
const DIAS = Number(arg('dias', 45));
const GUARDAR = process.argv.includes('--guardar');

const iso = (d) => d.toISOString().slice(0, 10);
const menos = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() - n); return x; };
const n0 = (x) => (x || 0).toLocaleString('es-MX');

/** Cuántas páginas hay hoy en el sitio, por sección. */
function paginasEnDisco() {
  const base = path.join(RAIZ, 'precios');
  const out = {};
  if (!fs.existsSync(base)) return out;
  for (const sec of fs.readdirSync(base)) {
    const d = path.join(base, sec);
    if (!fs.statSync(d).isDirectory()) continue;
    out[sec] = fs.readdirSync(d).filter((s) => fs.existsSync(path.join(d, s, 'index.html'))).length;
  }
  return out;
}

async function gsc(tk, sitio, cuerpo) {
  const url = 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(sitio) + '/searchAnalytics/query';
  const filtros = [{ dimension: 'country', operator: 'equals', expression: PAIS_GSC }];
  if (cuerpo.soloPrecios !== false) filtros.push({ dimension: 'page', operator: 'contains', expression: PREFIJO });
  const c = Object.assign({}, cuerpo, { dimensionFilterGroups: [{ filters: filtros }] });
  delete c.soloPrecios;
  const j = await api(url, tk, c);
  return j.rows || [];
}

function suma(filas) {
  let clics = 0, imp = 0, pos = 0;
  for (const r of filas) { clics += r.clicks; imp += r.impressions; pos += r.position * r.impressions; }
  return { clics, impresiones: imp, ctr: imp ? clics / imp : 0, posicion: imp ? pos / imp : 0 };
}

async function ga4(tk, prop, desde, hasta) {
  const cuerpo = {
    dateRanges: [{ startDate: desde, endDate: hasta }],
    dimensions: [{ name: 'pagePath' }],
    metrics: [{ name: 'screenPageViews' }, { name: 'sessions' }],
    dimensionFilter: { andGroup: { expressions: [
      { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: PREFIJO } } },
      { filter: { fieldName: 'countryId', stringFilter: { value: 'MX' } } },
    ] } },
    limit: 200,
  };
  const j = await api('https://analyticsdata.googleapis.com/v1beta/' + prop + ':runReport', tk, cuerpo);
  return (j.rows || []).map((r) => ({
    ruta: r.dimensionValues[0].value,
    vistas: +r.metricValues[0].value,
    sesiones: +r.metricValues[1].value,
  }));
}

(async () => {
  const sa = cuentaServicio();
  if (!sa) {
    console.error('Falta la credencial (GOOGLE_SERVICE_ACCOUNT_JSON o scripts/.google-sa.json).');
    process.exit(1);
  }
  const an = JSON.parse(fs.readFileSync(path.join(DIR, 'analitica.json'), 'utf8'));
  const sitio = (an.gsc && an.gsc.sitio) || process.env.GSC_SITE;
  const prop = (an.ga4 && an.ga4.propiedad) || process.env.GA4_PROPERTY_ID;

  const tk = await token(sa, [
    'https://www.googleapis.com/auth/webmasters.readonly',
    'https://www.googleapis.com/auth/analytics.readonly',
  ]);

  const fin = menos(new Date(), RETRASO_GSC);
  const hasta = iso(fin), desde = iso(menos(fin, DIAS - 1));

  const porPagina = await gsc(tk, sitio, { startDate: desde, endDate: hasta, dimensions: ['page'], rowLimit: 1000 });
  const porConsulta = await gsc(tk, sitio, { startDate: desde, endDate: hasta, dimensions: ['query'], rowLimit: 100 });
  const todoElSitio = await gsc(tk, sitio, { startDate: desde, endDate: hasta, dimensions: ['date'], rowLimit: 500, soloPrecios: false });

  let vistas = [], errGa4 = null;
  try { vistas = await ga4(tk, prop, desde, hasta); } catch (e) { errGa4 = e.message; }

  const enDisco = paginasEnDisco();
  const totalDisco = Object.values(enDisco).reduce((a, b) => a + b, 0);
  const t = suma(porPagina);
  const sitioT = suma(todoElSitio);

  const informe = {
    generado: new Date().toISOString(),
    ventana: { desde, hasta, dias: DIAS, retrasoGSC: RETRASO_GSC },
    paginas: { enDisco: totalDisco, porSeccion: enDisco, conImpresiones: porPagina.length },
    gsc: { ...t, sitioCompleto: sitioT },
    top: porPagina.slice(0, 15).map((r) => ({
      ruta: String(r.keys[0]).replace(/^https?:\/\/[^/]+/, ''),
      impresiones: r.impressions, clics: r.clicks, posicion: Math.round(r.position * 10) / 10,
    })),
    consultas: porConsulta.slice(0, 20).map((r) => ({
      consulta: r.keys[0], impresiones: r.impressions, clics: r.clicks, posicion: Math.round(r.position * 10) / 10,
    })),
    ga4: errGa4 ? { error: errGa4 } : {
      paginasConVisita: vistas.length,
      vistas: vistas.reduce((a, b) => a + b.vistas, 0),
      sesiones: vistas.reduce((a, b) => a + b.sesiones, 0),
      top: vistas.sort((a, b) => b.vistas - a.vistas).slice(0, 10),
    },
  };

  /* La corrida anterior, para que cada revisión diga si subió o bajó. */
  let antes = null;
  if (fs.existsSync(SALIDA)) {
    try { antes = JSON.parse(fs.readFileSync(SALIDA, 'utf8')); } catch { /* vale, se trata como la primera */ }
  }

  console.log(`\nPÁGINAS DE PRECIO · ${desde} → ${hasta} (${DIAS} días, México)\n`);
  console.log(`  Publicadas            ${n0(totalDisco)}`);
  console.log(`  Con impresiones       ${n0(porPagina.length)}  (${totalDisco ? Math.round(porPagina.length / totalDisco * 100) : 0}% — es lo más cerca de «indexadas» que da la API)`);
  console.log(`  Impresiones           ${n0(t.impresiones)}`);
  console.log(`  Clics desde Google    ${n0(t.clics)}`);
  console.log(`  Posición media        ${t.impresiones ? t.posicion.toFixed(1) : '—'}`);
  console.log(`  El sitio entero       ${n0(sitioT.impresiones)} impresiones · ${n0(sitioT.clics)} clics`);
  if (sitioT.impresiones) console.log(`  Peso de /precios/     ${(t.impresiones / sitioT.impresiones * 100).toFixed(1)}% de las impresiones del sitio`);

  if (informe.ga4.error) console.log(`\n  ⚠ GA4 no respondió: ${informe.ga4.error}`);
  else console.log(`\n  Visitas (GA4)         ${n0(informe.ga4.vistas)} en ${n0(informe.ga4.paginasConVisita)} páginas · ${n0(informe.ga4.sesiones)} sesiones`);

  if (antes) {
    const d = (a, b) => { const v = (a || 0) - (b || 0); return (v > 0 ? '+' : '') + n0(v); };
    console.log(`\n  Contra la revisión del ${antes.generado.slice(0, 10)}:`);
    console.log(`    con impresiones ${d(porPagina.length, antes.paginas.conImpresiones)} · impresiones ${d(t.impresiones, antes.gsc.impresiones)} · clics ${d(t.clics, antes.gsc.clics)}`);
  } else {
    console.log('\n  (primera revisión: no hay con qué comparar todavía)');
  }

  if (informe.top.length) {
    console.log('\n  Las que más salen:');
    for (const p of informe.top.slice(0, 8)) console.log(`    ${String(p.impresiones).padStart(5)} imp · ${String(p.clics).padStart(3)} clics · pos ${String(p.posicion).padStart(5)}  ${p.ruta}`);
  }
  if (informe.consultas.length) {
    console.log('\n  Qué buscaron para llegar:');
    for (const q of informe.consultas.slice(0, 8)) console.log(`    ${String(q.impresiones).padStart(5)} imp · ${String(q.clics).padStart(3)} clics  «${q.consulta}»`);
  }

  /* El veredicto va escrito aquí, no lo pone quien lee el informe. */
  console.log('\n  LECTURA:');
  if (!porPagina.length) {
    console.log('    Ninguna página ha salido en una búsqueda todavía. Antes de los 45 días');
    console.log('    esto es NORMAL (Google tarda en indexar). A los 45 días ya no lo sería:');
    console.log('    querría decir que no se indexaron, y entonces toca entender por qué');
    console.log('    antes de escribir una sola página más.');
  } else if (!t.clics) {
    console.log('    Salen en búsquedas pero nadie entra. No es problema de publicar más:');
    console.log('    es el título y la descripción los que no convencen, o la posición es');
    console.log('    demasiado baja para que se vean. Ahí es donde hay que trabajar.');
  } else {
    console.log(`    Están trayendo gente: ${n0(t.clics)} clics desde Google. Ampliar a más`);
    console.log('    categorías tiene sentido; el techo con el filtro de hoy son ~914.');
  }
  console.log('');

  if (GUARDAR) {
    fs.writeFileSync(SALIDA, JSON.stringify(informe, null, 2) + '\n');
    console.log(`Escrito ${path.relative(RAIZ, SALIDA)}\n`);
  } else {
    console.log('(no se guardó; con --guardar se escribe informe-precios.json para comparar la próxima vez)\n');
  }
})().catch((e) => { console.error('Falló el informe: ' + e.message); process.exit(1); });
