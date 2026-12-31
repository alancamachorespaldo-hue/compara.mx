#!/usr/bin/env node
/**
 * alertas-enviar.mjs — manda los avisos de "bajó de precio" (alertas, fase 2).
 *
 * Corre al final de precios-por-link.yml, cuando bajadas.json ya está al día.
 *
 * POR QUÉ ESTE REPARTO: el repo NO tiene la service_role de Supabase ni la
 * llave de Resend, y no las va a tener. Las credenciales viven en un solo
 * sitio —dentro de la Edge Function— y este script solo toca el timbre con una
 * clave compartida (ALERTAS_CRON_SECRET). Si el repo se filtrara, la lista de
 * correos seguiría fuera de alcance.
 *
 * Y AL REVÉS TAMBIÉN: aquí nunca entra un correo. La función contesta en
 * `seguidos` qué productos tiene alguien siguiendo, sin decir quién; este
 * script cruza eso con las bajadas del día y devuelve solo esos productos, ya
 * con su histórico. El repo es el sitio: un correo en un JSON del repo se
 * publicaría en comparalo.mx.
 *
 * Uso:
 *   node scripts/alertas-enviar.mjs            # en seco: dice a cuántos escribiría
 *   node scripts/alertas-enviar.mjs --aplicar  # manda de verdad
 *   node scripts/alertas-enviar.mjs --prueba=tu@correo.com   # un correo de prueba
 *                                                            # a esa direccion y nada mas
 *
 *   node scripts/alertas-enviar.mjs --solo-celular [--aplicar]  # solo notificaciones,
 *                                        # sin mandar un solo correo ni tocar el reporte
 *
 * Variables: ALERTAS_CRON_SECRET (obligatoria), ALERTAS_FN_URL (opcional).
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..');

const FN = process.env.ALERTAS_FN_URL || 'https://rrmojaeophhprkhrgevl.supabase.co/functions/v1/alertas';
const CLAVE = process.env.ALERTAS_CRON_SECRET || '';
const APLICAR = process.argv.includes('--aplicar');
const PRUEBA = (process.argv.find((a) => a.startsWith('--prueba=')) || '').slice(9).trim().toLowerCase();
const SOLO_CELULAR = process.argv.includes('--solo-celular');
const DIAS = 30;

const p = (...x) => join(RAIZ, ...x);
const leer = (ruta) => (existsSync(ruta) ? JSON.parse(readFileSync(ruta, 'utf8')) : null);

async function api(accion, extra = {}) {
  const r = await fetch(FN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accion, clave: CLAVE, ...extra }),
  });
  const txt = await r.text();
  let j = null;
  try { j = JSON.parse(txt); } catch { /* respuesta no-JSON: se reporta abajo */ }
  if (!r.ok || !j || !j.ok) throw new Error(`${accion}: HTTP ${r.status} ${txt.slice(0, 200)}`);
  return j;
}

/** Expande la serie comprimida (tramos + puntos de cambio) a días con precio.
    Un día fuera de los tramos es un hueco real —pausado, sin stock— y NO se
    interpola: la gráfica del correo debe poder tener agujeros. */
function expandir(serie, fechas) {
  const out = [];
  const tramos = serie.r || [], puntos = serie.p || [];
  let i = 0, precio = null;
  for (const f of fechas) {
    while (i < puntos.length && puntos[i][0] <= f) precio = puntos[i++][1];
    if (precio != null && tramos.some(([a, b]) => f >= a && f <= b)) out.push({ f, p: precio });
  }
  return out;
}

