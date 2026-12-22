#!/usr/bin/env node
/**
 * aplicar-mapa-especs.mjs — rellena las CARACTERÍSTICAS vacías de productos YA PUBLICADOS
 * aplicando el `mapa` + `valores` que la categoría declara en el bloque `descubrir` de
 * categorias.js. (30-nov-2026)
 *
 * POR QUÉ EXISTE. Ese mapa solo lo usaba `descubrir-catalogo.mjs`, o sea únicamente los
 * productos que entran por la bandeja. Lo ya publicado dependía de `especs-por-id.mjs`, que
 * empareja por NOMBRE de la clave contra el NOMBRE del atributo de ML ("capacidad" ↔
 * "Capacidad en volumen"). Esa heurística no alcanza cuando la clave del sitio no se parece al
 * atributo: en lentes inteligentes `micas` es "Tratamiento de la lente" y `forma` es "Forma del
 * armazón", así que nunca casaban y las tarjetas enseñaban "Sin dato" teniendo el dato guardado
 * en `_mlAtributos` desde el alta. Este script usa el mapa explícito, que es el que sí lo sabe.
 *
 * SOLO RELLENA LO VACÍO. Una característica con valor se respeta siempre —puede estar curada a
 * mano— y la diferencia con lo que dice ML se reporta para revisarla, nunca se escribe. Tampoco
 * se inventan claves: solo se tocan las que la categoría declara en su `mapa`.
 *
 * NO ESCRIBE LA PÁGINA. Escribe `merged-admin.json`; llevar las características a las tarjetas
 * es trabajo de `sync-especs.mjs`, que ya existe y parsea el array antes de guardarlo.
 *
 * Uso:
 *   node scripts/aplicar-mapa-especs.mjs --categoria=tecnologia_lentes          (simulacro)
 *   node scripts/aplicar-mapa-especs.mjs --categoria=tecnologia_lentes --aplicar
 *   node scripts/aplicar-mapa-especs.mjs --todas --aplicar
 */
import 'dotenv/config';
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { CATEGORIAS, conDescubrir, tituloDe } from './categorias.js';
import { mapearEspecs } from './descubrir-catalogo.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const BASE = resolve(ROOT, 'scripts/merged-admin.json');
const API = 'https://api.mercadolibre.com';
const HOY = new Date().toISOString().slice(0, 10);

const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=');
const tiene = (n) => process.argv.includes(`--${n}`);
const APLICAR = tiene('aplicar');
const CONCURRENCIA = Number(arg('concurrencia')) || 4;

const vacio = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
const publicado = (p) => !p._eliminado && p.activo !== false && p._publicar !== false;

