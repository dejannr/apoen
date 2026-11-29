CREATE OR REPLACE FUNCTION guard_user_city_selection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.city_key IS NOT NULL AND (NEW.city IS DISTINCT FROM OLD.city OR NEW.city_key IS DISTINCT FROM OLD.city_key) THEN
    RAISE EXCEPTION 'User city selection cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_city_selection_guard BEFORE UPDATE OF city,city_key ON users FOR EACH ROW EXECUTE FUNCTION guard_user_city_selection();
