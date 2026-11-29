-- Coletinho: "Desligar conta" do jogador (Jogadores > editar) e convite sem nome repetido.
-- Rode no SQL Editor do Supabase depois de 20261127000000_cancelar_jogo.sql.
--
-- Solta a conta (login) do cadastro do jogador: ele volta a aparecer como "sem conta", volta
-- para a lista de nomes do convite e pode receber um link pessoal novo. O histórico (presenças,
-- pagamentos, gols, notas, votos de craque, times) é todo do cadastro do jogador, não da conta,
-- então fica onde está.
--
-- Se a conta foi criada pelo próprio link pessoal e não serve para mais nada (não está em outro
-- grupo, não é dona nem admin), ela é apagada: o celular que estava com ela sai do app, e o
-- próximo link pessoal cria uma conta nova. Conta com e-mail ou Google só é desligada.
--
-- Não entra no histórico de alterações nem tem "Desfazer": religar uma conta é sempre pelo
-- convite ou por um link novo.

create or replace function public.unlink_member_account(p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.members;
  uid uuid;
begin
  select * into m from public.members where id = p_member_id for update;
  if m.id is null or not public.is_organizer(m.group_id) or not public.is_writable(m.group_id) then
    raise exception 'sem acesso';
  end if;
  if m.is_organizer then
    raise exception 'organizador: tire de organizador antes de desligar a conta';
  end if;
  uid := m.user_id;
  if uid is null then
    return;
  end if;

  update public.members set user_id = null where id = m.id;
  -- O link pessoal que já foi mandado para esse jogador deixa de valer.
  delete from public.member_links where member_id = m.id;

  if public.link_login_allowed(uid)
    and not exists (select 1 from public.members o where o.user_id = uid)
  then
    delete from auth.users where id = uid;
  end if;
end;
$$;

revoke execute on function public.unlink_member_account(uuid) from anon, public;
grant execute on function public.unlink_member_account(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Convite: quem escolhe "Não estou na lista" não pode entrar com o nome de um jogador
-- que já está no grupo (sem diferença de maiúsculas, acentos e espaços). Antes, "Conta de Teste"
-- virava um segundo jogador ao lado de "Conta de teste".
-- ---------------------------------------------------------------------------

create or replace function public.name_key(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(
    lower(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g')),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
    'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn'
  );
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

revoke execute on function public.name_key(text) from anon, public;
grant execute on function public.name_key(text) to authenticated;
revoke execute on function public.join_group(text, text, uuid) from anon, public;
grant execute on function public.join_group(text, text, uuid) to authenticated;
