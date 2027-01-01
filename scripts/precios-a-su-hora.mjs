#!/usr/bin/env node
/**
 * precios-a-su-hora.mjs — lanza la corrida de precios por enlace a las 7:00, 13:00 y 20:00 de CDMX (1-ene-2027, Alan).
 *
 * Los precios cambian varias veces al día y GitHub entrega sus crons con horas de retraso, así que la despierta
 * la tarea de Windows «Comparalo - corridas de precios» (y su «repaso», cada media hora), igual que a la pasada de redes. Si la
 * computadora está apagada, precios-respaldo.yml corre esto mismo desde GitHub: llega tarde, pero llega.
 * La regla es una sola para los dos: si la última hora fija ya pasó y nadie ha lanzado esa corrida, se lanza.
 * Una lanzada a mano desde media hora antes cuenta como esa; una que falló también, porque insistir alarga los
 * bloqueos de Mercado Libre. Más de 4 horas tarde ya no se lanza: se espera a la siguiente.
 *
 *   node scripts/precios-a-su-hora.mjs [--simulacro]
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HORAS = [7, 13, 20]; // CDMX: UTC−6 todo el año, sin horario de verano
const REPO = 'alancamachorespaldo-hue/compara.mx';
const WORKFLOW = 'precios-por-link.yml';
const H = 36e5, UTC = 6, TARDE = 4 * H, ANTES = 0.5 * H;

/** La última hora fija que ya pasó, en ms. */
export function ultimaHora(ahora) {
  const mx = new Date(ahora - UTC * H);
  const dia = Date.UTC(mx.getUTCFullYear(), mx.getUTCMonth(), mx.getUTCDate()) + UTC * H;
  return [-24, 0].flatMap(d => HORAS.map(h => dia + (d + h) * H)).filter(t => t <= ahora).at(-1);
}

/** ¿Toca lanzar? `corridas` = [{ createdAt, updatedAt, conclusion }]. */
export function toca(ahora, corridas) {
  const hora = ultimaHora(ahora);
  if (ahora - hora > TARDE) return { si: false, hora, motivo: 'ya pasó demasiado de esa hora' };
  const hecha = corridas.some(c => {
    if (new Date(c.createdAt) < hora - ANTES) return false;
    // GitHub cancela la que espera en la fila `datos-comparalo` si llega otra: esa no corrió y se repite.
    return !(c.conclusion === 'cancelled' && new Date(c.updatedAt) - new Date(c.createdAt) < 5 * 6e4);
  });
  return { si: !hecha, hora, motivo: hecha ? 'esa corrida ya se lanzó' : 'toca' };
}

const espera = ms => new Promise(r => setTimeout(r, ms));
/** La red de la computadora se corta a ratos: cada llamada se intenta varias veces. */
async function gh(args, veces = 6) {
  for (let i = 1; ; i++) {
    try { return execFileSync('gh', args, { encoding: 'utf8', timeout: 30000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { if (i >= veces) throw e; await espera(8000); }
  }
}

function apunta(t) {
  const linea = new Date(Date.now() - UTC * H).toISOString().slice(0, 16).replace('T', ' ') + ' CDMX  ' + t;
  console.log(linea);
  if (process.env.GITHUB_ACTIONS) return;
  const log = fileURLToPath(new URL('./.precios-hora.log', import.meta.url));
  appendFileSync(log, linea + '\n');
  if (statSync(log).size > 100000) writeFileSync(log, readFileSync(log, 'utf8').split('\n').slice(-300).join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const leer = async () => JSON.parse(await gh(['run', 'list', '--repo', REPO, '--workflow', WORKFLOW, '--limit', '10', '--json', 'createdAt,updatedAt,conclusion']));
    const t = toca(Date.now(), await leer());
    const cual = new Date(t.hora - UTC * H).toISOString().slice(11, 16);
    if (!t.si) console.log(`La de las ${cual}: ${t.motivo}.`);
    else if (process.argv.includes('--simulacro')) console.log(`La de las ${cual}: aquí la lanzaría.`);
    else {
      // Un solo intento por vuelta, y antes de repetir se mira si sí entró: un corte después de lanzarla la duplicaría.
      for (let i = 1; ; i++) {
        try { await gh(['workflow', 'run', WORKFLOW, '--repo', REPO, '--ref', 'main', '-f', 'categoria=all', '-f', 'aplicar=true', '-f', 'max_salto=60'], 1); break; }
        catch (e) {
          await espera(15000);
          if (!toca(Date.now(), await leer()).si) break;
          if (i >= 5) throw e;
        }
      }
      apunta(`lanzada la corrida de las ${cual}`);
    }
  } catch (e) { apunta('ERROR: ' + String(e.stderr || e.message).trim().split('\n')[0]); process.exit(1); }
}
