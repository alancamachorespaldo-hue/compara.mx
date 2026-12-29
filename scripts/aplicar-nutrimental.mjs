#!/usr/bin/env node
/**
 * aplicar-nutrimental.mjs — mete en merged-admin.json la información nutrimental que se revisó
 * en el Centro de Control (la etiqueta del suplemento y sus valores por porción), sin tocar
 * precios, enlaces ni la imagen principal.
 *
 *   node scripts/aplicar-nutrimental.mjs <archivo.json>            # solo reporte
 *   node scripts/aplicar-nutrimental.mjs <archivo.json> --aplicar
 *   node scripts/aplicar-nutrimental.mjs <archivo.json> --aplicar --forzar  # pisa lo ya aprobado
 *
 * EL CICLO (14-dic-2026). Los valores nutrimentales por porción —EPA, DHA, mg de magnesio, las B,
 * UI de vitamina D— viven en la ETIQUETA del bote, no en la API de Mercado Libre (que los manda en
 * texto libre o no los manda). El reparto:
 *     · la API      → la galería de fotos del catálogo (`_mlFotos`, scripts/especs-por-id.mjs)
 *     · tú + ChatGPT → identificar CUÁL foto es la etiqueta y leer sus números (análisis externo)
 *     · este script → escribir lo aprobado en la base
 * No se integra ninguna API de IA al sitio: el análisis es un paso manual fuera de aquí, y lo que
 * llega es el JSON que devuelve ese análisis, ya revisado en el Centro.
 *
 * LA IMAGEN DE LA ETIQUETA SALE SOLO DE LA GALERÍA DEL PROPIO PRODUCTO (decisión del 14-dic-2026,
 * Alan). Nunca una imagen subida ni de un tercero: así sigue alojada en mlstatic con el mismo
 * permiso que la imagen principal, y este script lo COMPRUEBA —si el producto tiene `_mlFotos`, la
 * URL elegida tiene que ser una de ellas (comparando el identificador estable de la imagen, no el
 * tamaño ni el formato)—. Una etiqueta que no es foto de este producto se rechaza.
 *
 * NO PISA LO APROBADO. Si el producto ya tiene `nutri.verificado === true`, un cambio que toque sus
 * valores o su imagen se frena y se reporta, salvo --forzar. Es la misma promesa de la fase 8: una
 * vez que tú diste por buena una etiqueta, ninguna corrida ni ninguna reimportación la machaca.
 *
 * Forma del JSON (la del botón del Centro; un envoltorio propio para no confundirlo con los otros
 * dos que viajan a workflows):
 *   { "categoria": "omega3",
 *     "nutrimental": [
 *       { "id": "1", "mlId": "MLM65113031",
 *         "estado": "completo",                 // completo | incompleto | sin_etiqueta | pendiente
 *         "verificado": true,                   // tu visto bueno en el Centro
 *         "etiquetaImg": "https://http2.mlstatic.com/…-O.jpg",
 *         "porcion": "2 softgels", "unidades": "60 softgels",
 *         "valores": { "epa": "1000 mg", "dha": "400 mg", "omegaTotal": "1400 mg" },
 *         "vitaminas": [ { "nombre": "Vitamina E", "cantidad": "10 mg" } ],
 *         "ingredientes": [ "Aceite de pescado de anchoa", "Gelatina", "Glicerina" ],
 *         "observaciones": "La etiqueta no declara el peso total del envase." }
 *     ] }
 * Una cadena vacía en `etiquetaImg`, `porcion`, `unidades` u `observaciones` borra ese dato. Un
 * campo ausente se deja como esté en la base (no se toca). `valores` ausente no borra los que haya;
 * para quitar una clave de `valores`, mándala con cadena vacía.
 *
 * Qué escribe: SOLO la base (el bloque `nutri` del producto). El distintivo y la tabla en la página
 * pública son otra fase: aquí no se toca ningún array de HTML ni la visibilidad del producto.
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { CATEGORIAS } from './categorias.js';

const ROOT = resolve(import.meta.dirname, '..');
const RUTA = resolve(ROOT, 'scripts/merged-admin.json');
const APLICAR = process.argv.includes('--aplicar');
const FORZAR = process.argv.includes('--forzar');
const HOY = new Date().toISOString().slice(0, 10);

const archivo = process.argv.slice(2).find(a => !a.startsWith('--'));
if (!archivo) {
  console.error('Uso: node scripts/aplicar-nutrimental.mjs <archivo.json> [--aplicar] [--forzar]');
  process.exit(1);
}

const ESTADOS = ['completo', 'incompleto', 'sin_etiqueta', 'pendiente'];
const vacio = v => v == null || String(v).trim() === '';

/* El identificador estable de una foto, el mismo pese a que cambie el tamaño o el formato.
   mlstatic sirve la misma imagen como `…809253-MLA106059329740_022026-F.webp` y `…-O.jpg`: lo que
   no cambia es el núcleo `809253-MLA106059329740_022026`. Amazon: el id de `/I/<id>._AC_SX…_.jpg`. */
