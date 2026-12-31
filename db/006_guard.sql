-- Watching the guard: is somebody at the post, are they moving, and was the patrol walked?

-- A guard's post, or a stop on the patrol. Each is a shape on one camera's picture.
CREATE TABLE places (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  camera_id   text NOT NULL REFERENCES cameras,
  kind        text NOT NULL CHECK (kind IN ('post', 'stop')),
  name        text NOT NULL,
  zone        jsonb NOT NULL,
  still_after integer CHECK (still_after BETWEEN 15 AND 3600),  -- seconds a guard may go without moving
  away_after  integer CHECK (away_after BETWEEN 15 AND 3600),   -- seconds the post may be empty
  stay        integer CHECK (stay BETWEEN 1 AND 600),           -- seconds a patrol must spend at a stop
  picture     bytea,        -- the newest picture of a post. Replaced every 20 seconds
  removed_at  timestamptz,  -- hidden, not deleted, so old reports still make sense
  CHECK ((kind = 'post') = (still_after IS NOT NULL AND away_after IS NOT NULL)),
  CHECK ((kind = 'stop') = (stay IS NOT NULL))
);

-- When the camera could see a place, and when somebody was there. The camera service writes both.
CREATE TABLE looks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_id integer NOT NULL REFERENCES places,
  started_at timestamptz NOT NULL,
  until_at timestamptz NOT NULL
);
CREATE TABLE visits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_id integer NOT NULL REFERENCES places,
  started_at timestamptz NOT NULL,
  until_at timestamptz NOT NULL,
  moved_at timestamptz NOT NULL  -- the last time the person there moved
);
CREATE INDEX looks_newest ON looks (place_id, until_at DESC);
CREATE INDEX visits_newest ON visits (place_id, until_at DESC);

ALTER TABLE shifts ADD COLUMN place_id integer REFERENCES places;  -- the post this guard sits at, if it has a camera
CREATE TABLE breaks (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shift_id integer NOT NULL REFERENCES shifts,
  started_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL  -- moved earlier when the guard comes back early
);

ALTER TABLE cover ADD COLUMN patrol_every integer CHECK (patrol_every BETWEEN 5 AND 480);  -- minutes. Empty means no patrol
CREATE TABLE rounds (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at timestamptz NOT NULL UNIQUE,
  due_at timestamptz NOT NULL,
  stops jsonb NOT NULL  -- [{"name": "Gate", "result": "done"}], as it was judged at the time
);

ALTER TABLE alarms
  ADD COLUMN place_id integer REFERENCES places,
  ADD COLUMN round_id integer UNIQUE REFERENCES rounds,
  ADD COLUMN picture bytea;  -- the post when the alarm started
DO $$ DECLARE c record; BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'alarms'::regclass AND contype = 'c' LOOP
    EXECUTE format('ALTER TABLE alarms DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE alarms
  ADD CHECK (kind IN ('alert', 'awake', 'camera', 'nobody', 'still', 'away', 'patrol')),
  ADD CHECK ((answered_at IS NULL) = (answered_by IS NULL)),
  ADD CHECK ((kind = 'alert') = (alert_id IS NOT NULL)),
  ADD CHECK ((kind = 'camera') = (camera_id IS NOT NULL)),
  ADD CHECK ((kind IN ('awake', 'still', 'away')) = (shift_id IS NOT NULL)),
  ADD CHECK ((kind IN ('still', 'away')) = (place_id IS NOT NULL)),
  ADD CHECK ((kind = 'patrol') = (round_id IS NOT NULL));
DROP INDEX alarms_one_awake;
CREATE UNIQUE INDEX alarms_one_each ON alarms (shift_id, kind) WHERE ended_at IS NULL;

GRANT SELECT (id, camera_id, kind, zone, removed_at), UPDATE (picture) ON places TO detector;
GRANT SELECT (id), INSERT (place_id, started_at, until_at), UPDATE (until_at) ON looks TO detector;
GRANT SELECT (id), INSERT (place_id, started_at, until_at, moved_at), UPDATE (until_at, moved_at) ON visits TO detector;

-- Practice: a clip of a worker whose picture is frozen, standing in for a guard who fell asleep.
INSERT INTO cameras (id, name, zone) VALUES ('guard-room', 'Guard post', '[]');
INSERT INTO places (camera_id, kind, name, zone, still_after, away_after)
VALUES ('guard-room', 'post', 'Main post', '[[0.08,0.5],[0.52,0.5],[0.52,0.95],[0.08,0.95]]', 30, 60);
INSERT INTO places (camera_id, kind, name, zone, stay) VALUES
  ('warehouse', 'stop', 'Warehouse floor', '[[0.05,0.5],[0.98,0.5],[0.98,0.99],[0.05,0.99]]', 3),
  ('car-park', 'stop', 'Car park', '[[0.05,0.05],[0.95,0.05],[0.95,0.95],[0.05,0.95]]', 3);
