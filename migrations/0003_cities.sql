-- Several Circles in one city, with guests shuffled between them so each
-- evening feels fresh: the community belongs to the city, so attendance and
-- "regular" are worked out per city, by gathering night.

-- Where in the city a Circle meets, shown publicly (never the location
-- itself), e.g. 'Romsey'. Optional.
ALTER TABLE circles ADD COLUMN area TEXT;

-- The country, so Cambridge (GB) and Cambridge (US) aren't the same city.
-- ISO 3166 two-letter code.
ALTER TABLE circles ADD COLUMN country TEXT NOT NULL DEFAULT 'GB';
ALTER TABLE interest ADD COLUMN country TEXT NOT NULL DEFAULT 'GB';

-- Months the rhythm skips, comma-separated, e.g. 'January,April,September'.
ALTER TABLE circles ADD COLUMN rhythm_paused_months TEXT;

CREATE INDEX circles_by_place ON circles (country, city_key, status);

-- How often each person has come to gatherings in each city. Two Circles
-- meeting on the same night count as one night. A "regular" came on at least 3
-- of the city's last 6 gathering nights; change the rule here, in one place.
DROP VIEW attendance;
CREATE VIEW attendance AS
WITH nights AS (
  SELECT c.country, c.city_key, substr(g.starts_at, 1, 10) AS night
    FROM gatherings g JOIN circles c ON c.id = g.circle_id
   WHERE g.status = 'completed'
   GROUP BY c.country, c.city_key, night
),
ranked AS (
  SELECT country, city_key, night,
         ROW_NUMBER() OVER (PARTITION BY country, city_key ORDER BY night DESC) AS recency
    FROM nights
),
visits AS (
  SELECT DISTINCT r.person_id, c.country, c.city_key,
         substr(g.starts_at, 1, 10) AS night, g.circle_id
    FROM rsvps r
    JOIN gatherings g ON g.id = r.gathering_id
    JOIN circles c ON c.id = g.circle_id
   WHERE r.attended = 1 AND g.status = 'completed'
)
SELECT v.person_id, v.country, v.city_key,
       COUNT(DISTINCT v.night) AS times_attended,
       MIN(v.night) AS first_attended_on,
       MAX(v.night) AS last_attended_on,
       COUNT(DISTINCT CASE WHEN n.recency <= 6 THEN v.night END) AS of_last_6,
       COUNT(DISTINCT CASE WHEN n.recency <= 6 THEN v.night END) >= 3 AS is_regular,
       COUNT(DISTINCT v.circle_id) AS circles_visited
  FROM visits v
  JOIN ranked n ON n.country = v.country AND n.city_key = v.city_key AND n.night = v.night
 GROUP BY v.person_id, v.country, v.city_key;