function main() {
  if (!CLAVE) {
    console.log('⚠ Falta ALERTAS_CRON_SECRET: no se manda nada.');
    console.log('  Ponla como secret del repo y como secret de la Edge Function (el MISMO valor).');
    process.exit(0);                  // no tumba el pipeline de precios
  }

  const bajadas = leer(p('assets', 'data', 'bajadas.json'));
  if (!bajadas || !bajadas.categorias) { console.log('⚠ No está bajadas.json; nada que avisar.'); process.exit(0); }

  const hist = leer(p('scripts', 'historico-precios.json')) || { fechas: [], series: {} };
  const fechas = (hist.fechas || []).slice(-DIAS);

  // Mapa página → claves de bajadas. El cruce por URL es el fiable: la clave con
  // la que el sitio guarda un favorito (favKey) NO siempre es la de categorias.js
  // —magnesio se guarda como `suplementos_magnesio`—, y la url de la página sí
  // viaja con cada alerta desde el principio.
  const { entradas } = require(p('scripts', 'categorias.js'));
  const porPagina = new Map();
  for (const [clave, info] of entradas()) {
    const url = '/' + String(info.file || '').replace(/index\.html$/, '');
    if (!porPagina.has(url)) porPagina.set(url, []);
    porPagina.get(url).push(clave);
  }

  const norm = (u) => {
    let s = String(u || '').trim();
    s = s.replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, '');
    if (!s.startsWith('/')) s = '/' + s;
    if (!s.endsWith('/')) s += '/';
    return s;
  };

  const indice = new Map();           // "clave|id" → bajada
  for (const [clave, lista] of Object.entries(bajadas.categorias)) {
    for (const b of lista || []) indice.set(clave + '|' + String(b.id), { ...b, _cat: clave });
  }

  // La FOTO del producto para el correo. Sale de los catálogos de `/avisos/`
  // (assets/data/avisos/<favKey>.json), que el mismo workflow acaba de escribir
  // unos pasos antes, y no de merged-admin.json: ahí la clave es la de la
  // página —la misma favKey con la que viaja la alerta— y el id es el del
  // array del HTML, que no siempre es el de la base. O sea, el único sitio
  // donde la pareja (favKey, id) que nos llega ya está resuelta.
  // La imagen NO se guarda en la base de alertas ni pasa por la Edge Function:
  // viaja en el mismo payload que el precio y el histórico, y es un dato
  // público del catálogo, no de la persona.
  const fotos = { porClave: new Map(), porUrl: new Map() };
  // Modelo → su variante más barata, para los avisos que llevan el id del modelo.
  const modelos = new Map();
  {
    const dir = p('assets', 'data', 'avisos');
    const archivos = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
    for (const f of archivos) {
      const d = leer(join(dir, f));
      if (!d || !d.items) continue;
      const clave = f.replace(/\.json$/, '');
      fotos.porClave.set(clave, d.items);
      const u = norm(d.url || '');
      if (d.modelos) modelos.set(u, d.modelos);
      if (!fotos.porUrl.has(u)) fotos.porUrl.set(u, []);
      fotos.porUrl.get(u).push(d.items);
    }
    if (!archivos.length) console.log('⚠ No hay catálogos en assets/data/avisos: los correos irán sin foto.');
  }

  // Las mejores bajadas del sitio, para el correo de prueba cuando hoy nadie
  // sigue nada que haya bajado. Se prefieren las que tienen foto: la prueba
  // existe justo para mirar la foto.
  const mejoresDelSitio = () => {
    const info = new Map(entradas());
    const out = [];
    for (const [clave, lista] of Object.entries(bajadas.categorias)) {
      const e = info.get(clave);
      const url = e ? '/' + String(e.file || '').replace(/index\.html$/, '') : '/';
      for (const b of lista || []) {
        const id = String(b.id);
        const serie = hist.series ? hist.series[clave + '|' + id] : null;
        out.push({
          categoria: clave, id, nombre: b.nombre || '', url,
          antes: b.antes, ahora: b.ahora, pct: b.pct,
          serie: serie ? expandir(serie, fechas) : [],
          img: imagenDe(clave, url, id),
        });
      }
    }
    out.sort((a, b) => (b.img ? 1 : 0) - (a.img ? 1 : 0) || (b.pct || 0) - (a.pct || 0));
    return out.slice(0, 8);
  };

  const imagenDe = (clave, url, id) => {
    const cands = [fotos.porClave.get(clave), ...(fotos.porUrl.get(norm(url)) || [])];
    for (const items of cands) {
      const it = items && items[String(id)];
      if (it && it.i) return String(it.i);
    }
    return '';
  };

  // La página de historial de cada producto, para la notificación. Sale del mismo
  // mapa id → slug con el que el listado pinta su enlace, y solo vale si existe.
  // El id con el que ese producto está en las bajadas, el histórico y las fotos.
  const real = (id, url) => (modelos.get(norm(url)) || {})[String(id)] || String(id);

  const mapas = new Map();
  const paginaDe = (url, id) => {
    const u = norm(url);
    const existe = (x) => (existsSync(p(...x.split('/').filter(Boolean), 'index.html')) ? x : '');
    if (u.startsWith('/precios/')) return existe(u);
    if (!mapas.has(u)) {
      let m = null;
      try {
        const html = readFileSync(p(...u.split('/').filter(Boolean), 'index.html'), 'utf8');
        const x = /id="cl-ppag" data-sec="([^"]+)">([^<]*)</.exec(html);
        if (x) m = { sec: x[1], slugs: JSON.parse(x[2]) };
      } catch { /* sin mapa: la notificación abre el listado */ }
      mapas.set(u, m);
    }
    const m = mapas.get(u);
    return m && m.slugs[id] ? existe(`/precios/${m.sec}/${m.slugs[id]}/`) : '';
  };

  // ¿Alguno de los productos que sigue esta persona bajó hoy? Mismo cruce que
  // `seguidos`: por la clave propia (favKey) y por las claves de la página.
  const tieneBaja = (c, id, u) => {
    const cands = [c, ...(porPagina.get(norm(u)) || [])];
    return cands.some((cc) => indice.has(cc + '|' + real(id, u)));
  };

  // La tabla por persona del Centro. Correos ENMASCARADOS: los enmascara la
  // Edge Function, así que aquí nunca entra uno de verdad. Además de los
  // agregados (cuántos sigue, cuántos se le avisaron, cuántos bajaron hoy),
  // lleva `items`: la lista de lo que sigue cada quien (categoría, id, nombre,
  // url y si bajó hoy), para que el Centro la enseñe al hacer clic en la
  // persona. Son productos de catálogo público; el correo va enmascarado.
  async function tablaPersonas() {
    let pan = null;
    try { pan = await api('panel'); } catch (e) { console.log('  (sin tabla por persona: ' + e.message + ')'); return null; }
    return (pan.personas || []).map((x) => {
      const items = (x.activos || []).map((a) => ({
        cat: a.c, id: a.id, nombre: a.n || '', url: a.u || '',
        precio: a.pr == null ? null : Number(a.pr), bajo: tieneBaja(a.c, a.id, a.u),
        // último aviso de ESTE producto a ESTA persona (la función lo manda desde dic-2026; sin él, null)
        avisado: a.av === undefined ? undefined : (a.av || null),
        avisadoPrecio: a.ap === undefined ? undefined : (a.ap == null ? null : Number(a.ap)),
      }));
      return {
        m: x.m, estado: x.estado, origen: x.origen || null,
        creado: x.creado || null, confirmado: x.confirmado || null, ultimoEnvio: x.ultimoEnvio || null,
        envios: x.envios || 0, productos: x.nProductos || 0, notificados: x.nNotificados || 0,
        bajadaHoy: items.filter((i) => i.bajo).length,
        items,
      };
    });
  }

  return (async () => {
    const seg = await api('seguidos');
    const productos = seg.productos || [];
    /* Lo que solo vende HONOR, Xiaomi o LentesWorld (28 y 29-dic-2026): su tarjeta ofrece el aviso, pero su precio no está en
       bajadas.json, que es de Mercado Libre y además alimenta redes y ofertas. Se agrega solo aquí,
       y solo si la función ya tiene los textos sin «Mercado Libre» (lo dice en `tiendas`). */
    if ((seg.tiendas || []).includes('honor')) {
      const base = leer(p('scripts', 'merged-admin.json')) || {};
      for (const [clave, lista] of Object.entries(base)) {
        for (const x of Array.isArray(lista) ? lista : []) {
          if (x.activo === false || x._eliminado || x._publicar === false || (x.linkML && !x.pausaML)) continue;
          const o = (x.ofertas || []).find((f) => ['honor', 'xiaomi', 'lentesworld'].includes(f.tienda) && f.link && !['agotado', 'sin_verificar'].includes(f.estado));
          if (!o || !(o.precioAntes > o.precio) || indice.has(clave + '|' + x.id)) continue;
          indice.set(clave + '|' + x.id, { id: String(x.id), nombre: x.nombre, antes: o.precioAntes, ahora: o.precio, pct: Math.round((1 - o.precio / o.precioAntes) * 100), _cat: clave });
        }
      }
    }
    if (!productos.length) {
      console.log('Nadie sigue ningún producto todavía: no hay a quién escribirle.');
      // Con --prueba se sigue: la prueba no necesita suscriptores, se arma con
      // las bajadas del sitio.
      if (!PRUEBA) {
        reporte({ seguidos: 0, conBajada: 0, personas: await tablaPersonas() });
        return;
      }
    }

    const bajas = [];
    const sinCruce = [];
    for (const s of productos) {
      const id = String(s.id);          // con el que lo guardó la persona: viaja tal cual
      const rid = real(id, s.url);
      const candidatas = [s.categoria, ...(porPagina.get(norm(s.url)) || [])];
      let b = null;
      for (const c of candidatas) { b = indice.get(c + '|' + rid); if (b) break; }
      if (!b) { sinCruce.push(s.categoria + '|' + id); continue; }
      const serie = hist.series ? hist.series[b._cat + '|' + rid] : null;
      bajas.push({
        categoria: s.categoria, id,
        nombre: b.nombre || '', url: s.url || '',
        antes: b.antes, ahora: b.ahora, pct: b.pct,
        serie: serie ? expandir(serie, fechas) : [],
        img: imagenDe(s.categoria, s.url, rid),
        pagina: paginaDe(s.url, rid),
      });
    }

    const sinFoto = bajas.filter((b) => !b.img).length;
    console.log(`Siguiendo: ${productos.length} productos · bajaron hoy: ${bajas.length}`);
    if (sinFoto) console.log(`  (${sinFoto} sin foto en el catálogo de /avisos/: su ficha va sin imagen)`);
    if (sinCruce.length) console.log(`  (${sinCruce.length} seguidos sin bajada hoy)`);

    // Correo de prueba a UNA dirección, para ver cómo quedó. Se arma con lo que
    // de verdad sigue la gente, que es lo que se quiere revisar; solo si hoy
    // nadie tiene una bajada se cae a las mejores del sitio, para que la prueba
    // nunca llegue vacía (un correo de prueba en blanco no prueba nada).
    if (PRUEBA) {
      let lista = bajas;
      if (!lista.length) {
        console.log('Hoy nadie tiene una bajada entre lo que sigue: la prueba va con las mejores del sitio.');
        lista = mejoresDelSitio();
      }
      const r = await api('prueba', { email: PRUEBA, bajas: lista });
      console.log(`✓ Prueba a ${PRUEBA}: ${r.fichas} ficha(s), ${r.conFoto} con foto.`);
      console.log(`  Asunto con [prueba] delante. No se marcó ningún aviso como enviado: el correo de verdad sigue pendiente.`);
      if (!r.suscrito) console.log('  (esa dirección no está suscrita: los enlaces del pie dirán que el token no existe)');
      return;
    }

    // Fuera de la corrida diaria: producto por producto, y solo si en seco ningún correo saldría
    // con él. Así una prueba a un celular no adelanta los correos de los demás.
    if (SOLO_CELULAR) {
      const res = await api('resumen');
      console.log('Celulares registrados: ' + (res.push ? res.push.dispositivos + ' · productos que siguen: ' + res.push.productos : 'la función no lo reporta'));
      if (!res.push || !res.push.dispositivos) return;
      let mandadas = 0, conCorreo = 0;
      bajas.sort((a, b) => (b.pct || 0) - (a.pct || 0));
      for (const b of bajas) {
        const s = await api('enviar', { bajas: [b], aplicar: false });
        if (!s.push || !s.push.dispositivos) continue;
        if (s.personas) { conCorreo++; continue; }
        console.log(`  ${b.categoria}|${b.id} ${b.nombre} · ${b.antes} → ${b.ahora} · ${s.push.dispositivos} celular(es) · ${b.pagina || 'sin historial'}`);
        if (!APLICAR) continue;
        const e = await api('enviar', { bajas: [b], aplicar: true });
        mandadas += (e.push && e.push.mandados) || 0;
        console.log('    ' + JSON.stringify(e.push) + ' · correos: ' + (e.mandados || 0));
      }
      console.log(`Notificaciones mandadas: ${mandadas}` + (conCorreo ? ` · ${conCorreo} producto(s) saltados porque también tocaba correo` : ''));
      return;
    }

    const r = await api('enviar', { bajas, aplicar: APLICAR });
    if (!APLICAR) {
      console.log(`EN SECO: se escribiría a ${r.personas || 0} persona(s), ${r.avisos || 0} aviso(s).`);
      console.log('  Con --aplicar se mandan de verdad.');
    } else {
      console.log(`✓ Correos mandados: ${r.mandados || 0} · fallos: ${r.fallos || 0} · personas: ${r.personas || 0}`);
    }
    if (r.push) console.log(`  Notificaciones: ${r.push.mandados} mandadas · ${r.push.dispositivos} dispositivo(s) · ${r.push.fallos} fallos · ${r.push.retirados} retirados`);

    reporte({ seguidos: productos.length, conBajada: bajas.length, envio: r, personas: await tablaPersonas() });
  })();
}

/** El reporte que lee el Centro. Este JSON se commitea y el repo es el sitio,
    así que nunca lleva un correo completo: `personas` trae el correo ENMASCARADO
    que ya devolvió la Edge Function (a***@gmail.com), más agregados por persona.
    Los correos completos para el newsletter salen del reporte LOCAL
    (scripts/alertas-personas.mjs), que no se commitea. */
async function reporte(extra) {
  let res = null;
  try { res = await api('resumen'); } catch (e) { console.log('  (sin resumen: ' + e.message + ')'); }
  const salida = {
    generado: new Date().toISOString(),
    aplicado: APLICAR,
    ...extra,
    ...(res ? { suscriptores: res.suscriptores, productos: res.productos, porCategoria: res.porCategoria, envios: res.envios, push: res.push } : {}),
  };
  writeFileSync(p('scripts', 'alertas-report.json'), JSON.stringify(salida, null, 2) + '\n');
  console.log('  → scripts/alertas-report.json');
}

await main();
