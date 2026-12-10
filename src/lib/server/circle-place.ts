// Where a Circle meets: its city, country and time zone. Set by HQ when it
// starts a Circle, by a Pair when they commission one (prefilled with their
// own, since most are nearby, but a new Pair may be anywhere in the world),
// and by the Circle's Pair in Settings until its first gathering. The country
// and city group guests into a city's community (cityKey); the time zone is
// what every date and time is shown in.

import { cityKey } from "../city";
import { localDate, localTime, localToUtc, dbTime } from "../time";
import { problem, type Problem } from "./audit";

/** ISO 3166-1 alpha-2 codes: every country, named in English by Intl. */
const CODES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/** Every country, by name, for a picker. */
export const COUNTRIES: { code: string; name: string }[] = CODES.map(
  (code) => ({ code, name: regionNames.of(code) ?? code }),
).sort((a, b) => a.name.localeCompare(b.name));

export const countryName = (code: string) => regionNames.of(code) ?? code;

/** Every time zone the runtime knows, e.g. "Africa/Lagos". */
export const TIME_ZONES: string[] = Intl.supportedValuesOf("timeZone");

export const validTimeZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

export type PlaceInput = { city: string; country: string; timezone: string };
export type Place = PlaceInput & { cityKey: string };

/** Checks where a Circle meets, and tidies it. */
export function checkPlace(
  input: PlaceInput,
): ({ ok: true } & Place) | Problem {
  const city = input.city.trim();
  if (!city || city.length > 60 || !cityKey(city))
    return problem("Please give the city or town they'll meet in.");
  const country = input.country.trim().toUpperCase();
  if (!CODES.includes(country)) return problem("Please choose the country.");
  const timezone = input.timezone.trim();
  if (!validTimeZone(timezone)) return problem("Please choose the time zone.");
  return { ok: true, city, cityKey: cityKey(city), country, timezone };
}

/**
 * Statements moving a Circle to a new place. Its open dates keep their local
 * time ("Friday 7pm" stays 7pm where they are) when the time zone changes.
 */
export async function movePlaceStatements(
  db: D1Database,
  circle: { id: string; timezone: string },
  place: Place,
  now: Date,
): Promise<D1PreparedStatement[]> {
  const statements = [
    db
      .prepare(
        "UPDATE circles SET city = ?, city_key = ?, country = ?, timezone = ? WHERE id = ?",
      )
      .bind(
        place.city,
        place.cityKey,
        place.country,
        place.timezone,
        circle.id,
      ),
  ];
  if (place.timezone === circle.timezone) return statements;
  const { results } = await db
    .prepare(
      "SELECT id, starts_at AS startsAt FROM gatherings WHERE circle_id = ? AND status = 'open' AND starts_at > ?",
    )
    .bind(circle.id, dbTime(now))
    .all<{ id: string; startsAt: string }>();
  for (const g of results) {
    const date = localDate(new Date(g.startsAt), circle.timezone);
    const time = localTime(g.startsAt, circle.timezone);
    statements.push(
      db
        .prepare("UPDATE gatherings SET starts_at = ? WHERE id = ?")
        .bind(localToUtc(date, time, place.timezone), g.id),
    );
  }
  return statements;
}