function claveImg(url) {
  if (!url) return null;
  const s = String(url);
  const ml = s.match(/(\d+-ML[A-Z]\d+_\d+)/);
  if (ml) return 'ml:' + ml[1];
  const amz = s.match(/\/I\/([A-Za-z0-9+-]{6,})\./);
  if (amz) return 'amz:' + amz[1].replace(/\._.*/, '');
  return null;
}
const HOSTS_OK = /^https?:\/\/[^/]*(mlstatic\.com|media-amazon\.com|images-amazon\.com)\//i;

const crudo = JSON.parse(readFileSync(resolve(process.cwd(), archivo), 'utf8'));

/* Los tres JSON del Centro no se pueden confundir en silencio (la lección del 9-dic-2026). Si lo
   pegado es el de la bandeja o el de «Editado aquí», aquí no habría nada que hacer y decir
   «0 productos» sería peor que fallar. */
if (Array.isArray(crudo) && crudo[0] && 'cambios' in crudo[0]) {
  console.error('Este JSON es el de «Editado aquí» (cambios de producto), no el nutrimental.');
  console.error('Va en el workflow «Aplicar cambios de producto» (aplicar-productos.yml), o:');
  console.error('  node scripts/aplicar-productos.mjs ' + archivo + ' --aplicar');
  process.exit(1);
}
if (!Array.isArray(crudo) && (crudo.publicar || crudo.eliminar)) {
  console.error('Este JSON es el de la BANDEJA (altas de productos nuevos), no el nutrimental.');
  console.error('Va en el workflow «Publicar productos nuevos» (publicar-nuevos.yml), o:');
  console.error('  node scripts/aplicar-nuevos.mjs ' + archivo + ' --aplicar');
  process.exit(1);
}
const categoria = crudo.categoria;
const lista = Array.isArray(crudo.nutrimental) ? crudo.nutrimental : null;
if (!categoria || !lista) {
  console.error('El JSON nutrimental tiene la forma { "categoria": "…", "nutrimental": [ … ] }.');
  process.exit(1);
}
const catMeta = Object.entries(CATEGORIAS).find(([k, c]) => (c.datos || k) === categoria)?.[1]
  || CATEGORIAS[categoria];
if (!catMeta) {
  console.error(`Categoría "${categoria}" no registrada en scripts/categorias.js`);
  process.exit(1);
}

const db = JSON.parse(readFileSync(RUTA, 'utf8'));
const arr = db[categoria];
if (!Array.isArray(arr)) { console.error(`La base no tiene la categoría "${categoria}".`); process.exit(1); }

const hechos = [], fallos = [], frenados = [];

/** Limpia un objeto `valores` de ML libres a {clave: 'texto'}; cadena vacía = quitar la clave. */
function fusionarValores(antes, entra) {
  const out = { ...(antes || {}) };
  for (const [k, v] of Object.entries(entra || {})) {
    if (vacio(v)) delete out[k];
    else out[k] = String(v).trim();
  }
  return out;
}

