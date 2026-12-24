# Compáralo eSIM

Comparador de eSIM de viaje dentro de comparalo.mx. Mismo sitio, mismo estilo (`cmx-list.css` +
`assets/css/cmx-esim.css`), mismo registro de tiendas (`scripts/tiendas.js`). No hay módulo de
Awin aparte: Simbye, Wanderly, EVASIM y Sim Local son cuatro entradas más del registro, con
`vertical:'esim'`.

## Rutas

| | Español (es-MX) | Inglés | Alemán |
|---|---|---|---|
| Hub | `/esim/` | `/en/esim/` | `/de/esim/` |
| Destino | `/esim/mexico/` | `/en/esim/mexico/` | `/de/esim/mexiko/` |

El español va sin prefijo porque es el idioma del sitio entero. `x-default` apunta a la versión en inglés,
porque quien no habla español ni alemán entiende antes el inglés. El idioma **nunca** se decide por
IP: se sugiere con una barra según el idioma del navegador, el selector está siempre visible y la
elección se guarda en `localStorage.cmx-lang`.

**Qué se indexa:** un destino con ≥2 proveedores (y siempre México). Con Simbye, Wanderly, EVASIM y Sim Local,
hoy son las 129 páginas (42 destinos × 3 idiomas + 3 hubs); con un solo proveedor lleva `noindex,follow`, porque no compara nada. Un destino solo tiene
página con ≥8 planes y ≥4 que cubran solo ese país.

## Imagen del destino en la tarjeta

Cada tarjeta lleva arriba, debajo del título, una imagen del destino. Tres casos, de más a
menos informativo, y ninguno se inventa:

1. **El montaje** (bandera + lugar emblemático) que entrega Alan, si el destino tiene el suyo en
   `assets/data/esim/imagenes.json` (`destinos` por código ISO, `regiones` por nombre de región).
   El archivo va en `assets/img/esim/destinos/` y su entrada trae `src`, `lugar` (en es/en/de,
   porque es lo que se lee en el texto alternativo: «Bandera de Argentina y el Obelisco de Buenos
   Aires») y `credito` si la licencia lo pide. Hoy no hay ninguno: el catálogo nace vacío.
2. **La bandera oficial del país**, que están las 213 en `assets/img/esim/banderas/`.
3. **Un plan regional no tiene UNA bandera**, así que lleva las de hasta cinco países que cubre y
   un «+N». Poner la de uno solo diría una cobertura que no es.

Las banderas son de flagcdn (dominio público) en PNG de 320 px, ~1.6 KB cada una; los **20 destinos
más buscados** (Francia, España, EE. UU., Turquía, Italia, México, Reino Unido, Alemania, Japón,
Grecia, Tailandia, Austria, Arabia Saudita, Portugal, Malasia, Hong Kong, Países Bajos, India,
Canadá y Polonia) están en 640 px, que es lo que pide una pantalla retina. Dos destinos que
flagcdn no tiene van en **SVG** de Wikimedia: `AN` (Antillas Neerlandesas, código ISO retirado que
usa Wanderly) e `IC` (Canarias). Por eso `generar-esim.mjs` lee la carpeta y pasa a la página un
mapa `código → extensión`: así ninguna tarjeta pide un archivo que no está y no hay 404. Todas van
con `loading="lazy"`, el contenedor reserva el alto con `aspect-ratio` (nada salta al cargar) y con
`prefers-reduced-data` la imagen no se pide.

**Un destino sin montaje y sin bandera va sin imagen**, y la tarjeta se lee igual: el dato está en
«Cobertura», no en la foto.

## Flujo de datos

```
feed Simbye   (Awin, EUR) ─┐
feed EVASIM   (Awin, EUR) ─┤
feed Sim Local(Awin, USD) ─┤─ importar-esim.mjs ─► scripts/esim/planes.json      (con la fila y el texto crudo de origen)
catalog.csv Wanderly ──────┘                      scripts/esim/esim-report.json (errores y avisos por fila)
                                                scripts/esim/historico-esim.json (puntos de cambio de precio)
                                                assets/data/esim/destinos.json + planes/<CC>.json  (lo que baja el navegador)
Frankfurter (BCE) ─ esim-tipos-cambio.mjs ─► assets/data/esim/tipos-cambio.json
                    generar-esim.mjs ─► esim/, en/esim/, de/esim/ (HTML estático indexable) ─► sync-ga-local + sync-site
```

## Actualizar

```
node scripts/esim-tipos-cambio.mjs
node scripts/importar-esim.mjs --simbye=<feed.csv|.zip|.gz> --wanderly=<catalog.csv> --evasim=<feed.csv|.zip> --simlocal=<feed.csv|.zip>
node scripts/generar-esim.mjs
node scripts/generar-sitemap.js
node scripts/check-site.js
```

