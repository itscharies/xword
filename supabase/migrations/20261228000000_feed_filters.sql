-- The home feed's Sources/Type/Size filters used to be applied in the
-- browser, to whatever week of rows the feed had already sent. A narrow
-- filter — "Following", when nobody followed has published in months —
-- then meant clicking Show more through week after week of rows that were
-- fetched only to be thrown away. Filter in the query instead, so every
-- page comes back full of matches whatever the filter.
--
-- Three new, optional arguments (null = no filter on that axis):
--   p_sources  which syndicated sources to include. An empty array means no
--              syndicated puzzles at all (a community-only view). The client
--              folds both the paper chips and the Crossword/Cryptic type
--              into this list, since a syndicated puzzle's type is a
--              property of its source.
--   p_cryptic  community puzzles only: true = cryptics, false = the rest.
--   p_sizes    'xl' | 'large' | 'midi' | 'mini', by the grid's longer side.
--
-- Size is the one that needs the grid. Mirrors sizeOfDims() in
-- src/lib/sources.ts — the two must stay in lockstep. `data` is
-- client-written jsonb for community puzzles, so junk degrades to null
-- (matches no size) rather than throwing and taking the feed down.
create or replace function puzzle_size(p_data jsonb)
returns text language plpgsql immutable as $$
declare
  side int;
begin
  side := greatest(
    coalesce((p_data->>'width')::int, 0),
    coalesce((p_data->>'height')::int, 0));
  -- Older rows without explicit dimensions: fall back to the grid itself.
  if side = 0 then
    side := greatest(
      jsonb_array_length(p_data->'grid'),
      jsonb_array_length(p_data->'grid'->0));
  end if;
  return case
    when side is null or side <= 0 then null
    when side <= 7 then 'mini'
    when side <= 12 then 'midi'
    when side <= 18 then 'large'
    else 'xl'
  end;
exception when others then
  return null;
end;
$$;

grant execute on function puzzle_size to anon, authenticated;

-- Syndicated puzzles are the bulk of the feed and their `data` is large
-- (toasted), so reading the size off it for every row on every filtered
-- request would be the slow part. Store it once per row instead; Postgres
-- keeps it in step with `data` on every insert and update.
alter table syndicated_puzzles
  add column if not exists size text generated always as (puzzle_size(data)) stored;

-- New arguments change the signature, which `create or replace` would turn
-- into a second overload rather than a replacement — drop and recreate
-- (transactional, so the feed never observes the gap). The new arguments
-- all default to null, so a front end that predates them keeps working, and
-- the new front end falls back to filtering in the browser when it meets a
-- backend that predates this migration: apply it before or after shipping.
drop function if exists list_archive_feed(
  boolean, double precision, smallint, double precision, text, int, date, boolean);

create function list_archive_feed(
  p_include_following boolean default true,
  p_cursor_neg_date double precision default null,
  p_cursor_kind smallint default null,
  p_cursor_tie double precision default null,
  p_cursor_id text default null,
  p_page_size int default 24,
  p_viewer_date date default current_date,
  p_include_mine boolean default true,
  p_sources text[] default null,
  p_cryptic boolean default null,
  p_sizes text[] default null
) returns table (
  kind smallint,
  item_id text,
  iso_date date,
  title text,
  source text,
  weekday text,
  author text,
  author_id uuid,
  completions int,
  neg_date double precision,
  tie double precision,
  puzzle_type text,
  mutual_progress jsonb,
  pattern text
) language sql stable as $$
  with merged as (
    select
      0::smallint as kind,
      p.id::text as item_id,
      d.pub_date as iso_date,
      p.title,
      null::text as source,
      null::text as weekday,
      null::text as author, -- community puzzles show their author's profile, hydrated by author_id
      p.author_id,
      p.completions,
      -extract(epoch from d.pub_date) as neg_date,
      -extract(epoch from p.created_at) as tie,
      community_puzzle_type(p.data) as puzzle_type
    from puzzles p
    cross join lateral (select puzzle_publish_date(p.data, p.created_at) as pub_date) d
    where d.pub_date <= p_viewer_date -- scheduled-ahead puzzles stay out until their day
      -- Others' rows are already narrowed by RLS to solvable ones. Own rows
      -- come back in every visibility tier, so keep drafts out here — they
      -- aren't solvable and route to the Builder, not the Solver.
      and ((p.author_id <> auth.uid() and p_include_following)
        or (p.author_id = auth.uid() and p_include_mine and p.visibility <> 'draft'))
      and (p_cryptic is null or (community_puzzle_type(p.data) = 'cryptic') = p_cryptic)
      and (p_sizes is null or puzzle_size(p.data) = any(p_sizes))
    union all
    select
      1::smallint as kind,
      s.source || ':' || s.puzzle_date as item_id,
      s.iso_date,
      s.title,
      s.source,
      s.weekday,
      s.author,
      null::uuid as author_id,
      null::int as completions,
      -extract(epoch from s.iso_date) as neg_date,
      s.source_priority::double precision as tie,
      null::text as puzzle_type -- syndicated type derives from `source` client-side
    from syndicated_puzzles s
    where s.iso_date <= p_viewer_date -- never leak a puzzle fetched ahead of its publish date
      and (p_sources is null or s.source = any(p_sources))
      and (p_sizes is null or s.size = any(p_sizes))
  ),
  page as (
    select * from merged
    where p_cursor_neg_date is null
       or (merged.neg_date, merged.kind, merged.tie, merged.item_id)
          > (p_cursor_neg_date, p_cursor_kind, p_cursor_tie, p_cursor_id)
    order by merged.neg_date, merged.kind, merged.tie, merged.item_id
    limit p_page_size
  )
  select
    page.kind,
    page.item_id,
    page.iso_date,
    page.title,
    page.source,
    page.weekday,
    page.author,
    page.author_id,
    page.completions,
    page.neg_date,
    page.tie,
    page.puzzle_type,
    coalesce(
      (select jsonb_agg(to_jsonb(mp.*))
       from list_mutual_progress(
         case when page.kind = 0 then page.item_id::uuid end,
         case when page.kind = 1 then page.source end,
         case when page.kind = 1 then split_part(page.item_id, ':', 2) end) mp),
      '[]'::jsonb) as mutual_progress,
    -- Only the page's rows pay for this: the pattern is read off `data`
    -- after pagination, by primary key, not computed across the whole feed.
    case
      when page.kind = 0 then
        (select puzzle_pattern(p.data) from puzzles p where p.id = page.item_id::uuid)
      else
        (select puzzle_pattern(s.data) from syndicated_puzzles s
         where s.source = page.source and s.puzzle_date = split_part(page.item_id, ':', 2))
    end as pattern
  from page
  order by page.neg_date, page.kind, page.tie, page.item_id;
$$;

grant execute on function list_archive_feed to anon, authenticated;
