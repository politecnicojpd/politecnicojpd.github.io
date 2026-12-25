-- Cumpleaños del personal en la base privada. El público solo puede preguntar quién cumple HOY; la lista completa la ve únicamente la administración.
-- Este archivo no contiene datos personales. Se puede ejecutar más de una vez.
begin;
create table if not exists public.cumpleanos (
  id text primary key default ('c' || substr(md5(random()::text), 1, 10)),
  nombre text not null check (length(trim(nombre)) between 3 and 120),
  cargo text check (length(cargo) <= 120),
  mes smallint not null check (mes between 1 and 12),
  dia smallint not null check (dia between 1 and 31),
  foto text check (length(foto) <= 200),
  mensaje text check (length(mensaje) <= 400),
  check (dia <= case when mes = 2 then 29 when mes in (4,6,9,11) then 30 else 31 end));
alter table public.cumpleanos enable row level security;
revoke all on public.cumpleanos from anon, authenticated;
grant select, insert, update, delete on public.cumpleanos to authenticated;
drop policy if exists cum_admin on public.cumpleanos;
create policy cum_admin on public.cumpleanos for all to authenticated using ((select public.jp_rol()) = 'admin') with check ((select public.jp_rol()) = 'admin');
-- El 29 de febrero se felicita el 28 en los años que no son bisiestos.
create or replace function public.cumples_hoy() returns jsonb language sql stable security definer set search_path = '' as $$
  with h as (select (now() at time zone 'America/Santo_Domingo')::date d)
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.nombre, 'role', c.cargo, 'img', c.foto, 'msg', c.mensaje) order by c.nombre), '[]')
  from public.cumpleanos c, h where (c.mes = extract(month from h.d) and c.dia = extract(day from h.d))
    or (c.mes = 2 and c.dia = 29 and extract(month from h.d) = 2 and extract(day from h.d) = 28 and extract(day from h.d + 1) = 1) $$;
revoke execute on function public.cumples_hoy() from public;
grant execute on function public.cumples_hoy() to anon, authenticated;
commit;
