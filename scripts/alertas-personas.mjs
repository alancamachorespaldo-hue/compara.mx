#!/usr/bin/env node
/**
 * alertas-personas.mjs — el reporte LOCAL de quién dejó su correo (fase 1/2).
 *
 * Es el único lugar donde salen los CORREOS COMPLETOS. A propósito:
 *   · El Centro va enmascarado (a***@gmail.com): es un artifact público.
 *   · El repo NO puede llevar correos: el repo es el sitio, todo lo commiteado
 *     se publica en comparalo.mx.
 * Por eso esto NO corre en GitHub Actions y NO se commitea: escribe en
 * `alertas-export/`, que está en .gitignore (como `exportar-historico.mjs`), y
 * lo abres solo tú, en tu máquina. De ahí sale el CSV para el newsletter.
 *
 * Pide la tabla completa a la acción `suscriptores` de la Edge Function, con la
 * MISMA clave compartida que usa el envío (ALERTAS_CRON_SECRET). Cruza lo que
 * sigue cada quien con las bajadas de hoy para la columna "bajó hoy".
 *
 * Uso:
 *   node scripts/alertas-personas.mjs
 *
 * Variables: ALERTAS_CRON_SECRET (obligatoria), ALERTAS_FN_URL (opcional).
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..');

const FN = process.env.ALERTAS_FN_URL || 'https://rrmojaeophhprkhrgevl.supabase.co/functions/v1/alertas';
const CLAVE = process.env.ALERTAS_CRON_SECRET || '';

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
  try { j = JSON.parse(txt); } catch { /* respuesta no-JSON */ }
  if (!r.ok || !j || !j.ok) throw new Error(`${accion}: HTTP ${r.status} ${txt.slice(0, 200)}`);
  return j;
}

/* CSV como el del histórico: punto y coma y UTF-8 con BOM, para que Excel en
   español lo abra sin pelear. */
const BOM = '﻿';
const celda = (v) => {
  const s = v == null ? '' : String(v);
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const csv = (filas) => BOM + filas.map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n';
const dia = (iso) => (iso ? String(iso).slice(0, 10) : '');

async function main() {
  if (!CLAVE) {
    console.log('⚠ Falta ALERTAS_CRON_SECRET: no puedo pedir la lista.');
    console.log('  Ponla en el entorno (el MISMO valor que el secret de la Edge Function) y vuelve a correr.');
    process.exit(1);
  }

  // Índice de bajadas de hoy, para "bajó hoy". Mismo cruce que alertas-enviar.mjs:
  // por la clave propia (favKey) y por las claves de la página (cruce por URL).
  const bajadas = leer(p('assets', 'data', 'bajadas.json')) || { categorias: {} };
  const indice = new Map();
  for (const [clave, lista] of Object.entries(bajadas.categorias || {})) {
    for (const b of lista || []) indice.set(clave + '|' + String(b.id), b);
  }
  const porPagina = new Map();
  try {
    const { entradas } = require(p('scripts', 'categorias.js'));
    for (const [clave, info] of entradas()) {
      if (!(bajadas.categorias || {})[clave]) continue;
      const url = '/' + String(info.file || '').replace(/index\.html$/, '');
      if (!porPagina.has(url)) porPagina.set(url, []);
      porPagina.get(url).push(clave);
    }
  } catch { /* sin categorias.js: solo cruce por favKey */ }
  const norm = (u) => {
    let s = String(u || '').trim().replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, '');
    if (!s.startsWith('/')) s = '/' + s;
    if (!s.endsWith('/')) s += '/';
    return s;
  };
  const bajaHoy = (cat, id, url) => {
    for (const c of [cat, ...(porPagina.get(norm(url)) || [])]) if (indice.has(c + '|' + String(id))) return true;
    return false;
  };

  const { personas } = await api('suscriptores');
  if (!personas || !personas.length) {
    console.log('Todavía nadie ha dejado su correo.');
    return;
  }

  // Carpeta fechada, ignorada por git.
  const hoy = new Date().toISOString().slice(0, 10);
  const dir = p('alertas-export', hoy);
  mkdirSync(dir, { recursive: true });

  // 1) Una fila por persona.
  const sus = [['correo', 'estado', 'productos', 'notificados', 'bajo_hoy', 'alta', 'confirmado', 'ultimo_envio', 'envios', 'origen']];
  // 2) Una fila por (persona, producto).
  const seg = [['correo', 'estado_persona', 'categoria', 'producto_id', 'nombre', 'precio_alta', 'estado_producto', 'avisado_precio', 'ultimo_aviso', 'bajo_hoy', 'url']];
  // 3) Solo correos activos, para importar al newsletter.
  const news = [['email', 'productos', 'alta']];

  let activos = 0;
  for (const x of personas) {
    const bh = (x.productos || []).filter((q) => q.estado === 'activo' && bajaHoy(q.categoria, q.id, q.url)).length;
    sus.push([x.email, x.estado, x.nProductos || 0, x.nNotificados || 0, bh,
      dia(x.creado), dia(x.confirmado), dia(x.ultimoEnvio), x.envios || 0, x.origen || '']);
    for (const q of x.productos || []) {
      seg.push([x.email, x.estado, q.categoria, q.id, q.nombre || '', q.precio == null ? '' : q.precio,
        q.estado, q.avisadoPrecio == null ? '' : q.avisadoPrecio, dia(q.ultimoAviso),
        q.estado === 'activo' && bajaHoy(q.categoria, q.id, q.url) ? 'sí' : '', q.url || '']);
    }
    if (x.estado === 'activo') { activos++; news.push([x.email, x.nProductos || 0, dia(x.creado)]); }
  }

  writeFileSync(join(dir, 'suscriptores.csv'), csv(sus));
  writeFileSync(join(dir, 'seguimientos.csv'), csv(seg));
  writeFileSync(join(dir, 'correos-newsletter.csv'), csv(news));
  writeFileSync(join(dir, 'resumen.json'), JSON.stringify({
    generado: new Date().toISOString(),
    total: personas.length,
    activos,
    pendientes: personas.filter((x) => x.estado === 'pendiente').length,
    bajas: personas.filter((x) => x.estado === 'baja').length,
    productosSeguidos: personas.reduce((n, x) => n + (x.nProductos || 0), 0),
  }, null, 2) + '\n');

  console.log(`✓ ${personas.length} persona(s) · ${activos} activa(s) para el newsletter.`);
  console.log('  → ' + join('alertas-export', hoy, 'suscriptores.csv') + '   (una fila por persona)');
  console.log('  → ' + join('alertas-export', hoy, 'seguimientos.csv') + '   (una fila por producto seguido)');
  console.log('  → ' + join('alertas-export', hoy, 'correos-newsletter.csv') + '   (solo correos activos)');
  console.log('  Esta carpeta está en .gitignore: no se publica. No la commitees.');
}

await main();
