-- The real record of past events, watches on areas and routes, and keys for other systems.
-- On a database that already has 003, apply it with: npm run migrate   (inside web/)

-- Real events in Nigeria where at least one person died, from the Uppsala Conflict Data Program (CC BY 4.0).
-- Kept apart from incidents: those are ours to act on, these are history to learn from.
CREATE TABLE events (
  id           integer PRIMARY KEY,        -- the programme's own number, so anyone can look it up
  happened_on  date NOT NULL,
  ended_on     date NOT NULL CHECK (ended_on >= happened_on),
  kind         text NOT NULL CHECK (kind IN ('state', 'groups', 'civilians')),
  side_a       text NOT NULL,
  side_b       text NOT NULL,
  state        text,                       -- worked out from the position, NULL when only the country is known
  lga          text,                       -- NULL unless the source was that exact
  place        text,
  lat          double precision NOT NULL,
  lng          double precision NOT NULL,
  exact        boolean NOT NULL,           -- the source named the town or a spot near it
  deaths_low   integer NOT NULL,           -- sources disagree, so we keep all three
  deaths       integer NOT NULL,
  deaths_high  integer NOT NULL,
  source       text,                       -- who published it
  source_count integer NOT NULL,
  provisional  boolean NOT NULL,           -- from a monthly first draft, not the finished yearly file
  unchecked    boolean NOT NULL            -- the draft itself says something still needs checking
);
CREATE INDEX events_state_day ON events (state, happened_on);
CREATE INDEX events_day ON events (happened_on);

-- A place, or a route with a width, that someone wants to hear about.
CREATE TABLE watches (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users ON DELETE CASCADE,
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  kinds      text[] NOT NULL,              -- empty means every type
  state      text,
  lga        text,
  points     jsonb,                        -- [{lat, lng}, ...]: one is a circle, more is a route
  km         real CHECK (km BETWEEN 1 AND 100),
  seen_id    integer NOT NULL DEFAULT 0,   -- the newest incident this person has already been shown
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state IS NULL) <> (points IS NULL)),
  CHECK ((points IS NULL) = (km IS NULL))
);
CREATE INDEX watches_user ON watches (user_id);

-- Only a hash is kept, the same as passwords and logins, so a leaked database gives nobody a working key.
CREATE TABLE api_keys (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users,
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  key_hash   text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  used_on    date,                         -- with `used`, counts today's requests
  used       integer NOT NULL DEFAULT 0
);

CREATE INDEX tips_incident ON tips (incident_id) WHERE incident_id IS NOT NULL;
