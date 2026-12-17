# Propuesta: HONOR como primera tienda alternativa a Mercado Libre

> **Estado: propuesta para revisar. No se ha tocado ninguna infraestructura.**
> Análisis hecho el 16-dic-2026 sobre el feed real de HONOR (90 productos), la lista maestra de
> Awin (907 feeds) y el modelo de datos actual del repo. Nada de lo de aquí está implementado.

---

## 0. Resumen en una línea

El sitio **ya es multitienda por dentro**: cada producto guarda campos paralelos de Mercado Libre
(`linkML`, `precioML`, `mlId`, `pausaML`…) y de Amazon (`linkAmz`, `precioAmz`, `pausaAmz`). HONOR
no necesita una arquitectura nueva: necesita **un tercer juego de campos de tienda**, servido por un
**registro de tiendas** (`tiendas.js`) igual al `categorias.js` que ya existe, y un **feed de Awin**
en vez de una API. Todo lo de ML sigue intacto.

---

## 1. Qué trae de verdad el feed de HONOR (medido, no supuesto)

Feed `Honor Feed MX` (fid 110122), formato Awin, 37 columnas, **90 filas**. Lo medido:

| Dato | Columna | Realidad |
|---|---|---|
| **EAN / GTIN-13** | `merchant_product_id` | **88 de 90 pasan el dígito de control de EAN-13, 90 únicos.** Es la llave de cruce entre tiendas. 2 filas son GTIN-14. |
| SKU de HONOR | `mpn` | 17–22 dígitos, 90 únicos. Es el `skucode` de honor.com, no un EAN. Llave interna, no de cruce. |
| **Enlace de afiliado** | `aw_deep_link` | `https://www.awin1.com/pclick.php?p=<awid>&a=3148038&m=50221` — limpio, es el botón «Ver en HONOR». |
| Enlace directo tienda | `merchant_deep_link` | `honor.com/mx/shop/buy/?skucode=…` — útil para verificar la ficha, **no** es el link de clic. |
| Imagen | `merchant_image_url` | 800×800 png en `s04.honorfile.com`. Hay `aw_image_url` (200px vía productserve). |
| Precio | `search_price` | $399–$45,999. **No hay columna de moneda** (ver §5). |
| Precio anterior | `product_price_old` | **Basura en 77 de 90** (== al precio actual). Solo **13 filas** traen un anterior real y creíble (p. ej. Watch 6 5999→3999, 600e 12999→9999). |
| Costo de envío | `delivery_cost` | **Basura: == al precio en las 90 filas.** Ignorar por completo. |
| Stock | `in_stock` | **`1` en las 90 filas.** Inútil para saber disponibilidad (coincide con tu hallazgo del botón «Notifícame»). Ver §5. |
| Categoría | `category_name` | Basura: 76 de 90 dicen «Home Entertainment» (incluye celulares). Hay que clasificar por nombre. |
| Color | `colour` | **Vacío en las 90.** El color vive dentro de `product_name`. |
| **Características técnicas** | `specifications` | **NO son estructuradas.** Es texto de marketing idéntico a `description` (p. ej. «…batería de 5800mAh…»). RAM, almacenamiento, modelo y color **se parsean del `product_name`**. |
| Agrupación de variantes | `parent_product_id` | 18 padres, 13 con >1 variante. |

**RAM virtual:** nombres como `Magic6 Lite 16GB(8+8)+256GB` → **8 GB físicos + 8 virtuales**, no 16.
Hay que leer el `8+8` y quedarnos con el primer número. (Tu punto de §8 confirmado en el dato real.)

**Filas que NO son productos** (excluir siempre): 2 de garantía
(«12 Meses de Garantía en Protección contra daños por agua…»). Cargadores y fundas (3) son accesorios
de bajo valor: fuera del piloto.

**Reparto por categoría del sitio** (clasificado por nombre):

| Categoría existente del sitio | Clave en `merged-admin.json` | ~Productos HONOR |
|---|---|---|
| Celulares Android | `celulares_android` | ~55 (Magic, X-series, 90/400/600e/50/70, Magic V2/V3) |
| Tablets | `tecnologia_tablets` *(creada el 16-dic justo para esto)* | ~11 (Pad) |
| Laptops | `laptops` | 5 (MagicBook) |
| Smartwatches | `tecnologia_smartwatches` | ~8 (Watch / Band) |
| Audífonos | `tecnologia_audifonos` | ~5 (Earbuds/Choice) |
| — (fuera del piloto) | — | 3 accesorios + 2 garantías |

Nota: `honor magic` **ya es un término de descubrimiento** en `celulares_android`, así que varios de
estos modelos ya los conoce el catálogo de ML. Eso es exactamente lo que queremos para el cruce.

---

## 2. Qué del código actual se reutiliza (y qué no hay que tocar)

