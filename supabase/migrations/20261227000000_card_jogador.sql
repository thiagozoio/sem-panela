-- Coletinho: card do jogador.
-- 1) Foto e número da camisa de cada jogador; escudo e cor de destaque de cada pelada.
-- 2) Bucket público "cards" no Storage para as fotos e os escudos. Quem grava é só o servidor
--    (com a chave secreta), depois de conferir a permissão: o próprio jogador ou o organizador.
-- 3) group_vote_results: votos de craque e médias das notas dos jogos com a votação já fechada
--    (48 horas depois do início), para somar "vezes craque" e "nota média" no card.
-- Rode no SQL Editor do Supabase depois de 20261204000000_incentivo_votacao.sql.

alter table public.members
  add column if not exists shirt_number smallint check (shirt_number between 0 and 99),
  add column if not exists photo_url text check (char_length(photo_url) <= 500);

alter table public.groups
  add column if not exists crest_url text check (char_length(crest_url) <= 500),
  add column if not exists accent_color text check (accent_color ~ '^#[0-9a-fA-F]{6}$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cards', 'cards', true, 1048576, array['image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.group_vote_results(p_group_id uuid)
returns table (game_id uuid, starts_at timestamptz, member_id uuid, mvp_votes integer, rating_avg numeric, rating_votes integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member(p_group_id) then
    raise exception 'sem acesso';
  end if;
  return query
    with closed as (
      select g.id, g.starts_at from public.games g
      where g.group_id = p_group_id
        and g.canceled_at is null
        and g.starts_at + interval '48 hours' <= now()
    ),
    v as (
      select mv.game_id, mv.voted_id as member_id, count(*)::integer as votes
      from public.game_mvp_votes mv
      where mv.game_id in (select id from closed)
      group by mv.game_id, mv.voted_id
    ),
    r as (
      select gr.game_id, gr.rated_id as member_id, round(avg(gr.rating), 1) as avg, count(*)::integer as cnt
      from public.game_ratings gr
      where gr.game_id in (select id from closed)
      group by gr.game_id, gr.rated_id
    )
    select c.id, c.starts_at, coalesce(v.member_id, r.member_id),
           coalesce(v.votes, 0), r.avg, coalesce(r.cnt, 0)
    from v full join r on r.game_id = v.game_id and r.member_id = v.member_id
    join closed c on c.id = coalesce(v.game_id, r.game_id);
end;
$$;

revoke execute on function public.group_vote_results(uuid) from anon, public;
grant execute on function public.group_vote_results(uuid) to authenticated;
