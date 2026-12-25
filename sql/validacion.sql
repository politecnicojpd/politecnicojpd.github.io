-- Retirados: cuando un docente o administrativo cambia el estado de un estudiante, el coordinador de esa sección o la administración lo valida.
-- Se puede ejecutar más de una vez (después de retiros.sql y seguridad.sql).
begin;
-- «seccion» puede ser una sección (4TO A) o un grado completo (4TO).
create table if not exists public.coordinaciones (
  correo text not null references public.perfiles (correo) on delete cascade on update cascade,
  seccion text not null check (length(seccion) between 1 and 20),
  primary key (correo, seccion));
alter table public.coordinaciones enable row level security;
revoke all on public.coordinaciones from anon, authenticated;
grant select, insert, update, delete on public.coordinaciones to authenticated;
drop policy if exists co_admin on public.coordinaciones;
create policy co_admin on public.coordinaciones for all to authenticated using ((select public.jp_rol()) = 'admin') with check ((select public.jp_rol()) = 'admin');
drop policy if exists co_ver on public.coordinaciones;
create policy co_ver on public.coordinaciones for select to authenticated using ((select public.jp_personal()));

alter table public.retiros add column if not exists estado text not null default 'validado' check (estado in ('pendiente','validado'));
alter table public.retiros add column if not exists validado_nombre text;
alter table public.retiros add column if not exists validado_en timestamptz;

create or replace function public.coordina(p_seccion text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.jp_rol() = 'admin' or (public.jp_rol() = 'directivo' and exists (select 1 from public.coordinaciones c
    where c.correo = public.jp_correo() and (c.seccion = p_seccion or c.seccion = split_part(p_seccion, ' ', 1)))), false) $$;

create or replace function public.estudiante_retiro(p_id uuid, p_si boolean, p_desde date default null) returns void language plpgsql security definer set search_path = public as $$
declare v_sec text; v_antes boolean; d int; yo_nombre text; valida boolean; hoy date := (now() at time zone 'America/Santo_Domingo')::date;
begin
  select seccion into v_sec from estudiantes where id = p_id for update;
  if v_sec is null or p_si is null or not personal_seccion(v_sec) then raise exception 'No tienes permiso para cambiar el estado de este estudiante'; end if;
  select retirado into v_antes from retiros where estudiante_id = p_id;
  if coalesce(v_antes, false) = p_si then return; end if;
  valida := coordina(v_sec);
  yo_nombre := coalesce((select nombre from perfiles where correo = mi_correo()), '');
  insert into retiros (estudiante_id, retirado, desde, marcado_por, marcado_nombre, marcado_en, estado, validado_nombre, validado_en)
  values (p_id, p_si, case when p_si then least(coalesce(p_desde, hoy), hoy) end, mi_correo(), yo_nombre, now(),
    case when valida then 'validado' else 'pendiente' end, case when valida then yo_nombre end, case when valida then now() end)
  on conflict (estudiante_id) do update set retirado = excluded.retirado, desde = coalesce(excluded.desde, retiros.desde), marcado_por = excluded.marcado_por, marcado_nombre = excluded.marcado_nombre,
    marcado_en = excluded.marcado_en, estado = excluded.estado, validado_nombre = excluded.validado_nombre, validado_en = excluded.validado_en;
  d := case when p_si then -1 else 1 end;
  update progreso_registro r set con = greatest(0, r.con + d * x.tiene), total = greatest(0, r.total + d)
  from (select pr.asignatura, pr.periodo, (case when (case pr.periodo when 1 then c.p1 when 2 then c.p2 when 3 then c.p3 when 4 then c.p4 end) is not null then 1 else 0 end) as tiene
        from progreso_registro pr left join calificaciones c on c.estudiante_id = p_id and c.asignatura = pr.asignatura
        where pr.seccion = v_sec and pr.periodo > 0) x
  where r.seccion = v_sec and r.asignatura = x.asignatura and r.periodo = x.periodo;
end $$;

-- Lo que le toca validar a quien consulta: todo para la administración, sus secciones para cada coordinador.
create or replace function public.retiros_por_validar() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'seccion', e.seccion, 'retirado', r.retirado, 'desde', r.desde, 'por', r.marcado_nombre, 'en', r.marcado_en) order by r.marcado_en desc), '[]')
  from public.retiros r join public.estudiantes e on e.id = r.estudiante_id where r.estado = 'pendiente' and public.coordina(e.seccion) $$;

-- Validar deja el cambio firme; devolver restaura el estado anterior. En ambos casos se avisa a quien lo marcó.
create or replace function public.retiro_resolver(p_id uuid, p_ok boolean, p_nota text default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.retiros%rowtype; e_nom text; e_sec text; yo text := public.jp_correo(); yo_nombre text; nota text := nullif(left(trim(coalesce(p_nota, '')), 400), ''); que text;
begin
  select e.nombre, e.seccion into e_nom, e_sec from public.estudiantes e where e.id = p_id for update;
  if e_sec is null or p_ok is null or not public.coordina(e_sec) then raise exception 'Solo la administración o el coordinador de la sección puede validar este cambio'; end if;
  select * into r from public.retiros x where x.estudiante_id = p_id and x.estado = 'pendiente' for update;
  if not found then raise exception 'Este cambio ya fue atendido'; end if;
  select p.nombre into yo_nombre from public.perfiles p where p.correo = yo;
  if p_ok then update public.retiros set estado = 'validado', validado_nombre = yo_nombre, validado_en = now() where estudiante_id = p_id;
  else perform public.estudiante_retiro(p_id, not r.retirado, r.desde); end if;
  que := case when r.retirado then 'retiro' else 'reingreso' end;
  insert into public.bitacora (quien, accion, detalle) values (yo, que || case when p_ok then ' validado' else ' devuelto' end, e_nom || ' (' || e_sec || ')' || coalesce(': ' || nota, ''));
  if r.marcado_por <> yo and exists (select 1 from public.perfiles p where p.correo = r.marcado_por) then
    insert into public.mensajes (de, de_nombre, para_tipo, para_valor, asunto, cuerpo) values (yo, yo_nombre, 'correo', r.marcado_por,
      left(initcap(que) || case when p_ok then ' validado: ' else ' devuelto: ' end || e_nom, 140),
      case when p_ok then 'Se validó el ' || que || ' de ' || e_nom || ' (' || e_sec || ').'
        else 'No se validó el ' || que || ' de ' || e_nom || ' (' || e_sec || '). El estudiante volvió a su estado anterior.' end || coalesce(E'\n\nNota: ' || nota, ''));
  end if;
end $$;
revoke execute on function public.coordina(text), public.estudiante_retiro(uuid,boolean,date), public.retiros_por_validar(), public.retiro_resolver(uuid,boolean,text) from public, anon;
grant execute on function public.coordina(text), public.estudiante_retiro(uuid,boolean,date), public.retiros_por_validar(), public.retiro_resolver(uuid,boolean,text) to authenticated;
commit;
