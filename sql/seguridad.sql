-- Refuerzo de seguridad de la Plataforma JPD Digital. Se puede ejecutar más de una vez (después de los demás archivos sql/).
-- No contiene claves. Publicar ANTES el portal con la verificación en dos pasos: desde aquí, sin ella no hay permisos de administrador.
begin;

-- 1) Administradores: solo los correos de esta lista. No se puede leer ni cambiar desde el portal, solo desde el SQL Editor de Supabase.
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;
create table if not exists privado.administradores (correo text primary key check (correo = lower(trim(correo))), agregado_en timestamptz not null default now());
alter table privado.administradores enable row level security;
revoke all on privado.administradores from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from privado.administradores) then   -- primera vez: quienes ya son administradores
    insert into privado.administradores (correo) select correo from public.perfiles where rol::text = 'admin' and habilitado; end if;
end $$;

create or replace function privado.proteger_admins() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'DELETE' and new.rol::text = 'admin' and not exists (select 1 from privado.administradores a where a.correo = new.correo) then
    raise exception 'Ese correo no está autorizado como administrador. Solo se autoriza desde Supabase.';
  end if;
  if tg_op <> 'INSERT' and old.rol::text = 'admin' and old.habilitado
     and (tg_op = 'DELETE' or new.rol::text <> 'admin' or not new.habilitado or new.correo <> old.correo)
     and not exists (select 1 from public.perfiles p where p.rol::text = 'admin' and p.habilitado and p.correo <> old.correo) then
    raise exception 'No se puede quitar al último administrador';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists proteger_admins on public.perfiles;
create trigger proteger_admins before insert or update or delete on public.perfiles for each row execute function privado.proteger_admins();

-- 2) El rol de administrador solo vale con verificación en dos pasos (aal2) y si el correo sigue en la lista.
create or replace function public.jp_rol() returns text language sql stable security definer set search_path = '' as
$$ select p.rol::text from public.perfiles p where p.correo = public.jp_correo() and p.habilitado and public.jp_sesion_ok()
     and (p.rol::text <> 'admin' or (coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (select 1 from privado.administradores a where a.correo = p.correo))) $$;
create or replace function public.mi_rol() returns text language sql stable security definer set search_path = '' as
$$ select public.jp_rol() $$;

-- 3) Nadie fuera del listado puede siquiera crear una cuenta.
create or replace function privado.solo_listado() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.perfiles p where p.correo = lower(new.email)) then raise exception 'Correo no autorizado'; end if;
  return new;
end $$;
drop trigger if exists solo_listado on auth.users;
create trigger solo_listado before insert or update of email on auth.users for each row execute function privado.solo_listado();

-- 4) Bitácora: ya no se puede escribir sin sesión, y los cambios de accesos los anota la propia base de datos.
create or replace function public.registrar(p_accion text, p_detalle text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.jp_rol() is null or length(trim(coalesce(p_accion, ''))) = 0 then return; end if;
  if (select count(*) from public.bitacora b where b.quien = public.jp_correo() and b.cuando > now() - interval '1 minute') >= 60 then return; end if;
  insert into public.bitacora (quien, accion, detalle) values (public.jp_correo(), left(p_accion, 120), left(p_detalle, 500));
  update public.perfiles set ultimo_acceso = now() where correo = public.jp_correo() and p_accion = 'inicio de sesión';
end $$;
create or replace function privado.auditar_perfiles() returns trigger language plpgsql security definer set search_path = '' as $$
declare q text := coalesce(nullif(public.jp_correo(), ''), 'Supabase');
begin
  if tg_op = 'UPDATE' then
    if new.rol is distinct from old.rol then insert into public.bitacora (quien, accion, detalle) values (q, 'auditoría: cambio de rol', new.correo || ': ' || old.rol::text || ' → ' || new.rol::text); end if;
    if new.habilitado is distinct from old.habilitado then insert into public.bitacora (quien, accion, detalle) values (q, 'auditoría: acceso ' || case when new.habilitado then 'habilitado' else 'suspendido' end, new.correo); end if;
  else
    insert into public.bitacora (quien, accion, detalle) values (q, case when tg_op = 'INSERT' then 'auditoría: usuario creado' else 'auditoría: usuario eliminado' end,
      case when tg_op = 'INSERT' then new.correo || ' (' || new.rol::text || ')' else old.correo || ' (' || old.rol::text || ')' end);
  end if;
  return null;
end $$;
drop trigger if exists auditar_perfiles on public.perfiles;
create trigger auditar_perfiles after insert or update or delete on public.perfiles for each row execute function privado.auditar_perfiles();

-- 5) Mínimo privilegio: el visitante anónimo no toca ninguna tabla y solo puede llamar a lo que usa la página pública.
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('es_admin','mi_correo','mi_rol','ve_todo','puede_ver_estudiante','registrar','jp_correo') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  if to_regprocedure('public.rls_auto_enable()') is not null then revoke execute on function public.rls_auto_enable() from public, anon, authenticated; end if;
end $$;
commit;
