/**
 * Notificaciones push (Web Push) sin librerías ni servicio de pago.
 *
 * Solo criptografía estándar: el mensaje se cifra para el navegador que se
 * suscribió (RFC 8291, aes128gcm) y se firma con nuestra llave VAPID (RFC 8292).
 * Quien lo entrega es el servicio del propio navegador (Google, Mozilla, Apple
 * o Microsoft) y ninguno cobra por ello.
 */

type Bytes = Uint8Array<ArrayBuffer>;
const te = new TextEncoder();

export function b64u(b: ArrayBuffer | Uint8Array) {
  let s = '';
  for (const x of new Uint8Array(b as ArrayBuffer)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function deB64u(s: string): Bytes {
  const c = atob(String(s).replace(/-/g, '+').replace(/_/g, '/'));
  const o = new Uint8Array(c.length);
  for (let i = 0; i < c.length; i++) o[i] = c.charCodeAt(i);
  return o;
}
function une(...ps: Uint8Array[]): Bytes {
  const o = new Uint8Array(ps.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of ps) { o.set(p, i); i += p.length; }
  return o;
}
async function hmac(llave: Bytes, datos: Bytes): Promise<Bytes> {
  const k = await crypto.subtle.importKey('raw', llave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, datos));
}
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const UNO = new Uint8Array([1]);

export type Suscripcion = { endpoint: string; p256dh: string; auth: string };

/* La dirección a la que manda el servidor la da el navegador, o sea que llega de
   fuera: sin esta lista cualquiera podría usar la función para hacer peticiones a
   donde quisiera. */
const SERVICIOS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

export function suscripcionOk(x: unknown): Suscripcion | null {
  const s = (x || {}) as Record<string, unknown>;
  const k = (s.keys || {}) as Record<string, unknown>;
  const endpoint = String(s.endpoint || ''), p256dh = String(k.p256dh || ''), auth = String(k.auth || '');
  if (endpoint.length > 1000) return null;
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:' || u.port || u.username || !SERVICIOS.some((r) => r.test(u.hostname))) return null;
    const pub = deB64u(p256dh);
    if (pub.length !== 65 || pub[0] !== 4 || deB64u(auth).length !== 16) return null;
  } catch { return null; }
  return { endpoint, p256dh, auth };
}

/** `fijo` solo lo usan las pruebas, para comparar con el ejemplo del RFC. */
export async function cifra(s: Suscripcion, texto: string, fijo?: { par: CryptoKeyPair; sal: Bytes }): Promise<Bytes> {
  const par = fijo ? fijo.par : await crypto.subtle.generateKey(EC, true, ['deriveBits']) as CryptoKeyPair;
  const sal = fijo ? fijo.sal : crypto.getRandomValues(new Uint8Array(16));
  const suya = deB64u(s.p256dh);
  const nuestra = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const pub = await crypto.subtle.importKey('raw', suya, EC, false, []);
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, par.privateKey, 256));

  const ikm = await hmac(await hmac(deB64u(s.auth), comun), une(te.encode('WebPush: info\0'), suya, nuestra, UNO));
  const prk = await hmac(sal, ikm);
  const cek = (await hmac(prk, une(te.encode('Content-Encoding: aes128gcm\0'), UNO))).slice(0, 16);
  const iv = (await hmac(prk, une(te.encode('Content-Encoding: nonce\0'), UNO))).slice(0, 12);

  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cif = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, une(te.encode(texto), new Uint8Array([2]))));
  // sal | tamaño de registro (4096) | largo de la llave | nuestra llave | cifrado
  return une(sal, new Uint8Array([0, 0, 16, 0, nuestra.length]), nuestra, cif);
}

export type Vapid = { publica: string; privada: JsonWebKey };

export async function creaVapid(): Promise<Vapid> {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return {
    publica: b64u(await crypto.subtle.exportKey('raw', par.publicKey)),
    privada: await crypto.subtle.exportKey('jwk', par.privateKey),
  };
}

export async function firma(v: Vapid, endpoint: string, contacto: string) {
  const parte = (o: unknown) => b64u(te.encode(JSON.stringify(o)));
  const cuerpo = parte({ typ: 'JWT', alg: 'ES256' }) + '.'
    + parte({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contacto });
  const k = await crypto.subtle.importKey('jwk', v.privada, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const f = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, te.encode(cuerpo));
  return `vapid t=${cuerpo}.${b64u(f)}, k=${v.publica}`;
}

/** 'ok', 'muerta' (el navegador ya no la acepta: hay que borrarla) o 'fallo'. */
export async function manda(v: Vapid, s: Suscripcion, datos: unknown, contacto: string): Promise<'ok' | 'muerta' | 'fallo'> {
  const cuerpo = await cifra(s, JSON.stringify(datos));
  const r = await fetch(s.endpoint, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: await firma(v, s.endpoint, contacto),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'normal',
    },
    body: cuerpo,
  });
  if (r.ok) return 'ok';
  if (r.status === 404 || r.status === 410) return 'muerta';
  console.error('push', r.status, (await r.text()).slice(0, 200));
  return 'fallo';
}
