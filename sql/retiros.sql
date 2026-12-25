-- Estudiantes retirados: los marca o reactiva el personal que ya puede ver la sección. No borra notas. Lo ve solo el personal.
create table if not exists public.retiros (
  estudiante_id uuid primary key references public.estudiantes (id) on delete cascade,
  retirado boolean not null default true,
  desde date,
  marcado_por text not null,
  marcado_nombre text not null default '',
  marcado_en timestamptz not null default now()
);
alter table public.retiros enable row level security;
revoke all on public.retiros from anon, authenticated;
grant select on public.retiros to authenticated;   -- solo se escribe con estudiante_retiro()
create or replace function public.personal_seccion(p_seccion text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(ve_todo() or (mi_rol() = 'docente' and exists (select 1 from secciones_docente s where s.correo = mi_correo() and s.seccion = p_seccion)), false) $$;
revoke all on function public.personal_seccion(text) from public, anon;
grant execute on function public.personal_seccion(text) to authenticated;
drop policy if exists re_ver on public.retiros;
create policy re_ver on public.retiros for select to authenticated using (
  exists (select 1 from public.estudiantes e where e.id = retiros.estudiante_id and personal_seccion(e.seccion)));

-- Avisos de notas pendientes: a quién le falta, para que el portal descuente a los retirados al instante
alter table public.avisos_registro add column if not exists faltan jsonb;

-- Marca o reactiva y ajusta en el acto el progreso (la siguiente lectura del Excel lo recalcula completo)
create or replace function public.estudiante_retiro(p_id uuid, p_si boolean, p_desde date default null) returns void language plpgsql security definer set search_path = public as $$
declare v_sec text; v_antes boolean; d int;
begin
  select seccion into v_sec from estudiantes where id = p_id for update;
  if v_sec is null or p_si is null or not personal_seccion(v_sec) then raise exception 'No tienes permiso para cambiar el estado de este estudiante'; end if;
  select retirado into v_antes from retiros where estudiante_id = p_id;
  insert into retiros (estudiante_id, retirado, desde, marcado_por, marcado_nombre, marcado_en)
  values (p_id, p_si, case when p_si then least(coalesce(p_desde, (now() at time zone 'America/Santo_Domingo')::date), (now() at time zone 'America/Santo_Domingo')::date) end,
    mi_correo(), coalesce((select nombre from perfiles where correo = mi_correo()), ''), now())
  on conflict (estudiante_id) do update set retirado = excluded.retirado, desde = excluded.desde, marcado_por = excluded.marcado_por, marcado_nombre = excluded.marcado_nombre, marcado_en = excluded.marcado_en;
  if coalesce(v_antes, false) = p_si then return; end if;
  d := case when p_si then -1 else 1 end;
  update progreso_registro r set con = greatest(0, r.con + d * x.tiene), total = greatest(0, r.total + d)
  from (select pr.asignatura, pr.periodo, (case when (case pr.periodo when 1 then c.p1 when 2 then c.p2 when 3 then c.p3 when 4 then c.p4 end) is not null then 1 else 0 end) as tiene
        from progreso_registro pr left join calificaciones c on c.estudiante_id = p_id and c.asignatura = pr.asignatura
        where pr.seccion = v_sec and pr.periodo > 0) x
  where r.seccion = v_sec and r.asignatura = x.asignatura and r.periodo = x.periodo;
end $$;
revoke all on function public.estudiante_retiro(uuid, boolean, date) from public, anon;
grant execute on function public.estudiante_retiro(uuid, boolean, date) to authenticated;

-- Sugerencia, nunca automática: sin ninguna nota cuando más de la mitad de su sección ya tiene
create or replace function public.posibles_retirados() returns setof uuid language sql stable security definer set search_path = public as $$
  with e as (
    select s.id, s.seccion, exists (select 1 from calificaciones c where c.estudiante_id = s.id and (coalesce(c.p1, c.p2, c.p3, c.p4) is not null or coalesce(c.avance, 0) > 0)) as con
    from estudiantes s where personal_seccion(s.seccion) and not exists (select 1 from retiros r where r.estudiante_id = s.id and r.retirado))
  select id from e where not con and seccion in (select seccion from e group by seccion having count(*) filter (where con) * 2 > count(*)) $$;
revoke all on function public.posibles_retirados() from public, anon;
grant execute on function public.posibles_retirados() to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'retiros') then
    alter publication supabase_realtime add table public.retiros; end if;
end $$;
