---
name: comparalo-precios-temu
description: Actualiza cada día los precios de los productos de Temu de comparalo.mx. Abre el panel de afiliado de Temu en el navegador de la app (con la sesión de Alan), lee precio, calificación, reseñas y ventas de todos los productos, escribe el histórico de precios, quita lo que Temu ya no reconoce y publica. Úsala cuando Alan diga "actualiza Temu", "precios de Temu", "corre lo de Temu del día", "/comparalo-precios-temu" o "revisa los precios de Temu".
---

# Precios diarios de Temu

Temu no tiene API y su panel de afiliado firma cada petición con un token antibots, así que esto
**no puede correr en GitHub Actions**: se hace aquí, en el navegador de la app, con la sesión de
Alan. Unos 20 minutos para ~235 productos, casi todos de espera.

El `CLAUDE.md` ya viene cargado, no lo vuelvas a leer: sus reglas de git (nada de `git stash`, archivos por nombre,
`check-site.js` antes de push) son obligatorias aquí. Responde a Alan siempre en español.

## Reglas de Temu que no se rompen

- **Nunca abrir un `temu.to` ni una ficha de producto de Temu** (`goods.html`, `/mx/…-g-….html`)
  en el navegador ni con `curl`. Es tráfico inválido para su política y dispara su captcha. Todo
  pasa por el **panel** (`afc_share_goods.html`): «Generar enlace» de un producto devuelve su
  precio de hoy y el MISMO `temu.to` que ya tenemos.
- Espaciado: 2 s entre productos (lo hace `__leerPrecios`). No bajar ese tiempo.
- No escribir la contraseña de Alan ni completar captchas. Si el panel pide iniciar sesión, se lo
  pides a él y esperas a que diga que ya entró.
- Sin Temu en correos: este histórico no alimenta las alertas de precio, y así se queda.

## Pasos

Son seis llamadas (31-dic-2026). **Los precios, los IDs y los ayudantes no pasan por el chat**: el
panel los recuerda y solo entrega lo que cambió. No leas `panel-helpers.js`, las capturas ni los
reportes, ni sondees la lectura a cada rato: es lo que gastaba tokens. Ideal en una sesión nueva.

1. **Preparar** (en segundo plano; la red puede tardar):
   `node scripts/temu/corrida.mjs preparar --dir=<scratchpad>`
   Trabaja en una copia aparte, así que no importa qué haya en la carpeta principal. Si dice «HOY
   YA SE CORRIÓ», díselo a Alan y pregunta antes de repetir. Termina con una línea para el panel.
   Lo ideal es correrlo después de la corrida de precios de Mercado Libre del día.

2. **Abrir el panel**: `preview_start` con `https://www.temu.com/afc_share_goods.html` y espera unos
   20 s a que cargue. Si pide iniciar sesión, se lo pides a Alan y esperas.

3. **Lanzar la lectura**: pega en `javascript_tool` la línea del paso 1. Debe responder «N productos
   en cola». Avisa a Alan que tarda ~18 min y que no cierre ni recargue esa pestaña. Luego
   `sleep 1140` en segundo plano y termina el turno: nada de sondear.
   · «sin instalar» o «BASE DISTINTA» (otra computadora, datos del navegador borrados): pega
     `panel-helpers.js` cambiando su última línea `})();` por `})(); await __temuInstalar(<contenido de
     scripts/temu/_lectura.json>)` y repite la línea. Es la única vez que se pega entero. Lo mismo
     si cambias `panel-helpers.js`: `window.__panelTemu=false`, pegarlo y `await __temuInstalar()`.

4. **Recoger**: `await __temuDif()` da `{dif, hash, enlaces}`, unos 700 caracteres.
   Si dice «aún no», espera otra vez. **Los lunes**, además, `__temuResenas()` a un archivo: la
   calificación, las reseñas y las ventas se actualizan una vez por semana porque pesan 10 veces más.

5. **Publicar** (en segundo plano), desde la copia:
   `node <scratchpad>/temu-wt/scripts/temu/corrida.mjs publicar "<dif>" <hash> --enlaces=<enlaces>`
   (y `--resenas=<archivo>` los lunes). Comprueba el hash, aplica, publica el histórico, valida, hace
   commit, sube, espera el despliegue, borra la copia y escribe un resumen de ~15 líneas. Si algo no
   cuadra se detiene sin subir nada y dice por qué. No hace falta abrir el sitio cada día: hazlo si
   cambió el código de las tarjetas.
   · `--ocultar=id,id` y `--forzar=id,id` (saltos de más del 50 %) solo con el sí de Alan.
   · Si avisa que Temu cambió un enlace, pide `__temuEnlaces()` y actualiza `linkTemu` de ese producto.

6. **Contarle a Alan**, corto y con el resumen del paso 5: bajan, suben, igual; las ofertas que son «su
   mínimo» (las demás no valen la pena); saltos por aprobar; y lo que lleve días «sin leer»: al tercer
   día propón ocultarlo. Nada más.

Qué decide solo el script: precio nuevo con fecha de hoy; un producto que Temu da por «no elegible»
(`!n`) dos lecturas seguidas sale de su página; el error del sistema de Temu (`!e`) no toca el
producto; lo que vuelve a responder entra solo.

La página del panel no puede hablar con un programa de la computadora: su política de seguridad (CSP)
lo bloquea y no se le da la vuelta. Por eso el resultado sale por el chat, pero solo la diferencia.

## Dónde vive cada cosa

| Qué | Dónde |
|---|---|
| Productos de Temu por categoría (captura) | `scripts/temu/<categoria>.json` |
| Ayudantes del panel (se pegan en el navegador) | `scripts/temu/panel-helpers.js` |
| La corrida entera (preparar y publicar) | `scripts/temu/corrida.mjs` |
| Último precio LEÍDO de cada producto, base de la diferencia | `scripts/temu/_lectura.json` |
| Lectura diaria → capturas + histórico | `scripts/precios-temu.mjs` |
| Capturas → tarjetas en la página | `scripts/sync-temu.mjs` (bloque `/*TEMU:start…*/`) |
| Histórico de Temu (formato de `historico-precios.json`) | `scripts/temu/historico.json` |
| Histórico publicado (ML + Temu) | `assets/data/historico/<cat>.json`, lo escribe `generar-historico.js` |
| Ventana del histórico (botón Temu, texto) | `assets/js/cmx-historico.js` (`botonTienda`, `pieDatos`) |

Para **agregar productos nuevos** de Temu a una categoría no es esta skill: se buscan en el panel
con `__recoger(cat, [términos])`, se eligen (calificación ≥4.3–4.4 y reseñas suficientes, que de
verdad sean de la categoría), se convierten con `__conv(url)`, se escriben en
`scripts/temu/<cat>.json` y se aplica `sync-temu.mjs --categoria=<cat> --aplicar` (la categoría
necesita su entrada en `CATS` de `sync-temu.mjs`).
