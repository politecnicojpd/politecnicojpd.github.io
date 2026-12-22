-- Plataforma JPD Digital: perfil personal, foto y contraseña. Se puede ejecutar más de una vez (después de comunicacion.sql).
-- Las contraseñas las guarda cifradas Supabase Auth; aquí solo se anota si la persona ya creó la suya.
begin;
alter table public.perfiles add column if not exists telefono text;
alter table public.perfiles add column if not exists mostrar_telefono boolean not null default false;
alter table public.perfiles add column if not exists presentacion text;
alter table public.perfiles add column if not exists tiene_clave boolean not null default false;
alter table public.perfiles add column if not exists clave_pendiente boolean not null default false;
alter table public.solicitudes add column if not exists tipo text not null default 'acceso';

-- Una sesión abierta con contraseña solo vale si esa contraseña se creó dentro del portal y no fue restablecida.
create or replace function public.jp_sesion_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
      where a ->> 'method' = 'password' or a #>> '{}' = 'password')
    or coalesce((select p.tiene_clave from public.perfiles p where p.correo = lower(coalesce(auth.jwt() ->> 'email', ''))), false) $$;
create or replace function public.mi_rol() returns text language sql stable security definer set search_path = public as
$$ select rol from perfiles where correo = mi_correo() and habilitado and jp_sesion_ok() $$;
create or replace function public.jp_rol() returns text language sql stable security definer set search_path = '' as
$$ select p.rol::text from public.perfiles p where p.correo = public.jp_correo() and p.habilitado and public.jp_sesion_ok() $$;
create or replace function public.jp_es_personal(p_correo text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.perfiles p where p.correo = p_correo and p.habilitado and p.rol::text in ('admin','directivo','docente','administrativo')) $$;

