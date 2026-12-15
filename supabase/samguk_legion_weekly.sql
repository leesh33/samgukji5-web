-- ─────────────────────────────────────────────────────────────
-- 「삼국 한 턴」 · 📅 주간 랭킹 · ⚔ 복수전 — 영웅전 확장
-- 프로젝트: zdcdvjlssncsawpqsjwe (samguk_legions.sql 을 먼저 실행한 뒤 이 파일을 Run)
-- 다시 실행해도 안전(idempotent).
--
--   · public.samguk_battles.is_revenge  복수전으로 치른 판인가 (기본 false)
--   · public.samguk_legion_weekly(...)  이번 주(KST 월요일 00시 기준) 승점 순위
--         승점 = 승 × 3 + 패 × 1 + 복수전 승 × 2 · 동점이면 승수 → 전투력 순
--   · public.samguk_legion_revenge(...) 복수전 명단 — 내가 진 판(방어패·도전패)의 상대와
--         그 뒤에 되갚았는지 여부(revenged)
--   · public.samguk_battle_report(...)  기존 전적 RPC + p_revenge (마지막 인자, 기본 false)
--
--   주간 순위는 따로 표를 두지 않고 samguk_battles 의 created_at 으로 그때그때 센다
--   (한 판이 두 번 세어질 일이 없고, 지난 주 기록은 저절로 빠진다).
--   다른 앱 테이블(life_sim_*, pins, samguk_saves …)은 건드리지 않는다.
-- ─────────────────────────────────────────────────────────────

-- 1. 복수전 표시 컬럼 ─────────────────────────────────────────
alter table public.samguk_battles add column if not exists is_revenge boolean not null default false;

comment on column public.samguk_battles.is_revenge is '복수전으로 치른 판인가 — 주간 승점에서 승 1회당 +2점 더 센다';

create index if not exists samguk_battles_created_idx on public.samguk_battles (created_at);

-- 2. 전적 반영 — p_revenge 를 함께 받는다(옛 10인자 함수는 지운다) ──
drop function if exists public.samguk_battle_report(text, text, text, uuid, text, int, int, int, int, int);

create or replace function public.samguk_battle_report(
  p_device   text,
  p_key      text,
  p_kind     text,
  p_enemy    uuid,
  p_winner   text,
  p_atk      int default 0,
  p_def      int default 0,
  p_atk_loss int default 0,
  p_def_loss int default 0,
  p_rounds   int default 0,
  p_revenge  boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_mine  public.samguk_legions;
  v_foe   public.samguk_legions;
  v_key   text;
  v_new   uuid;
  v_win   boolean;
  v_kind  text;
begin
  select * into v_mine from public.samguk_legions where device_id = btrim(coalesce(p_device, '')) limit 1;
  if v_mine.id is null then
    return jsonb_build_object('ok', false, 'error', 'legion-not-found');
  end if;
  select * into v_foe from public.samguk_legions where id = p_enemy limit 1;
  if v_foe.id is null then
    return jsonb_build_object('ok', false, 'error', 'opponent-not-found');
  end if;
  if p_winner not in ('atk', 'def') then
    return jsonb_build_object('ok', false, 'error', 'bad-winner');
  end if;
  v_kind := case when p_kind = 'invasion' then 'invasion' else 'expedition' end;
  v_win  := (v_kind = 'invasion' and p_winner = 'def') or (v_kind = 'expedition' and p_winner = 'atk');
  v_key  := left(coalesce(nullif(btrim(p_key), ''), ''), 64);
  if length(v_key) < 6 then
    v_key := left('auto:' || v_mine.id::text || ':' || extract(epoch from now())::bigint || ':' || floor(random() * 100000)::text, 64);
  end if;

  insert into public.samguk_battles
    (battle_key, kind, atk_legion, def_legion, winner, reporter, atk_troops, def_troops, atk_loss, def_loss, rounds, is_revenge)
  values
    (v_key, v_kind,
     case when v_kind = 'invasion' then v_foe.id else v_mine.id end,
     case when v_kind = 'invasion' then v_mine.id else v_foe.id end,
     p_winner, btrim(coalesce(p_device, '')),
     least(60000, greatest(0, coalesce(p_atk, 0))), least(60000, greatest(0, coalesce(p_def, 0))),
     least(60000, greatest(0, coalesce(p_atk_loss, 0))), least(60000, greatest(0, coalesce(p_def_loss, 0))),
     least(99, greatest(0, coalesce(p_rounds, 0))), coalesce(p_revenge, false))
  on conflict (battle_key) do nothing
  returning id into v_new;

  if v_new is not null then
    if v_win then
      update public.samguk_legions set wins = wins + 1, updated_at = now() where id = v_mine.id returning * into v_mine;
      update public.samguk_legions set losses = losses + 1, updated_at = now() where id = v_foe.id returning * into v_foe;
    else
      update public.samguk_legions set losses = losses + 1, updated_at = now() where id = v_mine.id returning * into v_mine;
      update public.samguk_legions set wins = wins + 1, updated_at = now() where id = v_foe.id returning * into v_foe;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'applied', v_new is not null,
    'mine', public.samguk_legion_public(v_mine),
    'opponent', public.samguk_legion_public(v_foe)
  );
end;
$$;

