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

**No hay que tocar ni un solo MX.** Resend verifica el dominio con un TXT de DKIM y
delega el SPF con dos CNAME (`rsend` y `send`, que apuntan a su infraestructura de
envío). Eso significa que el **reenvío de correo de Namecheap** —los cinco registros
`eforward1…5` que hacen que funcione `contacto@comparalo.mx`— y el **SPF de la raíz**
(`v=spf1 include:spf.efwd.registrar-servers.com ~all`) se quedan exactamente como
están. Solo se AGREGAN registros nuevos; no se borra ni se cambia ninguno.

> Ojo si lees guías viejas (o la documentación de Resend para otros proveedores):
> hablan de un `MX` en el host `send` y de un `TXT` de SPF con
> `include:amazonses.com`. **Ese ya no es el alta de hoy** (comprobado en el panel el
> 3-dic-2026). Si alguna vez el panel vuelve a pedir un MX, entonces sí habría que
> pasar Mail Settings a *Custom MX* y volver a capturar a mano los cinco `eforward`
> con sus prioridades (10, 10, 10, 15, 20), porque ese cambio los borra.

### 1.1 Crear la cuenta y el dominio en Resend

1. Cuenta en <https://resend.com> (gratis: 3,000 correos al mes, 100 al día, 3 dominios).
2. **Domains → Add Domain → `comparalo.mx`**.
3. Deja **"Enable receiving" APAGADO**. Encenderlo mandaría a Resend el correo
   entrante de ese host, que es justo lo que no queremos: ahí vive el reenvío.
4. Resend muestra cuatro registros. **Copia cada valor con su botón de copiar**: el
   panel los enseña recortados (`p=MIGfMA[…]wIDAQAB`) y transcribirlos a mano es la
   forma más rápida de que la verificación falle sin saber por qué.

### 1.2 Agregarlos en Namecheap

**Domain List → Manage → Advanced DNS → HOST RECORDS → ADD NEW RECORD**, cuatro veces.
El host va **sin el dominio** (`send`, no `send.comparalo.mx`) y el TTL en `Automatic`:

| Tipo | Host | Valor |
|---|---|---|
| `TXT Record` | `resend._domainkey` | la llave larga que empieza con `p=` (DKIM) |
| `CNAME Record` | `rsend` | el `rsend.…mta.net` que da Resend |
| `CNAME Record` | `send` | el `send.…mta.net` que da Resend |
| `TXT Record` | `_dmarc` | `v=DMARC1; p=none; rua=mailto:contacto@comparalo.mx;` |

Al terminar, **Save all changes** (el botón verde; Namecheap no guarda solo).

Qué NO hacer:

- **No tocar MAIL SETTINGS.** Nada de esto es correo entrante.
- **No borrar los TXT que ya están en `@`**: el SPF del reenvío y el
  `google-site-verification` (ese sostiene Search Console). Dale a **SHOW MORE** para
  verlos; la lista sale recortada.
- **No juntar el SPF de Resend con el de la raíz.** No hace falta: aquí el SPF viaja
  por los CNAME. Un dominio no puede tener dos registros SPF, y mezclarlos rompería
  el correo que ya funciona.

El DMARC lo marca Resend como recomendado, no obligatorio. Vale la pena: hoy no
tienes ninguno y Gmail lo nota. `p=none` solo observa y reporta, no bloquea nada; el
`rua=` es para que los reportes lleguen a algún lado (sin él no te enteras de nada).
Cuando lleven unas semanas llegando bien, se sube a `p=quarantine`.

### 1.3 Verificar

En Resend, **"I've already added the records"** → **Verify DNS Records**. Suele tardar
minutos; Resend se da hasta 72 horas. Mientras no diga **Verified**, no sirve de nada
seguir con el paso 2.

Para comprobarlo desde la máquina:

```
nslookup -type=TXT resend._domainkey.comparalo.mx
nslookup -type=CNAME send.comparalo.mx
```

