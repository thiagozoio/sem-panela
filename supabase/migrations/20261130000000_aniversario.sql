-- Coletinho: aniversário dos jogadores (só dia e mês, sem o ano, para não expor a idade).
-- Rode no SQL Editor do Supabase depois de 20261129000000_desligar_conta.sql.
--
-- O jogador coloca o aniversário no Perfil (vale para todas as peladas dele) e o organizador
-- pode colocar ou corrigir em Jogadores > editar. A turma vê o card "Semana de aniversário"
-- na aba Jogo e recebe um aviso no celular no dia.

alter table public.members
  add column if not exists birth_day smallint,
  add column if not exists birth_month smallint;

alter table public.members drop constraint if exists members_birthday_check;
alter table public.members add constraint members_birthday_check check (
  (birth_day is null and birth_month is null)
  or (
    birth_month between 1 and 12
    and birth_day between 1 and (case when birth_month = 2 then 29 when birth_month in (4, 6, 9, 11) then 30 else 31 end)
  )
);

-- O organizador edita pelo app (a regra "jogador: organizador edita" continua valendo).
grant update (birth_day, birth_month) on public.members to authenticated;

-- O próprio jogador muda o aniversário dele em todas as peladas de uma vez (Perfil).
create or replace function public.set_my_birthday(p_day smallint, p_month smallint) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  if (p_day is null) <> (p_month is null) then
    raise exception 'informe dia e mês';
  end if;
  update public.members set birth_day = p_day, birth_month = p_month where user_id = auth.uid();
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.set_my_birthday(smallint, smallint) from anon, public;
grant execute on function public.set_my_birthday(smallint, smallint) to authenticated;

-- Quem já colocou o aniversário e entra numa pelada nova (convite ou link) leva a data junto.
create or replace function public.member_inherit_birthday() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is not null and new.birth_day is null
     and (tg_op = 'INSERT' or old.user_id is distinct from new.user_id) then
    select m.birth_day, m.birth_month into new.birth_day, new.birth_month
    from public.members m
    where m.user_id = new.user_id and m.id <> new.id and m.birth_day is not null
    order by m.created_at desc
    limit 1;
  end if;
  return new;
end;
$$;
revoke execute on function public.member_inherit_birthday() from anon, public, authenticated;

drop trigger if exists members_inherit_birthday on public.members;
create trigger members_inherit_birthday
  before insert or update of user_id on public.members
  for each row execute function public.member_inherit_birthday();