- `--dry-run` no escribe nada. `--auditar` normaliza también las tiendas sin tracking y dice qué
  saldría (implica dry-run). `--forzar` salta el freno.
- Una tienda que no viene en la corrida **conserva sus planes anteriores**.
- **Freno:** si los planes válidos (más los omitidos por falta de configuración) bajan a menos
  de la mitad de los de la corrida anterior, no se escribe nada.
- En Actions: `.github/workflows/esim-catalogos.yml` (diario 6:20 CDMX y manual). Importa solo si
  existen los secrets `ESIM_SIMBYE_FEED_URL` / `ESIM_WANDERLY_CATALOG_URL`; los tipos de cambio
  van siempre. **El CSV del feed nunca se commitea, y la URL de Awin (lleva la key) nunca se imprime.**

## Tracking (afiliados)

- **Simbye:** el feed trae `aw_deep_link` ya armado con `awinmid=107814&awinaffid=3148038`. Es el
  que se publica. Su `ued` es la página del DESTINO en Simbye, no el plan exacto: el usuario elige
  el plan allá.
- **EVASIM:** el feed trae `aw_deep_link`, pero en el formato CORTO de Awin
  (`pclick.php?p=<producto>&a=3148038&m=130691`), no el `cread.php?…&ued=` de Simbye. Se publica
  tal cual; por eso `esEnlaceAwinDe()` reconoce los DOS formatos (si no, los 2,687 planes se
  caían en el candado final). Cada enlace abre la VARIANTE exacta del plan en evasim.com.
- **Sim Local:** el feed trae `aw_deep_link` en el mismo formato corto que EVASIM
  (`pclick.php?p=…&a=3148038&m=87123`) en las 497 filas, y cada uno abre el PLAN exacto. Se
  publica tal cual. **No se le pega el `?discount=COMPARALO`** que documenta su guía de
  onboarding: ese parámetro es para una URL de `simlocal.com` y aquí lo que se publica es el
  enlace de Awin, cuyo destino resuelve Awin; añadírselo sin poder comprobar que la redirección
  conserva la atribución se jugaría la comisión del clic. El código se escribe al pagar. Por lo
  mismo **no se publican los `tidd.ly`** que mandó el anunciante (uno para todos los planes y
  otro para México): son enlaces cortos que `esEnlaceAwinDe()` no puede verificar como nuestros.
  Donde hacía falta un enlace de marca —la tarjeta de promoción— va el `cread.php` de su
  creatividad oficial, que sí lleva nuestro `r=3148038`.
- **Wanderly:** `url` y `buy_url` del catálogo **no son enlaces de afiliado**. El importador arma
  el enlace de Awin con `awinDeepLink('wanderly', buy_url)` y el awinmid **132005** (el `v=` de su
  código de banner en Awin, 21-dic-2026).
- Candado final: todo plan publicado debe pasar `esEnlaceAwinDe(tienda, link)` (host
  www.awin1.com, awinmid y awinaffid de esa tienda, con `ued`). `check-site.js` lo vuelve a
  comprobar sobre `assets/data/esim/planes/*.json`.
- El aviso de afiliados aparece en cada página (bloque bajo el hero y en el pie) y en
  `/aviso-afiliados/` (la tarjeta «Proveedores de eSIM» nombra a los cuatro proveedores y los
  códigos autorizados: actualizarla al sumar un proveedor o un código).

## La tarjeta de promoción (Sim Local, 23-dic-2026)

Un código confirmado ya salía como chip en CADA tarjeta de esa tienda (`cuponDe()`). Sim Local
tiene además una **tarjeta propia dentro del listado**, con la misma caja que las de plan
(`.cl-card .es-card`), marcada «Promoción»: logo, «10% de descuento en Sim Local», el código en
un recuadro con botón de copiar, la nota de que lo aplica la tienda al pagar y un botón al
enlace rastreado. Reglas:

- La enciende **solo** `cupon.tarjeta: true` en `tiendas.js` (`promoDe()`), así que hoy la tiene
  Sim Local y nadie más: con una por proveedor el listado sería una pared de anuncios.
- Sale **solo si esa tienda tiene planes en la lista que se está viendo**. Anunciar el descuento
  de un proveedor que no cubre este destino es ruido.
- La pinta el navegador (`ponerPromos`), como los banners, porque es publicidad y no contenido
  indexable. Es UN nodo que se mueve entre repintados, igual que el banner.
- **El precio de las tarjetas no se rebaja**, y la nota lo dice: el descuento lo aplica la tienda
  al pagar, así que restarlo aquí enseñaría un precio que no existe. La misma regla de EVASIM.
- Eventos GA4: `affiliate_click_esim` con `page_section: 'esim_promo'` en el botón, y
  `esim_cupon_copiar` al copiar el código.
