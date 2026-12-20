---
name: comparalo-crear-guia-amazon
description: >
  Crea o migra una guía de compra de Amazon de comparalo.mx a la plantilla cg de tres columnas,
  con enlaces a la ficha concreta del producto (/dp/ASIN sacados del Centro, nunca búsquedas) y el
  mecanismo de disponibilidad que QUITA ENTERO (tarjeta, fila de la tabla y análisis) cualquier
  producto cuyo enlace muera, dejando solo los que al dar clic llevan a su ficha. Úsala cuando Alan
  diga "migra la guía de Amazon X a la plantilla nueva", "pasa la guía X a cg", "crea la guía de
  Amazon de X con el mecanismo de disponibilidad" o "haz que los productos caídos desaparezcan de
  la guía". Para una guía que Alan trae ya redactada de ChatGPT, usa comparalo-crear-guia-ofertas;
  para guías de Mercado Libre de /guias/, comparalo-guia-ml-noviembre-2026.
---

# Skill: comparalo-crear-guia-amazon

Convierte una guía de Amazon a la plantilla **`cg`** (tres columnas) y la deja **auto-mantenible**:
cada producto enlaza a **su ficha concreta** en Amazon y, cuando ese enlace deja de llevar al
producto (agotado, pausado o publicación retirada), el producto **desaparece por completo** de la
guía —tarjeta, fila de la comparativa y análisis editorial—. La regla de Alan es: *si al dar clic
no aparece el producto con su precio, no aparece en la guía*. Nada de enlaces de búsqueda que caen
en el listado entero, nada de editorial de un producto que ya no se puede comprar.

Esta skill hace **la maquetación cg + el cableado de enlaces reales + el mecanismo de
disponibilidad**. El **cumplimiento de Amazon** (tag, divulgación, sin precios, imágenes, etc.) es
el mismo de [`comparalo-crear-guia-ofertas`](../comparalo-crear-guia-ofertas/SKILL.md): **léela y
aplícala entera**; aquí no se repite, solo se añade lo propio del flujo cg + disponibilidad.

> **Molde vivo:** `guias-compra/freidoras/oster-freidoras-vale-la-pena/index.html` (tiene el
> mecanismo de disponibilidad ya puesto) y `guias/celulares/samsung-plegables/index.html`.
> Las guías de Amazon viven en **`guias/<cat>/<slug>/`** y en **`guias-compra/<cat>/<slug>/`**.

---

## 1. LA PLANTILLA cg Y SU CONTRATO DE DATOS

La guía no pinta sus tarjetas/tabla por JS: trae su propio HTML y declara los datos en
`window.CMX_GUIA_AMZ`, justo antes de `<script src="/assets/js/cmx-guia-amz.js" defer></script>`.
Carga, en el `<head>`: `assets/css/cmx-site.css`, `assets/css/cmx-guia.css`,
`assets/css/cmx-guia-amz.css`. Más lo de siempre: GA4 `G-9TKZ4ER13X`, `/js/onboarding.js`,
canonical, OG, JSON-LD Article+Breadcrumb+FAQPage, Satoshi.

```js
window.CMX_GUIA_AMZ = {
  id: '<slug>', category: '<cat>-amazon', max: 3,
  productos: [
    { id: 'fold8u', nombre: 'Galaxy Z Fold8 Ultra', corto: 'Fold8 Ultra',
      img: '/fotos/celulares/<slug>/fold8-ultra.jpg',
      link: 'https://www.amazon.com.mx/dp/B0H92G9GNW?tag=guiasdecomp01-20',
      disponible: true,
      especs: [['Formato','Libro'],['Pantalla','8.0″ interior'],['Peso','215 g']] },
    // … un objeto por producto
  ],
  veredictoFallback: '…'
};
```

- El `id` de cada producto es la **llave** que une el array con su HTML (tarjeta, fila y análisis).
- `especs` son pares `[etiqueta, valor]`; los usa el comparador lado a lado.
- `disponible` ausente = disponible (las guías viejas no cambian). Ponlo **explícito en `true`** en
  las guías nuevas para dejar claro que entran al mecanismo.
- El HTML de la casa (barra de comparación, paneles móviles, scroll-spy, medición) ya está resuelto
  en `cmx-guia-amz.js`; copia la estructura de columnas, barra y sheets del molde.

---

## 2. ENLACES REALES: /dp/ASIN DEL CENTRO (NUNCA BÚSQUEDAS)

Cada botón «Ver en Amazon» va a `https://www.amazon.com.mx/dp/<ASIN>?tag=guiasdecomp01-20`.
**Prohibido** `amazon.com.mx/s?k=…` (una búsqueda cae en el listado completo, no cita al producto).

