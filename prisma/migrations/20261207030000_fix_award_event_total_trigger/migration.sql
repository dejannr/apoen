CREATE OR REPLACE FUNCTION verify_award_event_total() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_id UUID; expected INTEGER; actual BIGINT;
BEGIN
  IF TG_TABLE_NAME='award_events' THEN
    event_id := NEW.id;
  ELSE
    event_id := NEW.award_event_id;
  END IF;
  IF event_id IS NULL THEN RETURN NULL; END IF;
  SELECT total_amount INTO expected FROM award_events WHERE id=event_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COALESCE(sum(denomination),0) INTO actual FROM banknotes WHERE award_event_id=event_id;
  IF actual<>expected THEN RAISE EXCEPTION 'Award event banknote total mismatch'; END IF;
  RETURN NULL;
END $$;
