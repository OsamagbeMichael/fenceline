-- Everything beyond one camera: more roles, places, units, tips, vehicles and agencies.
-- On a database that already has 001, apply it with: npm run migrate   (inside web/)

ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('commissioner', 'commander', 'operator', 'officer', 'analyst'));

-- A camera's position is unknown until someone places it on the map. We never show a guess as a fact.
ALTER TABLE cameras ALTER COLUMN lat DROP NOT NULL, ALTER COLUMN lng DROP NOT NULL;
ALTER TABLE cameras ADD COLUMN practice boolean NOT NULL DEFAULT false;
UPDATE cameras SET lat = NULL, lng = NULL WHERE id = 'warehouse';
ALTER TABLE cameras ADD CONSTRAINT cameras_position CHECK ((lat IS NULL) = (lng IS NULL));

CREATE TABLE units (
  id       text PRIMARY KEY,
  name     text NOT NULL,
  agency   text NOT NULL CHECK (agency IN ('Police', 'Civil Defence', 'Community Watch', 'Emergency')),
  kind     text NOT NULL CHECK (kind IN ('patrol', 'drone', 'ambulance', 'fire')),
  lat      double precision NOT NULL,
  lng      double precision NOT NULL,
  seen_at  timestamptz NOT NULL DEFAULT now(),  -- when the position was last reported
  practice boolean NOT NULL DEFAULT false
);
ALTER TABLE users ADD COLUMN unit_id text REFERENCES units;

-- An incident can now start from a camera, a member of the public, a pin on the map or a vehicle sighting.
ALTER TABLE incidents ALTER COLUMN alert_id DROP NOT NULL;
ALTER TABLE incidents DROP CONSTRAINT incidents_status_check;
ALTER TABLE incidents
  ADD CONSTRAINT incidents_status_check CHECK (status IN ('sent', 'acknowledged', 'dispatched', 'arrived', 'closed')),
  ADD COLUMN source   text NOT NULL DEFAULT 'camera' CHECK (source IN ('camera', 'tip', 'pin', 'patrol', 'vehicle')),
  ADD COLUMN kind     text NOT NULL DEFAULT 'intrusion' CHECK (kind IN
    ('intrusion', 'kidnapping', 'banditry', 'robbery', 'farm', 'road', 'gang', 'vehicle', 'other')),
  ADD COLUMN priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  ADD COLUMN agency   text NOT NULL DEFAULT 'Police',
  ADD COLUMN summary  text,
  ADD COLUMN state    text,  -- two letters, as in web/public/geo/states.json
  ADD COLUMN lga      text,
  ADD COLUMN lat      double precision,
  ADD COLUMN lng      double precision,
  ADD COLUMN unit_id  text REFERENCES units,
  ADD COLUMN practice boolean NOT NULL DEFAULT false,  -- made up for training, and always labelled so
  ADD COLUMN archived_at timestamptz,                  -- cleared from view, never deleted
  ADD CONSTRAINT incidents_camera_has_alert CHECK ((source = 'camera') = (alert_id IS NOT NULL)),
  ADD CONSTRAINT incidents_position CHECK ((lat IS NULL) = (lng IS NULL));
CREATE INDEX incidents_open ON incidents (created_at) WHERE status <> 'closed' AND archived_at IS NULL;

-- What the public reports. No name, no number: only a one-way token, so a caller can add to their own report.
CREATE TABLE tips (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        text NOT NULL UNIQUE,  -- shown to the sender, to follow up
  channel     text NOT NULL CHECK (channel IN ('web', 'phone')),
  kind        text NOT NULL,
  state       text NOT NULL,
  lga         text,
  body        text NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  sender      text,
  score       integer NOT NULL,
  reasons     jsonb NOT NULL,
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'verified', 'promoted', 'dismissed')),
  incident_id integer REFERENCES incidents,
  practice    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'promoted') = (incident_id IS NOT NULL))
);

-- Vehicles to look out for. A reason and an end date are required: nobody stays on the list for ever.
CREATE TABLE vehicles (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plate       text NOT NULL,
  description text NOT NULL,
  reason      text NOT NULL CHECK (length(reason) >= 5),
  expires_at  timestamptz NOT NULL,
  practice    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sightings (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_id integer NOT NULL REFERENCES vehicles,
  place      text NOT NULL,
  lat        double precision NOT NULL,
  lng        double precision NOT NULL,
  seen_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sightings_vehicle ON sightings (vehicle_id, seen_at);
-- The computer can suggest a handover. Only people approve it and accept it.
CREATE TABLE handovers (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_id  integer NOT NULL REFERENCES vehicles,
  from_state  text NOT NULL,
  to_state    text NOT NULL,
  status      text NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'accepted')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz
);
CREATE UNIQUE INDEX handovers_once ON handovers (vehicle_id, from_state, to_state);

ALTER TABLE incidents ADD COLUMN vehicle_id integer REFERENCES vehicles;

CREATE TABLE operations (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name     text NOT NULL,
  area     text NOT NULL,
  agencies text[] NOT NULL,
  status   text NOT NULL CHECK (status IN ('Planned', 'Standby', 'Active')),
  practice boolean NOT NULL DEFAULT false
);
CREATE TABLE support_requests (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agency      text NOT NULL,
  incident_id integer REFERENCES incidents,
  status      text NOT NULL DEFAULT 'asked' CHECK (status IN ('asked', 'agreed')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE messages (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agency     text NOT NULL,
  user_id    integer NOT NULL REFERENCES users,
  body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- An officer's phone saves up taps while it has no signal and sends them later.
-- The phone makes the key, so sending the same tap twice does nothing the second time.
ALTER TABLE audit_log ADD COLUMN done_at timestamptz, ADD COLUMN tap_key uuid UNIQUE;

INSERT INTO cameras (id, name, zone) VALUES
  ('car-park', 'Car park', '[[0.28, 0.12], [0.99, 0.13], [0.99, 0.42], [0.42, 0.42]]');
-- The 3D practice site. The place is invented. The zone matches the painted yard: web/src/app/exercise/site.ts
INSERT INTO cameras (id, name, zone, lat, lng, practice) VALUES
  ('exercise', 'Practice site', '[[0.188, 0.485], [0.555, 0.36], [0.809, 0.521], [0.338, 0.819]]', 8.98, 7.2, true);
