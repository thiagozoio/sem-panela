-- Coletinho: aparelho e navegador de cada conta (iPhone/Android, Safari/Chrome, site ou app), no /admin.
-- Rode no SQL Editor do Supabase depois de 20261129000000_desligar_conta.sql.
--
-- Guarda só o tipo (sistema, navegador e se abriu pelo site, pelo app instalado ou pelo app da
-- Google Play) e quando foi visto. O app anota no máximo uma vez por dia em cada aparelho.
-- Ninguém lê a tabela direto: grava pela função record_device e só os admins leem por admin_devices.

create table public.user_devices (
  user_id uuid not null references auth.users (id) on delete cascade,
  os text not null check (char_length(os) between 1 and 30),
  browser text not null check (char_length(browser) between 1 and 30),
  mode text not null check (mode in ('site', 'instalado', 'app_android')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, os, browser, mode)
);
alter table public.user_devices enable row level security;
revoke all on public.user_devices from anon, authenticated, public;
grant all on public.user_devices to service_role;

create function public.record_device(p_os text, p_browser text, p_mode text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return;
  end if;
  insert into public.user_devices (user_id, os, browser, mode)
  values (auth.uid(), left(coalesce(nullif(p_os, ''), 'Outro'), 30),
          left(coalesce(nullif(p_browser, ''), 'Outro'), 30), p_mode)
  on conflict (user_id, os, browser, mode) do update set last_seen_at = now();
end;
$$;

-- Lista para o /admin: um registro por conta e aparelho, com o nome e os grupos da pessoa.
create function public.admin_devices()
returns table (user_id uuid, name text, groups text, os text, browser text, mode text,
               first_seen_at timestamptz, last_seen_at timestamptz, from_admin boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'sem acesso';
  end if;
  return query
    select d.user_id,
           coalesce(nullif(p.name, ''),
                    (select m.name from public.members m where m.user_id = d.user_id
                     order by m.created_at limit 1), '')::text,
           coalesce((select string_agg(distinct g.name, ', ') from public.members m
                     join public.groups g on g.id = m.group_id
                     where m.user_id = d.user_id and m.active), '')::text,
           d.os, d.browser, d.mode, d.first_seen_at, d.last_seen_at,
           coalesce(p.is_admin, false)
    from public.user_devices d
    left join public.profiles p on p.id = d.user_id
    order by d.last_seen_at desc;
end;
$$;

revoke execute on function public.record_device(text, text, text) from anon, public;
grant execute on function public.record_device(text, text, text) to authenticated;
revoke execute on function public.admin_devices() from anon, public;
grant execute on function public.admin_devices() to authenticated;
