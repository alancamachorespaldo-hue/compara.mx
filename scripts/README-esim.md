# Compáralo eSIM

Comparador de eSIM de viaje dentro de comparalo.mx. Mismo sitio, mismo estilo (`cmx-list.css` +
`assets/css/cmx-esim.css`), mismo registro de tiendas (`scripts/tiendas.js`). No hay módulo de
Awin aparte: Simbye y Wanderly son dos entradas más del registro, con `vertical:'esim'`.

## Rutas

| | Español (es-MX) | Inglés | Alemán |
|---|---|---|---|
| Hub | `/esim/` | `/en/esim/` | `/de/esim/` |
| Destino | `/esim/mexico/` | `/en/esim/mexico/` | `/de/esim/mexiko/` |

El español va sin prefijo porque es el idioma del sitio entero. `x-default` apunta a la versión en inglés,
porque quien no habla español ni alemán entiende antes el inglés. El idioma **nunca** se decide por
IP: se sugiere con una barra según el idioma del navegador, el selector está siempre visible y la
elección se guarda en `localStorage.cmx-lang`.

**Qué se indexa:** los hubs y las tres páginas de México (el público extranjero que viene a México
es la razón de la sección). El resto de destinos llevan `noindex,follow` mientras haya un solo
proveedor, porque una página con los planes de una sola tienda no compara nada. Cuando Wanderly
esté activo se indexan solas (regla en `generar-esim.mjs`: ≥2 proveedores). Un destino solo tiene
página con ≥8 planes y ≥4 que cubran solo ese país.

## Flujo de datos

```
feed Simbye (Awin, EUR) ─┐
                         ├─ importar-esim.mjs ─► scripts/esim/planes.json      (con la fila y el texto crudo de origen)
catalog.csv Wanderly ────┘                      scripts/esim/esim-report.json (errores y avisos por fila)
                                                scripts/esim/historico-esim.json (puntos de cambio de precio)
                                                assets/data/esim/destinos.json + planes/<CC>.json  (lo que baja el navegador)
Frankfurter (BCE) ─ esim-tipos-cambio.mjs ─► assets/data/esim/tipos-cambio.json
                    generar-esim.mjs ─► esim/, en/esim/, de/esim/ (HTML estático indexable) ─► sync-ga-local + sync-site
```

## Actualizar

```
node scripts/esim-tipos-cambio.mjs
node scripts/importar-esim.mjs --simbye=<feed.csv|.zip|.gz> --wanderly=<catalog.csv>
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
- **Wanderly:** `url` y `buy_url` del catálogo **no son enlaces de afiliado**. El importador arma
  el enlace de Awin con `awinDeepLink('wanderly', buy_url)`, que necesita el `advertiserId`
  (awinmid) de Wanderly en `scripts/tiendas.js`. **Hoy es `null`**, así que los 6,870 planes se
  omiten con motivo `sin_tracking` (visible en el reporte) en vez de publicarse sin comisión.
- Candado final: todo plan publicado debe pasar `esEnlaceAwinDe(tienda, link)` (host
  www.awin1.com, awinmid y awinaffid de esa tienda, con `ued`). `check-site.js` lo vuelve a
  comprobar sobre `assets/data/esim/planes/*.json`.
- El aviso de afiliados aparece en cada página (bloque bajo el hero y en el pie) y en
  `/aviso-afiliados/` (la tarjeta «Proveedores de eSIM» dice «hoy, Simbye»: **actualizarla** al
  activar Wanderly).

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

## Monedas

Precio y moneda originales siempre visibles; al lado, «≈» en MXN (o la moneda elegida, guardada
en `localStorage.cmx-esim-moneda`) con la fecha de la tasa. Sin tasas en el código: salen de
`tipos-cambio.json`. Tasa de más de 5 días → aviso; de más de 21 → se ocultan las conversiones y
queda solo el precio original. Los planes gratis no se convierten. Ordenar por precio usa la
conversión (y lo dice).

## Pendiente de configurar

1. **awinmid de Wanderly** en `scripts/tiendas.js` (`wanderly.advertiserId`).
2. Secrets `ESIM_SIMBYE_FEED_URL` (URL de descarga del feed en Awin) y `ESIM_WANDERLY_CATALOG_URL`.
3. Logos oficiales (`logo: null` en las dos tiendas; hoy se pinta el nombre).
4. Al activar Wanderly: el texto «hoy, Simbye» de `/aviso-afiliados/`.
5. co:sim, Vodafone eSIM MX y EVASIM: cada una es una entrada en `tiendas.js` + su lector en `importar-esim.mjs`.
