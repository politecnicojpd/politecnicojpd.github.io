-- Avisos del Registro Digital: errores y pendientes detectados al leer los Excel. Se borran solos al corregirse.
create table if not exists public.avisos_registro (
  id bigint generated always as identity primary key,
  clave text not null unique check (length(clave) <= 400),
  seccion text not null,
  asignatura text not null default '',
  nivel text not null check (nivel in ('error','revisar','pendiente')),
  tipo text not null,
  detalle text not null check (length(detalle) <= 1000),
  detectado_en timestamptz not null default now(),
  visto_en timestamptz not null default now(),
  descartado_por text,
  descartado_en timestamptz
);
create index if not exists avisos_registro_seccion on public.avisos_registro (seccion);
alter table public.avisos_registro enable row level security;
revoke all on public.avisos_registro from anon;
grant select, insert, update, delete on public.avisos_registro to authenticated;
drop policy if exists av_admin on public.avisos_registro;
create policy av_admin on public.avisos_registro for all to authenticated using (es_admin()) with check (es_admin());
drop policy if exists av_ver on public.avisos_registro;
create policy av_ver on public.avisos_registro for select to authenticated using (
  ve_todo() or (mi_rol() = 'docente' and exists (select 1 from public.secciones_docente s where s.correo = mi_correo() and s.seccion = avisos_registro.seccion)));