- **Banners:** `banner: {s, q}` en `tiendas.js` + `awinBanner(id)` reproducen el código de Awin tal
  cual. `cmx-esim.js` los mete como **una tarjeta más del listado** (posiciones 4, 12 y 20, un
  proveedor en cada una, solo si ese proveedor tiene planes en la lista), marcada **Publicidad**.
  Cada banner es UN nodo que se crea una vez y se mueve entre repintados: la imagen (`cshow.php`)
  cuenta una impresión cada vez que se pide, y recrearla con cada filtro las inflaría. Solo se pide
  donde GA4 mide: en local o con `?bot=claude` se ve un recuadro punteado; `?banners=on` la fuerza
  para revisar el diseño (cuenta impresiones de verdad). El clic manda `affiliate_click_esim` con
  `page_section: 'esim_banner'` (en la comparativa, `esim_comparativa`).

## Tu viaje: origen y varios destinos

- **Origen** (`¿Desde dónde viajas?`): el elegido, si no el guardado (`localStorage.cmx-esim-origen`),
  si no la región del idioma del navegador (`es-MX` → México). **Nunca por IP.** Sirve para la
  casilla «Que también funcione en {origen}» de los filtros (útil para el regreso o la escala) y
  para la moneda por defecto si no se ha elegido una. Evento `esim_origen`.
- **Otros países del viaje** (hasta 4 además del destino): solo quedan los planes que cubren todos.
  Se cruzan sobre `planes/<destino>.json`, sin bajar otro archivo. En la URL, `?v=IT,ES` (y `?d=` en
  el hub). Evento `esim_viaje`.

- **Barra de viaje sobre el listado**: los mismos origen → destino y «+ País» del hero, en la fila de
  «Ordenar» (en escritorio quedaba vacía), para cambiarlos sin volver arriba. Se arma en JS copiando
  las opciones del hero (no van dos veces en el HTML) y reenvía cada cambio al control de arriba.
- **Precio mínimo y máximo** en el panel de filtros, en la moneda de «Ver también en» (con «solo
  moneda original», la del origen o USD). Cada plan se convierte con la misma tasa del BCE; un plan
  que no se puede convertir no entra cuando hay un tope puesto. Al cambiar de moneda los topes se
  convierten. Evento `esim_precio`.

- **Móvil (≤900 px)**: hero corto (sin el kicker, la entrada en dos renglones, origen y destino
  lado a lado, destinos frecuentes en una fila que se desliza), tipos de plan en una fila
  deslizable, la barra de viaje oculta (está en el hero, justo arriba) y Filtros · Ordenar · Moneda
  en un renglón pegado bajo el encabezado. La nota de conversión va en dos renglones y un toque la
  abre. El primer plan pasó de 1,270 a ~670 px del borde superior en un teléfono de 375 px.
- `.es-layout { --cl-stick: 0px }`: la plantilla reserva 130 px arriba del panel de filtros para la
  barra pegajosa de pasos de las demás categorías; eSIM no la tiene y se veía un hueco al bajar.

## Comparativa

La misma vista de la casa (`#cl-cmp-view` y las clases `cl-*` de `cmx-list.css`): portada con
«A vs B», resumen, tabla con el mejor valor de cada fila resaltado y veredicto. Gana una fila el
valor más alto de su `score` y solo si hay al menos dos datos distintos; hay ganador general si un
plan gana más filas que los demás (y al menos dos). Precio y precio por GB/día se comparan con la
conversión orientativa; el precio por GB solo se puntúa si todos tienen la misma unidad, y los
datos solo si todos son del mismo tipo (no se mide un ilimitado contra un paquete). Si se juntan
tipos distintos, un aviso arriba de la tabla lo dice. Lo no proporcionado no puntúa.

## Términos de los programas (Awin)

Simbye (5-dic-2026), Wanderly (13-nov-2026) y EVASIM (guía de afiliación, 22-dic-2026). Lo que obliga al sitio:

- **Nada de búsqueda pagada** (decisión de Alan, 21-dic-2026: todo el tráfico será orgánico). Los términos lo prohíben con la marca (ni pujar por «Simbye», «Wanderly», «getwanderly»,
  «esims.lol», variantes o marca + palabra, ni usarla en textos de anuncio o URLs visibles). En los
  dos programas no paga comisión y en Wanderly requiere permiso por escrito.
- **Simbye, punto 6:** sin precios ni «gratis» en anuncios o banners (los banners van solos, sin
  texto alrededor); **un número +33 no se describe como número local del destino**, y no se
  anuncian números para códigos de verificación o registros. Por eso la tarjeta dice «Incluye
  número con prefijo: +33» y la ayuda del segmento aclara que el prefijo no siempre es del destino.
- **Simbye, puntos 2 y 4:** solo se publican códigos que Simbye nos asigne en Awin (hoy ninguno);
  cashback o incentivos, solo con su permiso por escrito.
