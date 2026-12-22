-- Plataforma JPD Digital: solicitudes de acceso, mensajes, chat docente, presencia y visitas.
-- Se puede ejecutar más de una vez. No contiene datos personales ni claves.
begin;

create or replace function public.jp_correo() returns text language sql stable set search_path = '' as
$$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;
create or replace function public.jp_rol() returns text language sql stable security definer set search_path = '' as
$$ select p.rol::text from public.perfiles p where p.correo = public.jp_correo() and p.habilitado $$;
create or replace function public.jp_personal() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce(public.jp_rol() in ('admin','directivo','docente','administrativo'), false) $$;

create table if not exists public.solicitudes (
  id bigint generated always as identity primary key,
  correo text not null, nombre text not null, rol text not null, detalle text,
  estado text not null default 'pendiente' check (estado in ('pendiente','aprobada','rechazada')),
  creado_en timestamptz not null default now(), resuelto_por text, resuelto_en timestamptz);
create unique index if not exists solicitudes_una_pendiente on public.solicitudes (correo) where estado = 'pendiente';
create table if not exists public.mensajes (
  id bigint generated always as identity primary key,
  de text not null, de_nombre text not null, para_tipo text not null check (para_tipo in ('todos','rol','correo')),
  para_valor text, asunto text not null, cuerpo text not null, creado_en timestamptz not null default now());
create index if not exists mensajes_fecha on public.mensajes (creado_en desc);
create table if not exists public.chat_mensajes (
  id bigint generated always as identity primary key,
  de text not null, de_nombre text not null, para text, texto text not null, creado_en timestamptz not null default now());
create index if not exists chat_fecha on public.chat_mensajes (creado_en desc);
create index if not exists chat_para on public.chat_mensajes (para, creado_en desc);
create table if not exists public.lecturas (correo text not null, clave text not null, leido_en timestamptz not null default now(), primary key (correo, clave));
create table if not exists public.presencia (correo text primary key, visto_en timestamptz not null default now());
create table if not exists public.visitas (
  id bigint generated always as identity primary key, cuando timestamptz not null default now(),
  dia date not null default ((now() at time zone 'America/Santo_Domingo')::date),
  ruta text not null, visitante text not null, origen text, movil boolean not null default false);
create index if not exists visitas_dia on public.visitas (dia);
create index if not exists visitas_vis on public.visitas (visitante, dia);

alter table public.solicitudes enable row level security;
alter table public.mensajes enable row level security;
alter table public.chat_mensajes enable row level security;
alter table public.lecturas enable row level security;
alter table public.presencia enable row level security;
alter table public.visitas enable row level security;
revoke all on public.solicitudes, public.mensajes, public.chat_mensajes, public.lecturas, public.presencia, public.visitas from anon, authenticated;
grant select on public.solicitudes to authenticated;
grant select, delete on public.mensajes, public.chat_mensajes to authenticated;

drop policy if exists sol_ver on public.solicitudes;
create policy sol_ver on public.solicitudes for select to authenticated using (public.jp_rol() = 'admin');
drop policy if exists men_ver on public.mensajes;
create policy men_ver on public.mensajes for select to authenticated using (
  (select public.jp_rol()) is not null and (de = (select public.jp_correo()) or para_tipo = 'todos'
    or (para_tipo = 'correo' and para_valor = (select public.jp_correo()))
    or (para_tipo = 'rol' and (para_valor = (select public.jp_rol()) or (para_valor = 'personal' and (select public.jp_personal()))))));
drop policy if exists men_borrar on public.mensajes;
create policy men_borrar on public.mensajes for delete to authenticated using ((select public.jp_rol()) is not null and de = (select public.jp_correo()));
-- Los mensajes directos del chat solo los ven sus dos participantes; ni siquiera la administración.
drop policy if exists chat_ver on public.chat_mensajes;
create policy chat_ver on public.chat_mensajes for select to authenticated using (
  (select public.jp_personal()) and (para is null or para = (select public.jp_correo()) or de = (select public.jp_correo())));
