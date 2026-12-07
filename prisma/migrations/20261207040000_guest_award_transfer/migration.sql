CREATE OR REPLACE FUNCTION guard_award_event_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE'
     AND current_setting('apoen.allow_guest_transfer', true)='on'
     AND NEW.id=OLD.id
     AND NEW.season_id=OLD.season_id
     AND NEW.daily_set_id=OLD.daily_set_id
     AND NEW.source_type=OLD.source_type
     AND NEW.source_id=OLD.source_id
     AND NEW.base_amount=OLD.base_amount
     AND NEW.total_amount=OLD.total_amount
     AND NEW.created_at=OLD.created_at
     AND NEW.user_id<>OLD.user_id
     AND EXISTS(SELECT 1 FROM users WHERE id=OLD.user_id AND is_guest=true)
     AND EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id AND is_guest=false)
     AND ((NEW.source_type='CHALLENGE' AND EXISTS(SELECT 1 FROM attempts WHERE id=NEW.source_id AND user_id=NEW.user_id))
       OR (NEW.source_type='MYSTERY' AND EXISTS(SELECT 1 FROM daily_puzzle_guesses WHERE id=NEW.source_id AND user_id=NEW.user_id)))
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Award ledger is append-only except for guest progress transfer';
END $$;
DROP TRIGGER IF EXISTS award_events_append_only ON award_events;
CREATE TRIGGER award_events_append_only BEFORE UPDATE OR DELETE ON award_events FOR EACH ROW EXECUTE FUNCTION guard_award_event_transfer();

CREATE OR REPLACE FUNCTION guard_banknote_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE'
     AND current_setting('apoen.allow_guest_transfer', true)='on'
     AND NEW.attempt_id IS NOT DISTINCT FROM OLD.attempt_id
     AND NEW.puzzle_guess_id IS NOT DISTINCT FROM OLD.puzzle_guess_id
     AND NEW.award_event_id IS NOT DISTINCT FROM OLD.award_event_id
     AND NEW.issue_no=OLD.issue_no
     AND NEW.season_id=OLD.season_id
     AND NEW.denomination=OLD.denomination
     AND NEW.earned_at=OLD.earned_at
     AND EXISTS(SELECT 1 FROM users WHERE id=OLD.user_id AND is_guest=true)
     AND EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id AND is_guest=false)
     AND ((NEW.attempt_id IS NOT NULL AND EXISTS(SELECT 1 FROM attempts WHERE id=NEW.attempt_id AND user_id=NEW.user_id))
       OR (NEW.puzzle_guess_id IS NOT NULL AND EXISTS(SELECT 1 FROM daily_puzzle_guesses WHERE id=NEW.puzzle_guess_id AND user_id=NEW.user_id))
       OR (NEW.award_event_id IS NOT NULL AND EXISTS(SELECT 1 FROM award_events WHERE id=NEW.award_event_id AND user_id=NEW.user_id)))
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Ledger and audit records are append-only';
END $$;
