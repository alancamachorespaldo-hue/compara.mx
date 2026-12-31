/**
 * comparalo.mx · Edge Function "alertas"  (Supabase / Deno)
 * ---------------------------------------------------------------------------
 * El único punto por el que el sitio toca la base de suscriptores. El navegador
 * nunca habla con las tablas: la llave `publishable` solo sirve para invocar
 * esta función, y RLS está encendido sin políticas (ver supabase/alertas.sql).
 *
 * Acciones (POST con JSON, salvo donde se diga):
 *   alta       { email, productos:[{categoria,id,nombre,url,precio}], origen, hp }
 *   confirmar  { t }                      → activa la suscripción
 *   estado     { t }                      → qué sigue esa persona (para /alertas/baja/)
 *   baja       { t, producto?, motivo? }  → baja total, o de un producto ("comprado")
 *   quitar     { email, producto }        → quitar un aviso desde la propia página
 *   push_clave {}                         → la llave PÚBLICA para suscribir un navegador
 *   push_alta  { sub, productos }         → avisos por notificación en ese dispositivo
 *   push_quitar { endpoint, producto? }   → quita un producto, o el dispositivo entero
 *   seguidos   { clave }                  → qué productos sigue alguien (sin correos)
 *   enviar     { clave, bajas[], aplicar }→ manda los avisos de bajada
 *   prueba     { clave, email, bajas[] } → un correo de prueba a UNA direccion
 *   resumen    { clave }                  → cifras para el Centro (sin correos)
 *   panel      { clave }                  → tabla por persona, CORREOS ENMASCARADOS (Centro)
 *   suscriptores { clave }                → tabla por persona, CORREOS COMPLETOS (reporte local)
 *   borrar     { clave, emails:[...] }    → HARD-DELETE por correo (limpiar pruebas)
 *
 * Secretos que necesita (Supabase → Edge Functions → Secrets):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (los pone Supabase solo)
 *   RESEND_API_KEY                            (de resend.com)
 *   ALERTAS_REMITENTE                         p.ej. "comparalo.mx <alertas@comparalo.mx>"
 *   ALERTAS_CRON_SECRET                       el mismo valor que el secret de GitHub,
 *                                             para que solo el workflow pueda enviar
 *
 * Desplegar:  supabase functions deploy alertas --project-ref <ref>
 */

import { creaVapid, manda, suscripcionOk, type Vapid } from './push.ts';

const SITIO = 'https://comparalo.mx';
const ORIGENES_OK = [SITIO, 'https://www.comparalo.mx', 'http://localhost:8765'];
const MAX_PRODUCTOS = 40;            // tope por alta: nadie sigue 300 cosas
const REENVIO_MIN = 10;              // minutos antes de reenviar la confirmación

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND = Deno.env.get('RESEND_API_KEY') || '';
const REMITENTE = Deno.env.get('ALERTAS_REMITENTE') || 'comparalo.mx <alertas@comparalo.mx>';
const FN_URL = SB_URL + '/functions/v1/alertas';

/* ── Utilidades ──────────────────────────────────────────────────────────── */

function cors(origen: string | null) {
  // Cualquier puerto de localhost vale: el servidor de desarrollo cambia de puerto
  // solo (8765 ocupado -> 8766) y con la lista fija la prueba local fallaba con un
  // "no hubo conexion" que parece un error del formulario y no lo es. CORS aqui no
  // es la frontera de seguridad -este endpoint es publico a proposito-: lo que
  // protege son la validacion, los topes y el token que solo viaja en el correo.
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origen || '');
  const ok = origen && (ORIGENES_OK.includes(origen) || local) ? origen : SITIO;
  return {
    'Access-Control-Allow-Origin': ok,
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

const json = (body: unknown, status: number, origen: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origen) },
  });