async function getToken() {
  const { ML_CLIENT_ID: id, ML_CLIENT_SECRET: secret, ML_REFRESH_TOKEN: refresh } = process.env;
  if (!id || !secret) throw new Error('Faltan ML_CLIENT_ID y ML_CLIENT_SECRET en .env');
  const pide = (body) => fetch(`${API}/oauth/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  if (refresh) {
    const r = await pide({ grant_type: 'refresh_token', client_id: id, client_secret: secret, refresh_token: refresh });
    if (r.ok) return (await r.json()).access_token;
  }
  const r = await pide({ grant_type: 'client_credentials', client_id: id, client_secret: secret });
  if (!r.ok) throw new Error(`Token error ${r.status}`);
  return (await r.json()).access_token;
}

/** Atributos por ID (el `mapa` de categorias.js habla en IDs: LENS_TREATMENT, no "Tratamiento…"). */
function porId(d) {
  const out = {};
  for (const a of d?.attributes ?? []) {
    const v = a.value_name == null ? '' : String(a.value_name).trim();
    if (a.id && v && v !== '-') out[a.id] = v;
  }
  // Mismo pseudo-atributo que `attrsDe` de descubrir-catalogo.mjs: el dominio del catálogo, para
  // las categorías cuyo `mapa` lo declara (juguetes para perro saca de ahí el tipo de juguete).
  const dom = String(d?.domain_id ?? '').trim();
  if (dom) out._DOMAIN = dom;
  return out;
}

async function ficha(mlId, token) {
  for (let i = 0; i < 3; i++) {
    let r;
    try {
      r = await fetch(`${API}/products/${mlId}`, {
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000),
      });
    } catch { await new Promise((s) => setTimeout(s, 800 * (i + 1))); continue; }
    if (r.ok) return { ok: true, data: await r.json() };
    if (r.status === 429 || r.status >= 500) { await new Promise((s) => setTimeout(s, 1000 * 2 ** i)); continue; }
    return { ok: false, status: r.status };
  }
  return { ok: false };
}

async function enParalelo(items, n, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; await fn(items[i]); }
  }));
}

async function main() {
  const cats = tiene('todas')
    ? conDescubrir().map(([k]) => k)
    : (arg('categoria') || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!cats.length) { console.error('❌ Indica --categoria=clave[,clave] o --todas'); process.exit(1); }

  const base = JSON.parse(readFileSync(BASE, 'utf8'));
  let token;
  try { token = await getToken(); } catch (e) { console.error('❌', e.message); process.exit(1); }

  const reporte = {};
  let totalLlenadas = 0, totalDifieren = 0, totalErr = 0;

  for (const cat of cats) {
    const cfg = CATEGORIAS[cat]?.descubrir;
    if (!cfg?.mapa) { console.error(`⚠️  ${cat}: sin bloque descubrir.mapa, se omite`); continue; }
    const lista = (base[cat] || []).filter((p) => publicado(p) && p.mlId);
    const claves = [...new Set(Object.values(cfg.mapa).flat())];
    console.log(`\n── ${tituloDe(cat)} · ${lista.length} productos · claves: ${claves.join(', ')}`);

    const llenadas = {}, difieren = [], errores = [];
    await enParalelo(lista, CONCURRENCIA, async (p) => {
      const f = await ficha(p.mlId, token);
      if (!f.ok) { errores.push({ id: p.id, mlId: p.mlId, status: f.status ?? 'sin respuesta' }); return; }
      const mapeadas = mapearEspecs(porId(f.data), cfg);
      p.especs = p.especs && typeof p.especs === 'object' ? p.especs : {};
      for (const [k, v] of Object.entries(mapeadas)) {
        if (vacio(p.especs[k])) {
          p.especs[k] = v;
          (llenadas[k] = llenadas[k] || []).push(p.id);
        } else if (String(p.especs[k]) !== String(v)) {
          difieren.push({ id: p.id, clave: k, nuestro: p.especs[k], ml: v });
        }
      }
      if (Object.keys(mapeadas).length) p._especsMapaFecha = HOY;
    });

    for (const k of claves) {
      const n = (llenadas[k] || []).length;
      const con = lista.filter((p) => !vacio((p.especs || {})[k])).length;
      console.log(`   ${k.padEnd(18)} +${String(n).padStart(3)}  →  ${con}/${lista.length}`);
      totalLlenadas += n;
    }
    if (difieren.length) {
      console.log(`   · ${difieren.length} difieren de ML (NO se tocaron):`);
      for (const d of difieren.slice(0, 8)) console.log(`       id ${d.id} ${d.clave}: nuestro "${d.nuestro}" · ML "${d.ml}"`);
      if (difieren.length > 8) console.log(`       …y ${difieren.length - 8} más (ver el reporte)`);
    }
    if (errores.length) console.log(`   · ${errores.length} sin respuesta de la API`);
    totalDifieren += difieren.length; totalErr += errores.length;
    reporte[cat] = { generado: HOY, llenadas, difieren, errores };
  }

  console.log(`\n${totalLlenadas} características rellenadas · ${totalDifieren} difieren · ${totalErr} errores`);
  if (!APLICAR) { console.log('\nSimulacro: nada se escribió. Agrega --aplicar.'); return; }
  writeFileSync(BASE, JSON.stringify(base, null, 2), 'utf8');
  writeFileSync(resolve(ROOT, 'scripts/mapa-especs-report.json'), JSON.stringify(reporte, null, 1) + '\n');
  console.log('✅ merged-admin.json y mapa-especs-report.json escritos.');
  console.log('   Después: node scripts/sync-especs.mjs --categoria=' + cats.join(',') + ' --aplicar');
}

main();
