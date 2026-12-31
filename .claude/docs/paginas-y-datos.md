# Base de datos, registro de categorías y scripts que escriben las páginas

> **Léelo cuando** vas a registrar una categoría, tocar `merged-admin.json`, el array JS de una página, las pausas, el encabezado o pie, los accesos a ofertas o las páginas de tiendas.

## La base y el registro de categorías

- `categorias.js` — **registro único de categorías**. Una categoría se declara aquí UNA vez (clave de
  `merged-admin.json`, página, nombre del array JS, y opcionalmente `descuentos` y `catalogMini`) y
  entra sola en `precios-por-link.mjs`, `especs-por-id.mjs`, `sync-pausas.js`, `generar-catalog-mini.js`
  y `generar-bajadas.js`. Antes cada script llevaba su propia lista y se desincronizaban: cafeteras,
  smartwatches, refrigeradores, streaming, ollas e iPhone recibían precios pero **no** pausas, así que
  pausar un producto en el gestor no lo quitaba de su página. Al registrar una categoría nueva hay que
  correr `node scripts/sync-pausas.js` una vez para que su página reciba el bloque de pausas;
  `check-site.js` falla si una categoría de la base no está registrada o si a su página le falta ese bloque.

- `merged-admin.json` — **fuente de verdad** de productos (precios, links, `activo`, specs) por categoría.
- `productos.json` — base que `sync-html.js` combina con `merged-admin.json`.
- `sync-html.js` — aplica `activo`, links y `precioML`/`precioAmz` de la BD a los arrays JS de los HTML.
  Un producto con `activo:false` se elimina del HTML. **Solo cubre las 6 categorías de su `CATALOG`** (laptops, suplementos, bicis, freidoras, microondas, refrigeradores) y además necesita que la categoría exista en
  `productos.json`: las subpáginas de suplementos (creatina, proteína, omega3, magnesio, complejo B,
  vitamina D) no pasan por aquí. **Sus enlaces de ML ya los lleva `sync-enlaces-ml.mjs`** desde el 25-dic-2026, solo cuando coinciden el id y el nombre. Con los de Amazon sigue la advertencia: no sincronizar la BD hacia esas páginas sin revisar primero (oct-2026: 85 links de Amazon y 65 de ML de la BD están compartidos entre productos distintos de varias categorías, asignados por
  número de id; los de las páginas son los buenos).

## Escribir en el array de una página

- `_html-precios.js` — la regla única para tocar el array JS de una página: `locateArray`,
  `topBlocks`, `patchBlock`, `escribirPrecios()` y `quitarProductos()`. Empareja por `id` y, si no
  coincide, por `linkML` (el id de la página no siempre es el de la base). `quitarProductos`
  **parsea el array antes de escribirlo**: si una coma mal quitada lo dejara roto no escribe nada,
  porque una página con el JS roto no enseña ningún producto, que es mucho peor que una tarjeta de
  más. `quitarProductos` no cubre las páginas de familias (celulares): ahí el producto es una
  variante y se reporta para quitarla a mano, y el producto se queda en la base oculto en vez de
  borrarse. **Para AGREGAR en una página de familias sí hay camino**: `agregarVariantes()`, que
  mete la variante en la familia que le diga el llamador (por `modeloBase`) y en su sitio por
  capacidad, copiando letra por letra las variantes que ya estaban —el diff del commit es una
  línea— y negándose sin tocar el archivo si esa familia no está, si esa capacidad ya existe en
  ella o si el `mlId`/`linkML` ya aparecen en otra variante. `leerArray()` devuelve el array ya
  parseado, para decidir antes de escribir. Quién decide la familia es `_familias-alta.js`.

## Pausas y enlaces de la base a la página

