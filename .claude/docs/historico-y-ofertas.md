# Histórico de precios, ofertas y bajadas

> **Léelo cuando** vas a tocar el histórico, `descuentos.json`, `bajadas.json`, `/ofertas/` o las páginas `/precios/`.

## Histórico de precios

- **Histórico de precios.** `scripts/historico-precios.json` es la fuente canónica y guarda
  **400 días** (`DIAS_MAX`), no 30; los 30 son solo lo que publica `generar-historico.js` para
  que lo baje el navegador. Está versionado, así que cada commit es una copia congelada. Formato
  comprimido: tramos de días CON registro (`r`) y solo los PUNTOS DE CAMBIO de precio (`p`); un
  día que no cae en ningún tramo es un hueco real (pausado, sin stock) y **no se interpola**.
  Cada día lleva además en `fuentes` de dónde salió su precio, y esto importa:
  `api` (hasta el 22-nov-2026, la oferta más barata del CATÁLOGO) y `link` (del 25-nov en
  adelante, el precio de la PUBLICACIÓN de nuestro enlace) **no miden lo mismo**, así que una
  diferencia que cruce la costura puede no ser un cambio de precio sino un cambio de regla — de
  ahí los 111 "saltos atípicos" del 25-nov. El 23 y el 24-nov quedan como `sin_observacion`: la
  API ya daba 403 y no se observó nada (el 23 el snapshot repitió los precios del 22, y leerlo
  como un día de precios planos sería falso; el 24 no hubo snapshot).
- `exportar-historico.mjs [--categoria=a,b] [--desde=] [--hasta=] [--solo-cambios] [--salida=]`
  — expande el histórico a un CSV por categoría (más `TODO.csv`), con la fuente en cada fila,
  además de una copia fechada del JSON canónico y un `resumen.json`. Punto y coma y UTF-8 con
  BOM, para que Excel en español lo abra sin pelear. Escribe en `historico-export/<fecha>/`,
  que está en `.gitignore` **a propósito**: el repo es el sitio, así que commitearlo publicaría
  el histórico completo en comparalo.mx. 25-nov-2026: 1,633 series, 56 días, 48,930 filas, 12 MB
  (con `--solo-cambios`, una fila por cambio, es una fracción).

## Páginas de historial

- **Páginas de historial que se conservan (25-dic-2026).** `generar-paginas-producto.mjs` borra la página
  de un producto que deja de tener historial suficiente. Las de su lista `CONSERVADAS` no se borran: ya
  estaban indexadas, así que se escriben sin curva ni cifras viejas, con el precio de hoy solo si su enlace
  es el de la base, y con un botón a su categoría. Cuando el producto vuelve a cumplir, la página completa
  se escribe sola en la misma dirección.

## Ofertas y bajadas

- **Ofertas (`descuentos.json`)** — `_ofertas.js` es la lógica compartida de `generar-descuentos.js` (celulares),
  `generar-laptops-descuentos.js`, `generar-proteina-descuentos.js`, `generar-creatina-descuentos.js`, `generar-cafeteras-descuentos.js` y `generar-ofertas-categoria.js`. Hay oferta si
  `_precioMLAntes > precioML` (lo escribe `generar-admin.js` con cada reporte de ML) o si el precio de Amazon bajó:
  el artifact guarda `_precioAmzAntes` + `_precioAmzFecha` al capturar un `precioAmz` menor (anclado al precio más alto
  de la racha; si sube hasta el precio anterior se quita) y la oferta de Amazon vale 30 días (`DIAS_OFERTA_AMZ`, en `_ofertas.js`, `admin-template.html` y `generar-centro.js`; cambiar en los tres. El 31-dic-2026 el del Centro seguía en 7). Requiere link con el tag y `pausaAmz` apagado. Gana la
  tienda con mayor %; cada oferta trae `plataforma` (`ml`|`amazon`), `precioOferta` y `link`.
  Todos los generadores filtran con `vendible()` de `_ofertas.js` (activo, no eliminado, sin `pausaML`,
  `estadoML` distinto de `no_encontrado`/`pausado`). Hasta nov-2026 la función existía pero no la
  llamaba ninguno —filtraban solo por `activo`—, así que un producto pausado en ML podía seguir
  anunciándose como oferta en el inicio. Al agregar un generador nuevo, usar `vendible(p)`, no `p.activo`. Los consumen la sección
  de ofertas del inicio, `/celulares/`, `/celulares/android/` y las 3 guías de celulares con `descuentos.json`.
- `generar-bajadas.js` — escribe `assets/data/bajadas.json` con TODOS los productos que bajaron de precio por
  categoría (bajada oficial de `_ofertas.js` + lo que ya anuncia cada `descuentos.json`, que tiene tope de 5–8).
  Corre en `precios-por-link.yml` tras las ofertas. `assets/js/price-drops.js` lo lee: pinta "↓ % · Bajó $ · Antes $"
  en la tarjeta y da el filtro "Bajó de precio" (chip sobre el listado, sección "Ofertas" en el panel, y en
  proteína/creatina su filtro propio). Solo muestra una bajada si id, nombre y precio actual coinciden con la página.
- `generar-ofertas.js [--dry-run]` — arma **`/ofertas/`**, la página que junta en una fila por
  categoría todo lo que bajó de precio en los últimos 30 días. Un producto entra si tiene bajada
  vigente en la base (`mejorBajada`, la misma que ya anuncia su categoría) o si el histórico de 30
  días lo pone al menos 3 % debajo del máximo del periodo; siempre con `vendible` + `publicado`,
  link de ML y precio, así que lo pausado o caído no aparece. Escribe el HTML **estático** de las
  tarjetas entre los marcadores `<!-- ofertas:resumen|indice|secciones|datos -->` (para buscadores)
  más un `<script type="application/json" id="of-data">` que lee `assets/js/cmx-ofertas.js`
  (selección de 2 a 3 productos *de la misma categoría*, comparativa, favoritos, índice lateral).
  También escribe `assets/data/historico/ofertas.json`: el histórico recortado a los productos de
  la página, con claves `"<categoria>:<id>"` porque los ids se repiten entre categorías; así la
  página baja un archivo y no los 24. Los productos con salto atípico en la serie se publican pero
  van al final de su fila: ese salto casi siempre es un cambio de la oferta de referencia del
  catálogo, no una rebaja. Tope de 8 tarjetas por categoría (`TOPE`); el resto se ve en la categoría.
  Desde el 26-dic-2026 usa la tarjeta «veredicto» y las dos secciones de arriba llevan **una oferta por
  categoría** y ningún videojuego salvo GTA (`variadas()`); en celular se abren 8 filas (`ABIERTAS`) y el resto con un botón.
  Corre en `precios-por-link.yml`. Los grupos del índice viven en el
  propio script: una categoría nueva de `categorias.js` entra sola en "Más categorías".
