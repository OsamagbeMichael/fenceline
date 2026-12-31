-- Drones that go and look. A person sends each one: nothing here takes off by itself.
-- On a database that already has 006, apply it with: npm run migrate   (inside web/)

-- What each drone can do. Its home is the unit's position.
CREATE TABLE drones (
  unit_id        text PRIMARY KEY REFERENCES units,
  speed          real NOT NULL CHECK (speed > 0),           -- metres a second
  minutes        real NOT NULL CHECK (minutes > 0),         -- in the air on a full battery
  charge_minutes real NOT NULL CHECK (charge_minutes > 0)   -- from empty to full
);

-- One row for each flight. Where the drone is, and its battery, are worked out from the times: web/src/lib/drone-rules.ts
CREATE TABLE flights (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  unit_id     text NOT NULL REFERENCES drones,
  user_id     integer NOT NULL REFERENCES users,  -- who sent it
  reason      text NOT NULL,
  scene       text NOT NULL CHECK (scene IN ('intruder', 'guard')),  -- what the practice view shows
  alert_id    integer REFERENCES alerts,
  alarm_id    integer REFERENCES alarms,
  incident_id integer REFERENCES incidents,
  from_lat    double precision NOT NULL,
  from_lng    double precision NOT NULL,
  to_lat      double precision NOT NULL,
  to_lng      double precision NOT NULL,
  battery     real NOT NULL CHECK (battery BETWEEN 0 AND 1),  -- at takeoff
  launched_at timestamptz NOT NULL DEFAULT now(),
  arrives_at  timestamptz NOT NULL,
  turns_at    timestamptz NOT NULL,  -- when it must come back, or was told to
  lands_at    timestamptz NOT NULL,
  recalled_by integer REFERENCES users,  -- empty when the battery decided
  spotted_at  timestamptz,  -- these three are written by the camera service, never by a person
  people      integer,
  picture     bytea,
  CHECK (launched_at < arrives_at AND launched_at <= turns_at AND turns_at <= lands_at),
  CHECK ((spotted_at IS NULL) = (people IS NULL) AND (people IS NULL) = (picture IS NULL))
);
CREATE INDEX flights_unit ON flights (unit_id, lands_at);
GRANT SELECT (id, spotted_at, lands_at), UPDATE (spotted_at, people, picture) ON flights TO detector;

-- Practice: three invented drones. The third is too far from the practice site to help, on purpose.
INSERT INTO units (id, name, agency, kind, lat, lng, practice) VALUES
  ('drone-1', 'Drone 1', 'Police', 'drone', 8.985, 7.21, true),
  ('drone-2', 'Drone 2', 'Civil Defence', 'drone', 8.9822, 7.2018, true),
  ('drone-3', 'Drone 3', 'Police', 'drone', 9.06, 7.48, true)
ON CONFLICT (id) DO NOTHING;
INSERT INTO drones VALUES ('drone-1', 15, 25, 60), ('drone-2', 15, 25, 60), ('drone-3', 15, 25, 60);
-- The guard post clip stands on the invented practice site, so a drone has somewhere to go.
UPDATE cameras SET lat = 8.9803, lng = 7.2004 WHERE id = 'guard-room' AND lat IS NULL;
