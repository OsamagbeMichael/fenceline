-- Cameras, alerts, incidents and the log. Files in this folder run in number order when the database is first made.

CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  role          text NOT NULL CHECK (role IN ('operator', 'commander')),
  password_hash text NOT NULL
);

-- We keep a hash of the login cookie, so a leaked database can't be used to sign in.
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE cameras (
  id   text PRIMARY KEY,
  name text NOT NULL,
  lat  double precision NOT NULL,
  lng  double precision NOT NULL,
  zone jsonb NOT NULL  -- [[x, y], ...], each 0 to 1 across and down the picture
);

-- What the AI noticed. A person must confirm or dismiss it.
CREATE TABLE alerts (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  camera_id   text NOT NULL REFERENCES cameras,
  label       text NOT NULL,
  score       real NOT NULL,
  box         jsonb NOT NULL,
  zone        jsonb NOT NULL,  -- the zone as it was at that moment, in case it is redrawn later
  snapshot    bytea NOT NULL,  -- the untouched picture; the box is drawn on top when shown
  state       text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'confirmed', 'dismissed')),
  created_at  timestamptz NOT NULL,  -- when the camera saw it, not when it was saved
  reviewed_by integer REFERENCES users,
  reviewed_at timestamptz,
  -- An alert can't be reviewed by nobody.
  CHECK ((state = 'pending') = (reviewed_by IS NULL))
);
CREATE INDEX alerts_pending ON alerts (created_at) WHERE state = 'pending';

-- What a person confirmed. UNIQUE on alert_id: two quick clicks can't open two incidents.
CREATE SEQUENCE incident_number;
CREATE TABLE incidents (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference  text NOT NULL UNIQUE
             DEFAULT 'INC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('incident_number')::text, 4, '0'),
  alert_id   integer NOT NULL UNIQUE REFERENCES alerts,
  status     text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'acknowledged', 'dispatched', 'closed')),
  outcome    text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'closed') = (outcome IS NOT NULL))
);

-- Who did what, and when.
CREATE TABLE audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users,
  action      text NOT NULL,
  alert_id    integer REFERENCES alerts,
  incident_id integer REFERENCES incidents,
  detail      text,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_incident ON audit_log (incident_id, id);

-- The log can only grow. Changing or removing a line is refused by the database itself.
CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END $$;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();

-- The camera service gets its own login: it can read cameras and add alerts, nothing else.
-- It can't confirm its own alerts, even if its code is wrong or someone breaks into it.
CREATE ROLE detector LOGIN PASSWORD 'detector_local_only';
GRANT SELECT ON cameras TO detector;
GRANT INSERT (camera_id, label, score, box, zone, snapshot, created_at) ON alerts TO detector;

-- The position is invented for the demo. The zone follows the hazard tape on the warehouse floor.
INSERT INTO cameras VALUES
  ('warehouse', 'Warehouse floor', 9.0560, 7.3440,
   '[[0.50, 0.49], [0.98, 0.76], [0.72, 0.99], [0.23, 0.98]]');