**Se reutiliza tal cual:**
- **El modelo de dos tiendas.** Un producto ya tiene campos paralelos ML/Amazon. HONOR es un tercer
  juego. El patrón «caja de tienda con logo + precio + botón» ya existe (lo ocupaba Amazon).
- **`categorias.js`** como molde de «registro único declarado una vez, consumido por todos los
  scripts». El registro de tiendas copia esa idea.
- **Histórico** (`historico-precios.json`): series `categoria|id` con tramos (`r`) + puntos de cambio
  (`p`) y `fuentes` por día. HONOR estrena **su propia serie** con una fuente nueva `honor`.
- **Alertas**: la llave `(favKey, favId)` por producto. Se le añade una dimensión `tienda`.
- **`_ofertas.js` / `vendible()` / bajadas / `/ofertas/`**: la lógica de «hay oferta si bajó» sirve
  igual; solo aprende a mirar el precio de HONOR además del de ML.

**NO se toca (promesa de §9 y §10):**
- El pipeline de precios de ML (`precios-por-link.mjs`) ni sus candados.
- Las series históricas de ML ya guardadas.
- Las alertas y suscriptores existentes.
- El funcionamiento de cualquier producto que solo esté en ML.

**Lo que el `cmx-list.js` actual NO hace hoy y hay que devolverle:** el listado moderno quedó
«solo Mercado Libre» tras la baja de Amazon. HONOR reintroduce la **segunda caja de tienda** en la
tarjeta, reusando el hueco visual que tenía Amazon.

---

## 3. Decisión de arquitectura: campos planos vs. arreglo de ofertas

Hay dos caminos. La diferencia importa porque vienen **6 marcas más** (EarFun, LG, Xiaomi, Samsung,
iHerb, Súper Naturista).

- **A) Campos planos por marca** (`linkHonor`, `precioHonor`, `pausaHonor`, `_honorFecha`…). Es lo
  más parecido a hoy y lo más rápido, pero **son ~8 campos nuevos por marca**: con 7 marcas, 56
  campos planos. Insostenible y es justo lo que `categorias.js` resolvió para las categorías.

- **B) Arreglo de ofertas** `ofertas: [{ tienda, precio, precioAntes, link, idExterno, estado, fecha }]`
  **añadido junto a** los campos ML/Amazon actuales (que siguen intactos). HONOR es el primer
  habitante del arreglo. La tarjeta pinta: cajas ML/Amazon (de los campos de siempre) **+** una caja
  por cada entrada de `ofertas[]`. Escala a las 7 marcas sin tocar el esquema otra vez.

**Recomiendo B**, implementado de forma **aditiva**: `ofertas` nace vacío en todos los productos y
ML/Amazon no se migran en el piloto (se migran después, sin prisa). Así nada de ML cambia hoy y la
base queda lista para las demás marcas. Cada oferta trae exactamente los datos que pediste en §6:
tienda, precio actual, precio anterior (solo si es fiable), disponibilidad, enlace de afiliado,
identificador externo, fecha de actualización.

---

## 4. El registro de tiendas: `scripts/tiendas.js` (la base reutilizable de §12)

Un archivo nuevo, hermano de `categorias.js`, declara cada comercio una vez:

```js
// scripts/tiendas.js  (ejemplo, NO implementado)
export const TIENDAS = {
  mercadolibre: { nombre: 'Mercado Libre', logo: '/logomercado.png', color: '#f0c000',
    boton: 'Ver en Mercado Libre', afiliacion: 'propia', fuente: 'link', moneda: 'MXN' },
  honor: {
    nombre: 'HONOR', logo: '/assets/img/tiendas/honor.svg', color: '#0a0a0a',
    boton: 'Ver en HONOR',
    afiliacion: 'awin',            // plataforma
    advertiserId: '50221', feedId: '110122',
    fuente: 'awin-feed',           // de dónde salen precios
    moneda: 'MXN',                 // §5: validar antes de publicar
    validacion: { monedaEsperada: 'MXN', stockFiable: false, precioAntesFiable: 'solo-si-menor' },
    frecuencia: 'diaria',
  },
  // earfun, lg, xiaomi, iherb, naturista: se agregan aquí cuando se aprueben. Samsung sin feed.
};
```

`check-site.js` valida que toda tienda citada en una oferta esté registrada aquí, igual que hace hoy
con las categorías. **Awin nunca aparece como marca pública** (§11): es solo el valor de `afiliacion`.

---

## 5. Validación de datos de HONOR (tu §8, con reglas concretas)

- **Moneda:** el feed **no trae columna de moneda**. Se fija `moneda: 'MXN'` por tienda y
  `aplicar-nuevos`/el sync **rechazan publicar** si algún día el feed cambiara de formato. **Nunca**
  convertir USD→MXN automáticamente. (Los $9,999 de Magic8 Lite y $5,999 de X7c que verificaste
  cuadran con MXN.)