drop policy if exists chat_borrar on public.chat_mensajes;
create policy chat_borrar on public.chat_mensajes for delete to authenticated using (
  (select public.jp_personal()) and (de = (select public.jp_correo()) or (para is null and (select public.jp_rol()) = 'admin')));

-- Solicitud pública de acceso: solo entra a la bandeja; no concede nada por sí misma.
create or replace function public.solicitar_acceso(p_correo text, p_nombre text, p_rol text, p_detalle text) returns text
language plpgsql security definer set search_path = '' as $$
declare m text := lower(trim(coalesce(p_correo,''))); n text := left(trim(coalesce(p_nombre,'')), 120);
begin
  if exists (select 1 from public.config c where c.clave = 'solicitudes_abiertas' and c.valor::text = 'false') then return 'cerradas'; end if;
  if m !~ '^[^@[:space:]<>"]+@[^@[:space:]<>"]+\.[^@[:space:]<>"]+$' or length(m) > 160 or length(n) < 5
     or coalesce(p_rol,'') not in ('directivo','docente','administrativo','estudiante','tutor') then return 'invalida'; end if;
  if exists (select 1 from public.solicitudes s where s.correo = m and s.estado = 'pendiente') then return 'ya'; end if;
  if (select count(*) from public.solicitudes s where s.correo = m and s.creado_en > now() - interval '1 day') >= 3
     or (select count(*) from public.solicitudes s where s.creado_en > now() - interval '1 hour') >= 60 then return 'limite'; end if;
  insert into public.solicitudes (correo, nombre, rol, detalle) values (m, n, p_rol, nullif(left(trim(coalesce(p_detalle,'')), 400), '')) on conflict do nothing;
  return 'ok';
end $$;

create or replace function public.resolver_solicitud(p_id bigint, p_aprobar boolean, p_nombre text, p_rol text) returns text
language plpgsql security definer set search_path = '' as $$
declare s public.solicitudes%rowtype;
begin
  if public.jp_rol() is distinct from 'admin' then raise exception 'Solo la administración puede resolver solicitudes'; end if;
  select * into s from public.solicitudes where id = p_id and estado = 'pendiente' for update;
  if not found then raise exception 'Esta solicitud ya fue resuelta'; end if;
  if p_aprobar then
    if coalesce(p_rol,'') not in ('directivo','docente','administrativo','estudiante','tutor') then raise exception 'Rol no válido'; end if;
    -- Si la persona ya estaba en el listado, conserva su nombre y su rol: solo se habilita.
    insert into public.perfiles (correo, nombre, rol, habilitado) values (s.correo, coalesce(nullif(trim(p_nombre),''), s.nombre), p_rol, true)
      on conflict (correo) do update set habilitado = true;
  end if;
  update public.solicitudes set estado = case when p_aprobar then 'aprobada' else 'rechazada' end, resuelto_por = public.jp_correo(), resuelto_en = now() where id = p_id;
  return s.correo;
end $$;