Los ASIN salen del **Centro** (Supabase, solo lectura). Para traerlos:

```bash
node scripts/exportar-amazon.mjs --env="C:/Users/alanc/OneDrive/Documentos/GitHub/compara.mx/.env.local"
```

Eso escribe `scripts/amazon-datos.json` (solo GET; no contiene credenciales). Lee de ahí el array
`productos` y filtra por `catSlug`; cada registro trae `asin`, `nombre`, `estado`, `precio`:

```bash
node --input-type=module -e "import fs from 'node:fs';
const d=JSON.parse(fs.readFileSync('scripts/amazon-datos.json','utf8'));
for(const p of d.productos.filter(x=>x.catSlug==='celulares'))
  console.log(p.asin||'(sin asin)', '|', p.nombre, '|', p.estado);"
```

- **`scripts/amazon-datos.json` NO se commitea** (se genera para leer; agrega archivos por nombre).
- Las credenciales de Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) están en el
  `.env.local` de la **2ª copia** del repo (`OneDrive\Documentos\GitHub\compara.mx`), no en la copia
  de trabajo.
- **Un producto sin ASIN en el Centro no entra a la guía.** No se inventa el enlace, no se deja una
  búsqueda y no se publica su editorial. (Lección samsung: Fold7 y Flip7 no estaban en el Centro, así
  que se quitaron por completo —tarjeta, fila y análisis—.) Si Alan quiere incluirlo, primero hay que
  darlo de alta en el Centro para tener su ASIN.
- `rel="sponsored nofollow noopener"` y `target="_blank"` en cada enlace. `data-amz="<nombre>"` y
  `data-loc="<tarjeta|analisis|…>"` para la medición por delegación de `cmx-guia-amz.js`.

---

## 3. EL MECANISMO DE DISPONIBILIDAD (lo propio de esta skill)

La bandera `disponible` del array decide; `scripts/sync-guias-amz.js` la aplica al HTML servido
(corre en CI dentro de `precios-por-link.yml`). Cuando un producto es `disponible:false`, el
generador **comenta** cada bloque suyo (lo envuelve en `<!-- cg-off … cg-off -->`) y así desaparece
del HTML que ven buscadores y quien no ejecuta JS; `cmx-guia-amz.js` hace lo mismo en vivo.

### 3.1 Marca cada pieza del producto con `cg-prod`

Envuelve en comentarios HTML **las TRES piezas** de cada producto, con su `id`:

```html
<!-- cg-prod:fold8u:start -->
<tr data-cg-card="fold8u"> … </tr>
<!-- cg-prod:fold8u:end -->
```

Las tres piezas, cada una con su par de marcadores (mismo `id`):
1. **La fila de la tabla** comparativa — solo si la tabla es **fila-por-producto** (ver 3.3). El
   `<tr>` lleva `data-cg-card="<id>"` y su casilla `<input data-cg-sel="<id>">`.
2. **La tarjeta** `<article class="cg-card" data-cg-card="<id>">…</article>`.
3. **La sección de análisis** `<div class="cg-model" id="sec-<id>" data-cg-card="<id>">…</div>`.

El `data-cg-card="<id>"` en la tarjeta y en el `.cg-model` es lo que permite a `cmx-guia-amz.js`
quitarlos **en vivo** (por si el generador aún no corrió); sin él, el producto se iría del HTML
estático pero no del DOM en vivo.

### 3.2 Reglas del generador (no las rompas)

- Escribe los marcadores en forma **canónica** (cada marcador en su propia línea, con la misma
  sangría que el bloque) o, más simple, **corre `node scripts/sync-guias-amz.js` una vez** tras
  maquetar: canoniza los bloques y a partir de ahí es **idempotente** (segunda corrida = 0 cambios).
- El generador **respeta el fin de línea** del archivo (CRLF/LF), así que no genera ruido.
- Un bloque cuyo contenido tenga `--` (doble guion) **no se puede comentar** (rompería el comentario
  HTML): el generador lo salta con aviso. Evita `--` dentro de un bloque `cg-prod`.
- `node scripts/sync-guias-amz.js --check` falla (exit 1) si el HTML no está sincronizado con las
  banderas: útil antes de un commit.

### 3.3 Dos formas de tabla comparativa

- **Fila por producto** (recomendada para guías nuevas, como samsung): cada producto es un `<tr>`.
  Se envuelve en `cg-prod` y al caer **desaparece la fila entera**.
- **Columna por producto** (como oster): una sola fila compartida `<tr data-cg-card="comparativa-row">`
  con una celda por producto. **No se puede quitar una columna**, así que esa fila **no** se envuelve
  en `cg-prod`; `cmx-guia-amz.js` detecta `data-cg-card="comparativa-row"` y, para un producto caído,
  **marca su celda con "—"** en vez de borrar la fila. (Si borraras la fila, se iría la comparación
  de todos.) Las otras dos piezas —tarjeta y análisis— sí se quitan enteras igual.