Ya verificado, el remitente queda como `comparalo.mx <alertas@comparalo.mx>`. No hace
falta crear ese buzón: es una dirección de salida. Si alguien responde, cae en el
reenvío de Namecheap, que sigue intacto.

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
   npx supabase functions deploy alertas --project-ref rrmojaeophhprkhrgevl --no-verify-jwt
   ```

   **`--no-verify-jwt` no es un descuido.** Por defecto Supabase exige un JWT de
   sesión en cada llamada, y aquí quien llama es un visitante anónimo que todavía no
   tiene cuenta de nada: con la verificación puesta, el formulario respondería 401
   siempre. La función no queda abierta de par en par por eso: valida el correo, topa
   los productos, trae trampa para robots, frena el reenvío de confirmaciones y toda
   acción sobre una suscripción exige el token uuid que solo viaja en el correo. La
   `service_role` sigue dentro de la función y las tablas siguen con RLS sin
   políticas, así que la llave pública del sitio no lee ni escribe una fila.

   También se puede pegar el archivo en **Edge Functions → New function** del panel
   de Supabase; ahí la opción equivalente es desmarcar **"Verify JWT with legacy
   secret"** al crearla.

## 3. Probar antes de que lo vea nadie

1. Abrir `https://comparalo.mx/laptops/`, guardar un producto con el corazón y
   abrir **Mis guardados**: abajo sale "Avísame si bajan de precio".
2. Poner tu propio correo → debe llegar el de confirmación.
3. Dar clic al botón: `/alertas/confirmar/` tiene que decir "Listo, quedas avisado".
4. En Supabase, `alertas_suscriptores` debe tener la fila con `estado = 'activo'`.
5. Abrir `https://comparalo.mx/alertas/baja/?t=<el token de esa fila>`: debe
   listar el producto, con "Ya lo compré" y "Quitar".

Si algo falla, la consola del navegador y **Edge Functions → Logs** dicen qué.

### Ver el correo de bajada sin esperar a la corrida de las 6:00

```
$env:ALERTAS_CRON_SECRET="<la clave>"
node scripts/alertas-enviar.mjs --prueba=tu@correo.com
```

Manda **un** correo a esa dirección y a ninguna otra, con la misma plantilla y
las mismas fichas que el envío de verdad —si fuera una maqueta aparte, lo que
revisas no sería lo que luego llega—. El asunto va con `[prueba]` delante.

No gasta el aviso de nadie: la acción `prueba` de la función no escribe
`ultimo_aviso_precio` ni `ultimo_envio`, así que el correo real de ese producto
sigue pendiente y el tope de 48 h no se mueve. Sí queda la fila en
`alertas_envios` con `tipo = 'prueba'`, porque un correo que salió y no aparece
en ninguna parte es el que luego nadie sabe explicar.

Se arma con lo que de verdad sigue la gente; solo si hoy nadie tiene una bajada
se cae a las mejores del sitio, para que la prueba no llegue vacía. Si esa
dirección no está suscrita, los dos enlaces del pie dirán que el token no
existe: es lo correcto, el token solo vive dentro de un correo real.

Sin `--prueba` y sin `--aplicar` el script sigue siendo el ensayo en seco de
siempre: dice a cuántas personas escribiría y no manda nada.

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

## 5. Notificaciones al celular

1. SQL Editor → New query → pegar `supabase/alertas-push.sql` → Run.
2. Desplegar la función otra vez. Ahora son **dos** archivos (`index.ts` y `push.ts`):
   `npx supabase functions deploy alertas --project-ref rrmojaeophhprkhrgevl --no-verify-jwt`
3. Pedirle la llave pública (acción `push_clave`) y ponerla en `PUSH_KEY` de
   `assets/js/cmx-alertas.js`. Es pública: puede ir en el repo. La privada nunca sale de la base.

Hasta el paso 3 el sitio solo ofrece el correo.