create table if not exists public.perfil_fotos (
  correo text primary key references public.perfiles (correo) on delete cascade on update cascade,
  datos text not null check (length(datos) < 120000 and datos ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'),
  mini text not null check (length(mini) < 16000 and mini ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'),
  actualizado_en timestamptz not null default now());
alter table public.perfil_fotos enable row level security;
revoke all on public.perfil_fotos from anon, authenticated;
grant select, delete on public.perfil_fotos to authenticated;
-- El personal ve las fotos del personal. La foto de un estudiante o tutor solo la ven él y la administración.
drop policy if exists foto_ver on public.perfil_fotos;
create policy foto_ver on public.perfil_fotos for select to authenticated using ((select public.jp_rol()) is not null and (correo = (select public.jp_correo())
  or (select public.jp_rol()) = 'admin' or ((select public.jp_personal()) and public.jp_es_personal(correo))));
drop policy if exists foto_borrar on public.perfil_fotos;
create policy foto_borrar on public.perfil_fotos for delete to authenticated using ((select public.jp_rol()) is not null and (correo = (select public.jp_correo()) or (select public.jp_rol()) = 'admin'));

create or replace function public.guardar_perfil(p_telefono text, p_mostrar boolean, p_presentacion text) returns void language plpgsql security definer set search_path = '' as $$
declare r text := public.jp_rol(); t text := nullif(trim(coalesce(p_telefono,'')), '');
begin
  if r is null then raise exception 'Sin acceso'; end if;
  if r = 'estudiante' then raise exception 'Los datos de estudiantes los administra el centro'; end if;
  if t is not null and t !~ '^[0-9+() .-]{7,20}$' then raise exception 'Escribe un teléfono válido'; end if;
  update public.perfiles set telefono = t, mostrar_telefono = coalesce(p_mostrar, false) and t is not null, presentacion = nullif(left(trim(coalesce(p_presentacion,'')), 300), '') where correo = public.jp_correo();
end $$;
create or replace function public.guardar_foto(p_datos text, p_mini text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.jp_rol() is null then raise exception 'Sin acceso'; end if;
  insert into public.perfil_fotos (correo, datos, mini) values (public.jp_correo(), p_datos, p_mini)
    on conflict (correo) do update set datos = excluded.datos, mini = excluded.mini, actualizado_en = now();
end $$;
create or replace function public.marcar_clave() returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.jp_rol() is null then raise exception 'Sin acceso'; end if;
  update public.perfiles set tiene_clave = true, clave_pendiente = false where correo = public.jp_correo();
end $$;
create or replace function public.marcar_entrada() returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.jp_rol() is not null then update public.perfiles set ultimo_acceso = now() where correo = public.jp_correo(); end if;
end $$;
create or replace function public.perfil_publico(p_correo text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('correo', p.correo, 'nombre', p.nombre, 'rol', p.rol, 'area', p.area, 'presentacion', p.presentacion,
    'telefono', case when p.mostrar_telefono then p.telefono end, 'foto', (select f.datos from public.perfil_fotos f where f.correo = p.correo))
  from public.perfiles p where public.jp_personal() and p.correo = lower(p_correo) and public.jp_es_personal(p.correo) $$;

-- «Olvidé mi contraseña»: 'correo' = código inmediato si ya fue invitado; 'admin' = aviso a la campanita, sin revelar si el correo existe.
create or replace function public.pedir_clave(p_correo text, p_medio text) returns text language plpgsql security definer set search_path = '' as $$
declare m text := lower(trim(coalesce(p_correo,''))); p public.perfiles%rowtype;
begin
  select * into p from public.perfiles x where x.correo = m and x.habilitado;
  if p_medio = 'correo' then
    if p.correo is null or not (public.puede_solicitar(m) or ((p.tiene_clave or p.clave_pendiente or p.invitado_en is not null)
      and not exists (select 1 from public.config c where c.clave = 'recuperacion_correo' and c.valor = 'false'::jsonb))) then return 'no'; end if;
    update public.perfiles set clave_pendiente = true where correo = m;
    return 'enviar';
  end if;
  if p.correo is not null and (select count(*) from public.solicitudes s where s.correo = m and s.creado_en > now() - interval '1 day') < 3
     and (select count(*) from public.solicitudes s where s.creado_en > now() - interval '1 hour') < 60 then
    insert into public.solicitudes (correo, nombre, rol, detalle, tipo) values (m, p.nombre, p.rol, 'Olvidó su contraseña', 'clave') on conflict do nothing;
  end if;
  return 'revision';
end $$;
create or replace function public.ayuda_acceso() returns text language sql stable security definer set search_path = '' as
$$ select c.valor #>> '{}' from public.config c where c.clave = 'whatsapp_ayuda' and c.valor #>> '{}' ~ '^[0-9]{10,15}$' $$;

create or replace function public.resolver_solicitud(p_id bigint, p_aprobar boolean, p_nombre text, p_rol text) returns text
language plpgsql security definer set search_path = '' as $$
declare s public.solicitudes%rowtype;
begin
  if public.jp_rol() is distinct from 'admin' then raise exception 'Solo la administración puede resolver solicitudes'; end if;
  select * into s from public.solicitudes where id = p_id and estado = 'pendiente' for update;
  if not found then raise exception 'Esta solicitud ya fue resuelta'; end if;
  if p_aprobar and s.tipo = 'clave' then
    update public.perfiles set clave_pendiente = true where correo = s.correo and habilitado;
    if not found then raise exception 'Esa cuenta ya no está habilitada'; end if;
  elsif p_aprobar then
    if coalesce(p_rol,'') not in ('directivo','docente','administrativo','estudiante','tutor') then raise exception 'Rol no válido'; end if;
    -- Si la persona ya estaba en el listado, conserva su nombre y su rol: solo se habilita.
    insert into public.perfiles (correo, nombre, rol, habilitado) values (s.correo, coalesce(nullif(trim(p_nombre),''), s.nombre), p_rol, true)
      on conflict (correo) do update set habilitado = true;
  end if;
  update public.solicitudes set estado = case when p_aprobar then 'aprobada' else 'rechazada' end, resuelto_por = public.jp_correo(), resuelto_en = now() where id = p_id;
  return s.correo;
end $$;

create or replace function public.mis_avisos() returns jsonb language plpgsql security definer set search_path = '' as $$
declare yo text := public.jp_correo(); r text := public.jp_rol(); pers boolean := public.jp_personal(); desde timestamptz; s jsonb := '[]'; m jsonb; c jsonb := '[]'; ns int := 0; nm int;
begin
  if r is null then return null; end if;
  insert into public.presencia (correo) values (yo) on conflict (correo) do update set visto_en = now();
  if r = 'admin' then
    select count(*) into ns from public.solicitudes where estado = 'pendiente';
    select coalesce(jsonb_agg(to_jsonb(q)), '[]') into s from (select z.id, z.correo, z.nombre, z.rol, z.detalle, z.tipo, z.creado_en,
      exists (select 1 from public.perfiles p where p.correo = z.correo) as en_listado from public.solicitudes z where z.estado = 'pendiente' order by z.creado_en desc limit 6) q;
  end if;
  select l.leido_en into desde from public.lecturas l where l.correo = yo and l.clave = 'mensajes';
  with v as (select x.id, x.de_nombre, x.asunto, x.creado_en from public.mensajes x where x.de <> yo and x.creado_en > coalesce(desde, '-infinity')
    and (x.para_tipo = 'todos' or (x.para_tipo = 'correo' and x.para_valor = yo) or (x.para_tipo = 'rol' and (x.para_valor = r or (x.para_valor = 'personal' and pers)))))
  select (select count(*) from v), coalesce((select jsonb_agg(to_jsonb(q)) from (select * from v order by creado_en desc limit 5) q), '[]') into nm, m;
  if pers then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.ultimo desc), '[]') into c from (
      select case when h.para is null then '' else h.de end as con, max(h.de_nombre) as nombre, count(*) as n, max(h.creado_en) as ultimo
      from public.chat_mensajes h left join public.lecturas l on l.correo = yo and l.clave = 'chat:' || case when h.para is null then '' else h.de end
      where h.de <> yo and (h.para is null or h.para = yo) and h.creado_en > coalesce(l.leido_en, now() - interval '30 days') group by 1) q;
  end if;
  return jsonb_build_object('solicitudes', s, 'n_solicitudes', ns, 'mensajes', m, 'n_mensajes', nm, 'chat', c);
end $$;

revoke execute on function public.jp_rol(), public.jp_sesion_ok(), public.jp_es_personal(text), public.guardar_perfil(text,boolean,text), public.guardar_foto(text,text), public.marcar_clave(), public.marcar_entrada(),
  public.perfil_publico(text), public.resolver_solicitud(bigint,boolean,text,text), public.mis_avisos() from public, anon;
grant execute on function public.jp_rol(), public.jp_sesion_ok(), public.jp_es_personal(text), public.guardar_perfil(text,boolean,text), public.guardar_foto(text,text), public.marcar_clave(), public.marcar_entrada(),
  public.perfil_publico(text), public.resolver_solicitud(bigint,boolean,text,text), public.mis_avisos() to authenticated;
grant execute on function public.pedir_clave(text,text), public.ayuda_acceso() to anon, authenticated;
commit;
