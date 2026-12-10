-- comparalo.mx · Alertas de precio por correo (fase 1)
-- =====================================================================
-- Se corre UNA vez en el SQL Editor del proyecto de Supabase.
-- Es idempotente: se puede volver a correr sin romper nada.
--
-- Por qué dos tablas y no una: una persona sigue VARIOS productos y da de baja
-- uno sin darse de baja de todo ("ya lo compré" es exactamente eso). Con una
-- sola tabla, cada baja de un producto obligaría a reescribir su fila entera.
--
-- NADIE entra aquí con la llave pública del sitio: RLS queda encendido y SIN
-- políticas, así que la clave `publishable` del navegador no puede leer ni
-- escribir una sola fila. Todo pasa por la Edge Function `alertas`, que usa la
-- service_role desde el servidor. Una lista de correos es justo lo que no puede
-- quedar a tiro de quien abra el inspector.

create extension if not exists "pgcrypto";
create extension if not exists "citext";

-- ── Quién recibe ────────────────────────────────────────────────────────────
create table if not exists public.alertas_suscriptores (
  id            uuid primary key default gen_random_uuid(),
  email         citext not null unique,
  -- 'pendiente' = se dio de alta pero NO ha confirmado: no se le manda nada
  -- más que el correo de confirmación. 'activo' = confirmó. 'baja' = se fue.
  estado        text not null default 'pendiente'
                check (estado in ('pendiente', 'activo', 'baja')),
  -- El token viaja en los enlaces de confirmar / baja / ya lo compré. Es la
  -- única credencial: por eso es un uuid v4 y no el id ni el correo.
  token         uuid not null unique default gen_random_uuid(),
  -- 'bajada' = solo cuando algo baja de precio (lo normal).
  -- 'semanal' = además, un resumen los lunes.
  frecuencia    text not null default 'bajada'
                check (frecuencia in ('bajada', 'semanal')),
  origen        text,                        -- de qué página se dio de alta
  creado        timestamptz not null default now(),
  confirmado    timestamptz,
  ultimo_envio  timestamptz,                 -- tope de frecuencia (48 h)
  envios        integer not null default 0,
  baja_motivo   text,                        -- 'usuario' | 'rebote' | 'queja'
  baja_fecha    timestamptz
);

-- ── Qué sigue cada quien ────────────────────────────────────────────────────
create table if not exists public.alertas_productos (
  id            uuid primary key default gen_random_uuid(),
  suscriptor_id uuid not null references public.alertas_suscriptores(id) on delete cascade,
  categoria     text not null,               -- clave de scripts/categorias.js
  producto_id   text not null,               -- id dentro de esa categoría
  -- Copia de lo que la persona vio al suscribirse. Se guarda a propósito: el
  -- correo dice "lo seguiste cuando costaba $X" y eso no se puede reconstruir
  -- después si el producto se borra de la base.
  nombre        text,
  url           text,
  precio_alta   numeric,
  estado        text not null default 'activo'
                check (estado in ('activo', 'comprado', 'baja')),
  creado        timestamptz not null default now(),
  cerrado       timestamptz,                 -- cuándo dijo "ya lo compré"
  -- Para no repetir el mismo aviso: el último precio por el que SE AVISÓ.
  ultimo_aviso_precio numeric,
  ultimo_aviso        timestamptz,
  unique (suscriptor_id, categoria, producto_id)
);

create index if not exists alertas_prod_cat on public.alertas_productos (categoria, producto_id)
  where estado = 'activo';
create index if not exists alertas_sus_activos on public.alertas_suscriptores (estado)
  where estado = 'activo';

-- ── Acuse de cada correo enviado ────────────────────────────────────────────
-- Sin esto no hay forma de contestar "¿por qué me llegó este correo?" ni de
-- saber si la corrida de ayer mandó 3 o 300.
create table if not exists public.alertas_envios (
  id            uuid primary key default gen_random_uuid(),
  suscriptor_id uuid references public.alertas_suscriptores(id) on delete set null,
  tipo          text not null,               -- 'confirmacion' | 'bajada' | 'semanal' | 'prueba'
  asunto        text,
  productos     integer,
  proveedor_id  text,                        -- id que devuelve Resend
  error         text,
  creado        timestamptz not null default now()
);

create index if not exists alertas_envios_fecha on public.alertas_envios (creado desc);

-- ── Nadie desde el navegador ────────────────────────────────────────────────
alter table public.alertas_suscriptores enable row level security;
alter table public.alertas_productos    enable row level security;
alter table public.alertas_envios       enable row level security;
-- (sin políticas a propósito: service_role las salta, anon no pasa)
