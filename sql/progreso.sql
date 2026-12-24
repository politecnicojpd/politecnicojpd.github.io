-- Progreso de calificaciones: solo conteos, sin nombres ni notas de estudiantes. periodo 0 = avance de un módulo técnico (%).
create table if not exists public.progreso_registro (
  seccion text not null, asignatura text not null, periodo smallint not null check (periodo between 0 and 4),
  con int not null check (con >= 0), total int not null check (total >= 0), actualizado_en timestamptz not null default now(),
  primary key (seccion, asignatura, periodo)
);
create table if not exists public.docente_asignaturas (
  seccion text not null, asignatura text not null,
  correo text not null references public.perfiles (correo) on delete cascade on update cascade,
  primary key (seccion, asignatura)
);
create index if not exists docente_asignaturas_correo on public.docente_asignaturas (correo);
alter table public.progreso_registro enable row level security;
alter table public.docente_asignaturas enable row level security;
revoke all on public.progreso_registro, public.docente_asignaturas from anon;
grant select, insert, update, delete on public.progreso_registro, public.docente_asignaturas to authenticated;
create policy pr_admin on public.progreso_registro for all to authenticated using (es_admin()) with check (es_admin());
create policy pr_ver on public.progreso_registro for select to authenticated using (
  ve_todo() or (mi_rol() = 'docente' and (exists (select 1 from public.secciones_docente s where s.correo = mi_correo() and s.seccion = progreso_registro.seccion)
    or exists (select 1 from public.docente_asignaturas d where d.correo = mi_correo() and d.seccion = progreso_registro.seccion and d.asignatura = progreso_registro.asignatura))));
create policy da_admin on public.docente_asignaturas for all to authenticated using (es_admin()) with check (es_admin());
create policy da_ver on public.docente_asignaturas for select to authenticated using (ve_todo() or (mi_rol() = 'docente' and correo = mi_correo()));
-- Promedio del centro, para que el docente se compare con el conjunto y no con un compañero
create or replace function public.progreso_centro() returns table (periodo smallint, con bigint, total bigint, hojas bigint, iniciadas bigint)
language sql stable security definer set search_path = public as $$
  select p.periodo, sum(p.con), sum(p.total), count(*), count(*) filter (where p.con > 0) from progreso_registro p
  where p.periodo > 0 and mi_rol() in ('admin','directivo','administrativo','docente') group by p.periodo $$;
revoke all on function public.progreso_centro() from public, anon;
grant execute on function public.progreso_centro() to authenticated;
