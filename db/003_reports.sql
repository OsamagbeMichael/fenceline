-- More ways to report, an exact position when the sender shares one, and a practice feed.
-- On a database that already has 002, apply it with: npm run migrate   (inside web/)

ALTER TABLE tips DROP CONSTRAINT tips_channel_check;
ALTER TABLE tips
  ADD CONSTRAINT tips_channel_check CHECK (channel IN ('web', 'phone', 'sms', 'whatsapp')),
  ADD COLUMN lat double precision,
  ADD COLUMN lng double precision,
  ADD CONSTRAINT tips_position CHECK ((lat IS NULL) = (lng IS NULL));

-- Rows the practice feed made up. They are kept out of the patterns and the weekly counts.
ALTER TABLE incidents ADD COLUMN feed boolean NOT NULL DEFAULT false;
ALTER TABLE tips      ADD COLUMN feed boolean NOT NULL DEFAULT false;
ALTER TABLE incidents ADD CONSTRAINT incidents_feed_is_practice CHECK (practice OR NOT feed);
ALTER TABLE tips      ADD CONSTRAINT tips_feed_is_practice CHECK (practice OR NOT feed);
CREATE SEQUENCE practice_feed; -- its own numbers, so real incident numbers have no gaps
