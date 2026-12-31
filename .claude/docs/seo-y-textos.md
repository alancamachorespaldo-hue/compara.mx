# Textos automáticos y límites de buscador

> **Léelo cuando** vas a escribir títulos, descripciones, respuestas o datos estructurados.

## Lo que el sitio sabe, escrito en la página

- **Lo que el sitio sabe, escrito en la página (dic-2026).** Las tarjetas, los filtros y el
  gráfico de 30 días contestan preguntas que una IA no puede resumir: el gráfico solo se pide
  al hacer clic y los filtros son JS. Dos scripts escriben esas respuestas como TEXTO, entre
  marcadores y **sin editarse a mano**, y meten la misma pregunta en el `FAQPage` del JSON-LD:
  · `sync-respuestas.mjs [--categoria=a,b] [--texto] [--aplicar]` — «¿Cuánto cuesta una laptop
  en México?»: cuántas seguimos, de cuánto a cuánto, la mediana, qué característica cambia con
  el precio y las marcas con más modelos. Bloque `cmx-resp`. El mapa editorial de qué
  característica contar por categoría vive en `CLAVE`, en el propio script. Candados: la
  característica se nombra solo si está en ≥60% del catálogo y si el tercio barato y el caro no
  dicen lo mismo; en las claves numéricas, **más es más**, así que un tercio caro con MENOS que
  el barato no se publica (en gravel salía «más caro, 12 velocidades», cierto y aun así se lee
  como un error); las de sí-o-no se cuentan en prosa, nunca como «domina No … domina Sí».
  · `sync-historico-texto.mjs` — «¿Cuándo bajan de precio las laptops?», con la ventana
  comparable del histórico (solo los días de fuente `link`). Bloque `cmx-histxt`.
  Los dos corren en `precios-por-link.yml` **antes** de `sync-verificado.mjs`, que es quien mira
  el diff. Comparten `_articulos.js` (el artículo de cada categoría: «las bicis», no «los
  bicis» — adivinar el género por la terminación falla en cuatro de 29) y `_faq-ld.js` (meter o
  quitar una pregunta del `FAQPage`; solo toca páginas que YA tienen uno, y descarta el cambio
  si el JSON no parsea: un JSON-LD roto se lleva por delante el Article y el BreadcrumbList).

## Límites de buscador

**Límites de buscador (nov-2026).** En toda página indexable, `check-site.js` exige además que el
`<title>` no pase de **70 caracteres** y que la `meta description` quede entre **25 y 160**. Son los
límites que Bing Webmaster Tools marca como ERROR, y Bing empezó a mandar tráfico real al sitio en
nov-2026. El 27-nov-2026 había 33 páginas fuera de rango (17 títulos, el peor de 99 caracteres, y 28
descripciones, la peor de 229) y **se reescribieron todas**, así que el check **no lleva lista de
excepciones**: aplica a toda página indexable y no hay deuda que arrastrar. Al escribir un título,
cuenta los caracteres (`node -e "console.log('…'.length)"`) y recorta el adorno antes que el término
por el que la página posiciona. Las imágenes de PRODUCTO llevan `alt` descriptivo; `alt=""` se queda
solo en lo decorativo, donde el texto de al lado ya nombra la imagen.
