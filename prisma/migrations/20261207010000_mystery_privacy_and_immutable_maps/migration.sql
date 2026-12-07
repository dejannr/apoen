ALTER TABLE daily_puzzles ADD COLUMN IF NOT EXISTS explanation TEXT NOT NULL DEFAULT '';

ALTER TABLE daily_puzzle_guesses DROP CONSTRAINT IF EXISTS daily_puzzle_guesses_content_check;
ALTER TABLE daily_puzzle_guesses ADD CONSTRAINT daily_puzzle_guesses_content_check CHECK (
  length(btrim(guess_text)) BETWEEN 1 AND 160 AND revealed_count BETWEEN 0 AND 400 AND
  reward >= 0 AND bonus_award >= 0 AND ((is_correct AND reward >= 0) OR (NOT is_correct AND reward=0))
);

DROP TRIGGER IF EXISTS map_versions_immutable ON map_versions;
DROP TRIGGER IF EXISTS map_territories_immutable ON map_territories;
DROP FUNCTION IF EXISTS guard_map_version_immutable();
DROP FUNCTION IF EXISTS guard_map_territory_immutable();
DROP FUNCTION IF EXISTS guard_daily_map_immutable();
CREATE OR REPLACE FUNCTION guard_map_version_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status='PUBLISHED' AND (to_jsonb(NEW)-'status'-'updated_at') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'updated_at') THEN RAISE EXCEPTION 'Published map version is immutable'; END IF;
  IF OLD.status='PUBLISHED' AND NEW.status<>OLD.status THEN RAISE EXCEPTION 'Published map version is immutable'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER map_versions_immutable BEFORE UPDATE OR DELETE ON map_versions FOR EACH ROW EXECUTE FUNCTION guard_map_version_immutable();

CREATE OR REPLACE FUNCTION guard_map_territory_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE version_status "MapVersionStatus"; version_id UUID;
BEGIN
  version_id := CASE WHEN TG_OP='DELETE' THEN OLD.map_version_id ELSE NEW.map_version_id END;
  SELECT status INTO version_status FROM map_versions WHERE id=version_id;
  IF version_status='PUBLISHED' THEN RAISE EXCEPTION 'Published map territory is immutable'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER map_territories_immutable BEFORE UPDATE OR DELETE ON map_territories FOR EACH ROW EXECUTE FUNCTION guard_map_territory_immutable();

CREATE OR REPLACE FUNCTION guard_mapped_puzzle_content() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sid UUID; st "SetStatus";
BEGIN
  sid := CASE WHEN TG_OP='DELETE' THEN OLD.daily_set_id ELSE NEW.daily_set_id END;
  SELECT status INTO st FROM daily_sets WHERE id=sid;
  IF st='PUBLISHED' THEN RAISE EXCEPTION 'Published mystery image is immutable'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS mapped_puzzle_immutable ON daily_puzzles;
CREATE TRIGGER mapped_puzzle_immutable BEFORE UPDATE OR DELETE ON daily_puzzles FOR EACH ROW EXECUTE FUNCTION guard_mapped_puzzle_content();

CREATE OR REPLACE FUNCTION guard_mapped_tile_content() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st "SetStatus";
BEGIN
  SELECT ds.status INTO st FROM daily_puzzles p JOIN daily_sets ds ON ds.id=p.daily_set_id WHERE p.id=CASE WHEN TG_OP='DELETE' THEN OLD.puzzle_id ELSE NEW.puzzle_id END;
  IF st='PUBLISHED' THEN RAISE EXCEPTION 'Published mystery tiles are immutable'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS mapped_tiles_immutable ON daily_puzzle_tiles;
CREATE TRIGGER mapped_tiles_immutable BEFORE UPDATE OR DELETE ON daily_puzzle_tiles FOR EACH ROW EXECUTE FUNCTION guard_mapped_tile_content();

DROP TRIGGER IF EXISTS award_events_append_only ON award_events;
CREATE TRIGGER award_events_append_only BEFORE UPDATE OR DELETE ON award_events FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