- **Disponibilidad:** `in_stock=1` en las 90 es mentira. Tres estados: `disponible`,
  `agotado`, `sin_verificar`. Como el feed no lo distingue, la única señal fiable es **abrir el
  `aw_deep_link`** (igual que la corrida de precios de ML abre el `meli.la`) y detectar el
  «Notifícame». Mientras no se abra, el estado es `sin_verificar` y **no se anuncia como disponible**.
- **Precio anterior:** usar `product_price_old` **solo cuando sea estrictamente menor** que el actual
  (13 de 90 hoy). En los otros 77 no hay anterior: no inventar una tachadura.
- **Características:** no hay specs estructuradas; se **parsean del `product_name`** (modelo, RAM
  física del patrón `a+b`, almacenamiento, color) y nunca se inventan. Lo que no se pueda parsear con
  seguridad queda vacío y se completa a mano en el Centro (como ya haces con los huecos de ML).
- **Envío, categoría e imágenes secundarias:** `delivery_cost` y `category_name` se descartan; se usa
  `merchant_image_url` (800px) como principal.

---

## 6. Una ficha, varias tiendas (tu §6): el cruce ML ↔ HONOR

Objetivo: no duplicar la ficha del *HONOR Magic8 Lite 8/512* si ya existe en ML.

**Cruce automático, en cascada de confianza:**
1. **EAN/GTIN** (`merchant_product_id`) contra el GTIN del producto de ML, **cuando ML lo tenga**.
   Es el único cruce 100% fiable. (ML no siempre expone GTIN; cuando lo da, manda.)
2. Si no hay GTIN: **marca + modelo + RAM física + almacenamiento** normalizados. Esto propone un
   candidato, **nunca fusiona solo** (tu regla: no fusionar por nombre parecido).
3. Color y «variante comercial» desempatan dentro del mismo modelo.

**Herramienta de vinculación manual en el Gestor** (tu §7): cuando el cruce no sea seguro, la ficha
de HONOR aparece como «sin vincular» con los 2–3 candidatos de ML al lado y un botón **«Es el mismo
producto»**. Al vincular, la oferta de HONOR se añade al `ofertas[]` del producto de ML existente.
Si no hay candidato, se crea ficha nueva solo-HONOR. **Los `mlId` nunca se tocan.**

Las tres situaciones de §6 salen solas del arreglo de ofertas: solo-HONOR muestra una caja; solo-ML
igual que hoy; ambas → dos cajas y «menor precio» marcado.

---

## 7. Propuesta visual de la tarjeta (tu §11)

```
┌───────────────────────────────────────────────┐
│  [img]  HONOR Magic8 Lite 8/512                 │
│         ★ 4.6 · 256 GB · 8 GB RAM               │
│  ┌─ Mercado Libre ──────────┐  🏷 MÁS BARATO    │
│  │ [ML] $10,499             │                   │
│  │ [ Ver en Mercado Libre ↗]│                   │
│  └──────────────────────────┘                   │
│  ┌─ HONOR ───────────────────┐                  │
│  │ [HONOR] $9,999  ↓ antes $12,999              │
│  │ [ Ver en HONOR ↗ ]        │                  │
│  └──────────────────────────┘                   │
│  [ Comparar ○ ]      [ ✉ Avísame si baja ]      │
└───────────────────────────────────────────────┘
```

- Misma tarjeta blanca v2 de la casa; HONOR reusa el slot de la segunda caja. Logo HONOR autorizado,
  negro de marca. Chip **«Más barato»** en la tienda con menor precio comparable.
- Si solo hay una tienda, una sola caja (sin comparación vacía). Compacta en móvil (cajas apiladas).
- Sin mención ni logo de Awin. Divulgación de afiliados como hoy.
- `data-cmx-tienda="honor"` en el botón para el evento GA4 por tienda (§13).

---

## 8. Precios, histórico y alertas multitienda (§9 y §10)

- **Actualización:** un paso nuevo en `precios-por-link.yml` descarga el feed de HONOR por su URL de
  Awin (con el secret), lo procesa y escribe el precio/estado de HONOR en la base y en el array de la
  página — **el mismo pipeline, un procesador distinto**. El de ML no se toca. Si la descarga falla:
  se conserva el último dato y se marca su antigüedad; **no se borra nada** (tu §9).
- **Histórico:** HONOR estrena serie propia (`<categoria>|<id>|honor`) con `fuente: 'honor'`. Las
  series de ML quedan intactas y **no se fabrica histórico anterior** a la primera lectura de HONOR.
  La gráfica del producto dibuja una línea por tienda y marca cuál va más barata.