- **Simbye, punto 8:** logos sin modificar; los banners del media kit se pueden recortar o escalar.
- **Sim Local** (programa de Awin, aceptado el 23-dic-2026, anunciante 87123). Código
  **`COMPARALO`, 10% en todos sus planes**, confirmado por el anunciante: vive en `tiendas.js`
  (`simlocal.cupon.activo: true`, `confirmado: '2026-12-23'`) y para apagarlo basta `activo:
  false` y volver a correr `generar-esim.mjs`. Como en EVASIM, el descuento **no se resta del
  precio**. Nada de búsqueda pagada, por la regla del sitio.
- **EVASIM:** comisión 10% por venta validada, cookie 30 días. Prohíbe **pujar por la marca**
  («EVASIM», «EvaSim», «evasim.com» y términos de marca) —ya cubierto por la regla del sitio de
  no pagar búsqueda— y solo permite publicar **códigos de descuento expresamente autorizados**.
  También prohíbe forced clicks, cookie stuffing y atribución artificial.
- **El código `COMPARALO` (5%) está publicado desde el 22-dic-2026.** Ese día EVASIM lo confirmó
  por Awin (Alain Orairo, anunciante 130691): 5% para el cliente en productos eSIM y planes
  regionales elegibles, comisión del 10% sobre el precio ya con descuento. Vive en `tiendas.js`
  (`evasim.cupon.activo: true`, `confirmado: '2026-12-22'`) y lo pinta `cuponDe()` como un chip
  en la tarjeta de EVASIM, en los tres idiomas. Tres reglas que no cambian: el descuento **no se
  resta del precio** (lo aplica la tienda al pagar; restarlo aquí enseñaría un precio que no
  existe), el **enlace directo** que mandaron (`evasim.com/discount/COMPARALO`) **no se publica**
  porque no lleva seguimiento de Awin y un clic por ahí no paga comisión, y el 10% de comisión es
  información interna que no se enseña en ninguna parte. Para apagarlo: `activo: false` y volver
  a correr `generar-esim.mjs`.
- Divulgación: enlaces con `rel="sponsored"` y aviso visible en cada página.
- Simbye deduplica contra comparadores de precio y otras redes: una venta puede no pagarse si otro
  canal se la lleva. Cookie de 30 días. Comisión estándar de Simbye: 15% sin IVA.

## Modelo normalizado (un plan)

`{id:'tienda:sku', t, sku, n, cob:'pais'|'region', region, paises[ISO], tipoDatos:'total'|'diario'|'ilimitado',
gb, fup{gb,periodo,vel,deNombre?}, dias, precio, mon, red, ops, hotspot, recarga, recargaTipo, tel, kyc,
gratis{soloNuevos,soloApp,metodo,terminos}|null, link, act, seg}`

`null` = el proveedor no lo dice → la tarjeta escribe «dato no proporcionado». Nunca se deduce.
Deduplicación por SKU + destino. Los campos editoriales viven en `scripts/esim/editorial.mjs` y
`i18n.mjs`, nunca en los datos, así que una importación no los pisa.

**Segmentos (no se mezclan):** `gratis` > `numero` (incluye número de teléfono) > `ilimitado` (con
uso justo) > `diario` > `total`. Se compara dentro de un segmento; si en la comparación se juntan
tipos distintos, la tabla lo avisa.

## Mapeo de columnas

### Simbye (feed Awin `107814-retail-de_DE`, 784 filas, 69 columnas, 14 con datos)

| Columna | Campo | Nota |
|---|---|---|
| `product_detail` → `Product ID (stable)` (si falta, `mpn`, luego `id`) | `sku` | estable |
| `title` | `n` | se comprueba que mencione los GB; si no, aviso |
| `price` | `precio`, `mon` | «4.95 EUR». Todos en EUR (perfil alemán del feed) |
| `sale_price` | — | aviso y no se usa: sin vigencia verificable |
| `aw_deep_link` | `link` | ya trae tracking (awinmid 107814, awinaffid 3148038) |
| `link` | `fuentes.destino` | página del destino en Simbye |
| `id` | `fuentes.idFeed` | |
| `description` | `kyc` | «no ID verification» → `false`; si no, `null` |
| `product_detail` → `Coverage countries (ISO)` | `paises` | |
| → `Coverage type` | `cob` | single country 736 / regional 48 |
| → `Data`, `Unlimited`, `Throttle` | `gb`, `tipoDatos`, `fup` | 146 ilimitados con velocidad reducida |
| → `Validity` | `dias` | |
| → `Network`, `Carrier` | `red`, `ops` | |
| → `Hotspot / tethering` | `hotspot` | sí en todas |
| → `Rechargeable / top-up` | `recarga` | `undefined` en 37 → `null` |
| → `Phone number` | `tel` | `no` en 771 → `false`; prefijo (+33, +44…) en 13 |
| `availability` | — | `in_stock` en las 784: no informa nada, no se usa |
| — | `act` | no hay fecha por fila: vale la del archivo |

