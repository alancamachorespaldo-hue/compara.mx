# Alertas de precio por correo — puesta en marcha (fase 1)

Lo que ya está en el repo y funcionando:

| Pieza | Archivo |
|---|---|
| Esquema de la base | `supabase/alertas.sql` |
| Función que atiende al sitio | `supabase/functions/alertas/index.ts` |
| Captura en el sitio | `assets/js/cmx-alertas.js` + estilos en `assets/css/cmx-site.css` |
| Página de confirmación | `alertas/confirmar/index.html` |
| Administrar / darse de baja | `alertas/baja/index.html` |
| Aviso de privacidad | `privacidad/index.html`, punto 2 |

Falta lo que **solo tú puedes hacer**, porque son cuentas y DNS. Son cuatro pasos
y ninguno toca el código.

---

## 1. Resend: la cuenta que manda los correos

1. Crear cuenta en <https://resend.com> (gratis: 3,000 correos al mes, 100 al día).
2. **Domains → Add Domain → `comparalo.mx`**.
3. Resend da tres registros DNS. Hay que ponerlos donde esté el DNS de
   comparalo.mx (el dominio apunta a GitHub Pages, pero el DNS lo lleva tu
   registrador):
   - un **TXT** de verificación,
   - un **TXT** de **DKIM** (`resend._domainkey`),
   - un **MX** para rebotes (`send.comparalo.mx`).
4. Agregar a mano, si no está, el **SPF** y un **DMARC** suave:

   ```
   TXT  @         v=spf1 include:amazonses.com ~all
   TXT  _dmarc    v=DMARC1; p=none; rua=mailto:contacto@comparalo.mx
   ```

   > Sin DKIM ni SPF, Gmail manda el correo a spam o lo rechaza. No es opcional.
   > `p=none` es a propósito al empezar: avisa pero no bloquea. Cuando lleven
   > unas semanas llegando bien, se sube a `p=quarantine`.
5. Esperar a que Resend marque el dominio como **Verified** (de minutos a unas horas).
6. **API Keys → Create** con permiso de solo enviar. Guardar la llave: se ve una vez.

Remitente recomendado: `comparalo.mx <alertas@comparalo.mx>`.

## 2. Supabase: tablas y función

Se usa el mismo proyecto que ya ocupa el admin de Amazon
(`rrmojaeophhprkhrgevl`). Si prefieres uno aparte, hay que cambiar `SB` y `KEY`
arriba de `assets/js/cmx-alertas.js`.

1. **SQL Editor** → pegar `supabase/alertas.sql` → Run.
2. **Edge Functions → Secrets**, agregar:

   | Secret | Valor |
   |---|---|
   | `RESEND_API_KEY` | la llave del paso 1 |
   | `ALERTAS_REMITENTE` | `comparalo.mx <alertas@comparalo.mx>` |

   (`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase solo.)
3. Desplegar la función, desde la carpeta del repo:

   ```
   npx supabase login
   npx supabase functions deploy alertas --project-ref rrmojaeophhprkhrgevl
   ```

   También se puede pegar el archivo en **Edge Functions → New function** del
   panel de Supabase, si prefieres no instalar nada.

## 3. Probar antes de que lo vea nadie

1. Abrir `https://comparalo.mx/laptops/`, guardar un producto con el corazón y
   abrir **Mis guardados**: abajo sale "Avísame si bajan de precio".
2. Poner tu propio correo → debe llegar el de confirmación.
3. Dar clic al botón: `/alertas/confirmar/` tiene que decir "Listo, quedas avisado".
4. En Supabase, `alertas_suscriptores` debe tener la fila con `estado = 'activo'`.
5. Abrir `https://comparalo.mx/alertas/baja/?t=<el token de esa fila>`: debe
   listar el producto, con "Ya lo compré" y "Quitar".

Si algo falla, la consola del navegador y **Edge Functions → Logs** dicen qué.

## 4. Lo que queda para la fase 2

- El envío diario: un paso al final de `precios-por-link.yml` que cruce
  `assets/data/bajadas.json` con los suscriptores y mande el correo.
- La plantilla del aviso de bajada, con la gráfica de 30 días **en barras HTML**
  (Gmail borra el SVG en línea) y los botones "Ya lo compré" y "Darme de baja".
- Una sección en el Centro de Control: suscriptores, enviados, bajas y compras
  declaradas.

### Dos cosas a tener presentes para esa fase

- **En el correo no va ni un enlace de afiliado.** Amazon Associates lo prohíbe
  expresamente y ML lo restringe. El correo enlaza a la página del producto en
  comparalo.mx (con UTM) y de ahí la persona sale con nuestro enlace. Es la
  misma regla que ya rige en redes.
- **La categoría que guarda el alta es la `favKey` de la página**, que casi
  siempre coincide con la clave de `scripts/categorias.js` (laptops, freidoras,
  proteina…) pero no está garantizado en las 32. El script de envío tiene que
  validar cada clave contra el registro y reportar las que no casen, en vez de
  callarse y no avisarle a nadie.
