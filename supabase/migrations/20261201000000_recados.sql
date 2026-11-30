-- Coletinho: recado do dono do app para todos os usuários (ou só para os organizadores).
-- O recado aparece como aviso no topo do app até a pessoa fechar, e pode sair também como
-- notificação no celular. Só admins (profiles.is_admin) escrevem; cada usuário só vê os recados
-- do seu público e só grava os próprios "fechei".
-- Rode no SQL Editor do Supabase depois de 20261129000000_desligar_conta.sql.

create table public.announcements (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 600),
  audience text not null default 'todos' check (audience in ('todos', 'organizadores')),
  ends_at timestamptz,
  archived_at timestamptz,
  pushed_devices int,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.announcements to authenticated, service_role;

create table public.announcement_dismissals (
  announcement_id bigint not null references public.announcements (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
grant select, insert, delete on public.announcement_dismissals to authenticated, service_role;

alter table public.announcements enable row level security;
alter table public.announcement_dismissals enable row level security;

-- Organizador de algum grupo ativo.
create function public.is_any_organizer() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.user_id = auth.uid() and m.active and m.is_organizer
  );
$$;

create policy "recados: ver os do meu público" on public.announcements
  for select to authenticated using (
    public.is_admin()
    or (archived_at is null and (ends_at is null or ends_at > now())
        and (audience = 'todos' or public.is_any_organizer()))
  );
create policy "recados: admin cria" on public.announcements
  for insert to authenticated with check (public.is_admin());
create policy "recados: admin altera" on public.announcements
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "recados: admin apaga" on public.announcements
  for delete to authenticated using (public.is_admin());

create policy "recados fechados: ver os meus" on public.announcement_dismissals
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "recados fechados: fechar" on public.announcement_dismissals
  for insert to authenticated with check (user_id = auth.uid());

-- Recados que o usuário logado ainda não fechou, mais novo primeiro (a RLS filtra o público).
create function public.my_announcements()
returns table (id bigint, title text, body text, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select a.id, a.title, a.body, a.created_at
  from public.announcements a
  where a.archived_at is null and (a.ends_at is null or a.ends_at > now())
    and (a.audience = 'todos' or public.is_any_organizer())
    and not exists (
      select 1 from public.announcement_dismissals d
      where d.announcement_id = a.id and d.user_id = auth.uid()
    )
  order by a.created_at desc
  limit 3;
$$;

revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