for (const it of lista) {
  const ref = String(it.id ?? it.mlId ?? '');
  const p = arr.find(x => String(x.id) === String(it.id)) ||
            (it.mlId ? arr.find(x => x.mlId === it.mlId) : null);
  if (!p) { fallos.push(`${categoria}/${ref}: no existe ese producto en la base`); continue; }
  const quien = `${p.nombre?.slice(0, 44) || ref} (${p.id})`;

  // Estado del análisis. ChatGPT suele devolver "verificada/completa" en vez de "completo";
  // lo normalizamos en vez de rechazarlo (el visto bueno de verdad es el campo `verificado`).
  let estado = it.estado != null ? String(it.estado).trim().toLowerCase() : (p.nutri?.estado ?? 'pendiente');
  if (['verificada', 'verificado', 'completa'].includes(estado)) estado = 'completo';
  if (!ESTADOS.includes(estado)) { fallos.push(`${quien}: estado "${it.estado}" desconocido (${ESTADOS.join(', ')})`); continue; }

  const verificado = it.verificado === true;
  if (verificado && estado === 'sin_etiqueta') { fallos.push(`${quien}: no se puede verificar un producto marcado «sin etiqueta»`); continue; }

  // La imagen de la etiqueta: de la galería del propio producto, y nada más.
  let etiquetaImg = p.nutri?.etiquetaImg ?? null;
  if ('etiquetaImg' in it) {
    if (vacio(it.etiquetaImg)) etiquetaImg = null;
    else {
      let url = String(it.etiquetaImg).trim();
      // Aceptar el NOMBRE del archivo que bajó exportar-fotos-nutrimental.mjs (p. ej.
      // "omega3_1_7.jpg"): al subir una imagen a ChatGPT, lo que ve con total fiabilidad es
      // su NOMBRE, no la URL larga de mlstatic (copiarla a mano es donde se equivoca). El
      // nombre lleva categoria_id_numero, así que aquí se traduce a la URL real de esa foto.
      const fm = url.match(/^[a-z0-9]+_(\d+)_(\d+)\.(?:jpe?g|png|webp)$/i);
      if (fm) {
        const [, fid, fn] = fm;
        if (String(p.id) !== fid) { fallos.push(`${quien}: el archivo «${url}» es del id ${fid}, no de este producto (${p.id}). ¿Se cruzaron las fotos al subirlas?`); continue; }
        const g = Array.isArray(p._mlFotos) ? p._mlFotos : [];
        const idx = parseInt(fn, 10) - 1;
        if (idx < 0 || idx >= g.length) { fallos.push(`${quien}: el archivo «${url}» pide la foto ${fn}, pero este producto tiene ${g.length}.`); continue; }
        url = g[idx];
      }
      if (!HOSTS_OK.test(url)) { fallos.push(`${quien}: la etiqueta tiene que ser una foto de Mercado Libre o Amazon (o el nombre del archivo tipo ${categoria}_${p.id}_1.jpg), no «${url.slice(0, 40)}…»`); continue; }
      const galeria = Array.isArray(p._mlFotos) ? p._mlFotos : [];
      if (galeria.length) {
        const claves = new Set(galeria.map(claveImg).filter(Boolean));
        const k = claveImg(url);
        if (!k || !claves.has(k)) { fallos.push(`${quien}: esa imagen no está en la galería de este producto (${galeria.length} foto(s)). La etiqueta solo puede ser una de sus fotos.`); continue; }
      }
      etiquetaImg = url;
    }
  }
  if (verificado && estado !== 'sin_etiqueta' && !etiquetaImg) {
    fallos.push(`${quien}: no se puede verificar sin la imagen de la etiqueta`); continue;
  }

  // Construir el nuevo bloque sobre lo que haya, campo por campo.
  const prev = p.nutri || {};
  const nutri = {
    estado,
    verificado,
    verificadoFecha: verificado ? (prev.verificado ? prev.verificadoFecha || HOY : HOY) : null,
    fuente: estado === 'sin_etiqueta' ? null : 'etiqueta',
    etiquetaImg,
    porcion: 'porcion' in it ? (vacio(it.porcion) ? null : String(it.porcion).trim()) : (prev.porcion ?? null),
    unidades: 'unidades' in it ? (vacio(it.unidades) ? null : String(it.unidades).trim()) : (prev.unidades ?? null),
    valores: 'valores' in it ? fusionarValores(prev.valores, it.valores) : (prev.valores ?? {}),
    vitaminas: 'vitaminas' in it ? (Array.isArray(it.vitaminas) ? it.vitaminas : []) : (prev.vitaminas ?? []),
    ingredientes: 'ingredientes' in it ? (Array.isArray(it.ingredientes) ? it.ingredientes.map(String) : []) : (prev.ingredientes ?? []),
    // Solo donde la categoría mezcla formatos (creatina, complejo B): 'g' | 'capsulas' | 'gomitas' | 'tabletas' | 'ml' | 'sobres'. Manda sobre nutriPorcion.
    ...(it.medida || prev.medida ? { medida: it.medida || prev.medida } : {}),
    // Piezas por envase que la tabla no dice y salen del anuncio: la página no las atribuye a la etiqueta.
    ...((it.unidadesDe || prev.unidadesDe) === 'vendedor' ? { unidadesDe: 'vendedor' } : {}),
    // Paquete con otro producto dentro: la página no calcula costo por porción, porque el precio es de los dos.
    ...(('kit' in it ? it.kit : prev.kit) ? { kit: String('kit' in it ? it.kit : prev.kit).trim() } : {}),
    // `aviso` SÍ se publica (la tabla se contradice o no es de este envase); `observaciones` es nota interna.
    ...(('aviso' in it ? it.aviso : prev.aviso) ? { aviso: String('aviso' in it ? it.aviso : prev.aviso).trim() } : {}),
    observaciones: 'observaciones' in it ? (vacio(it.observaciones) ? null : String(it.observaciones).trim()) : (prev.observaciones ?? null),
  };

  // ¿Qué cambia de verdad?
  const antesJson = JSON.stringify({ ...prev, revisadoFecha: undefined });
  const nutriConSello = { ...nutri };
  const despuesJson = JSON.stringify(nutriConSello);
  if (antesJson === despuesJson) continue;

  // No pisar lo aprobado: si ya estaba verificado y esto cambia valores/imagen, se frena.
  if (prev.verificado === true && !FORZAR) {
    const cambiaDato = JSON.stringify(prev.valores || {}) !== JSON.stringify(nutri.valores || {})
      || (prev.etiquetaImg ?? null) !== (nutri.etiquetaImg ?? null)
      || (prev.porcion ?? null) !== (nutri.porcion ?? null)
      || (prev.unidades ?? null) !== (nutri.unidades ?? null);
    if (cambiaDato) {
      frenados.push(`${catMeta.titulo || categoria} · ${quien}: ya estaba verificado y esto cambiaría la etiqueta aprobada. Revísalo y, si de verdad hay que cambiarlo, repite con --forzar.`);
      continue;
    }
  }

  if (APLICAR) {
    p.nutri = nutri;
    p._nutriFecha = HOY;
  }
  hechos.push({ quien, estado: nutri.estado, verificado: nutri.verificado, conImagen: !!nutri.etiquetaImg });
}

