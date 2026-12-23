-- Apply before deploying the readers. No backfill: lifetime counts do not
-- tell us when a launch took place. No game metadata or timestamps change.
BEGIN;

CREATE TABLE IF NOT EXISTS public.game_launch_hours (
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  hour_number bigint NOT NULL,
  slot smallint GENERATED ALWAYS AS ((hour_number % 336)::smallint) STORED,
  launches bigint NOT NULL DEFAULT 1,
  PRIMARY KEY (game_id, slot)
);
ALTER TABLE public.game_launch_hours ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.game_launch_hours FROM PUBLIC, anon, authenticated, service_role;

-- Same signature and lifetime counters as 00005. External launches can
-- report both events, so only one event per play mode feeds the chart.
CREATE OR REPLACE FUNCTION public.increment_game_stat(p_game_id uuid, p_stat text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  count_launch boolean;
BEGIN
  IF p_stat = 'view' THEN
    UPDATE public.games SET view_count = view_count + 1 WHERE id = p_game_id AND is_published;
    RETURN;
  ELSIF p_stat = 'play' THEN
    UPDATE public.games SET play_count = play_count + 1 WHERE id = p_game_id AND is_published
      RETURNING NULLIF(btrim(iframe_url), '') IS NOT NULL INTO count_launch;
  ELSIF p_stat = 'external_click' THEN
    UPDATE public.games SET external_click_count = external_click_count + 1 WHERE id = p_game_id AND is_published
      RETURNING NULLIF(btrim(iframe_url), '') IS NULL AND
        COALESCE(NULLIF(btrim(external_url), ''), NULLIF(btrim(original_game_url), ''),
                 NULLIF(btrim(official_website_url), '')) IS NOT NULL INTO count_launch;
  ELSE
    RAISE EXCEPTION 'Unsupported stat type';
  END IF;

  IF count_launch THEN
    INSERT INTO public.game_launch_hours AS h (game_id, hour_number)
      VALUES (p_game_id, floor(extract(epoch FROM clock_timestamp()) / 3600)::bigint)
    ON CONFLICT (game_id, slot) DO UPDATE SET
      launches = CASE WHEN h.hour_number = excluded.hour_number THEN h.launches + 1 ELSE 1 END,
      hour_number = excluded.hour_number;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.increment_game_stat(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_game_stat(uuid, text) TO service_role;

-- Rank before filtering or paginating. Keep games.id directly in the view
-- for PostgREST's embedded game_categories relationship. Only the service
-- role can query the view. Clients never need the raw hourly counters.
CREATE OR REPLACE VIEW public.trending_games AS
WITH recent AS (
  SELECT game_id, launches, floor(extract(epoch FROM now()) / 3600)::bigint - hour_number AS age
  FROM public.game_launch_hours
), totals AS (
  SELECT game_id,
    sum(launches) FILTER (WHERE age < 24) AS day_plays,
    sum(launches) FILTER (WHERE age < 168) AS week_plays,
    greatest(sum(CASE WHEN age < 168 THEN launches ELSE -launches END), 0) AS growth
  FROM recent
  WHERE age BETWEEN 0 AND 335
  GROUP BY game_id
), scores AS (
  SELECT g.id,
    coalesce(0.5 * day_plays / nullif(max(day_plays) OVER (), 0), 0) +
    coalesce(0.3 * week_plays / nullif(max(week_plays) OVER (), 0), 0) +
    coalesce(0.2 * growth / nullif(max(growth) OVER (), 0), 0) AS score
  FROM public.games g JOIN totals ON totals.game_id = g.id
  WHERE g.is_published
)
SELECT g.*, row_number() OVER (ORDER BY coalesce(s.score, 0) DESC, g.play_count DESC, g.id) AS trend_rank
FROM public.games g LEFT JOIN scores s ON s.id = g.id
WHERE g.is_published;

REVOKE ALL ON public.trending_games FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.trending_games TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
