-- A "regular" now came on at least 3 of the city's last 10 gathering nights
-- (was 3 of the last 6, which was too strict). Otherwise as in 0003: two
-- Circles meeting on the same night count as one night. The count is renamed
-- of_recent, so the window can change again without renaming it; keep
-- REGULARS in src/lib/regulars.ts in step. Change the rule here, in one place.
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
       COUNT(DISTINCT CASE WHEN n.recency <= 10 THEN v.night END) AS of_recent,
       COUNT(DISTINCT CASE WHEN n.recency <= 10 THEN v.night END) >= 3 AS is_regular,
       COUNT(DISTINCT v.circle_id) AS circles_visited
  FROM visits v
  JOIN ranked n ON n.country = v.country AND n.city_key = v.city_key AND n.night = v.night
 GROUP BY v.person_id, v.country, v.city_key;
