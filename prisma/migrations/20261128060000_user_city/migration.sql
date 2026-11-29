ALTER TABLE users ADD COLUMN city TEXT;
ALTER TABLE users ADD COLUMN city_key TEXT;
CREATE INDEX users_city_key_idx ON users(city_key);
ALTER TABLE users ADD CONSTRAINT users_city_pair_check CHECK (
  (city IS NULL AND city_key IS NULL) OR
  (city IS NOT NULL AND city_key IS NOT NULL AND length(btrim(city)) BETWEEN 2 AND 60 AND city_key ~ '^[a-z0-9 ]{2,60}$')
);