- `sync-pausas.js` — lleva a TODAS las páginas del registro lo que no debe verse, sin tocar los links:
  las pausas por plataforma (`pausaML`/`pausaAmz`) y, desde nov-2026, lo **retirado** de la base
  (`_eliminado`, `activo:false`, `_publicar:false`), que se oculta entero. Lo segundo lo hacía solo
  `sync-html.js`, que cubre 6 categorías: Android, iPhone, Consolas y Juegos no los limpiaba nadie y
  las páginas anunciaban 12 productos que la base daba por muertos (un Galaxy S26 a $20,999, una Xbox
  Series X sin link de compra). **Empareja leyendo el
  array del HTML**: por id y, si no coincide, por `linkML`/`linkAmz`, porque el id de la página no
  siempre es el de la base (en streaming la base usa `streaming-2` y la página `2`, así que sus 17
  pausas no ocultaban nada). Quita el producto de la lista cuando se queda **sin ninguna tienda**
  —no solo cuando están pausadas las dos—, porque desde la baja de Amazon casi nada tiene `linkAmz`
  y la tarjeta se quedaba sin precio ni botón. Además reescribe el contador del hero
  ("N modelos para comparar") con lo que de verdad se ve. Avisa si un producto pausado no aparece
  en su página en vez de fallar en silencio. Lo que inyecta: inyecta un `<script id="pausas">` y un bucle que, antes de
  render, oculta la plataforma pausada (pone su link y precio en null) y quita el producto si están pausadas
  ambas. El link no se borra, se reactiva poniendo la pausa en "Se muestra" en el artifact.
- `sync-enlaces-ml.mjs [--aplicar]` — **el botón de la página abre el enlace de la base** (25-dic-2026).
  `aplicar-productos.mjs` guardaba en la base el enlace nuevo pegado en el Centro y a la página solo le
  llevaba el precio, así que el botón seguía abriendo el viejo sin que nadie lo revisara (la corrida de
  precios solo abre los de la base). Corre antes de `sync-pausas.js` en los tres workflows de datos, y
  `check-site.js` **falla** si una página enseña un enlace de ML que no está en su categoría de la base.
  Un producto que en la base perdió el de ML y conserva el de Amazon pierde solo la tienda de ML.

## Gestor viejo y bicis

- `generar-admin.js` — completa `mlId` desde links `/p/MLM…`, agrega candidatos de
  `ml-sugerencias.json` y genera `admin-artifact.html` desde `admin-template.html` (el CSS/JS del
  artifact se edita ahí, como HTML normal). **Ya no aplica precios**: los escribe
  `precios-por-link.mjs` directo en la base, y aquí solo se lee `precios-link-report.json` para
  enseñarlo en el gestor. Que dos scripts escribieran el mismo campo era además la receta para
  pisarse: este paso deshacía en la misma corrida lo que acababa de escribir el otro.
- `ml-bicis.js especs|nuevas [--aplicar]` — bicis: llena características vacías desde la ficha ML (nunca
  sobrescribe) y agrega bicis más vendidas con stock como `estadoML:"nuevo"`, `activo:false`. **`nuevas` no sirve hoy**: comprueba el stock con `/products/{id}/items`, la API cerrada (ver `precios-y-enlaces.md`); `especs` sí. En el artifact se
  publican (requiere link de afiliado) y `sync-html.js` agrega las marcadas `_publicar` a `ELECTRICAS`.

## Bloques que se escriben entre marcadores

