-- Convite para quem já foi tirado do grupo.
-- Antes: quem tinha sido tirado ("Tirar do grupo", members.active = false) e abria o
-- convite de novo era tratado como "já é membro" e mandado para a pelada, mas lá dentro
-- a RLS (is_member exige active) escondia o grupo e aparecia "Não achamos essa página".
-- Agora: invite_info só conta cadastro ativo como membro, e join_group traz o cadastro
-- antigo de volta (active = true), com o histórico dele. Não dá para criar outro cadastro
-- para a mesma conta (unique (group_id, user_id)), então reativar é o caminho.

create or replace function public.invite_info(p_code text)
returns table (group_id uuid, group_name text, already_member boolean, unclaimed jsonb)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name,
    exists (select 1 from public.members m where m.group_id = g.id and m.user_id = auth.uid() and m.active),
    coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) order by m.name)
      from public.members m
      where m.group_id = g.id and m.user_id is null and m.active
    ), '[]'::jsonb)
  from public.groups g
  where g.invite_code = p_code;
$$;

create or replace function public.join_group(p_code text, p_name text, p_member_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  gid uuid;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  select id into gid from public.groups where invite_code = p_code;
  if gid is null then
    raise exception 'convite inválido';
  end if;
  if exists (select 1 from public.members where group_id = gid and user_id = auth.uid()) then
    -- Já tem cadastro (talvez tirado do grupo): volta para o grupo com o mesmo cadastro.
    update public.members set active = true
    where group_id = gid and user_id = auth.uid() and not active;
    return gid;
  end if;
  if p_member_id is not null then
    update public.members set user_id = auth.uid()
    where id = p_member_id and group_id = gid and user_id is null;
    if found then
      return gid;
    end if;
  end if;
  if exists (
    select 1 from public.members m
    where m.group_id = gid and m.active and not m.guest
      and public.name_key(m.name) = public.name_key(p_name)
  ) then
    raise exception 'nome repetido';
  end if;
  insert into public.members (group_id, user_id, name)
  values (gid, auth.uid(), p_name);
  return gid;
end;
$$;
revoke execute on function public.join_group(text, text, uuid) from anon, public;
grant execute on function public.join_group(text, text, uuid) to authenticated;