### Wanderly (`catalog.csv`, 6,870 filas, USD)

| Columna | Campo | Nota |
|---|---|---|
| `sku` (si falta, `product_id`) | `sku` | `product_id` → `fuentes.idFeed` |
| `name` | `n` | |
| `price`, `currency` | `precio`, `mon` | todo USD |
| `coverage` | `paises` | **manda sobre `country_code`**, que puede ser `REGION` o `AF-21` |
| `coverage_type` | `cob` | Single, Multi-Area, Local |
| `free`, `terms`, `new_user_only`, `app_only`, `claim_method` | `gratis{…}` | un gratis sin `terms` no se publica; términos en inglés, se citan sin traducir |
| `data_type` / `plan_kind` | `tipoDatos` | Daily Unlimited / daily → diario (gb por día); lo demás → total |
| `data_gb`, `validity_days` | `gb`, `dias` | |
| nombre con `FUP1Mbps` | `fup.vel` + `deNombre:true` | solo está en el nombre |
| `unlimited` | — | `false` en todas (aviso si alguna vez llega `true`) |
| `network_speed` | `red` | vacío en las 5,012 filas `wl-*` |
| `hotspot` | `hotspot` | solo filas `wl-*` |
| `topup_supported`, `topup_type` | `recarga`, `recargaTipo` | manda `topup_supported`; 60 filas se contradicen → aviso y se muestra «no» |
| `kyc_required` | `kyc` | |
| `last_updated` | `act` | vacío en las `wl-*` |
| `url`, `buy_url` | `fuentes.destino` / `ued` del enlace Awin | **no son de afiliado** |

### EVASIM (feed clásico de Awin `130691-120265-es_ES`, 2,804 filas, 60 columnas, 24 con datos)

Es el feed más pobre de los tres: **no trae países en ISO, ni red, ni hotspot, ni recarga, ni KYC,
ni política de uso justo**. Todo eso queda en `null` y la tarjeta escribe «dato no proporcionado».

| Columna | Campo | Nota |
|---|---|---|
| `merchant_product_id` (si falta, `model_number`, luego `aw_product_id`) | `sku` | id de variante de Shopify |
| `product_name` | `n`, y de ahí `paises`, `gb`, `tipoDatos`, `dias` | es lo ÚNICO que describe el plan |
| `search_price`, `currency` | `precio`, `mon` | EUR en las 2,804 filas |
| `aw_deep_link` | `link` | `pclick.php` con `a=3148038&m=130691` |
| `merchant_deep_link` | `fuentes.destino` | la variante exacta en evasim.com |
| `last_updated` | `act` | sí hay fecha por fila |
| `model_number` | `fuentes.crudo` | `EV83-FRANCIA-ESIM-D7-G1-EA`: repite días y GB, no se usa |
| `is_for_sale`, `in_stock` | — | **un 0 deja el plan fuera** (`no_a_la_venta`, 155 filas) |
| `data_feed_id` | — | si la descarga trae los tres idiomas, solo entra el 120265 |

**`is_for_sale` / `in_stock` sí informan, al revés que en Simbye** (allí `availability` dice
`in_stock` en las 784 filas y por eso no se usa). Aparecieron el 22-dic-2026 en la descarga de
la cuenta de Awin —la exportación anterior no traía esas columnas— y vienen en 0 en 155 filas:
un plan que el propio anunciante no vende no se anuncia. La descarga de la cuenta trae además
los TRES idiomas en un archivo (8,052 filas); el adaptador se queda con el feed declarado en
`tiendas.js` y salta los otros dos (`otro_idioma`), porque son el mismo producto repetido.

**Pendiente de aclarar con EVASIM:** el feed inglés describe 479 productos como «producto en
borrador, pendiente de revisión antes de publicar», pero solo 118 de ellos están marcados
`is_for_sale=0`; los otros **361 el feed los da por vendibles** y hoy se publican. Las dos
señales se contradicen y la del español ni siquiera menciona el borrador. Mientras no conteste,
manda la columna estructurada (`is_for_sale`), no el texto de otro idioma.

El nombre tiene tres formas y de ahí sale todo:

| Nombre | Qué entra |
|---|---|
| `Zimbabue-eSIM — 1 GB / 7 días` | `total`, 1 GB, 7 días (los `100 MB` entran como 0.098 GB, igual que en Wanderly) |
| `Francia-eSIM — Ilimitado / 3 días` | `ilimitado`, 3 días, **sin** `fup`: el feed no dice la política de uso justo |
| `Ucrania-eSIM — Voz / 20GB` | **nada**: no hay vigencia en ninguna columna → `sin_vigencia` (102 filas) |