if (APLICAR && hechos.length) writeFileSync(RUTA, JSON.stringify(db, null, 2));

console.log(`\nInformación nutrimental · ${categoria}${APLICAR ? ' (aplicada)' : ' (solo reporte)'} · ${hechos.length} producto(s)\n`);
for (const h of hechos) {
  const sello = h.verificado ? '✓ verificado' : h.estado;
  console.log(`  ${h.quien} — ${sello}${h.conImagen ? ' · con etiqueta' : ''}`);
}
if (!hechos.length) console.log('  Nada que cambiar: la base ya dice lo mismo.');

if (frenados.length) {
  console.log('\n  🔒 No se pisó lo ya aprobado:');
  for (const f of frenados) console.log('      · ' + f);
}
if (fallos.length) {
  console.log('\n  ❌ No se pudieron aplicar:');
  for (const f of fallos) console.log('      · ' + f);
}

if (APLICAR && hechos.length) {
  console.log('\n  💾 merged-admin.json actualizado (bloque nutri).');
  console.log('  👉 Ahora:\n       node scripts/generar-centro.js\n       node scripts/check-site.js && node scripts/validar-datos.js');
} else if (!APLICAR) {
  console.log('\n  No se escribió nada. Agrega --aplicar.');
}
console.log('');

process.exit(fallos.length && !hechos.length ? 1 : 0);