create or replace function public.enviar_mensaje(p_tipo text, p_valor text, p_asunto text, p_cuerpo text, p_responde bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare yo text := public.jp_correo(); r text := public.jp_rol(); t text := p_tipo; v text := nullif(lower(trim(coalesce(p_valor,''))), ''); nom text; o public.mensajes%rowtype;
begin
  if r is null then raise exception 'Sin acceso'; end if;
  if length(trim(coalesce(p_asunto,''))) < 2 or length(trim(coalesce(p_cuerpo,''))) < 2 then raise exception 'Escribe el asunto y el mensaje'; end if;
  if p_responde is not null then
    select * into o from public.mensajes m where m.id = p_responde and (m.para_tipo = 'todos' or (m.para_tipo = 'correo' and m.para_valor = yo)
      or (m.para_tipo = 'rol' and (m.para_valor = r or (m.para_valor = 'personal' and public.jp_personal()))));
    if not found then raise exception 'No se puede responder ese mensaje'; end if;
    t := 'correo'; v := o.de;
  elsif r not in ('admin','directivo') then t := 'rol'; v := 'admin';
  end if;
  if t = 'todos' then v := null;
  elsif t = 'rol' then if coalesce(v,'') not in ('admin','directivo','docente','administrativo','estudiante','tutor','personal') then raise exception 'Destinatario no válido'; end if;
  elsif t = 'correo' then if not exists (select 1 from public.perfiles p where p.correo = v) then raise exception 'Ese correo no está en la plataforma'; end if;
  else raise exception 'Destinatario no válido'; end if;
  if r <> 'admin' and (select count(*) from public.mensajes m where m.de = yo and m.creado_en > now() - interval '1 hour') >= 20 then raise exception 'Demasiados mensajes; espera un poco'; end if;
  select p.nombre into nom from public.perfiles p where p.correo = yo;
  insert into public.mensajes (de, de_nombre, para_tipo, para_valor, asunto, cuerpo) values (yo, nom, t, v, left(trim(p_asunto),140), left(trim(p_cuerpo),4000));
end $$;

create or replace function public.enviar_chat(p_para text, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
declare yo text := public.jp_correo(); v text := nullif(lower(trim(coalesce(p_para,''))), ''); nom text;
begin
  if not public.jp_personal() then raise exception 'El chat es solo para el personal del centro'; end if;
  if length(trim(coalesce(p_texto,''))) = 0 then raise exception 'Escribe un mensaje'; end if;
  if v is not null and (v = yo or not exists (select 1 from public.perfiles p where p.correo = v and p.habilitado and p.rol::text in ('admin','directivo','docente','administrativo'))) then raise exception 'Destinatario no válido'; end if;
  if (select count(*) from public.chat_mensajes c where c.de = yo and c.creado_en > now() - interval '1 minute') >= 20 then raise exception 'Vas muy rápido; espera unos segundos'; end if;
  select p.nombre into nom from public.perfiles p where p.correo = yo;
  insert into public.chat_mensajes (de, de_nombre, para, texto) values (yo, nom, v, left(trim(p_texto), 2000));
end $$;

create or replace function public.marcar_leido(p_clave text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.jp_rol() is null or length(coalesce(p_clave,'')) not between 1 and 200 then return; end if;
  insert into public.lecturas (correo, clave) values (public.jp_correo(), lower(p_clave)) on conflict (correo, clave) do update set leido_en = now();
end $$;

-- Personas y su estado. El personal ve al personal; administración y dirección pueden ver a todos para escribirles.
create or replace function public.directorio(p_todos boolean default false) returns table (correo text, nombre text, rol text, area text, visto_en timestamptz, segundos int)
language sql stable security definer set search_path = '' as $$
  select p.correo::text, p.nombre::text, p.rol::text, p.area::text, x.visto_en, extract(epoch from now() - x.visto_en)::int
  from public.perfiles p left join public.presencia x on x.correo = p.correo
  where public.jp_personal() and p.habilitado
    and (p.rol::text in ('admin','directivo','docente','administrativo') or (p_todos and public.jp_rol() in ('admin','directivo')))
  order by p.nombre $$;

-- Campanita: marca presencia y devuelve lo pendiente de quien consulta.
create or replace function public.mis_avisos() returns jsonb language plpgsql security definer set search_path = '' as $$
declare yo text := public.jp_correo(); r text := public.jp_rol(); pers boolean := public.jp_personal(); desde timestamptz; s jsonb := '[]'; m jsonb; c jsonb := '[]'; ns int := 0; nm int;
begin
  if r is null then return null; end if;
  insert into public.presencia (correo) values (yo) on conflict (correo) do update set visto_en = now();
  if r = 'admin' then
    select count(*) into ns from public.solicitudes where estado = 'pendiente';
    select coalesce(jsonb_agg(to_jsonb(q)), '[]') into s from (select z.id, z.correo, z.nombre, z.rol, z.detalle, z.creado_en,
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

-- Visitas: sin nombre, correo ni dirección IP; solo un identificador al azar del navegador.
create or replace function public.registrar_visita(p_ruta text, p_visitante text, p_origen text, p_movil boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare hoy date := (now() at time zone 'America/Santo_Domingo')::date;
begin
  if coalesce(p_ruta,'') !~ '^/[^[:space:]<>"]{0,200}$' or coalesce(p_visitante,'') !~ '^[a-z0-9]{12,40}$' then return; end if;
  if exists (select 1 from public.visitas v where v.visitante = p_visitante and v.dia = hoy and v.ruta = p_ruta and v.cuando > now() - interval '30 seconds') then return; end if;
  if (select count(*) from public.visitas v where v.visitante = p_visitante and v.dia = hoy) >= 300 or (select count(*) from public.visitas v where v.dia = hoy) >= 20000 then return; end if;
  insert into public.visitas (ruta, visitante, origen, movil) values (p_ruta, p_visitante, case when p_origen ~ '^[a-z0-9.-]{3,100}$' then p_origen end, coalesce(p_movil, false));
  if random() < 0.005 then delete from public.visitas where dia < hoy - 400; end if;
end $$;

create or replace function public.estadisticas(p_dias int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare hoy date := (now() at time zone 'America/Santo_Domingo')::date; d int := least(greatest(coalesce(p_dias,30),1),90); ini date; j jsonb;
begin
  if public.jp_rol() is distinct from 'admin' then raise exception 'Solo para administradores'; end if;
  ini := hoy - (d - 1);
  select jsonb_build_object(
    'ahora', (select count(distinct visitante) from public.visitas where cuando > now() - interval '5 minutes'),
    'hoy', (select count(distinct visitante) from public.visitas where dia = hoy),
    'paginas_hoy', (select count(*) from public.visitas where dia = hoy),
    'personas', (select count(distinct visitante) from public.visitas where dia >= ini),
    'paginas', (select count(*) from public.visitas where dia >= ini),
    'antes', (select count(distinct visitante) from public.visitas where dia >= ini - d and dia < ini),
    'desde', (select min(dia) from public.visitas),
    'moviles', (select count(distinct visitante) from public.visitas where dia >= ini and movil),
    'serie', (select jsonb_agg(jsonb_build_object('d', g.x::date, 'p', coalesce(q.p,0), 'v', coalesce(q.v,0)) order by g.x) from generate_series(ini::timestamp, hoy::timestamp, interval '1 day') g(x)
       left join (select dia, count(distinct visitante) p, count(*) v from public.visitas where dia >= ini group by dia) q on q.dia = g.x::date),
    'rutas', (select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (select ruta, count(*) v, count(distinct visitante) p from public.visitas where dia >= ini group by ruta order by 2 desc limit 10) q),
    'origenes', (select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (select coalesce(origen,'') origen, count(distinct visitante) p from public.visitas where dia >= ini and origen is not null group by 1 order by 2 desc limit 8) q)
  ) into j;
  return j;
end $$;

revoke execute on function public.jp_rol(), public.jp_personal(), public.resolver_solicitud(bigint,boolean,text,text), public.enviar_mensaje(text,text,text,text,bigint),
  public.enviar_chat(text,text), public.marcar_leido(text), public.directorio(boolean), public.mis_avisos(), public.estadisticas(int) from public, anon;
grant execute on function public.jp_correo(), public.jp_rol(), public.jp_personal(), public.resolver_solicitud(bigint,boolean,text,text), public.enviar_mensaje(text,text,text,text,bigint),
  public.enviar_chat(text,text), public.marcar_leido(text), public.directorio(boolean), public.mis_avisos(), public.estadisticas(int) to authenticated;
grant execute on function public.solicitar_acceso(text,text,text,text), public.registrar_visita(text,text,text,boolean) to anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['solicitudes','mensajes','chat_mensajes'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t); end if;
  end loop; end $$;
commit;
