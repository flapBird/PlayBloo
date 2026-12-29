-- Click-to-load Play overlay for heavy WebGL embeds (games.click_to_load).
-- Editable from the admin game editor so future heavy games do not need a
-- code change. Safe to run more than once.
ALTER TABLE games ADD COLUMN IF NOT EXISTS click_to_load BOOLEAN NOT NULL DEFAULT false;

UPDATE games
SET click_to_load = true
WHERE slug IN ('skittering-pines', 'eyebrow-salon-simulator', 'muterin-jakarta');
