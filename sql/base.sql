-- Tablas y funciones originales de la Plataforma JPD Digital. Solo hace falta para reconstruir la base en un proyecto de Supabase NUEVO y vacío.
-- Orden: base, comunicacion, perfiles, avisos, progreso, retiros, cumpleanos; crear el primer administrador (abajo); seguridad, validacion, copias.
-- Después: entrar al portal y usar Configuración > Copia de seguridad > «Comprobar o recuperar».
begin;
create table public.perfiles (
  correo text primary key check (correo = lower(correo)), nombre text not null default '',
  rol text not null default 'docente' check (rol in ('admin','directivo','docente','administrativo','estudiante','tutor')),
  area text, seccion text, habilitado boolean not null default false, invitado_en timestamptz, ultimo_acceso timestamptz, creado_en timestamptz not null default now());
create table public.estudiantes (
  id uuid primary key default gen_random_uuid(), seccion text not null, numero integer, nombre text not null,
  correo text unique check (correo is null or correo = lower(correo)), activo boolean not null default true, actualizado_en timestamptz not null default now(), unique (seccion, nombre));
create table public.calificaciones (
  estudiante_id uuid not null references public.estudiantes (id) on delete cascade, asignatura text not null, tipo text not null default 'academica',
  p1 numeric, p2 numeric, p3 numeric, p4 numeric, final numeric, avance numeric, actualizado_en timestamptz not null default now(), primary key (estudiante_id, asignatura));
create table public.config (clave text primary key, valor jsonb);
create table public.secciones_docente (correo text not null references public.perfiles (correo) on update cascade on delete cascade, seccion text not null, primary key (correo, seccion));
create table public.tutores (
  correo text not null references public.perfiles (correo) on update cascade on delete cascade,
  estudiante_id uuid not null references public.estudiantes (id) on delete cascade, parentesco text, primary key (correo, estudiante_id));
create table public.bitacora (id bigint generated always as identity primary key, cuando timestamptz not null default now(), quien text, accion text not null, detalle text);

create function public.mi_correo() returns text language sql stable set search_path = '' as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;
create function public.mi_rol() returns text language sql stable security definer set search_path = public as $$ select rol from perfiles where correo = mi_correo() and habilitado $$;
create function public.es_admin() returns boolean language sql stable set search_path = public as $$ select coalesce(mi_rol() = 'admin', false) $$;
create function public.ve_todo() returns boolean language sql stable set search_path = public as $$ select coalesce(mi_rol() in ('admin','directivo','administrativo'), false) $$;
create function public.puede_solicitar(p_correo text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where correo = lower(trim(p_correo)) and habilitado
    and (rol = 'admin' or coalesce((select valor = 'true'::jsonb from config where clave = 'solicitud_publica'), false))) $$;
create function public.puede_ver_estudiante(e public.estudiantes) returns boolean language sql stable security definer set search_path = public as $$
  select ve_todo() or (mi_rol() = 'estudiante' and e.correo = mi_correo())
    or (mi_rol() = 'docente' and exists (select 1 from secciones_docente s where s.correo = mi_correo() and s.seccion = e.seccion))
    or (mi_rol() = 'tutor' and exists (select 1 from tutores t where t.correo = mi_correo() and t.estudiante_id = e.id)) $$;
create function public.registrar(p_accion text, p_detalle text default null) returns void language sql security definer set search_path = public as $$
  insert into bitacora (quien, accion, detalle) select mi_correo(), p_accion, p_detalle where mi_rol() is not null $$;

alter table public.perfiles enable row level security;
alter table public.estudiantes enable row level security;
alter table public.calificaciones enable row level security;
alter table public.config enable row level security;
alter table public.secciones_docente enable row level security;
alter table public.tutores enable row level security;
alter table public.bitacora enable row level security;
revoke all on public.perfiles, public.estudiantes, public.calificaciones, public.config, public.secciones_docente, public.tutores, public.bitacora from anon, authenticated;
grant select, insert, update, delete on public.perfiles, public.estudiantes, public.calificaciones, public.config, public.secciones_docente, public.tutores to authenticated;
grant select on public.bitacora to authenticated;
create policy perfiles_admin on public.perfiles for all to authenticated using (es_admin()) with check (es_admin());
create policy perfiles_ver on public.perfiles for select to authenticated using (correo = mi_correo() or ve_todo());
create policy est_admin on public.estudiantes for all to authenticated using (es_admin()) with check (es_admin());
create policy est_ver on public.estudiantes for select to authenticated using (puede_ver_estudiante(estudiantes.*));
create policy cal_admin on public.calificaciones for all to authenticated using (es_admin()) with check (es_admin());
create policy cal_ver on public.calificaciones for select to authenticated using (exists (select 1 from public.estudiantes e where e.id = calificaciones.estudiante_id and puede_ver_estudiante(e.*)));
create policy cfg_admin on public.config for all to authenticated using (es_admin()) with check (es_admin());
create policy cfg_ver on public.config for select to authenticated using (clave not like 'registros%' or coalesce(mi_rol() in ('admin','directivo','administrativo','docente'), false));
create policy sec_admin on public.secciones_docente for all to authenticated using (es_admin()) with check (es_admin());
create policy sec_ver on public.secciones_docente for select to authenticated using (correo = mi_correo() or ve_todo());
create policy tut_admin on public.tutores for all to authenticated using (es_admin()) with check (es_admin());
create policy tut_ver on public.tutores for select to authenticated using (correo = mi_correo() or ve_todo());
create policy bit_ver on public.bitacora for select to authenticated using (es_admin());
commit;
-- Primer administrador, antes de seguridad.sql (cambia el correo):
-- insert into public.perfiles (correo, nombre, rol, habilitado) values ('correo@ejemplo.com', 'Nombre', 'admin', true);
