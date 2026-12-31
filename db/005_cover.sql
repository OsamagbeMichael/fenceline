-- Night cover: what happens when an alarm goes off and nobody answers.

-- One row of settings. Times are seconds after the alarm starts.
CREATE TABLE cover (
  one              boolean PRIMARY KEY DEFAULT true CHECK (one),
  commander_after  integer NOT NULL DEFAULT 60 CHECK (commander_after BETWEEN 15 AND 900),
  commissioner_after integer NOT NULL DEFAULT 120 CHECK (commissioner_after <= 1800),
  check_every      integer DEFAULT 30 CHECK (check_every BETWEEN 5 AND 120), -- minutes between awake checks, on average. Empty means none
  night_from       time,  -- the hours when somebody must be on shift, Nigerian time
  night_to         time,
  changed_at       timestamptz NOT NULL DEFAULT now(),
  ticked_at        timestamptz,  -- the last time the server looked. If this goes old, nothing is being escalated
  CHECK (commissioner_after > commander_after),
  CHECK ((night_from IS NULL) = (night_to IS NULL) AND night_from <> night_to)
);
INSERT INTO cover DEFAULT VALUES;

CREATE TABLE shifts (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       integer NOT NULL REFERENCES users,
  started_at    timestamptz NOT NULL DEFAULT now(),
  ends_at       timestamptz NOT NULL,
  ended_at      timestamptz,
  next_check_at timestamptz NOT NULL  -- never sent to the browser, or the guard could sleep until then
);
CREATE UNIQUE INDEX shifts_one_open ON shifts (user_id) WHERE ended_at IS NULL;

-- Something that needs a person who is awake.
CREATE TABLE alarms (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('alert', 'awake', 'camera', 'nobody')),
  alert_id    integer UNIQUE REFERENCES alerts,
  camera_id   text REFERENCES cameras,
  shift_id    integer REFERENCES shifts,
  started_at  timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  answered_by integer REFERENCES users,
  ended_at    timestamptz,  -- a camera alarm ends when the picture is back, not when somebody answers
  CHECK ((answered_at IS NULL) = (answered_by IS NULL)),
  CHECK ((kind = 'alert') = (alert_id IS NOT NULL)),
  CHECK ((kind = 'camera') = (camera_id IS NOT NULL)),
  CHECK ((kind = 'awake') = (shift_id IS NOT NULL))
);
CREATE UNIQUE INDEX alarms_one_camera ON alarms (camera_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX alarms_one_awake ON alarms (shift_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX alarms_one_nobody ON alarms (kind) WHERE kind = 'nobody' AND ended_at IS NULL;

-- Who was called about it. The key stops the same person being called twice for one alarm.
CREATE TABLE calls (
  alarm_id integer NOT NULL REFERENCES alarms,
  role     text NOT NULL CHECK (role IN ('commander', 'commissioner')),
  at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (alarm_id, role)
);

-- The camera service says "I can see" every few seconds. Silence means the camera is down.
ALTER TABLE cameras ADD COLUMN seen_at timestamptz;
GRANT UPDATE (seen_at) ON cameras TO detector;
