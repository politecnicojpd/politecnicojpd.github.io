-- Copias de seguridad: solo la administración (con verificación en dos pasos) puede leer todo o recuperar lo que falte.
-- Se puede ejecutar más de una vez (después de los demás archivos sql/).
begin;
create schema if not exists privado;
-- Tablas incluidas, en el orden en que deben recuperarse.
create or replace function privado.copia_tablas() returns text[] language sql immutable set search_path = '' as $$
  select array['perfiles','estudiantes','calificaciones','secciones_docente','docente_asignaturas','tutores','coordinaciones','retiros','config','cumpleanos',
    'perfil_fotos','solicitudes','mensajes','chat_mensajes','avisos_registro','progreso_registro','bitacora'] $$;
-- Mensajes personales entre otras personas y chats directos no se copian: tampoco la administración puede leerlos en el portal.
create or replace function privado.copia_filtro(p_tabla text) returns text language sql stable set search_path = '' as $$
  select case p_tabla when 'chat_mensajes' then 't.para is null'
    when 'mensajes' then format('(t.para_tipo <> ''correo'' or t.de = %1$L or t.para_valor = %1$L)', public.jp_correo()) else 'true' end $$;
create or replace function privado.copia_clave(p_tabla text) returns text[] language sql stable set search_path = '' as $$
  select array_agg(a.attname::text order by a.attnum) from pg_catalog.pg_index i join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
  where i.indisprimary and i.indrelid = to_regclass('public.' || quote_ident(p_tabla)) $$;
revoke execute on all functions in schema privado from public, anon, authenticated;

create or replace function public.copia_resumen() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t text; n bigint; r jsonb := '[]';
begin
  if public.jp_rol() is distinct from 'admin' then raise exception 'Solo para administradores'; end if;
  foreach t in array privado.copia_tablas() loop
    execute format('select count(*) from public.%I t where %s', t, privado.copia_filtro(t)) into n;
    r := r || jsonb_build_object('t', t, 'n', n);
  end loop;
  return r;
end $$;

create or replace function public.copia_leer(p_tabla text, p_desde int, p_n int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; o text;
begin
  if public.jp_rol() is distinct from 'admin' then raise exception 'Solo para administradores'; end if;
  if p_tabla is null or p_tabla <> all (privado.copia_tablas()) then raise exception 'Tabla no válida'; end if;
  select coalesce(string_agg(format('t.%I', c), ', '), 't.ctid') into o from unnest(privado.copia_clave(p_tabla)) c;
  execute format('select coalesce(jsonb_agg(to_jsonb(q)), ''[]'') from (select t.* from public.%I t where %s order by %s offset %s limit %s) q',
    p_tabla, privado.copia_filtro(p_tabla), o, greatest(coalesce(p_desde, 0), 0), least(greatest(coalesce(p_n, 500), 1), 1000)) into r;
  return r;
end $$;

-- Agrega solo las filas que ya no existen; nunca cambia ni borra lo actual. Devuelve cuántas agregó y cuántas no se pudieron.
create or replace function public.copia_recuperar(p_tabla text, p_filas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare f jsonb; cols text; pk text[] := privado.copia_clave(p_tabla); si int := 0; no int := 0; n int; seq text;
begin
  if public.jp_rol() is distinct from 'admin' then raise exception 'Solo para administradores'; end if;
  if p_tabla is null or p_tabla <> all (privado.copia_tablas()) then raise exception 'Tabla no válida'; end if;
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) > 1000 then raise exception 'Datos no válidos'; end if;
  for f in select x from jsonb_array_elements(p_filas) x loop
    if p_tabla = 'perfiles' and not exists (select 1 from auth.users u where lower(u.email) = f ->> 'correo') then f := f || '{"tiene_clave": false}'; end if;   -- las contraseñas no están en la copia
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols from pg_catalog.pg_attribute a
      where a.attrelid = to_regclass('public.' || quote_ident(p_tabla)) and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and f ? a.attname::text;
    begin
      execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from jsonb_populate_record(null::public.%1$I, $1) r %3$s on conflict do nothing', p_tabla, cols,
        case when pk is null then format('where not exists (select 1 from public.%I t where to_jsonb(t) = $1)', p_tabla) else '' end) using f;
      get diagnostics n = row_count; si := si + n;
    exception when others then no := no + 1;   -- por ejemplo, una nota de un estudiante que ya no está
    end;
  end loop;
  if si > 0 and exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = to_regclass('public.' || quote_ident(p_tabla)) and a.attname = 'id' and a.attidentity <> '') then
    seq := pg_get_serial_sequence('public.' || quote_ident(p_tabla), 'id');
    execute format('select setval(%L, greatest((select max(id) from public.%I), (select last_value from %s)))', seq, p_tabla, seq);
  end if;
  return jsonb_build_object('agregadas', si, 'omitidas', no);
end $$;
revoke execute on function public.copia_resumen(), public.copia_leer(text,int,int), public.copia_recuperar(text,jsonb) from public, anon;
grant execute on function public.copia_resumen(), public.copia_leer(text,int,int), public.copia_recuperar(text,jsonb) to authenticated;
commit;
