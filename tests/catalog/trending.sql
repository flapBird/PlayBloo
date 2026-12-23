-- Run on an isolated PostgreSQL test database with migrations 00001–00016.
-- psql -v ON_ERROR_STOP=1 -f tests/catalog/trending.sql
BEGIN;
DO $$
DECLARE
  steady uuid := gen_random_uuid();
  rising uuid := gen_random_uuid();
  external_game uuid := gen_random_uuid();
  dormant uuid := gen_random_uuid();
  hidden uuid := gen_random_uuid();
  h bigint := floor(extract(epoch FROM now()) / 3600)::bigint;
  original_date timestamptz := '2026-01-01 00:00:00Z';
BEGIN
  ASSERT NOT has_table_privilege('anon', 'public.trending_games', 'SELECT');
  ASSERT NOT has_table_privilege('authenticated', 'public.game_launch_hours', 'SELECT');
  ASSERT NOT has_function_privilege('anon', 'public.increment_game_stat(uuid,text)', 'EXECUTE');
  ASSERT has_table_privilege('service_role', 'public.trending_games', 'SELECT');

  INSERT INTO games (id, title, slug, iframe_url, external_url, is_published, play_count, updated_at)
  VALUES (steady, 'steady', steady::text, '/game', NULL, true, 2000, original_date),
         (rising, 'rising', rising::text, '/game', NULL, true, 2, original_date),
         (external_game, 'external', external_game::text, ' ', 'https://example.org', true, 4, original_date),
         (dormant, 'dormant', dormant::text, '/game', NULL, true, 9000, original_date),
         (hidden, 'hidden', hidden::text, '/game', NULL, false, 0, original_date);
  ASSERT (SELECT trend_rank FROM trending_games WHERE id = dormant) <
         (SELECT trend_rank FROM trending_games WHERE id = rising), 'cold start';

  INSERT INTO game_launch_hours (game_id, hour_number, launches)
    VALUES (external_game, h-336, 900), (dormant, h-337, 10000), (hidden, h, 100000);
  PERFORM increment_game_stat(external_game, 'view');
  PERFORM increment_game_stat(external_game, 'play');
  PERFORM increment_game_stat(external_game, 'external_click');
  PERFORM increment_game_stat(hidden, 'play');
  PERFORM increment_game_stat(steady, 'external_click');
  PERFORM increment_game_stat(steady, 'play');
  PERFORM increment_game_stat(steady, 'play');
  ASSERT (SELECT count(*) = 1 AND sum(launches) = 1 FROM game_launch_hours WHERE game_id = external_game), 'slot reuse and no double count';
  ASSERT (SELECT play_count = 5 AND view_count = 1 AND external_click_count = 1 FROM games WHERE id = external_game);
  ASSERT (SELECT launches = 2 FROM game_launch_hours WHERE game_id = steady);
  ASSERT (SELECT play_count = 0 FROM games WHERE id = hidden);
  ASSERT NOT EXISTS (SELECT FROM trending_games WHERE id = hidden);

  -- Same daily count, but growth puts rising (0.5 + 0.24 + 0.2) above
  -- steady (0.5 + 0.3). The old dormant counter must not contribute.
  INSERT INTO game_launch_hours (game_id, hour_number, launches)
    VALUES (steady, h-23, 8), (steady, h-24, 90), (steady, h-168, 100),
           (rising, h-23, 10), (rising, h-167, 70);
  ASSERT (SELECT array_agg(id ORDER BY trend_rank) FROM trending_games
          WHERE id IN (steady, rising, external_game, dormant))
       = ARRAY[rising, steady, external_game, dormant], 'weighted chart';
  ASSERT NOT EXISTS (SELECT FROM games WHERE id IN (steady, rising, external_game, dormant, hidden)
                     AND updated_at <> original_date), 'sitemap lastmod unchanged';
  UPDATE games SET is_published = false WHERE id = rising;
  ASSERT NOT EXISTS (SELECT FROM trending_games WHERE id = rising);
  DELETE FROM games WHERE id = steady;
  ASSERT NOT EXISTS (SELECT FROM game_launch_hours WHERE game_id = steady);
END;
$$;
ROLLBACK;