**El país sale del nombre del destino en español**, porque no hay columna que lo traiga:
`isoDeNombreEs()` lo busca en los nombres de `Intl.DisplayNames('es')` (189 de los 205 destinos) y
los 13 restantes van en `ALIAS_PAIS_ES`, que es una tabla de GRAFÍAS, no de criterio («Holanda» =
Países Bajos, «USA» = Estados Unidos, «Bahréin» = BH). Dos cuidados que costaron un rato:

- **Los códigos ISO retirados.** Intl les pone el nombre del país de hoy, así que 15 nombres salen
  dos veces (FX y FR son «Francia»; UK y GB, «Reino Unido»; ZR y CD, «RD del Congo») y el último
  ganaba: los planes de Francia acabaron en un país `FX` que no tiene página. Ahora solo entra el
  código **vigente**, el que devuelve `Intl.getCanonicalLocales('und-FX')` → `und-FR`.
- **Los paquetes regionales no se publican** (15 filas: «eSIM Europa 34 países», «Asia 10 países»,
  «Africa 23»). El feed no dice QUÉ países cubren, y un plan regional sin su lista de países no se
  puede poner en la página de ningún destino ni comparar con nada. Se omiten como `sin_cobertura`.

**Un detalle del idioma:** EVASIM publica tres feeds del mismo catálogo (es 120265, en 118240,
fr 119062) y se importa el **español**, así que el `n` que sale bajo el título de la tarjeta está
en español también en `/en/esim/` y `/de/esim/` (Simbye ya hace lo contrario: sus nombres están en
inglés en las páginas en español). El dato comparable —GB, días, precio— no depende del idioma.

### Sim Local (feed clásico de Awin `87123-95639-en_MX`, 497 filas, 86 columnas, 29 con datos)

Es el feed **más rico de los cuatro** en lo que de verdad se compara: el país en ISO, los GB, los
días y el precio vienen en COLUMNAS, no escondidos en el nombre como en EVASIM.

| Columna | Campo | Nota |
|---|---|---|
| `merchant_product_id` (si falta, `mpn`, luego `aw_product_id`) | `sku` | único en las 497 filas |
| `product_name` | `n` | «Mexico 1 GB», «EE 15Gb United Kingdom» |
| `search_price`, `currency` | `precio`, `mon` | USD en las 497 filas (de USD 4 a USD 84.50) |
| `aw_deep_link` | `link` | `pclick.php` con `a=3148038&m=87123`, en las 497 filas |
| `merchant_deep_link` | `fuentes.destino` | `shop.simlocal.com/plan-details/…`; **no es de afiliado** |
| `custom_7` (+ `custom_5` para desempatar) | `paises` | ISO de 2 o de 3 letras |
| `custom_6` × `custom_4` | `gb` | unidad `GB` en las 497 |
| `custom_8` | `dias` | 3, 7, 14, 15 o 30 |
| `description` | `ops`, `red`, `hotspot`, `recarga`, `tel` | solo lo que AFIRMA (ver abajo) |
| `is_for_sale`, `in_stock` | — | hoy `1` en las 497; si llegan en `0`, el plan no se publica |
| — | `act` | el feed no trae fecha por fila: vale la del archivo |

**Lo que no se publica (9 filas de 497):** `custom_7 = NA` sin ser Namibia y `custom_7 = EU`. Las
dos son el «no aplica» de los paquetes REGIONALES —Global, Latin America, Orange Holiday EU,
Orange World, Wisesim—, que el feed no enumera: un plan regional sin su lista de países no se
puede poner en la página de ningún destino ni comparar con nada. Misma regla que en EVASIM.
Dos cuidados que no son teóricos:

- **`NA` es Namibia en ISO**, y aquí marca «no aplica». Se distingue por el NOMBRE del destino
  (`custom_5`), no por el código: si alguna vez llega una Namibia de verdad, entra.
- **`EU` lo da Intl por bueno** como «región», así que sin el filtro `NO_PAIS` los dos «Orange
  Holiday EU» (36 países que el feed no lista) creaban un destino «EU» con su página y su
  bandera. La primera corrida los publicó así; de ahí el filtro.

**Los códigos de tres letras** (`BHS`, `BES`, `VGB`, `CIV`, `MAC`, `ANT`, `PSE`, `COD`, `TCA`) son
una tabla de GRAFÍAS del mismo país, como `ALIAS_PAIS_ES` en EVASIM. `MAF` viene en dos filas que
son dos sitios distintos —la mitad francesa (`MF`) y la neerlandesa (`SX`) de la isla—, así que
esas dos las decide el nombre del destino y no el código.

**De la descripción solo se lee lo que AFIRMA.** Tiene dos plantillas y ninguna cubre todo, así
que lo que no dice queda en `null` y la tarjeta escribe «dato no proporcionado»:

| | Plantilla A (303 filas, Smartroam) | Plantilla B (192 filas) |
|---|---|---|
| ejemplo | «…runs on the ONE Telecommunications and VODAFONE ALBANIA SH.A. mobile networks in Albania… Data tethering is allowed… data only and so does not come with a local number.» | «This eSIM doesn't come with a phone number. LTE Data-only eSIM. Rechargeable online with no expiry. Operates on the Flow network in Anguilla.» |
| da | `ops`, `hotspot`, `tel` | `tel`, `red`, `recarga`, `ops` |

Hoy: 438 con operador, 308 con hotspot, 144 con red, 140 recargables, 463 que dicen algo sobre el
número. Tres cosas que **no** se escriben, y cada una por un motivo:

- «runs on **multiple** mobile networks» no nombra a nadie: no es un operador, queda en `null`.
- «The access to 5G **depends on** the coverage available in the location» no es una red
  prometida: solo se lee la generación cuando el propio producto la declara
  (`LTE|5G|4G|3G Data-only eSIM`, `up to 4G speeds`). `LTE` se guarda como `4G`.
- `kyc` siempre `null`: ninguna de las 497 descripciones habla de verificación de identidad.

**`tel: true`, el caso nuevo.** Los tres planes `EE … United Kingdom` dicen «This eSim comes with
a UK phone number» pero **no dan el prefijo**, y `p.tel` se pintaba como el prefijo (`+33`, `+44`
de Simbye). Con el valor `true` la tarjeta y la comparativa escriben «Sí» con la etiqueta llana
(sin la de «con prefijo»), en vez de «Incluye número con prefijo: true». Caen en el segmento
`numero`, que es donde tienen que caer: no se comparan con un plan de solo datos.

**Un aviso vivo:** «Egypt 5GB 30 Days» trae `custom_6` vacío y los GB se leen de su nombre, que es
del propio comercio y coincide con `custom_6` en las otras 496 filas. Sale en el reporte.

## Monedas

Precio y moneda originales siempre visibles; al lado, «≈» en MXN (o la moneda elegida, guardada
en `localStorage.cmx-esim-moneda`) con la fecha de la tasa. Sin tasas en el código: salen de
`tipos-cambio.json`. Tasa de más de 5 días → aviso; de más de 21 → se ocultan las conversiones y
queda solo el precio original. Los planes gratis no se convierten. Ordenar por precio usa la
conversión (y lo dice).

## Logos

- `assets/img/tiendas/simbye.png` y `wanderly.png`: los íconos oficiales del perfil de cada tienda
  en Awin (`ui.awin.com/images/upload/merchant/profile/<awinmid>.png`), sin modificar.
- `assets/img/tiendas/simbye-logotipo.png`: el logotipo con el nombre, sacado del banner del media
  kit (cshow 4964196, 2000×630) y escalado a 381×120. Los términos de Simbye (punto 8) permiten
  recortar o escalar los banners; colores y forma, intactos. Va en `tiendas.js` como `logotipo`.
- Dónde: arriba de cada tarjeta (logotipo, o ícono + nombre si la tienda no tiene logotipo), **dentro
  del botón «Ver en»** (en una pastilla blanca, porque el verde de Simbye se perdería sobre el del
  botón; en alemán va en medio de la frase, «Bei [logo] ansehen»), en la portada y la tabla de la
  comparativa, y en la barra de planes elegidos. Nunca recortados ni redondeados.
- `assets/img/tiendas/simlocal.png`: el ícono oficial del perfil de Awin (87123.png, 168×84), sin
  modificar. Ya trae el nombre dentro («sim LOCAL»), así que sirve de `logo` y de `logotipo` a la
  vez y la tarjeta no escribe «Sim Local» dos veces, igual que con EVASIM.
- `assets/img/tiendas/evasim.png` (ícono oficial del perfil de Awin, 130691.png) y
  `evasim-logotipo.png`: el mismo archivo recortado a su contenido (157×78), porque el logo
  oficial de evaSIM YA trae el nombre y repetirlo al lado se leía «evaSIM EVASIM». Solo se quitó
  el margen en blanco: colores y forma, intactos.
- Wanderly solo tiene el ícono en Awin: si llega su logotipo con nombre, basta con ponerlo como
  `logotipo` en su entrada de `tiendas.js`.
- No se usa el banner de Awin como logo en vivo: cada carga del banner es una impresión.

## Tarjetas

Un clic en cualquier parte de la tarjeta la elige (o la quita) para comparar, menos en el botón
«Ver en», la casilla de comparar y los desplegables de países y términos.

## Pendiente de configurar