- `sync-ofertas-cta.js [--check] [--dry-run]` — pone el acceso a `/ofertas/` en todas las páginas del registro: el chip junto al contador (`cl-oflink`, primera pantalla, solo donde existe
  `<p class="cl-count" id="cl-count">`) y la banda verde al terminar el listado (`cl-ofcta`, dentro
  de `cl-below-main`; en las páginas que todavía no usan cmx-list va suelta antes de "Sigue
  explorando" con la clase `cl-ofcta--solo`). Donde está la plantilla, la banda trae además un botón
  que enciende el filtro "Bajó de precio" de esa misma página. Los textos salen de
  `scripts/_nombres.js` (singular/plural de cada categoría, compartido con `generar-ofertas.js`) y
  los estilos de `assets/css/cmx-site.css`, que cargan todas las páginas. Es idempotente y **no se
  edita a mano**: para cambiar el texto se cambia el script y se vuelve a correr. Los dos accesos
  mandan el evento GA4 `click_ofertas_cta` con `page_section` y `origen`
  (`listado_top` | `listado_banda`). Una categoría nueva entra sola: se registra en `categorias.js`
  y se corre esto una vez.
- `sync-amazon-cta.js [--check] [--dry-run]` — **el acceso a las guías de Amazon desde donde ya hay gente**
  (30-dic-2026). Las guías recibían 16 vistas en 28 días y, desde que los enlaces de Amazon viven solo en ellas,
  nadie llega a Amazon sin pasar antes por una. Escribe la banda `cl-amzcta` (entre marcadores, no editar a mano)
  en los listados y guías de `GRUPOS` de `_amazon-cta.js`; el chip de la primera pantalla lo escribe
  `sync-ofertas-cta.js`, así que **se corren los dos, en ese orden**. Son enlaces INTERNOS: sin precios ni enlaces
  de Amazon. Las guías se descubren solas; una guía sin ningún producto vivo deja de ofrecerse. Para una categoría
  nueva, agregar su grupo y sus páginas a `GRUPOS`. Evento `click_guia_amazon_cta` (`page_section`, `origen`, `destino`).
- `sync-site.js [--only=header,footer,related,head] [--check]` — escribe entre marcadores el encabezado
  (`cmx-header`, con el botón de favoritos si la página lo tiene), el breadcrumb (`cmx-bc`, solo en páginas que ya
  lo tenían en el menú; sale del JSON-LD), "Sigue explorando" (`cmx-related`) y el pie con aviso de afiliados
  (`cmx-footer`). **No editar esos bloques a mano**: se cambian en el script o en `assets/css/cmx-site.css`
  y se vuelve a correr. Una página nueva debe correrlo (y estar en `sitemap.xml`) o `check-site.js` falla.
  Las categorías del buscador (escritorio y panel móvil) viven en `js/categorias.js`.
  "Sigue explorando" cierra siempre con la tarjeta de **Ofertas** (`/ofertas/`), y el botón
  "Ofertas" del encabezado lleva a esa página (antes abría `/#ofertas`). En el inicio, el botón
  "Ver todas las ofertas" de la sección de bajadas también enlaza a `/ofertas/`.
- `sync-hub-counts.js [--check]` — números de producto en los hubs. Cuenta con el mismo criterio
  que las páginas (lo que conserva alguna tienda tras las pausas) y, en celulares, cuenta variantes,
  no familias. Corre después de `sync-pausas.js` en los dos workflows de datos.

## Tiendas y portada del historial

- `generar-tiendas.mjs [--dry-run]` — escribe `/tiendas/`, `/tiendas/{mercado-libre,temu,honor,xiaomi,amazon}/`,
  `/precios/` (portada del historial) y dos bloques del inicio entre marcadores: `cmx-tiendas` (la franja de
  tiendas) y `cmx-ejemplo` (la curva real). **No se editan a mano**: se cambia el script. Las cuentas salen de
  las páginas de hoy; corre en `precios-por-link.yml` antes de `sync-site.js`. Sin enlaces de afiliado, y
  Amazon sin precios. Una tienda nueva se agrega ahí, en `FOOT_TIENDAS` de `sync-site.js` y en
  `js/categorias.js`. Eventos: `tiendas_clic`, `home_tienda`, `home_herramienta`.

`sync-productos.yml` corre `sync-html.js` al cambiar `productos.json` o `merged-admin.json`, **solo en `main`**: su último paso
empuja a `main`, así que en otra rama la publicaría entera sin revisión.
