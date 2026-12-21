/* _google-auth.mjs — la credencial de Google y las dos llamadas de siempre.
 *
 * Vivía dentro de `analitica.mjs`, que se ejecuta ENTERO al importarlo (no tiene
 * guarda y termina en `process.exit`), así que cualquier otro script que quiera
 * preguntarle a GA4 o a Search Console no podía reusarlo: o duplicaba cuarenta
 * líneas de firma de JWT o no preguntaba. Se saca aquí, que es como ya están
 * `_ofertas.js`, `_articulos.js` o `_html-precios.js`.
 *
 * La credencial es una cuenta de servicio: en Actions, el secret
 * `GOOGLE_SERVICE_ACCOUNT_JSON` (JSON tal cual o en base64); en la máquina,
 * `scripts/.google-sa.json`, que está en .gitignore. Sin dependencias a
 * propósito —el repo no tiene paso de compilación—, así que el JWT se firma
 * con `node:crypto`.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));

export const b64url = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');

export function cuentaServicio() {
  const crudo = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON || '';
  let txt = crudo.trim();
  if (!txt) {
    const local = path.join(DIR, '.google-sa.json');
    if (fs.existsSync(local)) txt = fs.readFileSync(local, 'utf8');
  }
  if (!txt) return null;
  // el secret puede venir en base64 para que GitHub no lo parta en líneas
  if (!txt.startsWith('{')) {
    try { txt = Buffer.from(txt, 'base64').toString('utf8'); } catch { /* se cae abajo */ }
  }
  let sa;
  try { sa = JSON.parse(txt); } catch { throw new Error('La credencial no es un JSON válido'); }
  if (!sa.client_email || !sa.private_key) throw new Error('A la credencial le falta client_email o private_key');
  sa.private_key = String(sa.private_key).replace(/\\n/g, '\n');
  return sa;
}

export async function token(sa, scopes) {
  const ahora = Math.floor(Date.now() / 1000);
  const cabeza = b64url({ alg: 'RS256', typ: 'JWT' });
  const cuerpo = b64url({
    iss: sa.client_email, scope: scopes.join(' '),
    aud: 'https://oauth2.googleapis.com/token', exp: ahora + 3600, iat: ahora
  });
  const firma = crypto.createSign('RSA-SHA256').update(cabeza + '.' + cuerpo).sign(sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: cabeza + '.' + cuerpo + '.' + firma
    })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    throw new Error('No se pudo autenticar con Google (' + r.status + '): ' + (j.error_description || j.error || 'sin detalle'));
  }
  return j.access_token;
}

export async function api(url, tk, cuerpo) {
  const r = await fetch(url, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { authorization: 'Bearer ' + tk, 'content-type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { /* respuesta rara */ }
  if (!r.ok) {
    const det = (j && j.error && (j.error.message || j.error.status)) || txt.slice(0, 200);
    const e = new Error('HTTP ' + r.status + ': ' + det);
    e.status = r.status;
    throw e;
  }
  return j;
}