-- 3. 이번 주 순위 ─────────────────────────────────────────────
create or replace function public.samguk_legion_weekly(
  p_device text default '',
  p_limit  int  default 20
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start timestamptz := date_trunc('week', (now() at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul';
  v_end   timestamptz := date_trunc('week', (now() at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul' + interval '7 days';
  v_week  text := to_char(date_trunc('week', (now() at time zone 'Asia/Seoul')), 'YYYY-MM-DD');
  v_lim   int  := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_mine  public.samguk_legions;
  v_list  jsonb;
  v_total int;
  v_me    jsonb;
begin
  select * into v_mine from public.samguk_legions where device_id = btrim(coalesce(p_device, '')) limit 1;

  with decided as (
    select b.winner, b.atk_legion, b.def_legion, b.is_revenge
      from public.samguk_battles b
     where b.created_at >= v_start and b.created_at < v_end
  ),
  tally as (
    select legion_id, sum(w) as wins, sum(l) as losses, sum(rv) as rev_wins
      from (
        select case when winner = 'atk' then atk_legion else def_legion end as legion_id,
               1 as w, 0 as l, case when is_revenge then 1 else 0 end as rv
          from decided
        union all
        select case when winner = 'atk' then def_legion else atk_legion end as legion_id,
               0 as w, 1 as l, 0 as rv
          from decided
      ) x
     where legion_id is not null
     group by legion_id
  ),
  ranked as (
    select l.id, l.nickname, l.faction_name, l.city_name, l.power, l.is_preset,
           t.wins, t.losses, t.rev_wins,
           (t.wins * 3 + t.losses * 1 + t.rev_wins * 2) as points,
           row_number() over (
             order by (t.wins * 3 + t.losses * 1 + t.rev_wins * 2) desc, t.wins desc, l.power desc, l.id
           ) as rank
      from tally t
      join public.samguk_legions l on l.id = t.legion_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'nickname', r.nickname, 'factionName', r.faction_name,
           'cityName', r.city_name, 'power', r.power, 'wins', r.wins,
           'losses', r.losses, 'revengeWins', r.rev_wins, 'points', r.points,
           'rank', r.rank, 'isPreset', r.is_preset) order by r.rank), '[]'::jsonb),
         (select count(*) from ranked),
         (select jsonb_build_object(
            'id', r.id, 'nickname', r.nickname, 'factionName', r.faction_name,
            'cityName', r.city_name, 'power', r.power, 'wins', r.wins,
            'losses', r.losses, 'revengeWins', r.rev_wins, 'points', r.points,
            'rank', r.rank, 'isPreset', r.is_preset)
            from ranked r where r.id = v_mine.id)
    into v_list, v_total, v_me
    from (select * from ranked order by rank limit v_lim) r;

  return jsonb_build_object(
    'ok', true,
    'week', v_week,
    'start', v_start,
    'end', v_end,
    'total', coalesce(v_total, 0),
    'list', coalesce(v_list, '[]'::jsonb),
    'mine', v_me
  );
end;
$$;

-- 4. 복수전 명단 ──────────────────────────────────────────────
create or replace function public.samguk_legion_revenge(
  p_device text default '',
  p_days   int  default 14,
  p_limit  int  default 6
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_mine  public.samguk_legions;
  v_days  int := least(greatest(coalesce(p_days, 14), 1), 60);
  v_lim   int := least(greatest(coalesce(p_limit, 6), 1), 12);
begin
  select * into v_mine from public.samguk_legions where device_id = btrim(coalesce(p_device, '')) limit 1;
  if v_mine.id is null then
    return jsonb_build_object('ok', false, 'error', 'legion-not-found', 'list', '[]'::jsonb);
  end if;

  return jsonb_build_object('ok', true, 'list', (
    with my_losses as (
      select b.id, b.created_at,
             case when b.def_legion = v_mine.id then 'defense' else 'challenge' end as kind,
             case when b.atk_legion = v_mine.id then b.def_legion else b.atk_legion end as foe_id
        from public.samguk_battles b
       where b.created_at >= now() - make_interval(days => v_days)
         and ((b.def_legion = v_mine.id and b.winner = 'atk')
           or (b.atk_legion = v_mine.id and b.winner = 'def'))
    ),
    latest as (
      select distinct on (foe_id) id, created_at, kind, foe_id
        from my_losses
       order by foe_id, created_at desc
    ),
    avenged as (
      select distinct case when b.atk_legion = v_mine.id then b.def_legion else b.atk_legion end as foe_id
        from public.samguk_battles b
       where b.created_at >= (select min(created_at) from latest)
         and ((b.def_legion = v_mine.id and b.winner = 'def')
           or (b.atk_legion = v_mine.id and b.winner = 'atk'))
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'battleId', t.id,
             'at', t.created_at,
             'kind', t.kind,
             'revenged', exists (select 1 from avenged a where a.foe_id = t.foe_id),
             'foe', public.samguk_legion_public(f)) order by t.created_at desc), '[]'::jsonb)
      from (select * from latest order by created_at desc limit v_lim) t
      join public.samguk_legions f on f.id = t.foe_id
  ));
end;
$$;

-- 5. 권한 — anon(publishable) 키로 RPC 만 ─────────────────────
grant execute on function public.samguk_battle_report(text, text, text, uuid, text, int, int, int, int, int, boolean) to anon, authenticated;
grant execute on function public.samguk_legion_weekly(text, int) to anon, authenticated;
grant execute on function public.samguk_legion_revenge(text, int, int) to anon, authenticated;
