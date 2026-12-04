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

## 1. Resend + el DNS en Namecheap

El DNS de comparalo.mx lo lleva **Namecheap** (`dns1/dns2.registrar-servers.com`).
Ahí hay que poner tres registros que te dará Resend.

### 1.1 Crear la cuenta y el dominio en Resend

1. Cuenta en <https://resend.com> (gratis: 3,000 correos al mes, 100 al día, 3 dominios).
2. **Domains → Add Domain → `comparalo.mx`**, región **North Virginia (us-east-1)**.
3. Resend enseña una tabla con tres registros. **Déjala abierta**: los valores son
   tuyos y cambian de cuenta a cuenta, así que hay que copiarlos de ahí.

Los tres son, con los nombres tal como los pide Namecheap (**sin el dominio**):

| Tipo | Host | Valor | Prioridad |
|---|---|---|---|
| `MX Record` | `send` | el que enseñe Resend (algo como `feedback-smtp.us-east-1.amazonses.com`) | `10` |
| `TXT Record` | `send` | `v=spf1 include:amazonses.com ~all` | — |
| `TXT Record` | `resend._domainkey` | la llave larga que empieza con `p=` | — |

> **Los tres cuelgan de `send.comparalo.mx`, no del dominio raíz.** Por eso el SPF que
> ya tienes en la raíz (`v=spf1 include:spf.efwd.registrar-servers.com ~all`, el del
> reenvío de correo de Namecheap) **no se toca ni se mezcla**. Nunca juntes los dos
> `include` en un solo registro: un dominio no puede tener dos SPF y romperías el
> correo que ya funciona.

### 1.2 ⚠️ Lo único que puede romper algo: el MX

Hoy `comparalo.mx` usa el **reenvío de correo de Namecheap**, que es lo que hace
que funcione `contacto@comparalo.mx`. En Namecheap, para poder agregar el MX de
Resend hay que cambiar **Mail Settings** de *Email Forwarding* a **Custom MX**, y
ese cambio **borra los MX del reenvío**. Si no los vuelves a poner, dejas de
recibir en `contacto@comparalo.mx`.

Así que, en **Advanced DNS → Mail Settings → Custom MX**, agrega SEIS registros:
los cinco del reenvío (los de hoy, para que nada se caiga) y el de Resend.

| Host | Valor | Prioridad |
|---|---|---|
| `@` | `eforward1.registrar-servers.com` | 10 |
| `@` | `eforward2.registrar-servers.com` | 10 |
| `@` | `eforward3.registrar-servers.com` | 10 |
| `@` | `eforward4.registrar-servers.com` | 15 |
| `@` | `eforward5.registrar-servers.com` | 20 |
| `send` | el MX que dé Resend | 10 |

Antes de guardar, **toma una captura de la pantalla como está hoy**. Si algo sale
mal, volver atrás es volver a poner lo de la foto.

### 1.3 Los dos TXT

En **Advanced DNS → Host Records → Add New Record**:

- `TXT Record` · Host `send` · Value `v=spf1 include:amazonses.com ~all` · TTL Automatic
- `TXT Record` · Host `resend._domainkey` · Value la llave `p=…` de Resend · TTL Automatic

**No borres** los TXT que ya están en `@` (el SPF del reenvío y el
`google-site-verification`): no estorban y uno de ellos sostiene Search Console.

### 1.4 DMARC (recomendado, cinco minutos)

No lo exige Resend, pero sin él Gmail te mira con más desconfianza. Agrega:

- `TXT Record` · Host `_dmarc` · Value `v=DMARC1; p=none; rua=mailto:contacto@comparalo.mx;`

`p=none` solo observa y reporta, no bloquea nada. Cuando lleven unas semanas
llegando bien, se sube a `p=quarantine`.

### 1.5 Verificar

En Resend, **Verify DNS Records**. Suele tardar minutos; Resend se da hasta 72
horas. Mientras no diga **Verified**, no sirve de nada seguir con el paso 2.

Cuando verifique, el remitente queda como `comparalo.mx <alertas@comparalo.mx>`.
No hace falta crear ese buzón: es una dirección de salida. Si alguien contesta,
cae en el reenvío de Namecheap, que es justo por lo que lo cuidamos arriba.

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