/** Correo válido de verdad, no una expresión regular de concurso. */
function correoOk(s: string) {
  if (typeof s !== 'string') return false;
  const e = s.trim();
  if (e.length < 6 || e.length > 254) return false;
  if (!/^[^\s@,;<>"']+@[^\s@,;<>"']+\.[a-z]{2,}$/i.test(e)) return false;
  return true;
}

const limpio = (s: unknown, max = 200) =>
  typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : null;

const esc = (s: unknown) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-MX') + ' MXN';

/** Llamada a PostgREST con la service_role. */
async function db(ruta: string, init: RequestInit = {}) {
  const r = await fetch(SB_URL + '/rest/v1/' + ruta, {
    ...init,
    headers: {
      apikey: SB_KEY,
      Authorization: 'Bearer ' + SB_KEY,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(init.headers || {}),
    },
  });
  const txt = await r.text();
  if (!r.ok) throw new Error('db ' + r.status + ': ' + txt.slice(0, 300));
  return txt ? JSON.parse(txt) : null;
}

/* ── Correo: la marca, compartida por todos los avisos ───────────────────── */

const LOGO = SITIO + '/logopng.png';
const FUENTE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/* Cabecera con el logo. Va en BLANCO y no sobre el verde: el logo lleva un
   chevron rojo que sobre #006847 se apaga, y el fondo blanco es además el que
   usa el encabezado del sitio. Si el cliente de correo bloquea las imágenes
   —Outlook lo hace de entrada— el alt deja la marca escrita, y la franja verde
   de abajo sigue dando el color de la casa. */
function cabecera() {
  return `<tr><td style="padding:18px 24px 14px;background:#fff">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:9px;vertical-align:middle"><img src="${LOGO}" alt="" width="30" height="30" style="display:block;border:0"></td>
<td style="vertical-align:middle;font:800 19px/1 ${FUENTE};letter-spacing:-.4px;color:#006847">comparalo<span style="color:#9aa8a3;font-weight:600">.mx</span></td>
</tr></table></td></tr>
<tr><td style="height:4px;background:#006847;font-size:0;line-height:0">&nbsp;</td></tr>`;
}

/**
 * El pie de todo correo. Lleva SIEMPRE el "por qué recibes esto" y la baja con
 * token: un correo sin eso es el que acaba marcado como spam.
 *
 * Son dos enlaces y no uno: /avisos/ es mirar lo que sigues (precio de hoy,
 * histórico, ficha) y /alertas/baja/ es irse. Con uno solo que dijera
 * "administrar o darme de baja", quien solo quería mirar tenía que hacer clic
 * en algo que nombra la baja. Y la baja tiene que seguir siendo esa URL: es la
 * que va en la cabecera List-Unsubscribe (RFC 8058).
 */
function pie(token: string) {
  const baja = SITIO + '/alertas/baja/?t=' + encodeURIComponent(token);
  const avisos = SITIO + '/avisos/?t=' + encodeURIComponent(token);
  return `<tr><td style="padding:18px 24px 22px;background:#f7faf9;border-top:1px solid #e3e9e7">
<p style="margin:0 0 8px;font:13px/1.55 ${FUENTE};color:#6b7c77">
Recibes este correo porque pediste que te avisáramos cuando bajen de precio productos de comparalo.mx. Nunca compartimos tu dirección.</p>
<p style="margin:0;font:13px/1.55 ${FUENTE};color:#6b7c77">
<a href="${avisos}" style="color:#006847">Ver mis avisos</a> &nbsp;·&nbsp;
<a href="${baja}" style="color:#006847">Darme de baja</a> &nbsp;·&nbsp;
<a href="${SITIO}/privacidad/" style="color:#006847">Aviso de privacidad</a></p>
</td></tr>`;
}

/* ── Correo de confirmación ──────────────────────────────────────────────── */

function plantillaConfirmacion(token: string, productos: { nombre: string; precio: number | null }[]) {
  const url = SITIO + '/alertas/confirmar/?t=' + token;
  const lista = productos.slice(0, 10).map((p) =>
    `<tr><td style="padding:9px 0;border-bottom:1px solid #eceff1;font:15px/1.4 ${FUENTE};color:#102a24">`
    + esc(p.nombre || 'Producto')
    + (typeof p.precio === 'number' ? ` <span style="color:#5b6b66;white-space:nowrap">· ${esc(pesos(p.precio))}</span>` : '')
    + '</td></tr>').join('');
  const resto = productos.length > 10 ? `<p style="margin:10px 0 0;font:14px ${FUENTE};color:#5b6b66">y ${productos.length - 10} más.</p>` : '';

  const html = `<!DOCTYPE html><html lang="es-MX"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Confirma tus alertas de precio</title></head>
<body style="margin:0;background:#f4f7f6;padding:24px 12px">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Un clic y te avisamos cuando bajen de precio. Nada de correos diarios.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e3e9e7">
${cabecera()}
<tr><td style="padding:24px 24px 26px">
<h1 style="margin:0 0 10px;font:800 22px/1.3 ${FUENTE};letter-spacing:-.5px;color:#102a24">Confirma que quieres estas alertas</h1>
<p style="margin:0 0 18px;font:16px/1.55 ${FUENTE};color:#33443f">
Falta un paso. Da clic en el botón y te avisaremos <b>solo cuando alguno de estos productos baje de precio</b>. Nada de correos diarios.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px">${lista}</table>${resto}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px">
<tr><td style="background:#006847;border-radius:10px">
<a href="${url}" style="display:inline-block;padding:14px 28px;font:700 16px ${FUENTE};color:#fff;text-decoration:none">Sí, avísame cuando baje</a>
</td></tr></table>
<p style="margin:0;font:13px/1.5 ${FUENTE};color:#6b7c77">
Si no pediste esto, ignora el correo: sin este clic no te llega nada más y tu dirección se borra sola.</p>
</td></tr>
${pie(token)}
</table></body></html>`;

  const texto = 'Confirma tus alertas de precio en comparalo.mx\n\n'
    + productos.map((p) => '- ' + (p.nombre || 'Producto')).join('\n')
    + '\n\nConfirma aquí: ' + url
    + '\n\nSi no pediste esto, ignora este correo.';

  return { html, texto, asunto: 'Confirma tus alertas de precio · comparalo.mx' };
}

async function mandar(para: string, asunto: string, html: string, texto: string, token?: string) {
  if (!RESEND) throw new Error('falta RESEND_API_KEY');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + RESEND, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: REMITENTE, to: [para], subject: asunto, html, text: texto,
      // RFC 8058. Gmail y Outlook exigen la baja en un clic a quien manda correo
      // en volumen, y la premian en la colocación: sin esto, la única salida que
      // ve el filtro es el botón de "spam", que es el que de verdad hace daño.
      // El enlace apunta a la función (no a la página), porque un clic de estos
      // llega como POST y una página estática no puede atenderlo.
      ...(token ? {
        headers: {
          'List-Unsubscribe': '<' + FN_URL + '?unsub=' + token + '>',
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      } : {}),
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('resend ' + r.status + ': ' + JSON.stringify(d).slice(0, 200));
  return d.id as string;
}


/* ── Correo de bajada de precio (fase 2) ──────────────────────────────────
   La gráfica va en BARRAS HTML, no en SVG: Gmail borra el SVG en línea y no
   ejecuta JS, así que lo único que sobrevive en todos los clientes es una
   tabla con celdas de color. `valign="bottom"` es lo que las apoya en el
   suelo; sin eso Outlook las centra y la gráfica se lee al revés. */

const ALTO_BARRA = 92;          // px de la caja de la gráfica
const CON_GRAFICA = 3;          // cuántos productos la llevan; el resto, lista

function barras(serie: { f: string; p: number }[]) {
  const pts = (serie || []).filter((d) => d && typeof d.p === 'number').slice(-30);
  if (pts.length < 7) return '';          // con menos días la gráfica engaña más que informa
  const vals = pts.map((d) => d.p);
  const min = Math.min(...vals), max = Math.max(...vals);
  const rango = max - min;
  const ancho = Math.max(4, Math.floor(300 / pts.length) - 2);

  const celdas = pts.map((d, i) => {
    // Con precio plano el rango es 0: se pinta media barra, que es lo honesto
    // (ni suelo ni techo), en vez de dividir entre cero.
    const alto = rango > 0 ? Math.round(14 + ((d.p - min) / rango) * (ALTO_BARRA - 14)) : Math.round(ALTO_BARRA * 0.55);
    const hoy = i === pts.length - 1;
    const color = hoy ? '#00843D' : '#BFD9CC';
    return `<td valign="bottom" style="padding:0 1px"><div style="width:${ancho}px;height:${alto}px;background:${color};border-radius:2px 2px 0 0;font-size:0;line-height:0">&nbsp;</div></td>`;
  }).join('');

  const desde = pts[0].f, hasta = pts[pts.length - 1].f;
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 6px"><tr>${celdas}</tr></table>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>`
    + `<td style="font:12px ${FUENTE};color:#8a9a95">${esc(diaCorto(desde))}</td>`
    + `<td align="right" style="font:12px ${FUENTE};color:#8a9a95">${esc(diaCorto(hasta))} · mín ${esc(pesos(min))} · máx ${esc(pesos(max))}</td>`
    + `</tr></table>`;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function diaCorto(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${Number(m[3])} ${MESES[Number(m[2]) - 1]}` : String(iso || '');
}

/** La UTM va en la página de comparalo.mx, NUNCA en el enlace de afiliado:
    un meli.la con parámetros se rompe y el clic se pierde. Además, Amazon
    Associates prohíbe enlaces de afiliado en correo. */
/**
 * El enlace del correo. Siempre a comparalo.mx y nunca a la tienda: Amazon lo
 * prohíbe y Mercado Libre lo restringe, así que la persona llega a la página y
 * sale de ahí con nuestro enlace. La UTM va en NUESTRA página, jamás pegada a
 * un `meli.la`, que se rompe y pierde el clic.
 *
 * Con `id` añade `#ver=<id>`, que deja el listado con ESE producto y un chip
 * para quitarlo. Sin eso, el correo dice "bajó este" y suelta a la persona en
 * una lista de sesenta a buscarlo otra vez, que es justo la fricción que hace
 * que un aviso no sirva de nada. El listado lo ignora en silencio si no lo
 * encuentra, así que un producto retirado cae a la lista completa.
 */
function conUtm(url: string, id?: string) {
  const u = String(url || '/').split('#')[0];
  const limpia = /^https?:\/\//i.test(u) ? u : SITIO + (u.startsWith('/') ? u : '/' + u);
  if (!limpia.startsWith(SITIO)) return SITIO;
  const conQuery = limpia + (limpia.includes('?') ? '&' : '?') + 'utm_source=correo&utm_medium=alerta&utm_campaign=bajada';
  return id ? conQuery + '#ver=' + encodeURIComponent(String(id)) : conQuery;
}

type Baja = {
  categoria: string; id: string; nombre: string; url: string;
  antes: number; ahora: number; pct: number;
  serie?: { f: string; p: number }[];
  img?: string;
  pagina?: string;   // su historial de precios (/precios/…/), si tiene
};

/**
 * La foto del producto, saneada y en el tamaño del correo.
 *
 * Tres cosas, y ninguna es de adorno:
 * · **Solo mlstatic y Amazon.** La URL llega de fuera (la manda la corrida del
 *   repo), y un `<img src>` en un correo es una llamada a un servidor ajeno con
 *   la IP de quien lo abre. La lista blanca es la misma de donde salen nuestras
 *   fotos; cualquier otra cosa se descarta y la ficha va sin imagen.
 * · **Nunca webp.** Outlook de escritorio pinta con el motor de Word y no sabe
 *   leer webp: la foto saldría como un hueco roto justo en el cliente que más
 *   bloquea. En mlstatic la MISMA imagen se sirve en jpg cambiando la
 *   extensión, igual que ya hace el Centro para Instagram.
 * · **El tamaño chico lo pide el servidor**, no el atributo width. La foto de
 *   la base es de ~1,170 px y 230 KB; `-I.jpg` es 180 px y 15 KB (Amazon,
 *   `_AC_SX160_`). Ocho fichas con la grande son 1.8 MB que alguien se baja con
 *   datos móviles para ver miniaturas de 72 px.
 */
function foto(u: unknown) {
  const s = String(u || '').trim().split('?')[0].split('#')[0];
  if (!/^https:\/\//i.test(s)) return '';
  let host = '';
  try { host = new URL(s).hostname.toLowerCase(); } catch { return ''; }
  if (host === 'http2.mlstatic.com') {
    const m = /^(.*)-[A-Z]\.(?:jpe?g|png|webp|avif)$/i.exec(s);
    return m ? m[1] + '-I.jpg' : s.replace(/\.(?:webp|avif)$/i, '.jpg');
  }
  if (host === 'm.media-amazon.com') {
    const m = /^(.*\/I\/[^./]+)\.(?:.*\.)?(?:jpe?g|png|webp)$/i.exec(s);
    return m ? m[1] + '._AC_SX160_.jpg' : s;
  }
  return '';
}

export function plantillaBajada(token: string, bajas: Baja[]) {
  const n = bajas.length;
  const mejor = bajas[0];
  const asunto = n === 1
    ? `Bajó ${mejor.pct}%: ${(mejor.nombre || 'tu producto').slice(0, 60)}`
    : `${n} de tus productos bajaron de precio`;

  /* La foto va a la IZQUIERDA del nombre, en una tabla de dos celdas: es lo
     único que todos los clientes maquetan igual (nada de flex ni de columnas
     que se apilen). Y la ficha tiene que leerse sin ella —Outlook bloquea las
     imágenes de entrada—, así que el precio, la bajada y el botón nunca van
     dentro de la imagen y la celda lleva ancho fijo para que el texto no salte
     cuando no carga. `alt=""` porque el nombre del producto está justo al lado:
     repetirlo sería leerlo dos veces. */
  const retrato = (b: Baja) => {
    const src = foto(b.img);
    if (!src) return '';
    return `<td width="86" valign="top" style="width:86px;padding-right:14px">
<a href="${conUtm(b.url, b.id)}" style="text-decoration:none"><img src="${esc(src)}" alt="" width="72" height="72" style="display:block;width:72px;height:72px;border:1px solid #eef2f1;border-radius:8px;background:#fff;object-fit:contain"></a>
</td>`;
  };

  const ficha = (b: Baja, conGrafica: boolean) => {
    const ahorro = Math.max(0, Math.round((b.antes || 0) - (b.ahora || 0)));
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;border:1px solid #e3e9e7;border-radius:12px">
<tr><td style="padding:16px 18px 18px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${retrato(b)}
<td valign="top">
<p style="margin:0 0 4px;font:700 16px/1.35 ${FUENTE};color:#102a24">${esc(b.nombre || 'Producto')}</p>
<p style="margin:0 0 2px;font:${FUENTE};font-size:15px;color:#33443f">
<b style="font-size:22px;color:#006847">${esc(pesos(b.ahora))}</b>
<span style="color:#8a9a95;text-decoration:line-through;margin-left:8px">${esc(pesos(b.antes))}</span></p>
<p style="margin:0;font:13.5px ${FUENTE};color:#00843D;font-weight:700">&#8595; ${b.pct}% · ahorras ${esc(pesos(ahorro))}</p>
</td></tr></table>
${conGrafica ? barras(b.serie || []) : ''}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 0"><tr><td style="background:#006847;border-radius:9px">
<a href="${conUtm(b.url, b.id)}" style="display:inline-block;padding:11px 20px;font:700 15px ${FUENTE};color:#fff;text-decoration:none">Ver el precio de hoy</a>
</td></tr></table>
</td></tr></table>`;
  };

  const fichas = bajas.map((b, i) => ficha(b, i < CON_GRAFICA)).join('');
  // La pagina con todo lo que sigue. Va ARRIBA, no solo en el pie: es la respuesta
  // a "y los otros que estoy siguiendo?", que es justo lo que uno se pregunta al
  // leer que bajo uno.
  const avisos = SITIO + '/avisos/?t=' + encodeURIComponent(token);

  const html = `<!DOCTYPE html><html lang="es-MX"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(asunto)}</title></head>
<body style="margin:0;background:#f4f7f6;padding:24px 12px">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(mejor.nombre || '')} ahora en ${esc(pesos(mejor.ahora))}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e3e9e7">
${cabecera()}
<tr><td style="padding:24px 24px 6px">
<h1 style="margin:0 0 10px;font:800 22px/1.3 ${FUENTE};letter-spacing:-.5px;color:#102a24">${n === 1 ? 'Bajó de precio' : `Bajaron ${n} de tus productos`}</h1>
<p style="margin:0 0 20px;font:16px/1.55 ${FUENTE};color:#33443f">
Esto es lo que cambió desde la última vez que te escribimos. El precio lo vimos hoy; la tienda puede cambiarlo en cualquier momento.</p>
${fichas}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 6px"><tr>
<td style="padding:14px 16px;background:#f2f8f5;border:1px solid #d9e8e1;border-radius:10px">
<p style="margin:0 0 4px;font:700 14px/1.45 ${FUENTE};color:#102a24">Todo lo que sigues, en una página</p>
<p style="margin:0;font:13px/1.55 ${FUENTE};color:#54655f">Precio de hoy, histórico y ficha de cada producto; y si ya lo compraste, dínoslo ahí y dejamos de escribirte de ese.
<a href="${avisos}" style="color:#006847;font-weight:700">Ver mis avisos</a></p>
</td></tr></table>
</td></tr>
${pie(token)}
</table></body></html>`;

  const texto = (n === 1 ? 'Bajó de precio' : `Bajaron ${n} de tus productos`) + '\n\n'
    + bajas.map((b) => `- ${b.nombre || 'Producto'}: ${pesos(b.ahora)} (antes ${pesos(b.antes)}, -${b.pct}%)\n  ${conUtm(b.url, b.id)}`).join('\n')
    + `\n\nTodo lo que sigues: ${avisos}`
    + `
Darte de baja: ${SITIO}/alertas/baja/?t=${token}`;

  return { html, texto, asunto };
}

/* ── El envío: lo dispara el workflow, no el navegador ────────────────────
   Dos acciones, las dos con la clave compartida ALERTAS_CRON_SECRET. El repo
   NO lleva la service_role ni la llave de Resend: las credenciales viven en un
   solo sitio, aquí dentro, y GitHub Actions solo sabe tocar el timbre.

   `seguidos` devuelve qué productos tiene alguien siguiendo (sin un solo
   correo: el repo es público y un correo en un JSON del repo es una fuga).
   El workflow cruza eso con bajadas.json y devuelve en `enviar` solo los que
   de verdad bajaron, ya con su histórico. */

const CRON = Deno.env.get('ALERTAS_CRON_SECRET') || '';
const HORAS_ENTRE_ENVIOS = 48;
const TOPE_FICHAS = 8;          // por correo; el resto se ve en el sitio

function claveOk(c: unknown) {
  // Comparación de largo constante, por costumbre: un secreto corto comparado
  // con === se puede adivinar carácter a carácter midiendo el tiempo.
  const a = String(c || ''), b = CRON;
  if (!b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* ── Notificaciones al dispositivo ─────────────────────────────────────────
   El gemelo del correo sin dato personal: lo que identifica a alguien es la
   dirección que da su navegador. El permiso del navegador hace aquí de
   confirmación, así que no hay estado 'pendiente'. */

const CONTACTO = 'mailto:contacto@comparalo.mx';

async function llave(): Promise<Vapid> {
  const lee = async () => ((await db('push_llave?id=eq.1&select=publica,privada')) || [])[0] as Vapid | undefined;
  const hay = await lee();
  if (hay) return hay;
  // Si dos llamadas llegan a la vez, gana la primera y las dos leen la misma.
  await db('push_llave?on_conflict=id', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ id: 1, ...(await creaVapid()) }),
  });
  return (await lee())!;
}

async function pushAlta(b: Record<string, unknown>) {
  const s = suscripcionOk(b.sub);
  if (!s) return { ok: false, error: 'suscripcion' };
  const productos = limpiaProductos(b.productos);
  if (!productos.length) return { ok: false, error: 'sin_productos' };
  const d = (await db('push_dispositivos?on_conflict=endpoint', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(s),
  }))[0];
  await db('push_productos?on_conflict=dispositivo_id,categoria,producto_id', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(productos.map((p) => ({ ...p, dispositivo_id: d.id }))),
  });
  return { ok: true, estado: 'activo' };
}

async function pushQuitar(endpoint: string | null, producto: Record<string, unknown> | null) {
  if (!endpoint) return { ok: true };
  const d = ((await db('push_dispositivos?endpoint=eq.' + encodeURIComponent(endpoint) + '&select=id')) || [])[0];
  if (!d) return { ok: true };
  const borra = { method: 'DELETE', headers: { Prefer: 'return=minimal' } };
  if (producto && producto.categoria && producto.id) {
    await db('push_productos?dispositivo_id=eq.' + d.id + '&categoria=eq.' + encodeURIComponent(String(producto.categoria))
      + '&producto_id=eq.' + encodeURIComponent(String(producto.id)), borra);
    const queda = await db('push_productos?dispositivo_id=eq.' + d.id + '&select=id&limit=1');
    if (queda && queda.length) return { ok: true };
  }
  await db('push_dispositivos?id=eq.' + d.id, borra);
  return { ok: true };
}

function mensajePush(lista: Baja[]) {
  const p = (n: number) => '$' + Math.round(n).toLocaleString('es-MX');
  const b = lista[0];
  // Al historial del producto: ahí se ve si el precio es bueno. Sin él, al listado con esa ficha.
  const url = (b.pagina ? conUtm(b.pagina) : conUtm(b.url, b.id)).replace('utm_source=correo&utm_medium=alerta', 'utm_source=notificacion&utm_medium=push');
  return lista.length === 1
    ? { titulo: 'Bajó a ' + p(b.ahora), texto: b.nombre + ' (antes ' + p(b.antes) + ')', url, tag: 'bajada' }
    : { titulo: lista.length + ' productos que sigues bajaron', texto: lista.slice(0, 3).map((x) => x.nombre.slice(0, 40) + ': ' + p(x.ahora)).join(' · '), url, tag: 'bajada' };
}

/** Mismas reglas que el correo: ni el mismo precio dos veces, ni más de uno cada 48 h. */
async function enviarPush(porClave: Map<string, Baja>, seco: boolean) {
  const filas = await db('push_productos?select=id,categoria,producto_id,nombre,url,ultimo_aviso_precio,push_dispositivos!inner(id,endpoint,p256dh,auth,creado,ultimo_envio,envios)') as Record<string, unknown>[];
  const porDisp = new Map<string, { d: Record<string, unknown>; xs: { fila: string; b: Baja }[] }>();
  for (const f of filas || []) {
    const b = porClave.get(String(f.categoria) + '|' + String(f.producto_id));
    if (!b) continue;
    const ya = f.ultimo_aviso_precio == null ? null : Number(f.ultimo_aviso_precio);
    if (ya != null && b.ahora >= ya) continue;
    const d = f.push_dispositivos as Record<string, unknown>;
    if (d.ultimo_envio && Date.now() - Date.parse(String(d.ultimo_envio)) < HORAS_ENTRE_ENVIOS * 3600e3) continue;
    const g = porDisp.get(String(d.id)) || { d, xs: [] };
    g.xs.push({ fila: String(f.id), b: { ...b, nombre: String(f.nombre || b.nombre || ''), url: String(f.url || b.url || '') } });
    porDisp.set(String(d.id), g);
  }
  const r = { dispositivos: porDisp.size, mandados: 0, fallos: 0, retirados: 0 };
  if (seco || !porDisp.size) return r;

  const v = await llave();
  for (const [id, g] of porDisp) {
    g.xs.sort((a, b) => (b.b.pct || 0) - (a.b.pct || 0));
    try {
      const s = { endpoint: String(g.d.endpoint), p256dh: String(g.d.p256dh), auth: String(g.d.auth) };
      const est = await manda(v, s, mensajePush(g.xs.map((x) => x.b)), CONTACTO);
      // Una suscripción recién creada responde 410 durante un segundo (medido con
      // Google el 24-dic-2026): en su primera hora no se borra, se reintenta mañana.
      if (est === 'muerta' && Date.now() - Date.parse(String(g.d.creado)) < 3600e3) { r.fallos++; continue; }
      if (est === 'muerta') {
        await db('push_dispositivos?id=eq.' + id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        r.retirados++; continue;
      }
      if (est === 'fallo') { r.fallos++; continue; }
      r.mandados++;
      const iso = new Date().toISOString();
      await db('push_dispositivos?id=eq.' + id, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ ultimo_envio: iso, envios: Number(g.d.envios || 0) + 1 }),
      });
      for (const x of g.xs) await db('push_productos?id=eq.' + x.fila, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ ultimo_aviso_precio: x.b.ahora, ultimo_aviso: iso }),
      });
    } catch (e) { console.error('push:', e); r.fallos++; }
  }
  return r;
}

/** Las notificaciones son un canal aparte: si algo suyo falla, el correo sigue. */
async function sinTumbar<T>(f: () => Promise<T>): Promise<T | null> {
  try { return await f(); } catch (e) { console.error('push:', e); return null; }
}

async function seguidos() {
  const filas = await db('alertas_productos?estado=eq.activo&select=categoria,producto_id,url,ultimo_aviso_precio,suscriptor_id,alertas_suscriptores!inner(estado)&alertas_suscriptores.estado=eq.activo');
  const enCelular = await sinTumbar(() => db('push_productos?select=categoria,producto_id,url,ultimo_aviso_precio'));
  const vistos = new Map<string, { categoria: string; id: string; url: string; personas: number; avisado: number | null }>();
  for (const f of [...(filas || []), ...(enCelular || [])] as Record<string, unknown>[]) {
    const k = String(f.categoria) + '|' + String(f.producto_id);
    const y = vistos.get(k);
    const precio = f.ultimo_aviso_precio == null ? null : Number(f.ultimo_aviso_precio);
    if (y) {
      y.personas++;
      // Se queda el aviso MÁS ALTO: si a alguien no se le ha avisado nunca
      // (null), ese producto entra aunque a otro ya se le avisara.
      if (precio == null || (y.avisado != null && precio > y.avisado)) y.avisado = precio;
    } else {
      vistos.set(k, { categoria: String(f.categoria), id: String(f.producto_id), url: String(f.url || ''), personas: 1, avisado: precio });
    }
  }
  // `tiendas`: de quién puede avisar esta versión sin que el correo diga «Mercado Libre».
  return { ok: true, productos: [...vistos.values()], total: vistos.size, tiendas: ['ml', 'honor'] };
}

async function enviar(bajas: Baja[], seco: boolean) {
  const porClave = new Map<string, Baja>();
  for (const b of bajas || []) {
    if (!b || !b.categoria || !b.id || typeof b.ahora !== 'number') continue;
    porClave.set(String(b.categoria) + '|' + String(b.id), b);
  }
  if (!porClave.size) return { ok: true, avisos: 0, personas: 0, motivo: 'sin bajadas' };

  const filas = await db('alertas_productos?estado=eq.activo&select=id,suscriptor_id,categoria,producto_id,nombre,url,ultimo_aviso_precio,alertas_suscriptores!inner(id,email,estado,ultimo_envio)&alertas_suscriptores.estado=eq.activo') as Record<string, unknown>[];

  const ahora = Date.now();
  const porPersona = new Map<string, { email: string; ultimo: number; filas: Record<string, unknown>[]; bajas: Baja[] }>();

  for (const f of filas || []) {
    const b = porClave.get(String(f.categoria) + '|' + String(f.producto_id));
    if (!b) continue;
    // Ya se avisó por este precio (o por uno más bajo): no se repite el aviso.
    const ya = f.ultimo_aviso_precio == null ? null : Number(f.ultimo_aviso_precio);
    if (ya != null && b.ahora >= ya) continue;

    const s = f.alertas_suscriptores as Record<string, unknown>;
    const sid = String(s.id);
    const ultimo = s.ultimo_envio ? Date.parse(String(s.ultimo_envio)) : 0;
    if (ahora - ultimo < HORAS_ENTRE_ENVIOS * 3600e3) continue;   // tope de uno cada 48 h

    const p = porPersona.get(sid) || { email: String(s.email), ultimo, filas: [], bajas: [] };
    p.filas.push(f);
    // El nombre que vio la persona manda sobre el de hoy: es el que reconoce.
    p.bajas.push({ ...b, nombre: String(f.nombre || b.nombre || ''), url: String(f.url || b.url || '') });
    porPersona.set(sid, p);
  }

  if (seco) {
    return {
      ok: true, seco: true,
      personas: porPersona.size,
      avisos: [...porPersona.values()].reduce((n, p) => n + p.bajas.length, 0),
      push: await sinTumbar(() => enviarPush(porClave, true)),
    };
  }

  let mandados = 0, fallos = 0;
  for (const [sid, p] of porPersona) {
    // El token no viaja en la consulta de arriba a propósito: se pide solo
    // para quien de verdad va a recibir correo.
    const sus = await db('alertas_suscriptores?id=eq.' + sid + '&select=token,envios') as Record<string, unknown>[];
    const token = sus && sus[0] ? String(sus[0].token) : '';
    if (!token) { fallos++; continue; }
    const llevaba = sus[0] && typeof sus[0].envios === 'number' ? (sus[0].envios as number) : 0;

    p.bajas.sort((a, b) => (b.pct || 0) - (a.pct || 0));
    const lista = p.bajas.slice(0, TOPE_FICHAS);
    const t = plantillaBajada(token, lista);

    let envioId = '', err = '';
    try { envioId = await mandar(p.email, t.asunto, t.html, t.texto, token); mandados++; }
    catch (e) { err = String(e).slice(0, 300); fallos++; }

    await db('alertas_envios', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ suscriptor_id: sid, tipo: 'bajada', asunto: t.asunto, productos: lista.length, proveedor_id: envioId || null, error: err || null }),
    });
    if (err) continue;

    const iso = new Date().toISOString();
    await db('alertas_suscriptores?id=eq.' + sid, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ ultimo_envio: iso, envios: llevaba + 1 }),
    });
    // El precio avisado se marca SOLO en los productos que fueron en el correo:
    // si se marcaran todos, los que no cupieron no volverían a avisar nunca.
    for (const b of lista) {
      const f = p.filas.find((x) => String(x.categoria) === b.categoria && String(x.producto_id) === b.id);
      if (!f) continue;
      await db('alertas_productos?id=eq.' + String(f.id), {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ ultimo_aviso_precio: b.ahora, ultimo_aviso: iso }),
      });
    }
  }
  const push = await sinTumbar(() => enviarPush(porClave, false));
  return { ok: true, personas: porPersona.size, mandados, fallos, push };
}

/**
 * Un correo de prueba a UNA dirección, para ver cómo quedó antes de que salga
 * de verdad. Es la misma plantilla y las mismas fichas que manda `enviar`: si
 * fuera una maqueta aparte, lo que se revisa no sería lo que luego llega.
 *
 * Lo que NO hace, y por eso es seguro correrlo cuando quieras:
 * · no mira la tabla de suscriptores para decidir a quién escribir — la
 *   dirección la pone quien llama, y es una sola;
 * · no escribe `ultimo_aviso_precio`, así que no "gasta" el aviso de nadie: el
 *   correo de verdad de ese producto sigue pendiente;
 * · no toca `ultimo_envio` ni el tope de 48 h.
 * Sí queda registrado en `alertas_envios` con tipo `prueba`, porque un correo
 * que salió y no aparece en ninguna parte es el que luego nadie sabe explicar.
 *
 * El asunto va con `[prueba]` delante: lo único que se cambia de la plantilla,
 * y está para que un correo de prueba no se confunda nunca con uno real.
 */
async function prueba(email: string, bajas: Baja[]) {
  if (!email || !/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) return { ok: false, error: 'correo' };
  const lista = (bajas || [])
    .filter((b) => b && b.categoria && b.id && typeof b.ahora === 'number')
    .sort((a, b) => (b.pct || 0) - (a.pct || 0))
    .slice(0, TOPE_FICHAS);
  if (!lista.length) return { ok: false, error: 'sin bajadas que enseñar' };

  // El token del pie tiene que llevar a algún sitio. Si esa dirección ya está
  // suscrita se usa el suyo —así se prueban de verdad /avisos/ y la baja—; si
  // no, va uno de pega y esos dos enlaces dirán que el token no existe, que es
  // justo lo que tienen que decir.
  const sus = await db('alertas_suscriptores?email=eq.' + encodeURIComponent(email) + '&select=id,token') as Record<string, unknown>[];
  const token = sus && sus[0] ? String(sus[0].token) : 'prueba-sin-token';

  const t = plantillaBajada(token, lista);
  const asunto = '[prueba] ' + t.asunto;

  let envioId = '', err = '';
  try { envioId = await mandar(email, asunto, t.html, t.texto, sus && sus[0] ? token : undefined); }
  catch (e) { err = String(e).slice(0, 300); }

  await db('alertas_envios', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      suscriptor_id: sus && sus[0] ? sus[0].id : null,
      tipo: 'prueba', asunto, productos: lista.length,
      proveedor_id: envioId || null, error: err || null,
    }),
  });

  return err
    ? { ok: false, error: err, fichas: lista.length }
    : { ok: true, fichas: lista.length, conFoto: lista.filter((b) => foto(b.img)).length, suscrito: !!(sus && sus[0]), id: envioId };
}

/** Cifras para el Centro. Ni un correo: solo cuántos. */
async function resumen() {
  const sus = await db('alertas_suscriptores?select=estado') as Record<string, unknown>[];
  const prod = await db('alertas_productos?select=estado,categoria') as Record<string, unknown>[];
  const env = await db('alertas_envios?select=tipo,error,creado&order=creado.desc&limit=200') as Record<string, unknown>[];
  const cuenta = (xs: Record<string, unknown>[], k: string) => {
    const o: Record<string, number> = {};
    for (const x of xs || []) o[String(x[k] ?? '?')] = (o[String(x[k] ?? '?')] || 0) + 1;
    return o;
  };
  const disp = await sinTumbar(() => db('push_dispositivos?select=envios')) as { envios: number }[] | null;
  const dispProd = await sinTumbar(() => db('push_productos?select=id')) as unknown[] | null;
  const porCat = cuenta((prod || []).filter((p) => p.estado === 'activo'), 'categoria');
  return {
    ok: true,
    suscriptores: cuenta(sus, 'estado'),
    productos: cuenta(prod, 'estado'),
    porCategoria: porCat,
    push: disp && dispProd ? {
      dispositivos: disp.length, productos: dispProd.length,
      avisos: disp.reduce((n, d) => n + Number(d.envios || 0), 0),
    } : null,
    envios: {
      total: (env || []).length,
      conError: (env || []).filter((e) => e.error).length,
      ultimo: env && env[0] ? String(env[0].creado) : null,
      porTipo: cuenta(env, 'tipo'),
    },
  };
}
/* ── Quién sigue qué: el panel del Centro y el reporte local ───────────────
   Dos acciones hermanas, las dos protegidas con la clave compartida:
     panel         → correos ENMASCARADOS (a***@gmail.com). Lo llama
                     `alertas-enviar.mjs` desde GitHub Actions, y lo que escribe
                     va al reporte que se commitea y se publica con el Centro.
     suscriptores  → correos COMPLETOS. SOLO lo llama el reporte local de Alan,
                     en su máquina, para el CSV del newsletter.
   El enmascarado ocurre AQUÍ, no en el script, para que el invariante se cumpla
   solo: a GitHub Actions nunca le llega un correo de verdad. */

function enmascarar(email: string) {
  const e = String(email || '');
  const i = e.lastIndexOf('@');
  if (i < 1) return '***';
  return e.slice(0, 1) + '***@' + e.slice(i + 1);
}

async function recolectarPersonas() {
  const sus = await db('alertas_suscriptores?select=id,email,estado,origen,creado,confirmado,ultimo_envio,envios&order=creado.desc') as Record<string, unknown>[];
  const prod = await db('alertas_productos?select=suscriptor_id,categoria,producto_id,nombre,url,precio_alta,estado,ultimo_aviso_precio,ultimo_aviso') as Record<string, unknown>[];
  const porSus = new Map<string, Record<string, unknown>[]>();
  for (const p of prod || []) {
    const k = String(p.suscriptor_id);
    if (!porSus.has(k)) porSus.set(k, []);
    porSus.get(k)!.push(p);
  }
  return (sus || []).map((s) => {
    const ps = porSus.get(String(s.id)) || [];
    const activos = ps.filter((p) => p.estado === 'activo');
    return {
      email: String(s.email),
      estado: String(s.estado),
      origen: (s.origen as string) || null,
      creado: (s.creado as string) || null,
      confirmado: (s.confirmado as string) || null,
      ultimoEnvio: (s.ultimo_envio as string) || null,
      envios: typeof s.envios === 'number' ? s.envios : 0,
      nProductos: activos.length,
      nNotificados: activos.filter((p) => p.ultimo_aviso_precio != null).length,
      productos: ps.map((p) => ({
        categoria: p.categoria, id: p.producto_id, nombre: p.nombre || '', url: p.url || '',
        precio: p.precio_alta == null ? null : Number(p.precio_alta),
        estado: p.estado,
        avisadoPrecio: p.ultimo_aviso_precio == null ? null : Number(p.ultimo_aviso_precio),
        ultimoAviso: p.ultimo_aviso || null,
      })),
    };
  });
}

/** Tabla por persona con el correo ENMASCARADO, para el Centro. Lleva lo que
    sigue cada quien (categoria, id, url, nombre, precio de alta): el script lo
    usa para contar cuántos bajaron hoy Y para enseñar la lista al hacer clic en
    la persona. Son productos de catálogo público; el único dato sensible, el
    correo, va enmascarado. */
async function panel() {
  const personas = await recolectarPersonas();
  return {
    ok: true,
    personas: personas.map((p) => ({
      m: enmascarar(p.email),
      estado: p.estado, origen: p.origen,
      creado: p.creado, confirmado: p.confirmado, ultimoEnvio: p.ultimoEnvio,
      envios: p.envios, nProductos: p.nProductos, nNotificados: p.nNotificados,
      activos: p.productos.filter((x) => x.estado === 'activo')
        .map((x) => ({
          c: x.categoria, id: x.id, u: x.url, n: x.nombre, pr: x.precio,
          // Cuándo y a qué precio se le AVISÓ de este producto por última vez (null = nunca).
          // Lo escribe enviar() solo en los productos que viajaron en el correo.
          ap: x.avisadoPrecio, av: x.ultimoAviso,
        })),
    })),
  };
}

/** Correos COMPLETOS. Esto SOLO lo llama el reporte local, en la máquina de
    Alan: nunca entra en nada que se commitee ni se publique. */
async function suscriptores() {
  return { ok: true, personas: await recolectarPersonas() };
}

/** HARD-DELETE de suscriptores por correo. Para limpiar cuentas de prueba: una
    'baja' las dejaría contadas como bajas, y lo que se quiere es que no cuenten
    para nada. Borra sus acuses (si no, quedarían con suscriptor_id null) y luego
    la persona; sus productos caen en cascada (ON DELETE CASCADE). Protegida con
    la clave compartida y solo borra los correos que se le pasan EXPLÍCITAMENTE:
    nunca hay un "borrar todo". */
async function borrar(emails: string[]) {
  const limpios = [...new Set((emails || [])
    .map((e) => String(e || '').trim().toLowerCase())
    .filter((e) => correoOk(e)))];
  if (!limpios.length) return { ok: false, error: 'sin_emails' };
  const resultados: { email: string; borrado: boolean; motivo?: string }[] = [];
  for (const email of limpios) {
    const f = await db('alertas_suscriptores?email=eq.' + encodeURIComponent(email) + '&select=id');
    const s = f && f[0];
    if (!s) { resultados.push({ email, borrado: false, motivo: 'no_existe' }); continue; }
    await db('alertas_envios?suscriptor_id=eq.' + s.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    await db('alertas_suscriptores?id=eq.' + s.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    resultados.push({ email, borrado: true });
  }
  return { ok: true, resultados, borrados: resultados.filter((r) => r.borrado).length };
}

/* ── Acciones ────────────────────────────────────────────────────────────── */

/**
 * Borra las altas que nunca se confirmaron y ya cumplieron 30 días. El aviso de
 * privacidad promete exactamente esto, así que no puede quedar esperando a un
 * proceso aparte: se hace aquí, de pasada, cada vez que alguien se da de alta.
 * Un fallo no debe tumbar el alta, por eso va en su propio try.
 */
async function purgaPendientes() {
  try {
    const limite = new Date(Date.now() - 30 * 86400000).toISOString();
    await db('alertas_suscriptores?estado=eq.pendiente&creado=lt.' + limite, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  } catch (e) { console.error('purga:', e); }
}

function limpiaProductos(x: unknown) {
  const crudos = Array.isArray(x) ? x : [];
  return crudos.slice(0, MAX_PRODUCTOS).map((p: Record<string, unknown>) => ({
    categoria: limpio(p.categoria, 60),
    producto_id: limpio(p.id, 80),
    nombre: limpio(p.nombre, 180),
    url: (() => {
      const u = limpio(p.url, 300);
      // Solo rutas del propio sitio: un enlace de afiliado NO entra aquí, y
      // una URL ajena en el correo nos convertiría en reenviadores de spam.
      return u && /^\/[\w\-/.?=&#]*$/.test(u) ? SITIO + u : null;
    })(),
    precio_alta: typeof p.precio === 'number' && isFinite(p.precio) && p.precio > 0 ? Math.round(p.precio) : null,
  })).filter((p) => p.categoria && p.producto_id);
}

async function alta(b: Record<string, unknown>) {
  // Trampa para robots: un campo oculto que una persona nunca llena.
  if (limpio(b.hp)) return { ok: true };

  purgaPendientes();   // sin await: no debe retrasar la respuesta

  const email = String(b.email || '').trim().toLowerCase();
  if (!correoOk(email)) return { ok: false, error: 'correo' };

  const productos = limpiaProductos(b.productos);

  if (!productos.length) return { ok: false, error: 'sin_productos' };

  // Alta o reencuentro del suscriptor
  const hay = await db('alertas_suscriptores?email=eq.' + encodeURIComponent(email) + '&select=*');
  let sus = hay && hay[0];

  if (!sus) {
    sus = (await db('alertas_suscriptores', {
      method: 'POST',
      body: JSON.stringify({ email, origen: limpio(b.origen, 120) }),
    }))[0];
  } else if (sus.estado === 'baja') {
    // Volvió después de darse de baja: vuelve a 'pendiente' y tiene que
    // confirmar otra vez. Una baja no se deshace sola.
    sus = (await db('alertas_suscriptores?id=eq.' + sus.id, {
      method: 'PATCH',
      body: JSON.stringify({ estado: 'pendiente', baja_motivo: null, baja_fecha: null }),
    }))[0];
  }

  // Los productos: upsert, para que volver a suscribirse reactive lo cerrado.
  await db('alertas_productos?on_conflict=suscriptor_id,categoria,producto_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(productos.map((p) => ({ ...p, suscriptor_id: sus.id, estado: 'activo', cerrado: null }))),
  });

  if (sus.estado === 'activo') return { ok: true, estado: 'activo' };

  // Pendiente: se manda la confirmación, con freno de reenvío.
  const ultimos = await db('alertas_envios?suscriptor_id=eq.' + sus.id
    + '&tipo=eq.confirmacion&order=creado.desc&limit=1&select=creado');
  if (ultimos && ultimos[0] && Date.now() - Date.parse(ultimos[0].creado) < REENVIO_MIN * 60000)
    return { ok: true, estado: 'pendiente', reenvio: false };

  const t = plantillaConfirmacion(sus.token, productos.map((p) => ({ nombre: p.nombre || '', precio: p.precio_alta })));
  let id: string | null = null, error: string | null = null;
  try { id = await mandar(email, t.asunto, t.html, t.texto, sus.token); }
  catch (e) { error = String(e).slice(0, 300); }

  await db('alertas_envios', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ suscriptor_id: sus.id, tipo: 'confirmacion', asunto: t.asunto, productos: productos.length, proveedor_id: id, error }),
  });

  if (error) return { ok: false, error: 'envio' };
  return { ok: true, estado: 'pendiente', reenvio: true };
}

async function confirmar(token: string) {
  const f = await db('alertas_suscriptores?token=eq.' + encodeURIComponent(token) + '&select=id,estado,email');
  const s = f && f[0];
  if (!s) return { ok: false, error: 'token' };
  if (s.estado === 'activo') return { ok: true, ya: true };
  await db('alertas_suscriptores?id=eq.' + s.id, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ estado: 'activo', confirmado: new Date().toISOString() }),
  });
  return { ok: true, ya: false };
}

async function estado(token: string) {
  const f = await db('alertas_suscriptores?token=eq.' + encodeURIComponent(token) + '&select=id,estado,frecuencia');
  const s = f && f[0];
  if (!s) return { ok: false, error: 'token' };
  const ps = await db('alertas_productos?suscriptor_id=eq.' + s.id
    + '&estado=eq.activo&select=categoria,producto_id,nombre,url,precio_alta&order=creado.desc');
  return {
    ok: true,
    estadoSus: s.estado,
    frecuencia: s.frecuencia,
    productos: (ps || []).map((p: Record<string, unknown>) => ({
      categoria: p.categoria, id: p.producto_id, nombre: p.nombre, url: p.url, precio: p.precio_alta,
    })),
  };
}

async function baja(token: string, producto: Record<string, unknown> | null, motivo: string | null) {
  const f = await db('alertas_suscriptores?token=eq.' + encodeURIComponent(token) + '&select=id');
  const s = f && f[0];
  if (!s) return { ok: false, error: 'token' };
  const ahora = new Date().toISOString();

  // Baja de UN producto ("ya lo compré" o "ya no me interesa")
  if (producto && producto.categoria && producto.id) {
    const nuevo = motivo === 'comprado' ? 'comprado' : 'baja';
    await db('alertas_productos?suscriptor_id=eq.' + s.id
      + '&categoria=eq.' + encodeURIComponent(String(producto.categoria))
      + '&producto_id=eq.' + encodeURIComponent(String(producto.id)), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ estado: nuevo, cerrado: ahora }),
    });
    const quedan = await db('alertas_productos?suscriptor_id=eq.' + s.id + '&estado=eq.activo&select=id');
    // Sin productos no hay de qué avisar: se da de baja la suscripción entera
    // en vez de dejarla viva mandando nada.
    if (!quedan || !quedan.length) {
      await db('alertas_suscriptores?id=eq.' + s.id, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ estado: 'baja', baja_motivo: nuevo === 'comprado' ? 'comprado' : 'usuario', baja_fecha: ahora }),
      });
      return { ok: true, tipo: 'producto', vacio: true };
    }
    return { ok: true, tipo: 'producto', vacio: false, quedan: quedan.length };
  }

  // Baja total
  await db('alertas_suscriptores?id=eq.' + s.id, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ estado: 'baja', baja_motivo: motivo === 'comprado' ? 'comprado' : 'usuario', baja_fecha: ahora }),
  });
  await db('alertas_productos?suscriptor_id=eq.' + s.id + '&estado=eq.activo', {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ estado: 'baja', cerrado: ahora }),
  });
  return { ok: true, tipo: 'total' };
}

/* Quitar UN producto desde la propia página, sin token.
   El botón de la tarjeta dice "Te avisamos", así que al apagarlo tiene que
   dejar de avisar de verdad — y el token solo vive dentro del correo. Aquí se
   identifica por la dirección que esa persona escribió en ESE dispositivo.
   No es autenticación, y no pretende serlo: quien sepa un correo podría
   quitarle un aviso. El daño llega hasta ahí (no se lee nada, no se da de alta
   nada, y la baja TOTAL sigue pidiendo token), y a cambio el botón no miente.
   Por eso responde SIEMPRE ok:true, exista o no el correo: una respuesta que
   distinguiera los dos casos sería una forma cómoda de preguntarle a la base
   quién está suscrito. */
async function quitar(email: string, producto: Record<string, unknown> | null, motivo: string | null) {
  if (!correoOk(email) || !producto || !producto.categoria || !producto.id) return { ok: true };
  const f = await db('alertas_suscriptores?email=eq.' + encodeURIComponent(email.trim().toLowerCase()) + '&select=id,token');
  const s = f && f[0];
  if (!s) return { ok: true };
  const r = await baja(String(s.token), producto, motivo) as Record<string, unknown>;
  return { ok: true, tipo: r.tipo || 'producto', vacio: !!r.vacio };
}

/* ── Entrada ─────────────────────────────────────────────────────────────── */

Deno.serve(async (req) => {
  const origen = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origen) });
  // ── Baja en un clic desde el cliente de correo (RFC 8058) ────────────────
  // Llega como POST sin JSON desde Gmail/Outlook, o como GET si la persona
  // abre el enlace a mano. El GET no da de baja: lo manda a la página, donde
  // puede quitar un solo producto en vez de todo. El POST sí, porque ahí la
  // decisión ya la tomó en su cliente de correo.
  const unsub = limpio(new URL(req.url).searchParams.get('unsub'), 60);
  if (unsub) {
    if (req.method === 'GET') {
      return Response.redirect(SITIO + '/alertas/baja/?t=' + encodeURIComponent(unsub), 302);
    }
    try { await baja(unsub, null, 'usuario'); } catch (e) { console.error('unsub:', e); }
    return new Response('Listo: ya no te escribiremos.', {
      status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'metodo' }, 405, origen);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ ok: false, error: 'json' }, 400, origen); }

  const t = limpio(b.t, 60) || '';
  try {
    switch (b.accion) {
      case 'alta':      return json(await alta(b), 200, origen);
      case 'confirmar': return json(await confirmar(t), 200, origen);
      case 'estado':    return json(await estado(t), 200, origen);
      case 'baja':      return json(await baja(t, (b.producto as Record<string, unknown>) || null, limpio(b.motivo, 20)), 200, origen);
      case 'quitar':    return json(await quitar(limpio(b.email, 160), (b.producto as Record<string, unknown>) || null, limpio(b.motivo, 20)), 200, origen);
      case 'push_clave':  return json({ ok: true, clave: (await llave()).publica }, 200, origen);
      case 'push_alta':   return json(await pushAlta(b), 200, origen);
      case 'push_quitar': return json(await pushQuitar(limpio(b.endpoint, 1000), (b.producto as Record<string, unknown>) || null), 200, origen);
      /* Las tres de abajo las llama el workflow de precios, no el navegador. */
      case 'seguidos':  return claveOk(b.clave) ? json(await seguidos(), 200, origen) : json({ ok: false, error: 'clave' }, 401, origen);
      case 'enviar':    return claveOk(b.clave) ? json(await enviar((b.bajas as Baja[]) || [], !b.aplicar), 200, origen) : json({ ok: false, error: 'clave' }, 401, origen);
      case 'prueba':    return claveOk(b.clave) ? json(await prueba(limpio(b.email, 160).toLowerCase(), (b.bajas as Baja[]) || []), 200, origen) : json({ ok: false, error: 'clave' }, 401, origen);
      case 'resumen':   return claveOk(b.clave) ? json(await resumen(), 200, origen) : json({ ok: false, error: 'clave' }, 401, origen);
      case 'panel':     return claveOk(b.clave) ? json(await panel(), 200, origen) : json({ ok: false, error: 'clave' }, 401, origen);
      case 'suscriptores': return claveOk(b.clave) ? json(await suscriptores(), 200, origen) : json({ ok: false, error: 'clave' }, 401, origen);
      case 'borrar':    return claveOk(b.clave) ? json(await borrar((b.emails as string[]) || []), 200, origen) : json({ ok: false, error: 'clave' }, 401, origen);
      default:          return json({ ok: false, error: 'accion' }, 400, origen);
    }
  } catch (e) {
    console.error('alertas:', e);
    return json({ ok: false, error: 'servidor' }, 500, origen);
  }
});