1. Simbye se descarga con `AWIN_FEED_API_KEY` (el mismo secret de HONOR): el script pide la lista de feeds de la cuenta (`ui.awin.com/productdata-darwin-download/publisher/3148038/<llave>/1/feedList`) y toma el de Simbye en formato **Google** (Enhanced), que es el que trae `product_detail`; el clásico no sirve. El enlace de Create-a-Feed salía con un fid con letra («F4390») que la propia descarga rechaza. `ESIM_SIMBYE_FEED_URL` queda como opción para fijar una URL.
2. **Wanderly no tiene URL que pegar en `ESIM_WANDERLY_CATALOG_URL`, y es a propósito dejarlo
   vacío** (revisado dentro de Awin el 24-dic-2026). Su `catalog.csv` —el de las columnas
   `coverage`, `data_gb`, `validity_days`— no se publica en ninguna parte: llega a mano. Lo que
   sí existe es su feed de Awin, **119536**, formato clásico, que trae `aw_deep_link` propio
   (mejor que el enlace que armamos con `awinDeepLink()`) pero NO esas columnas: los datos del
   plan van dentro de `specifications` (`SKU: AF_1_Daily | Country code: AF | Data type: Daily`)
   y de una `description` generada, así que leerlo pide un adaptador propio. Y hoy no compensa
   escribirlo: ese feed dice **Last Updated 18/11/2026 con 6,818 productos**, la misma fecha en
   que lanzó el programa —o sea que el anunciante lo subió una vez y no lo ha vuelto a tocar—,
   contra las 6,870 filas del archivo del 21-dic-2026 que ya está publicado. Cablearlo sería
   cambiar datos buenos por datos más viejos. El paso que destraba esto no es de código: pedirle
   a Wanderly (Andrew, andrew@getwanderly.com) que actualice su feed en Awin, o que dé una URL
   de descarga del catalog.csv.
   **Al abrir Create-a-Feed, cuidado con la pantalla**: enseña en claro la llave de feeds de la
   cuenta (la misma del secret `AWIN_FEED_API_KEY`), así que esa captura no se comparte.
3. EVASIM se baja igual que Simbye, con `AWIN_FEED_API_KEY`, pero eligiendo el feed por su
   `feedId` (120265, el español): su catálogo solo existe en formato clásico de Awin, así que la
   regla de «formato Google» de Simbye no le sirve. `ESIM_EVASIM_FEED_URL` queda como opción
   para fijar la URL a mano. Falta comprobar la primera corrida en Actions.
4. Sim Local se baja como EVASIM, con `AWIN_FEED_API_KEY` y eligiendo el feed por su `feedId`
   (95639, el LATAM en inglés y USD). `ESIM_SIMLOCAL_FEED_URL` queda como opción para fijar la
   URL a mano. Falta comprobar la primera corrida en Actions: la importación del 23-dic-2026 se
   hizo con el CSV que mandó el anunciante.
5. **La API pública de Sim Local** (`api.gw-ecommerce.esimulatorservices.com/ecommerce/
   product_offerings`, sin autenticación, cabeceras `X-APP-VERSION: 99.99.99` y `X-LOCALE`) da
   lo mismo que el feed y además los países de los paquetes REGIONALES, que es justo lo que hoy
   deja fuera a 9 planes. Queda anotada, no cableada: el apartado importa feeds de Awin y una
   fuente viva por tienda es otro contrato que mantener. Si se usa, el enlace de afiliado sigue
   saliendo del feed: la API no da ninguno.
6. co:sim y Vodafone eSIM MX: cada una es una entrada en `tiendas.js` + su lector en `importar-esim.mjs`.

## Destinos con página: por tandas (24-dic-2026)

`DESTINOS` en `generar-esim.mjs` es una lista a mano, no «todo lo que cumple el mínimo». 206 países
cumplen ≥8 planes y ≥4 propios, pero publicar 600 páginas casi iguales de golpe, con Google sin haber
indexado ni las primeras 39, diluye más de lo que suma. Los 12 primeros son los de siempre (y los que
enseña la tabla del hub, `HUB_TABLA`); la segunda tanda son 30 destinos de más demanda. Para sumar otra
tanda: añadir códigos a `DESTINOS`, correr el generador, el sitemap y `check-site.js`, y mandar las URLs
nuevas a IndexNow. Antes de ampliar, mirar en Search Console cuántas de las existentes se indexaron.
Un nombre o slug que Intl escribe raro (Hong Kong, Turquía en inglés) se corrige en `NOMBRE` y
`SLUG_FIJO` de `esim/editorial.mjs`.

## La respuesta de precios va debajo del comparador

El bloque «¿Cuánto cuesta una eSIM para X?» (`destinoRespuesta`/`hubRespuesta`) es para buscadores y
asistentes de IA, no para quien viene a comparar: va DEBAJO del listado, y el hero lleva un botón de
salto (`es-resp-jump`) que baja hasta él. Sigue en el HTML, así que se rastrea igual.