- **Alertas:** la suscripción gana dimensión de tienda → «avísame cuando HONOR baje», «cuando ML
  baje» o «cuando **cualquiera** llegue a $X». Los suscriptores y alertas actuales se conservan (una
  alerta sin tienda = «cualquier tienda», que es el comportamiento de hoy).

---

## 9. Centro de Control (tu §4): selector de tienda

- **Selector «Todas las tiendas / Mercado Libre / HONOR»** arriba del Gestor y de la bandeja.
- **Bandeja de HONOR:** misma bandeja de productos nuevos, alimentada por el feed de Awin en vez de
  la API de ML. Cada ficha: imagen, marca, características parseadas, EAN, precio, estado y los dos
  enlaces (afiliado `aw_deep_link` + ficha `merchant_deep_link`). Buscar, filtrar por categoría/
  modelo/precio, seleccionar individual o en bloque, editar, y **vincular con una ficha de ML**.
- **Calidad sobre cantidad:** nada se publica solo. Mismo flujo que hoy: aprobar → «Copiar para
  publicar» → workflow. Se añade `importar-feed.mjs` (descarga+parseo Awin) y `aplicar-honor.mjs`
  (gemelo de `aplicar-nuevos.mjs`, pero puede **añadir una oferta a una ficha de ML existente**).

---

## 10. Secretos y configuración (tu §3)

- **`AWIN_FEED_API_KEY`** como secret de GitHub Actions. **Importante:** la lista maestra
  `datafeeds.csv` que descargaste **trae la API key embebida dentro de la columna `URL`** de cada
  feed (`…/datafeed/download/apikey/<KEY>/fid/110122/…`). Esa key es el secreto. **No subas
  `datafeeds.csv` al repo ni pegues esa URL en ningún log, issue o archivo publicado.** En local va
  en `.env.local` (ya en `.gitignore`), nunca en el feed procesado ni en el frontend.
- Datos de conexión al registro: Publisher `3148038`, Advertiser `50221`, Feed `110122`.
- El frontend solo ve precios y el `aw_deep_link` ya armado; nunca la key ni la URL de descarga.

---

## 11. SEO y analítica (§13)

- URLs, guías y comparativas intactas. Una sola ficha por producto+variante evita duplicados.
- Datos estructurados: pasar de `Offer` único a **`AggregateOffer`** con una `Offer` por tienda,
  **solo cuando el precio sea fiable**.
- GA4: el botón ya manda evento de clic de afiliado; se le añade `tienda` (`ml` | `honor`) para
  separar clics por tienda, productos con más interés y comparaciones. Los clics siguen siendo
  clics, no comisiones confirmadas (§13).

---

## 12. Implementación por fases (piloto HONOR)

| Fase | Qué | Entregable | Riesgo |
|---|---|---|---|
| **0** | Esta propuesta + decidir A/B | Este documento | — |
| **1** | `tiendas.js` + esquema `ofertas[]` aditivo + secret `AWIN_FEED_API_KEY` | Base lista, nada visible aún | Nulo (aditivo) |
| **2** | `importar-feed.mjs`: descarga+parsea HONOR a una **bandeja** (sin publicar) | 83 productos revisables en el Centro | Nulo (no escribe base) |
| **3** | Cruce EAN/modelo + **vinculación manual** en el Gestor | Candidatos ML↔HONOR | Bajo |
| **4** | Tarjeta con segunda caja HONOR + `aplicar-honor.mjs` | Primeros productos HONOR en vivo | Medio (visual) |
| **5** | Precio+estado de HONOR en `precios-por-link.yml` (abre `aw_deep_link`) | Precios y disponibilidad al día | Medio |
| **6** | Histórico por tienda + gráfica comparada | Línea HONOR en el histórico | Bajo |
| **7** | Alertas por tienda | «avísame si HONOR baja» | Bajo |
| **8** | SEO `AggregateOffer` + GA4 por tienda | Datos estructurados multi-oferta | Bajo |
| **Futuro** | Alta de EarFun/LG/Xiaomi/iHerb/Naturista = solo registrar en `tiendas.js` | Reutilización probada | — |

Empezamos por HONOR como piloto. Sin migraciones destructivas, sin publicar el catálogo entero, sin
tocar históricos existentes.

---

## 13. Preguntas abiertas para ti

1. **¿Arquitectura A (campos planos) o B (arreglo `ofertas[]`)?** Recomiendo **B** por las 6 marcas
   que vienen.
2. **Disponibilidad:** ¿aceptamos empezar con «abrir el `aw_deep_link`» para detectar «Notifícame»,
   igual que la corrida de ML, o de inicio publicamos solo lo que marques a mano como disponible?
3. **Accesorios y garantías del feed:** confirmas que quedan **fuera** del piloto (solo celulares,
   tablets, laptops, smartwatches, audífonos).
