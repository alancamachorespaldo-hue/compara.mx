# La app instalable

> **Léelo cuando** vas a tocar el manifest, `/sw.js`, `/app/` o `cmx-app.js`.

El sitio se puede instalar como app (PWA) sin pasar por ninguna tienda: es la misma web a pantalla completa.
**Se actualiza sola porque `/sw.js` no guarda nada en caché**: no ponerle caché ni `fetch`, o la app enseñaría
precios viejos. Piezas: `manifest.webmanifest`, los iconos de `assets/img/app/`, `assets/js/cmx-app.js` y `/app/`.

- **Todo control con `data-cmx-app-install="<origen>"` instala de un toque** donde el navegador da el aviso
  (Chrome y Edge); donde no (iPhone, Firefox, el navegador de Facebook o Instagram) lleva a `/app/`, que explica
  los pasos. Hoy: el pie («Recursos»), la fila del menú de `site-nav.js` y el botón de `/app/`. Dentro de la app
  instalada se esconden solos.
- **Las líneas de cada página las pone `sync-site.js`** (manifest, icono de iPhone, `theme-color`, `cmx-app.js`),
  y también las llevan las plantillas de los generadores que reescriben páginas enteras (tops, tiendas, páginas
  de precio, eSIM). `check-site.js` revisa el manifest y sus iconos, no cada página.
- **`data-app` en el manifest no es adorno.** `cmx-alertas.js` usa «la página enlaza el manifest» como marca de
  que ahí se ofrecen las notificaciones al celular. El manifest que agrega `sync-site.js` lleva `data-app` y no
  cuenta: así guías y `/ofertas/` se instalan sin ofrecer notificaciones. Para activarlas en una página, su
  manifest va **sin** `data-app`.
- **No se llama «app de la tienda» ni se anuncia como de App Store o Google Play.** Los enlaces de afiliado se
  abren fuera de la app; falta probarlo en un celular real con cada tienda.
- Eventos: `app_instalar` (`origen`, `resultado`: aceptada | rechazada | sin_aviso, `plataforma`),
  `app_instalada` y `app_abrir` (una vez por sesión, abierta desde el icono). Las visitas desde el icono llegan
  con `utm_source=pantalla_inicio`. Ninguno es un clic a tienda.
