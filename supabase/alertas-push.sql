-- comparalo.mx · Notificaciones al celular (Web Push)
-- =====================================================================
-- Se corre UNA vez en el SQL Editor, después de alertas.sql. Es idempotente.
--
-- No guarda ni un dato personal: un dispositivo es la dirección que da su
-- navegador, sin correo ni nombre. Al quitar el último producto, o cuando el
-- navegador deja de aceptarla, la fila se BORRA.

-- La llave con la que firmamos. La crea la función sola la primera vez que se
-- usa: así nadie tiene que copiar una llave privada a ningún lado.
create table if not exists public.push_llave (
  id       integer primary key default 1 check (id = 1),
  publica  text not null,
  privada  jsonb not null,
  creado   timestamptz not null default now()
);

create table if not exists public.push_dispositivos (
  id            uuid primary key default gen_random_uuid(),
  endpoint      text not null unique,
  p256dh        text not null,
  auth          text not null,
  creado        timestamptz not null default now(),
  ultimo_envio  timestamptz,
  envios        integer not null default 0
);

create table if not exists public.push_productos (
  id             uuid primary key default gen_random_uuid(),
  dispositivo_id uuid not null references public.push_dispositivos(id) on delete cascade,
  categoria      text not null,
  producto_id    text not null,
  nombre         text,
  url            text,
  precio_alta    numeric,
  creado         timestamptz not null default now(),
  ultimo_aviso_precio numeric,
  ultimo_aviso        timestamptz,
  unique (dispositivo_id, categoria, producto_id)
);

create index if not exists push_prod_cat on public.push_productos (categoria, producto_id);

-- Nadie desde el navegador: RLS encendido y sin políticas, como en alertas.sql.
alter table public.push_llave        enable row level security;
alter table public.push_dispositivos enable row level security;
alter table public.push_productos    enable row level security;
