CREATE TYPE "MapVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED');
CREATE TYPE "AwardSourceType" AS ENUM ('CHALLENGE', 'MYSTERY');

CREATE TABLE map_versions (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  outline_geojson JSONB NOT NULL,
  source TEXT NOT NULL,
  license TEXT NOT NULL,
  attribution TEXT NOT NULL,
  status "MapVersionStatus" NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(name, version)
);
CREATE TABLE map_territories (
  id UUID PRIMARY KEY,
  map_version_id UUID NOT NULL REFERENCES map_versions(id) ON DELETE RESTRICT,
  city_name TEXT NOT NULL,
  area_label TEXT NOT NULL,
  latitude DECIMAL(9,6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DECIMAL(9,6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  geometry JSONB NOT NULL,
  display_order INTEGER NOT NULL CHECK (display_order > 0),
  UNIQUE(map_version_id, city_name),
  UNIQUE(id, map_version_id)
);

ALTER TABLE daily_sets ADD COLUMN map_version_id UUID REFERENCES map_versions(id) ON DELETE RESTRICT;
ALTER TABLE daily_sets ADD COLUMN rules_snapshot JSONB;
ALTER TABLE attempts ADD COLUMN joker_multiplier INTEGER NOT NULL DEFAULT 2 CHECK(joker_multiplier BETWEEN 1 AND 5);
ALTER TABLE attempts ADD COLUMN base_award INTEGER CHECK(base_award IS NULL OR base_award >= 0);
ALTER TABLE attempts ADD COLUMN total_award INTEGER CHECK(total_award IS NULL OR total_award >= 0);
ALTER TABLE attempts ADD COLUMN start_request_id UUID;
CREATE UNIQUE INDEX attempts_user_start_request_key ON attempts(user_id,start_request_id);

CREATE TABLE daily_territory_challenges (
  id UUID PRIMARY KEY,
  daily_set_id UUID NOT NULL REFERENCES daily_sets(id) ON DELETE RESTRICT,
  territory_id UUID NOT NULL REFERENCES map_territories(id) ON DELETE RESTRICT,
  challenge_id UUID NOT NULL UNIQUE REFERENCES challenges(id) ON DELETE RESTRICT,
  UNIQUE(daily_set_id, territory_id),
  UNIQUE(daily_set_id, challenge_id)
);
CREATE INDEX map_territories_version_order_idx ON map_territories(map_version_id,display_order);

ALTER TABLE daily_puzzles ADD COLUMN tile_rows INTEGER NOT NULL DEFAULT 8 CHECK(tile_rows BETWEEN 1 AND 20);
ALTER TABLE daily_puzzles ADD COLUMN tile_columns INTEGER NOT NULL DEFAULT 10 CHECK(tile_columns BETWEEN 1 AND 20);
ALTER TABLE daily_puzzles ADD COLUMN reveal_order JSONB NOT NULL DEFAULT '[]';
CREATE TABLE daily_puzzle_tiles (
  id UUID PRIMARY KEY,
  puzzle_id UUID NOT NULL REFERENCES daily_puzzles(id) ON DELETE RESTRICT,
  tile_index INTEGER NOT NULL CHECK(tile_index >= 0),
  mime_type TEXT NOT NULL CHECK(mime_type IN ('image/webp','image/png','image/jpeg')),
  bytes BYTEA NOT NULL,
  sha256 TEXT NOT NULL,
  UNIQUE(puzzle_id,tile_index),
  UNIQUE(id,puzzle_id)
);

ALTER TABLE daily_player_states ADD COLUMN completed_count INTEGER NOT NULL DEFAULT 0 CHECK(completed_count BETWEEN 0 AND 8);
ALTER TABLE daily_player_states ADD COLUMN base_earned INTEGER NOT NULL DEFAULT 0 CHECK(base_earned >= 0);
ALTER TABLE daily_player_states ADD COLUMN joker_used_count INTEGER NOT NULL DEFAULT 0 CHECK(joker_used_count >= 0);
ALTER TABLE daily_player_states ADD COLUMN mystery_solved_at TIMESTAMPTZ;
ALTER TABLE daily_player_states ADD COLUMN mystery_bonus INTEGER NOT NULL DEFAULT 0 CHECK(mystery_bonus >= 0);
ALTER TABLE daily_player_states ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;

DROP INDEX daily_puzzle_guesses_user_id_daily_set_id_key;
ALTER TABLE daily_puzzle_guesses ADD COLUMN normalized_guess TEXT;
ALTER TABLE daily_puzzle_guesses ADD COLUMN request_id UUID;
ALTER TABLE daily_puzzle_guesses ADD COLUMN completed_count_snapshot INTEGER CHECK(completed_count_snapshot BETWEEN 0 AND 8);
ALTER TABLE daily_puzzle_guesses ADD COLUMN bonus_award INTEGER NOT NULL DEFAULT 0 CHECK(bonus_award >= 0);
CREATE UNIQUE INDEX daily_puzzle_guesses_request_key ON daily_puzzle_guesses(user_id,daily_set_id,request_id);
CREATE INDEX daily_puzzle_guesses_recent_idx ON daily_puzzle_guesses(user_id,daily_set_id,attempted_at DESC);

CREATE TABLE award_events (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  daily_set_id UUID NOT NULL REFERENCES daily_sets(id) ON DELETE RESTRICT,
  source_type "AwardSourceType" NOT NULL,
  source_id UUID NOT NULL,
  base_amount INTEGER NOT NULL CHECK(base_amount >= 0),
  total_amount INTEGER NOT NULL CHECK(total_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(source_type,source_id)
);
CREATE INDEX award_events_user_season_idx ON award_events(user_id,season_id);
ALTER TABLE banknotes ADD COLUMN award_event_id UUID REFERENCES award_events(id) ON DELETE RESTRICT;
ALTER TABLE banknotes ADD COLUMN ordinal INTEGER NOT NULL DEFAULT 1 CHECK(ordinal > 0);
CREATE UNIQUE INDEX banknotes_award_event_ordinal_key ON banknotes(award_event_id,ordinal);
ALTER TABLE banknotes DROP CONSTRAINT banknotes_origin_check;
ALTER TABLE banknotes DROP CONSTRAINT banknotes_source_owner_check;
ALTER TABLE banknotes ADD CONSTRAINT banknotes_origin_check CHECK (num_nonnulls(attempt_id,puzzle_guess_id,award_event_id)=1 AND issue_no >= 1);
ALTER TABLE banknotes ADD CONSTRAINT banknotes_source_owner_check CHECK (
  (attempt_id IS NOT NULL AND puzzle_guess_id IS NULL AND award_event_id IS NULL) OR
  (attempt_id IS NULL AND puzzle_guess_id IS NOT NULL AND award_event_id IS NULL) OR
  (attempt_id IS NULL AND puzzle_guess_id IS NULL AND award_event_id IS NOT NULL)
);

CREATE OR REPLACE FUNCTION validate_banknote_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a attempts%ROWTYPE; g daily_puzzle_guesses%ROWTYPE; e award_events%ROWTYPE;
BEGIN
  IF NEW.denomination NOT IN (10,20,50,100,200,500,1000,2000,5000) THEN RAISE EXCEPTION 'Invalid banknote denomination'; END IF;
  IF NEW.award_event_id IS NOT NULL THEN
    SELECT * INTO e FROM award_events WHERE id=NEW.award_event_id;
    IF e.id IS NULL OR e.user_id<>NEW.user_id OR e.season_id<>NEW.season_id THEN RAISE EXCEPTION 'Banknote does not match award event'; END IF;
    IF (e.source_type='CHALLENGE' AND NOT EXISTS(SELECT 1 FROM attempts WHERE id=e.source_id AND user_id=e.user_id AND season_id=e.season_id AND status<>'ACTIVE' AND final_reward=e.base_amount)) OR
       (e.source_type='MYSTERY' AND NOT EXISTS(SELECT 1 FROM daily_puzzle_guesses WHERE id=e.source_id AND user_id=e.user_id AND season_id=e.season_id AND is_correct AND bonus_award=e.base_amount)) THEN RAISE EXCEPTION 'Award source does not match event'; END IF;
  ELSIF NEW.attempt_id IS NOT NULL THEN
    SELECT * INTO a FROM attempts WHERE id=NEW.attempt_id;
    IF a.id IS NULL OR a.status='ACTIVE' OR a.final_reward<>NEW.denomination OR a.user_id<>NEW.user_id OR a.season_id<>NEW.season_id OR NEW.issue_no>(CASE WHEN a.joker_used THEN a.joker_multiplier ELSE 1 END) THEN RAISE EXCEPTION 'Banknote does not match completed attempt'; END IF;
  ELSE
    SELECT * INTO g FROM daily_puzzle_guesses WHERE id=NEW.puzzle_guess_id;
    IF g.id IS NULL OR NOT g.is_correct OR g.reward<>NEW.denomination OR g.user_id<>NEW.user_id OR g.season_id<>NEW.season_id OR NEW.issue_no<>1 THEN RAISE EXCEPTION 'Banknote does not match correct picture guess'; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION verify_award_event_total() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_id UUID; expected INTEGER; actual BIGINT;
BEGIN
  event_id := CASE WHEN TG_TABLE_NAME='award_events' THEN NEW.id ELSE NEW.award_event_id END;
  IF event_id IS NULL THEN RETURN NULL; END IF;
  SELECT total_amount INTO expected FROM award_events WHERE id=event_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COALESCE(sum(denomination),0) INTO actual FROM banknotes WHERE award_event_id=event_id;
  IF actual<>expected THEN RAISE EXCEPTION 'Award event banknote total mismatch'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER award_event_total_on_event AFTER INSERT ON award_events DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_award_event_total();
CREATE CONSTRAINT TRIGGER award_event_total_on_note AFTER INSERT ON banknotes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_award_event_total();

CREATE OR REPLACE FUNCTION guard_daily_map_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status='PUBLISHED' AND (to_jsonb(NEW)-'status'-'updated_at') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'updated_at') THEN RAISE EXCEPTION 'Published map version is immutable'; END IF;
  IF OLD.status='PUBLISHED' AND NEW.status<>OLD.status THEN RAISE EXCEPTION 'Published map version is immutable'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER map_versions_immutable BEFORE UPDATE OR DELETE ON map_versions FOR EACH ROW EXECUTE FUNCTION guard_daily_map_immutable();
CREATE TRIGGER map_territories_immutable BEFORE UPDATE OR DELETE ON map_territories FOR EACH ROW EXECUTE FUNCTION guard_daily_map_immutable();

CREATE OR REPLACE FUNCTION guard_daily_set_map_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE set_id UUID; set_status "SetStatus"; version_id UUID;
BEGIN
  set_id := CASE WHEN TG_OP='DELETE' THEN OLD.daily_set_id ELSE NEW.daily_set_id END;
  SELECT status,map_version_id INTO set_status,version_id FROM daily_sets WHERE id=set_id FOR UPDATE;
  IF set_status='PUBLISHED' THEN RAISE EXCEPTION 'Published daily map assignment is immutable'; END IF;
  IF TG_OP<>'DELETE' AND (SELECT map_version_id FROM map_territories WHERE id=NEW.territory_id) IS DISTINCT FROM version_id THEN RAISE EXCEPTION 'Territory map version does not match daily set'; END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER daily_territory_challenges_guard BEFORE INSERT OR UPDATE OR DELETE ON daily_territory_challenges FOR EACH ROW EXECUTE FUNCTION guard_daily_set_map_assignment();

CREATE OR REPLACE FUNCTION validate_daily_map_on_publish() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE assignment_count INTEGER; tile_count INTEGER; expected_tiles INTEGER;
BEGIN
  IF NEW.status='PUBLISHED' AND OLD.status<>'PUBLISHED' THEN
    IF NEW.map_version_id IS NULL OR NEW.rules_snapshot IS NULL THEN RAISE EXCEPTION 'Published map game requires a map version and rules snapshot'; END IF;
    SELECT count(*) INTO assignment_count FROM daily_territory_challenges WHERE daily_set_id=NEW.id;
    IF assignment_count<>8 OR EXISTS(SELECT 1 FROM challenges c LEFT JOIN daily_territory_challenges a ON a.challenge_id=c.id WHERE c.daily_set_id=NEW.id AND a.id IS NULL) THEN RAISE EXCEPTION 'Daily map requires one territory per each of eight challenges'; END IF;
    SELECT count(*),max(tile_rows*tile_columns) INTO tile_count,expected_tiles FROM daily_puzzles WHERE daily_set_id=NEW.id;
    IF tile_count IS NULL OR tile_count<>expected_tiles THEN RAISE EXCEPTION 'Daily mystery image requires all private image tiles'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER daily_map_publish_guard BEFORE UPDATE OF status ON daily_sets FOR EACH ROW EXECUTE FUNCTION validate_daily_map_on_publish();

ALTER TABLE daily_puzzle_tiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON daily_puzzle_tiles FROM PUBLIC;