### 3.4 Probar el mecanismo antes de dar por buena la guía

```bash
# marca un producto como caído, corre el generador y comprueba que se fue entero
perl -0pi -e "s/(id:'<ID>',.*?)disponible:true/\$1disponible:false/s" <ruta/index.html>
node scripts/sync-guias-amz.js            # debe decir "N bloque(s) … (1 producto no disponible)"
grep -c "cg-off" <ruta/index.html>        # > 0: quedó comentado
# restaura
perl -0pi -e "s/(id:'<ID>',.*?)disponible:false/\$1disponible:true/s" <ruta/index.html>
node scripts/sync-guias-amz.js            # vuelve a 0 cg-off
node scripts/sync-guias-amz.js            # 2ª corrida: 0 reescritas (idempotente)
```

Nota: tras marcar `disponible:false`, el ASIN **sigue** apareciendo una vez en el array JS (es el
dato, no un enlace clicable); `cmx-guia-amz.js` lo filtra del comparador. Lo que no debe quedar vivo
es el `/dp/ASIN` de la **tarjeta o el análisis** (esos sí se comentan).

---

## 4. CUMPLIMIENTO DE AMAZON, SEO Y PUBLICACIÓN

- **Amazon:** aplica entera la sección 0 de
  [`comparalo-crear-guia-ofertas`](../comparalo-crear-guia-ofertas/SKILL.md): tag
  `guiasdecomp01-20` en cada enlace, divulgación visible («Como Afiliado de Amazon, percibo dinero
  con las compras elegibles.»), **sin precios de Amazon** (ni en texto ni en botón), sin
  `data-cmx-precio`/price-drops/bajadas sobre Amazon, imágenes propias o de ML (nunca
  `media-amazon.com`), contenido original.
- **SEO (lo verifica `check-site.js`):** `<title>` ≤ **70** caracteres, `meta description` entre
  **25 y 160**. Cuéntalos con `node -e "console.log('…'.length)"`. `alt` descriptivo en cada foto de
  producto.
- **Al migrar:** conserva la **misma URL** (sin redirección) y toda la editorial de los productos que
  sí tienen ASIN; respeta el JSON-LD (quita del FAQPage cualquier pregunta que deje de estar en la
  página).
- **Publicar bloques de la casa:** `node scripts/sync-site.js` (cmx-header, cmx-bc, cmx-related,
  cmx-footer). Si es guía nueva, agrégala a `sitemap.xml` y pon su tarjeta arriba del sub-hub de
  `/guias-compra/<cat>/` (ver sección 4 de la skill hermana).

---

## 5. VALIDAR Y PREVISUALIZAR

```bash
node scripts/sync-guias-amz.js    # canoniza/sincroniza; déjalo en 0 cambios
node scripts/check-site.js        # debe pasar: "✓ N páginas … sin problemas"
```

Prueba visual en `http://localhost:8765` (`.claude/launch.json`): los botones abren **la ficha
`/dp/`** correcta (no una búsqueda), el comparador lista los productos, y nada de Fold7/Flip7
fantasma. Comprueba por JS que no haya búsquedas ni enlaces sin el tag:

```js
[...document.querySelectorAll('a[data-amz]')].map(a=>a.href)
  .filter(h=>/\/s\?k=/.test(h) || !/tag=guiasdecomp01-20/.test(h));   // debe ser []
```

---

## 6. CADENCIA Y COMMIT

- **Una guía a la vez, y detente a que Alan la apruebe** antes de la siguiente (así migramos las
  guías viejas de `/guias/` y `/guias-compra/` sin sorpresas).
- Un commit = un tema. Si tocaste el mecanismo compartido (`cmx-guia-amz.js`, `sync-guias-amz.js`)
  y una guía, van en **commits separados**. Revisa `git status` y `git diff --stat`; agrega por
  nombre, nunca `git add -A`. No commitees `scripts/amazon-datos.json` ni `supabase/.temp/`.
- Antes de push: `node scripts/check-site.js`. Patrón de git del repo: commit → `git pull --rebase`
  → push (nunca `git stash`).

---

## NOTA: ¿por qué «quitar entero» y no solo el botón?

Decisión de Alan (dic-2026): un producto cuyo enlace murió no debe dejar ni su análisis ni una fila
sin compra ni un botón que mande a la búsqueda del listado. Antes el mecanismo solo escondía la
tarjeta y el botón; ahora quita las tres piezas. El tag de afiliado único del sitio es
`guiasdecomp01-20` (StoreID vigente); cualquier otro falla `check-site.js`.
