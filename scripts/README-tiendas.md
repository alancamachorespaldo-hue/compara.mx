# Tiendas y el arreglo de ofertas (multitienda)

El sitio compara el mismo producto en varias tiendas. Hasta nov-2026 eran dos (Mercado Libre y
Amazon), guardadas como campos planos y paralelos dentro de cada producto. A partir de HONOR
(dic-2026) las tiendas **nuevas** viven en un arreglo `ofertas` **aditivo**, servido por el
registro único `scripts/tiendas.js`. Mercado Libre y Amazon **no cambian**.

## El registro: `scripts/tiendas.js`

Cada tienda se declara **una vez**. De ahí salen su nombre, logo, color, texto del botón,
plataforma de afiliación, moneda, frecuencia y reglas de validación. Dar de alta una marca nueva
(EarFun, LG, Xiaomi, iHerb, Súper Naturista…) es **agregar una entrada**, no rediseñar la página.
**Awin no aparece nunca en público**: es solo el valor de `afiliacion` (el proveedor interno).

Ayudantes (todos de solo lectura salvo `ponerOferta`):

| Función | Qué hace |
|---|---|
| `ofertasDe(producto)` | Vista **unificada**: sintetiza ML y Amazon desde sus campos planos y añade las del arreglo. El único punto por el que la tarjeta, las bajadas y el histórico deben leer ofertas. |
| `ofertasVendibles(p)` | Solo las que se compran hoy, con precio y enlace. |
| `mejorOferta(p)` | La más barata vendible (la del chip «Más barato»). |
| `nuevaOferta(tienda, datos)` | Constructor normalizado (precioAntes solo si es recorte real). |
| `ponerOferta(p, oferta)` | **Única** escritura aditiva al arreglo; reemplaza por `tienda` o agrega. No toca ML/Amazon. |
| `validarOferta(oferta)` | Lista de problemas; la usa `check-site.js`. |

## El arreglo `ofertas`

```jsonc
producto.ofertas = [
  {
    "tienda": "honor",          // clave registrada en tiendas.js
    "precio": 9999,             // MXN, o null
    "precioAntes": 12999,       // SOLO si es un recorte real (> precio); si no, null
    "link": "https://www.awin1.com/pclick.php?p=…&a=3148038&m=50221",  // enlace de afiliado
    "idExterno": "6936520824663", // EAN/GTIN del feed (merchant_product_id)
    "estado": "disponible",     // disponible | agotado | sin_verificar | pausada | sin_link
    "fecha": "2026-12-16"       // última actualización
  }
]
```

Es **aditivo**: ML y Amazon siguen en sus campos planos (`linkML`/`precioML`/`mlId`/`pausaML`,
`linkAmz`/`precioAmz`/`pausaAmz`). `ofertasDe()` los da unificados con las del arreglo.

## El secret de Awin: `AWIN_FEED_API_KEY`

El feed de HONOR se descarga de Awin con una **API key**. Reglas de manejo:

- **La key está embebida en la URL de descarga** de cada feed, dentro de la lista maestra
  `datafeeds.csv` de Awin:
  `https://productdata.awin.com/datafeed/download/apikey/<KEY>/fid/110122/format/csv/…`.
  Esa `<KEY>` **es el secreto**.
- **NO subir `datafeeds.csv` al repo**, ni pegar esa URL completa en ningún log, issue, resumen de
  workflow o archivo publicado. El repo es el sitio: lo que se commitea se publica en comparalo.mx.
- En **GitHub Actions**: secret `AWIN_FEED_API_KEY` (solo la key, no la URL). El workflow arma la
  URL con la key + el `feedId` de `tiendas.js`.
- En **local**: en `.env.local` (ya en `.gitignore`), nunca en un archivo versionado.
- El **frontend** solo recibe precios y el `aw_deep_link` ya armado (que lleva el publisher/
  advertiser, no la key de descarga). Nunca ve la key ni la URL de descarga.

Datos de conexión (no secretos): Publisher `3148038`, Advertiser `50221`, Feed `110122`.

## El importador: `scripts/importar-honor.mjs`

Lee el feed de Awin de HONOR y lo deja en la bandeja `scripts/bandeja-honor.json`. **No publica
nada, no toca `merged-admin.json` ni ninguna página.** Es el gemelo de `descubrir-catalogo.mjs`
pero para una tienda del feed de Awin en vez de la API de ML.

