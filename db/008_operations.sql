-- Joint operations people can plan, change and end. Before this, they were a fixed list.
-- On a database that already has 007, apply it with: npm run migrate   (inside web/)

ALTER TABLE operations DROP CONSTRAINT operations_status_check;
ALTER TABLE operations
  ADD CONSTRAINT operations_status_check CHECK (status IN ('Planned', 'Standby', 'Active', 'Ended')),
  ADD COLUMN goal      text NOT NULL DEFAULT 'Not written down',
  ADD COLUMN lead      text,
  ADD COLUMN starts_at timestamptz,               -- when it is meant to start
  ADD COLUMN ended_at  timestamptz,
  ADD COLUMN result    text,
  ADD COLUMN version   integer NOT NULL DEFAULT 1, -- goes up when the plan changes, so nobody agrees to an old one
  ADD CONSTRAINT operations_ended CHECK ((status = 'Ended') = (ended_at IS NOT NULL) AND (ended_at IS NULL) = (result IS NULL));

-- Each agency says yes for itself, and we keep who said it.
CREATE TABLE operation_agencies (
  operation_id integer NOT NULL REFERENCES operations,
  agency       text NOT NULL CHECK (agency IN ('Police', 'Civil Defence', 'Community Watch', 'Emergency')),
  agreed_by    text,        -- the person who said yes. Empty while we wait
  agreed_at    timestamptz,
  PRIMARY KEY (operation_id, agency),
  CHECK ((agreed_by IS NULL) = (agreed_at IS NULL))
);
INSERT INTO operation_agencies (operation_id, agency, agreed_by, agreed_at)
  SELECT id, a, CASE WHEN status <> 'Planned' THEN 'Practice officer' END, CASE WHEN status <> 'Planned' THEN now() END
  FROM operations, unnest(agencies) AS a;
UPDATE operations SET lead = agencies[1];
ALTER TABLE operations ALTER COLUMN lead SET NOT NULL, ALTER COLUMN goal DROP DEFAULT, DROP COLUMN agencies;
UPDATE operations SET goal = CASE name
  WHEN 'Safe Road' THEN 'Keep the road open and escort buses after dark'
  WHEN 'Farm Watch' THEN 'Stop farm attacks during the harvest'
  WHEN 'Market Patrol' THEN 'Keep people safe on market days' ELSE goal END WHERE practice;

-- A unit or an incident belongs to one operation at a time.
ALTER TABLE units     ADD COLUMN operation_id integer REFERENCES operations;
ALTER TABLE incidents ADD COLUMN operation_id integer REFERENCES operations;
CREATE INDEX incidents_operation ON incidents (operation_id) WHERE operation_id IS NOT NULL;
ALTER TABLE audit_log ADD COLUMN operation_id integer REFERENCES operations;
CREATE INDEX audit_log_operation ON audit_log (operation_id, id) WHERE operation_id IS NOT NULL;
