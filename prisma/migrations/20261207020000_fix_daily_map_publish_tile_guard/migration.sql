CREATE OR REPLACE FUNCTION validate_daily_map_on_publish() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE assignment_count INTEGER; puzzle_count INTEGER; tile_count INTEGER; expected_tiles INTEGER;
BEGIN
  IF NEW.status='PUBLISHED' AND OLD.status<>'PUBLISHED' THEN
    IF NEW.map_version_id IS NULL OR NEW.rules_snapshot IS NULL THEN RAISE EXCEPTION 'Published map game requires a map version and rules snapshot'; END IF;
    SELECT count(*) INTO assignment_count FROM daily_territory_challenges WHERE daily_set_id=NEW.id;
    IF assignment_count<>8 OR EXISTS(SELECT 1 FROM challenges c LEFT JOIN daily_territory_challenges a ON a.challenge_id=c.id WHERE c.daily_set_id=NEW.id AND a.id IS NULL) THEN RAISE EXCEPTION 'Daily map requires one territory per each of eight challenges'; END IF;
    SELECT count(*),COALESCE(sum(tile_rows*tile_columns),0) INTO puzzle_count,expected_tiles FROM daily_puzzles WHERE daily_set_id=NEW.id;
    IF puzzle_count<>1 THEN RAISE EXCEPTION 'Daily map requires exactly one mystery image'; END IF;
    SELECT count(*) INTO tile_count FROM daily_puzzle_tiles t JOIN daily_puzzles p ON p.id=t.puzzle_id WHERE p.daily_set_id=NEW.id;
    IF tile_count<>expected_tiles THEN RAISE EXCEPTION 'Daily mystery image requires all private image tiles'; END IF;
  END IF;
  RETURN NEW;
END $$;
