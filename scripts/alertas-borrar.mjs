#!/usr/bin/env node
/**
 * alertas-borrar.mjs — borra cuentas de las alertas de precio, por correo.
 *
 * Para limpiar cuentas de PRUEBA (las tuyas de localhost, resend.dev, etc.) para
 * que no cuenten en los KPIs del newsletter. Es un HARD-DELETE: borra la persona,
 * sus productos (en cascada) y sus acuses de correo. Una 'baja' normal las dejaría
 * contadas como bajas; esto las quita del todo.
 *
 * Seguro por diseño:
 *   · Solo borra los correos que le pasas EN LA LÍNEA DE COMANDOS. No hay "borrar todo".
 *   · Por defecto es DRY-RUN: te enseña a quién borraría y qué sigue cada quien, y
 *     NO borra nada. Solo borra de verdad con --si.
 *
 * El navegador no puede hacer esto: va por la acción `borrar` de la Edge Function
 * con la clave compartida (ALERTAS_CRON_SECRET), igual que el reporte local.
 *
 * Uso:
 *   node scripts/alertas-borrar.mjs correo1@x.com correo2@y.com          # dry-run
 *   node scripts/alertas-borrar.mjs correo1@x.com correo2@y.com --si     # borra
 *
 * Variables: ALERTAS_CRON_SECRET (obligatoria), ALERTAS_FN_URL (opcional).
 */
const FN = process.env.ALERTAS_FN_URL || 'https://rrmojaeophhprkhrgevl.supabase.co/functions/v1/alertas';
const CLAVE = process.env.ALERTAS_CRON_SECRET || '';

const args = process.argv.slice(2);
const CONFIRMA = args.includes('--si');
const correoOk = (e) => /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[a-z]{2,}$/i.test(String(e || '').trim());
const emails = [...new Set(args.filter((a) => a !== '--si').map((e) => e.trim().toLowerCase()))];

async function api(accion, extra = {}) {
  const r = await fetch(FN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accion, clave: CLAVE, ...extra }),
  });
  const txt = await r.text();
  let j = null;
  try { j = JSON.parse(txt); } catch { /* no-JSON */ }
  if (!r.ok || !j || !j.ok) throw new Error(`${accion}: HTTP ${r.status} ${txt.slice(0, 200)}`);
  return j;
}

async function main() {
  if (!CLAVE) {
    console.log('⚠ Falta ALERTAS_CRON_SECRET. Ponla en el entorno (el MISMO valor que el secret de la Edge Function).');
    process.exit(1);
  }
  const malos = emails.filter((e) => !correoOk(e));
  if (!emails.length || malos.length) {
    console.log('Uso: node scripts/alertas-borrar.mjs correo1@x.com correo2@y.com [--si]');
    if (malos.length) console.log('  Correos que no parecen válidos: ' + malos.join(', '));
    else console.log('  Pásale al menos un correo. No hay "borrar todo" a propósito.');
    process.exit(1);
  }

  // Enseña a quién tocaría, con lo que sigue cada quien (correos COMPLETOS: es local).
  const { personas } = await api('suscriptores');
  const porCorreo = new Map((personas || []).map((p) => [String(p.email).toLowerCase(), p]));
  console.log(`\nCorreos pedidos: ${emails.length}\n`);
  let existen = 0;
  for (const e of emails) {
    const p = porCorreo.get(e);
    if (!p) { console.log(`  ✗ ${e} — no está en la base (se ignora)`); continue; }
    existen++;
    console.log(`  • ${e} — ${p.estado} · sigue ${p.nProductos} producto(s) · ${p.envios || 0} correo(s) enviados · alta ${String(p.creado || '').slice(0, 10)}`);
  }
  if (!existen) { console.log('\nNinguno de esos correos está en la base. Nada que borrar.'); return; }

  if (!CONFIRMA) {
    console.log(`\nDRY-RUN: no se borró nada. Para borrar de verdad esos ${existen}, repite el comando con  --si`);
    return;
  }

  console.log('\nBorrando (HARD-DELETE: persona + productos + acuses)…');
  const r = await api('borrar', { emails });
  for (const x of r.resultados || []) {
    console.log(`  ${x.borrado ? '✓ borrado' : '· ' + (x.motivo || 'sin cambio')}: ${x.email}`);
  }
  console.log(`\n✓ Listo: ${r.borrados || 0} cuenta(s) borrada(s). Vuelve a correr la corrida de precios (o espera la de mañana) y republico el Centro para que los KPIs lo reflejen.`);
}

await main();
