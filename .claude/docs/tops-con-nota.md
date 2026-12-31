# Los tops con nota: celulares, laptops y smartwatches

> **Léelo cuando** vas a tocar los 50 mejores celulares, las 30 laptops o los smartwatches, o la RAM o cámara de un celular con nota.

- **Los 50 mejores celulares (`/guias/celulares/mejores-celulares-mexico/`, 27-dic-2026).** La página
  entera la escribe `generar-top-celulares.mjs`: no se edita a mano. Nota = 60% características + 40%
  precio de hoy, con las características verificadas en `scripts/notas-celulares.json` (con fuentes) y el
  precio, el enlace y el habitual de 30 días de la base y del listado. Corre en `precios-por-link.yml`,
  `publicar-nuevos.yml` y `aplicar-productos.yml`, después de `sync-min30.mjs`. Para entrar: datos
  completos, nota de 7 o más, a la venta, precio leído hace 7 días o menos, sin un precio en espera en el
  reporte, y una versión por modelo; con menos de 20 falla y no escribe nada. **Si cambias la RAM o la
  cámara de un celular con nota, cámbiala también en `notas-celulares.json`**: la corrida avisa si no
  coinciden. Un celular nuevo no entra solo: hay que investigarlo y agregarlo ahí. El comparador es propio
  (`assets/js/cmx-top.js`) porque mezcla iPhone y Android; se comparte con `#comparar=a,b,c`. El historial
  y los avisos son los del sitio, con la categoría e id de la variante del listado.
  **Varias tiendas y ficha técnica (27-dic-2026).** `tiendasDe()` junta Mercado Libre y la oferta de HONOR
  `disponible`; la nota usa el precio más bajo y salen los dos botones. El historial y los avisos son solo
  de Mercado Libre, así que lo que solo vende HONOR no lleva esos botones. Los de HONOR con nota que no
  entran a los 50 van en su propio bloque. La ficha (`#ficha=<slug>`, eventos `top_ficha` y
  `top_ficha_foto`) usa `_mlFotos`, `_mlAtributos` y `honor-fichas.json`; si las medidas del anuncio no
  corresponden a su pantalla, se descartan medidas, peso y resolución.
  **Filtros (`#tc-fil`, 27-dic-2026).** Columna fija a la izquierda desde 981 px; debajo de eso, panel que
  abre «Filtrar» en la barra pegajosa. Precio y nota se miden en LA MISMA versión que cumple la capacidad:
  las otras capacidades con nota salen como «También en 512 GB» (`otras()`) y la que cumple se resalta. La
  tarjeta se acomoda por el ancho de su lista (`@container lista`), no de la pantalla.
- **Las 30 mejores laptops (`/guias/laptops/mejores-laptops-mexico/`, 28-dic-2026).** Gemela del top de celulares: la escribe
  `generar-top-laptops.mjs` y no se edita a mano. Dos grupos que NO se comparan entre sí, 22 normales y 8
  gamer (`TOPE`), cada uno con sus pesos. Las características, las fuentes, las pruebas de NanoReview y la
  recta del precio esperado viven en `scripts/notas-laptops.json`; una laptop nueva se verifica y se agrega
  ahí. Corre en los mismos tres workflows, con `continue-on-error`. Comparte `cmx-top.js` y `cmx-top.css`:
  lo que cambia de una página a otra va en `#tc-cfg`. HONOR no entra por ahora: sus cinco MagicBook están
  agotadas o sin confirmar, y no llegarían al 7.
- **Los mejores smartwatches (`/guias/tecnologia/mejores-smartwatches-mexico/`, 29-dic-2026).** Tercer top: lo escribe
  `generar-top-smartwatches.mjs`, con las características verificadas en `scripts/notas-smartwatches.json`. Una sola
  lista (nota de 7 o más) y una tabla con los que no llegaron. La batería es la de USO NORMAL; si la marca solo
  publica la de uso ligero (`ligero`), cuenta al 65 %. Lee Mercado Libre y HONOR. Filtros propios: `k` (tu celular)
  y `f` («que tenga», se cumple todo lo marcado). Solo marcas con ficha técnica pública: los relojes genéricos no
  se pueden comprobar.
