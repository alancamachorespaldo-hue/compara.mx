---
name: comparalo-precios-temu
description: Actualiza cada día los precios de los productos de Temu de comparalo.mx. Abre el panel de afiliado de Temu en el navegador de la app (con la sesión de Alan), lee precio, calificación, reseñas y ventas de todos los productos, escribe el histórico de precios, quita lo que Temu ya no reconoce y publica. Úsala cuando Alan diga "actualiza Temu", "precios de Temu", "corre lo de Temu del día", "/comparalo-precios-temu" o "revisa los precios de Temu".
---

# Precios diarios de Temu

Temu no tiene API y su panel de afiliado firma cada petición con un token antibots, así que esto
**no puede correr en GitHub Actions**: se hace aquí, en el navegador de la app, con la sesión de
Alan. Unos 15 minutos para ~210 productos, casi todos de espera.

Lee el `CLAUDE.md` del repo antes: sus reglas de git (nada de `git stash`, archivos por nombre,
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

1. **Repo al día.** `git status` (si hay cambios que no son tuyos, pregunta) y `git pull --rebase`.
   Lo ideal es correrla **después** de la corrida de precios de Mercado Libre del día: el
   histórico se publica en la ventana de fechas de esa corrida, y si hoy aún no corrió, el punto
   de Temu de hoy no se ve hasta la siguiente.

2. **Abrir el panel.** Con el navegador de la app (`mcp__Claude_Browser__*`; lee antes la skill
   `built-in-browser` si no la has leído en la sesión):
   `preview_start` / `navigate` a `https://www.temu.com/afc_share_goods.html`. Si no está la
   página del panel con su buscador (pide iniciar sesión), dile a Alan que inicie sesión en el
   panel y espera. Si el panel está oculto, muéstralo con `mcp__ccd_view__show_pane` (pane
   "preview") para que Alan vea lo que pasa.

3. **Pegar los ayudantes.** Lee `scripts/temu/panel-helpers.js` y pásalo entero a
   `javascript_tool` en esa pestaña. Debe responder `listos`. Hay que volver a pegarlo si la
   pestaña navega o recarga. Prueba con un producto conocido antes de lanzar todo:
   `await __conv('https://www.temu.com/goods.html?goods_id=<un goodsId>')` debe traer
   `valid:true`, el mismo `gid` y su `temu.to`.

4. **Lanzar la lectura.** `node scripts/precios-temu.mjs --ids` imprime la lista de goodsId
   (todos, incluidos los retirados, para saber si volvieron). Pásala a
   `__leerPrecios([...])` en el panel. Corre en segundo plano en la página: una llamada de
   `javascript_tool` se corta a los 45 s, así que espera con llamadas cortas tipo
   `for(let i=0;i<40&&!__lectFin;i++) await __sl(1000); ({fin:__lectFin, n:__lect.length})`
   y no la relances mientras corre. Avísale a Alan que tarda ~15-20 min. No hace falta tener el
   panel a la vista: las esperas van en un Worker, que el navegador no frena. Lo que falla se
   relee solo hasta dos veces (`__vuelta`). Un `code` 9000103 es error de Temu y no toca el
   producto; 9000104 («no es elegible») cuenta como no reconocido.

5. **Sacar la lectura.** Cuando `__lectFin` sea `true`, saca `__lectCompacta()` (la forma
   compacta, ~25 KB; en dos mitades con `slice` si hiciera falta) y escríbela en un archivo del scratchpad, p. ej.
   `<scratchpad>/temu-lectura.json`. No la pongas dentro del repo.

6. **Simulacro y aplicar.**
   `node scripts/precios-temu.mjs <scratchpad>/temu-lectura.json` (simulacro) y mira el resumen:
   - si salen **muchos «no reconocidos»** de golpe o el freno («Solo N de M lecturas…»), lo más
     probable es que se cerró la sesión del panel: no apliques, vuelve al paso 2;
   - los **saltos** (>50 %) no se escriben: enséñaselos a Alan y solo con su sí repite con
     `--forzar`.
   Luego `node scripts/precios-temu.mjs <lectura> --aplicar`. Escribe las capturas
   `scripts/temu/<cat>.json`, el histórico `scripts/temu/historico.json`, el reporte
   `scripts/temu/precios-report.json` (con `resumen` y `descuentos`), suma la corrida a
   `scripts/reportes/precios-tiendas.json` (el resumen del día junto con HONOR) y corre
   `sync-temu.mjs` en las páginas tocadas.
   Qué decide solo: precio nuevo con `fecha` de hoy (la tarjeta dice «Precio del 26 dic»); un
   producto que Temu no reconoce dos lecturas seguidas queda `retirado` y sale de su página;
   si vuelve, entra solo.

7. **Publicar el histórico y validar.**
   `node scripts/generar-historico.js` (mete las series de Temu en
   `assets/data/historico/<cat>.json` con `tienda:'temu'`), `node scripts/sync-hub-counts.js`,
   `node scripts/check-site.js`.

8. **Revisar en el navegador.** Levanta el sitio (`.claude/launch.json`, http://localhost:8765)
   y abre una categoría con Temu (p. ej. `/tecnologia/bocinas/`): las tarjetas de Temu dicen el
   precio de hoy y su botón «Histórico» abre la ventana con el botón naranja «Ver en Temu». La
   gráfica aparece a partir de 7 días de lecturas; antes dice «empezamos a registrar…».

9. **Commit y push.** `git status` y `git diff --stat`: solo deben aparecer las páginas con
   Temu, `scripts/temu/*.json`, `scripts/reportes/precios-tiendas.json` y
   `assets/data/historico/*.json`. Agrega por nombre, un commit
   `data(temu): precios del <fecha>` con el resumen (cuántos cambiaron, retirados, saltos),
   `git pull --rebase`, `node scripts/check-site.js` y `git push`. Si el push se queda colgado
   pidiendo credenciales, usa
   `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push`.
   Comprueba en `https://comparalo.mx/<categoría>/` (con `curl`, no con el navegador) que el
   precio nuevo ya está, 1-2 min después.

10. **Contarle a Alan**, corto: cuántos productos se leyeron, cuántos bajaron, subieron y
    quedaron igual (el `resumen` del reporte), retirados o que volvieron, saltos pendientes de su
    visto bueno, los `descuentos` que valga la pena promocionar (bajaron 15 % o más y al menos
    40 pesos), y que ya está publicado.

## Dónde vive cada cosa

| Qué | Dónde |
|---|---|
| Productos de Temu por categoría (captura) | `scripts/temu/<categoria>.json` |
| Ayudantes del panel (se pegan en el navegador) | `scripts/temu/panel-helpers.js` |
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
