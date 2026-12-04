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
 *
 * Secretos que necesita (Supabase → Edge Functions → Secrets):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (los pone Supabase solo)
 *   RESEND_API_KEY                            (de resend.com)
 *   ALERTAS_REMITENTE                         p.ej. "comparalo.mx <alertas@comparalo.mx>"
 *
 * Desplegar:  supabase functions deploy alertas --project-ref <ref>
 */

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

function pie(token: string) {
  const baja = SITIO + '/alertas/baja/?t=' + encodeURIComponent(token);
  return `<tr><td style="padding:18px 24px 22px;background:#f7faf9;border-top:1px solid #e3e9e7">
<p style="margin:0 0 8px;font:13px/1.55 ${FUENTE};color:#6b7c77">
Recibes este correo porque pediste que te avisáramos cuando bajen de precio productos de comparalo.mx. Nunca compartimos tu dirección.</p>
<p style="margin:0;font:13px/1.55 ${FUENTE};color:#6b7c77">
<a href="${baja}" style="color:#006847">Administrar o darme de baja</a> &nbsp;·&nbsp;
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
Falta un paso. Da clic en el botón y te avisaremos <b>solo cuando alguno de estos productos baje de precio</b> en Mercado Libre. Nada de correos diarios.</p>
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

async function alta(b: Record<string, unknown>) {
  // Trampa para robots: un campo oculto que una persona nunca llena.
  if (limpio(b.hp)) return { ok: true };

  purgaPendientes();   // sin await: no debe retrasar la respuesta

  const email = String(b.email || '').trim().toLowerCase();
  if (!correoOk(email)) return { ok: false, error: 'correo' };

  const crudos = Array.isArray(b.productos) ? b.productos : [];
  const productos = crudos.slice(0, MAX_PRODUCTOS).map((p: Record<string, unknown>) => ({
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
      default:          return json({ ok: false, error: 'accion' }, 400, origen);
    }
  } catch (e) {
    console.error('alertas:', e);
    return json({ ok: false, error: 'servidor' }, 500, origen);
  }
});