```bash
# local (feed ya descargado, .csv o .csv.gz):
node scripts/importar-honor.mjs --feed=/ruta/al/50221-110122-es_MX-Honor_Feed_MX.csv.gz [--dry-run]

# GitHub Actions (descarga con el secret; la key nunca se imprime ni se guarda):
AWIN_FEED_API_KEY=… node scripts/importar-honor.mjs
```

Qué hace con cada fila (medido sobre las 90 reales):
- **Clasifica** a una categoría que YA existe por el nombre (celulares 54, tablets 11, smartwatches
  8, audífonos 5, laptops 5); garantías y accesorios quedan con `categoria:null` para que Alan
  decida. Las palabras de tipo de producto ganan a las de accesorio (un paquete con «Charger» no
  es un cargador).
- **Parsea del nombre** (no hay specs estructuradas): modelo, RAM **física** (de `8+8` toma 8),
  RAM virtual, almacenamiento y color (solo si trae una palabra de color conocida; si no, vacío).
- **EAN** (`merchant_product_id`) como llave de cruce con ML; valida el dígito de control.
- **Oferta** con el `aw_deep_link` (enlace de afiliado), precio, precio anterior **solo si es un
  recorte real**, y `estado:'sin_verificar'` (el `in_stock` del feed es basura).
- Deja `_avisos` por fila cuando algo quedó dudoso (p. ej. el modelo de las laptops trae el CPU).

Cada producto entra como `estado:'pendiente'` y `mlId:null`: nada está vinculado ni publicado.

## El cruce ML↔HONOR: `scripts/cruzar-honor.mjs`

Anota en cada producto de la bandeja un `_cruce` con los candidatos de ML. **No fusiona nada, no
toca `merged-admin.json`, no asigna `mlId` definitivo: solo propone.** La vinculación real es manual
en el Centro (fase siguiente).

```bash
node scripts/cruzar-honor.mjs [--dry-run]
```

- **La base de ML no guarda GTIN** de forma general (0 de 146 celulares en `_mlAtributos`), aunque
  algunas fichas sí traen el campo top-level `gtin`: cuando coincide con el EAN de HONOR, es
  `seguro`. El resto se cruza por **marca + modelo (normalizado) + RAM + almacenamiento**.
- Estados: `seguro` (GTIN igual, o modelo exacto + RAM + almacenamiento únicos),
  `candidato` (parecido pero no inequívoco: varios, o `600` vs `600e`, o relojes/audio sin RAM),
  `sin_match` (ficha nueva solo-HONOR). Nunca fusiona por nombre parecido.
- Medido el 16-dic-2026: **5 seguros, 19 candidatos, 59 sin match** (tablets, laptops y audio no
  existen aún en ML).

## Fases

- **Fase 1 (hecha):** `tiendas.js` + esquema `ofertas[]` + validación en `check-site.js` + este doc.
- **Fase 2 (hecha):** `importar-honor.mjs` → `bandeja-honor.json`. Nada visible, nada publicado.
- **Fase 3 (hecha):** `cruzar-honor.mjs` anota `_cruce` (seguro/candidato/sin_match). Solo propone.
- **Fase 4 (hecha):** panel **HONOR** en el Centro (módulo del grupo «Tiendas»). `generar-centro.js`
  lleva el resumen a `datos.json` (`honor`) y escribe el detalle en `scripts/centro-honor.json`.
  El panel deja revisar, vincular con una ficha de ML (o marcar ficha nueva), elegir qué publicar
  y «Copiar para publicar». Las decisiones viven en la colección `honor` del artifact.
- **Fase 5 (hecha):** `aplicar-honor.mjs` aplica lo aprobado a `merged-admin.json`: `decision:'link'`
  añade la oferta al `ofertas[]` de la ficha de ML (aditivo); `decision:'nuevo'` crea ficha solo-HONOR
  en categorías PLANAS (smartwatches, audífonos, laptops). En FAMILIAS (celulares, tablets) una ficha
  nueva es una variante de un modelo: se reporta para alta manual (regla de `_familias-alta.js`), no
  se crea sola. Para 'link' escribe la oferta TAMBIÉN en el array de la página con `anotarOfertas`.
