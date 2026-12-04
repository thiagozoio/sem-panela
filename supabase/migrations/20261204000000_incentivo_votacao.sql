-- Coletinho: incentivo para votar no craque e dar notas.
-- 1) Quem jogou só vê o resultado da votação (e as médias das notas) depois de votar
--    (e de dar notas). O organizador sempre vê; depois das 48 horas, todo mundo vê.
-- 2) game_vote_progress: "8 de 14 já votaram", sem mostrar em quem.
-- 3) Marcas nos jogos para os lembretes no celular saírem uma vez só.
-- Rode no SQL Editor do Supabase depois de 20261203000000_convite_volta_ao_grupo.sql.

alter table public.games
  add column if not exists vote_reminded_at timestamptz,
  add column if not exists vote_last_call_at timestamptz;

-- Quem chamou jogou, a votação está aberta e ele ainda não votou (ou não deu nota):
-- o resultado fica escondido para ele.
create or replace function public.vote_result_hidden(p_game_id uuid, p_kind text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select not public.is_organizer(public.game_group(p_game_id))
    and public.is_writable(public.game_group(p_game_id))
    and public.mvp_vote_open(p_game_id)
    and exists (
      select 1 from public.members m
      where m.group_id = public.game_group(p_game_id)
        and m.user_id = auth.uid() and m.active
        and public.played(p_game_id, m.id)
        and not (
          case when p_kind = 'notas' then
            exists (select 1 from public.game_ratings r where r.game_id = p_game_id and r.rater_id = m.id)
          else
            exists (select 1 from public.game_mvp_votes v where v.game_id = p_game_id and v.voter_id = m.id)
          end
        )
    );
$$;
revoke execute on function public.vote_result_hidden(uuid, text) from anon, public;
grant execute on function public.vote_result_hidden(uuid, text) to authenticated;

create or replace function public.game_mvp_summary(p_game_id uuid)
returns table (member_id uuid, votes integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member(public.game_group(p_game_id)) then
    raise exception 'sem acesso';
  end if;
  if public.vote_result_hidden(p_game_id, 'craque') then
    return;
  end if;
  return query
    select v.voted_id, count(*)::integer
    from public.game_mvp_votes v
    where v.game_id = p_game_id
    group by v.voted_id;
end;
$$;

create or replace function public.game_rating_summary(p_game_id uuid)
returns table (member_id uuid, average numeric, votes integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member(public.game_group(p_game_id)) then
    raise exception 'sem acesso';
  end if;
  if public.vote_result_hidden(p_game_id, 'notas') then
    return;
  end if;
  return query
    select r.rated_id, round(avg(r.rating), 1), count(*)::integer
    from public.game_ratings r
    where r.game_id = p_game_id
    group by r.rated_id;
end;
$$;

-- Quantas pessoas já votaram no craque e quantas já deram nota (só os números).
create or replace function public.game_vote_progress(p_game_id uuid)
returns table (mvp_voters integer, raters integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member(public.game_group(p_game_id)) then
    raise exception 'sem acesso';
  end if;
  return query
    select
      (select count(*)::integer from public.game_mvp_votes v where v.game_id = p_game_id),
      (select count(distinct r.rater_id)::integer from public.game_ratings r where r.game_id = p_game_id);
end;
$$;

revoke execute on function public.game_mvp_summary(uuid) from anon, public;
revoke execute on function public.game_rating_summary(uuid) from anon, public;
revoke execute on function public.game_vote_progress(uuid) from anon, public;
grant execute on function public.game_mvp_summary(uuid) to authenticated;
grant execute on function public.game_rating_summary(uuid) to authenticated;
grant execute on function public.game_vote_progress(uuid) to authenticated;