- **Fase 6 (hecha): tarjeta con la caja de HONOR.** `cmx-list.js` pinta una segunda caja (logo oficial
  `assets/img/tiendas/honor.svg`, botón BLANCO de letras negras, **dos columnas ML | HONOR**) cuando el
  objeto trae una oferta de HONOR vendible en `ofertas[]`; en familias lee la oferta de la VARIANTE
  seleccionada. `anotarOfertas()` de `_html-precios.js` lleva la oferta al array de la página (producto
  o variante, por `linkML`), validando que el array no se rompa.
- **Fase 7 (hecha): precio y disponibilidad en la corrida de precios.** `scripts/resolver-honor.mjs`
  abre el `aw_deep_link`, llega a honor.com y lee el JSON-LD (`price`/`priceCurrency`/`availability`)
  de la variante EXACTA por el `skucode` del enlace (sin navegador; sin secretos).
  `scripts/precios-honor.mjs [--categoria=a,b] [--aplicar] [--concurrencia] [--max-salto=25]
  [--umbral=2] [--forzar]` recorre las ofertas de HONOR de la base, actualiza precio y marca `agotado`
  (OutOfStock → la tarjeta la esconde como una pausa), con los candados por tienda: tope de salto 25%,
  `agotado` confirmado en DOS corridas (`_fallos`/`umbral`), freno si casi ninguna lectura sale bien, y
  un error de red nunca toca nada. Escribe base + página (`anotarOfertas`) y `precios-honor-report.json`.
  Corría en `precios-por-link.yml` justo después del paso de ML; desde el 26-dic-2026, en `precios-honor.yml` (ver 7b).
- **Fase 7b (26-dic-2026): HONOR una vez al día y un resumen por tienda.** `precios-honor.mjs`
  ya no abre el `aw_deep_link`: lee la ficha de honor.com del SKU (`fichaUrl` de `bandeja-honor.json`,
  por EAN), porque abrir el enlace de Awin desde un robot cuenta como un clic de afiliado que nadie hizo
  (`--via-awin` vuelve a lo de antes; sin ficha en la bandeja, cae solo a Awin). El reporte trae
  `resumen` (bajaron, subieron, igual, agotadas…) y `descuentos` (−8 % o −1,000 pesos); sigue en
  `.gitignore`. Workflow propio `precios-honor.yml` (9:17 de Juárez, más a mano) y es la ÚNICA lectura
  de HONOR: el paso de HONOR de `precios-por-link.yml` se quitó para no leerla dos veces. Grupo de
  concurrencia propio: espera a que termine cualquier otra corrida y el commit hace rebase.
  `resumen-precios-tiendas.mjs` junta HONOR y Temu en `scripts/reportes/precios-tiendas.json` (totales
  del día por tienda, descuentos del día y las corridas de los últimos 14 días); lo llaman
  `precios-honor.yml` y `precios-temu.mjs`. Temu sigue a mano (skill `comparalo-precios-temu`): su panel firma cada
  petición con un token antibots y no se deja leer desde GitHub.
- **Siguientes:**
  1. Alta de variantes de HONOR en celulares/tablets (familias) para las fichas `nuevo`.
  2. Escribir en la página las fichas NUEVAS solo-HONOR de categorías planas (extender el esquema del
     array + relajar el filtro `items = productos.filter(p => !!p.linkML)` de cada página).
  3. Histórico y alertas por tienda.
  4. `git push` para desplegar.
  Ver `PROPUESTA_HONOR_MULTITIENDA.md`.

### Al republicar el Centro
Hay que incluir `honor.json` en el mapa de archivos, junto a los fijos (`datos.json`,
`imagenes.json`, `analitica.json`) y los `bandeja-<clave>.json`:
`files: {"datos.json":"scripts/centro-datos.json", …, "honor.json":"scripts/centro-honor.json"}`.
Sin él, el panel HONOR carga el resumen pero no las fichas.

### El JSON de «Copiar para publicar» (contrato para aplicar-honor.mjs)
`{ tienda:'honor', publicar:[ { id, ean, categoria, decision:'link'|'nuevo', mlId, nombre, modelo,
marca, ram, ramVirtual, almacenamiento, colorCrudo, oferta, imagen, fichaUrl } ] }`. `decision:'link'`
añade la `oferta` al `ofertas[]` de la ficha `mlId`; `decision:'nuevo'` crea ficha solo-HONOR.
