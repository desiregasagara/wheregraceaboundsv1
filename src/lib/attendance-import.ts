// Turns a past sign-in sheet into database rows, so gatherings held before the
// RSVP portal still count towards who's a regular.
//
// The sheet is laid out like a register (docs/templates/attendance.csv):
//
//   name,        email,             brought by, 2026-09-11, 2026-10-09
//   Sam Taylor,  sam@example.com,   ,           x,          x
//   Jo Okafor,   ,                  Sam Taylor, ,           x
//
// - One row per person; email and "brought by" are optional.
// - One column per gathering, headed by its date (2026-09-11 or 11/09/2026).
// - A mark (x, ✓, y, yes, 1) means they came; an empty cell means they didn't.
//
// The SQL it writes can be run more than once: gatherings and people already in
// the database are matched (by email, else by name) rather than added again.
// Used by scripts/import-attendance.ts.

import { cityKey } from "./city";
import { localToUtc } from "./time";

export type PlannedPerson = {
  name: string;
  email: string | null;
  broughtBy: string | null;
  /** Local dates (YYYY-MM-DD) they came. */
  attended: string[];
};

export type ImportPlan = {
  /** Gathering dates (YYYY-MM-DD), oldest first. */
  dates: string[];
  people: PlannedPerson[];
  /** Things to check in the sheet; the import still runs. */
  warnings: string[];
};

export type ImportOptions = {
  circleSlug: string;
  /** When gatherings started, local time, e.g. "19:00". */
  time: string;
  timeZone: string;
  /** Create the Circle if it isn't in the database yet. */
  createCircle?: { name: string; city: string; pairNames: string } | undefined;
};

const YES = new Set(["x", "✓", "✔", "y", "yes", "1", "true", "came"]);
const NO = new Set(["", "-", "n", "no", "0", "false"]);

/** Reads CSV as saved by Google Sheets, Excel or Numbers. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** A column heading as a date (YYYY-MM-DD), or null. UK order for slashes. */
export function headingDate(heading: string): string | null {
  const text = heading.trim();
  let year: number, month: number, day: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (match) {
    [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else {
    match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
    if (!match) return null;
    [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    return null;
  return date.toISOString().slice(0, 10);
}

const normalizeHeading = (h: string) =>
  h.trim().toLowerCase().replace(/[_-]/g, " ");
const nameKey = (name: string) =>
  name.trim().replace(/\s+/g, " ").toLowerCase();
const looksLikeEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/**
 * Reads a sheet into people and the dates they came, noting anything odd.
 * Dates after `today` are left out: only gatherings that have happened count.
 */
export function planImport(csv: string, today: Date = new Date()): ImportPlan {
  const [header, ...rows] = parseCsv(csv);
  if (!header) throw new Error("The sheet is empty.");

  const headings = header.map(normalizeHeading);
  const nameCol = headings.indexOf("name");
  if (nameCol === -1) {
    throw new Error('The sheet needs a column headed "name".');
  }
  const emailCol = headings.indexOf("email");
  const broughtCol = headings.findIndex((h) =>
    ["brought by", "invited by"].includes(h),
  );
  const warnings: string[] = [];
  const todayIso = today.toISOString().slice(0, 10);
  const dateCols = header
    .map((h, col) => ({ col, date: headingDate(h) }))
    .filter((c): c is { col: number; date: string } => c.date !== null)
    .filter(({ date }) => {
      if (date <= todayIso) return true;
      warnings.push(`${date} hasn't happened yet; that column is left out.`);
      return false;
    });
  if (dateCols.length === 0) {
    throw new Error(
      "No gathering dates found. Head each date column like 2026-09-11 or 11/09/2026.",
    );
  }

  const people: PlannedPerson[] = [];
  const seenNames = new Map<string, number>();
  const seenEmails = new Set<string>();

  rows.forEach((cells, index) => {
    const line = index + 2;
    const name = (cells[nameCol] ?? "").trim().replace(/\s+/g, " ");
    if (!name) {
      warnings.push(`Row ${line}: no name, skipped.`);
      return;
    }
    let email =
      emailCol === -1 ? "" : (cells[emailCol] ?? "").trim().toLowerCase();
    if (email && !looksLikeEmail(email)) {
      warnings.push(
        `Row ${line} (${name}): "${email}" isn't an email, left out.`,
      );
      email = "";
    }
    if (email && seenEmails.has(email)) {
      warnings.push(`Row ${line} (${name}): ${email} is on two rows, skipped.`);
      return;
    }
    if (!email && seenNames.has(nameKey(name))) {
      warnings.push(
        `Row ${line} (${name}): a second "${name}" with no email; both rows are treated as one person. Add emails to tell them apart.`,
      );
    }

    const attended: string[] = [];
    for (const { col, date } of dateCols) {
      const mark = (cells[col] ?? "").trim().toLowerCase();
      if (YES.has(mark)) attended.push(date);
      else if (!NO.has(mark)) {
        warnings.push(
          `Row ${line} (${name}), ${date}: "${cells[col]}" isn't a mark like x or yes; counted as not there.`,
        );
      }
    }

    const broughtBy =
      broughtCol === -1
        ? ""
        : (cells[broughtCol] ?? "").trim().replace(/\s+/g, " ");
    if (email) seenEmails.add(email);
    seenNames.set(nameKey(name), line);
    people.push({
      name,
      email: email || null,
      broughtBy: broughtBy || null,
      attended,
    });
  });

  // "Brought by" must name someone on the sheet.
  for (const person of people) {
    if (person.broughtBy && !seenNames.has(nameKey(person.broughtBy))) {
      warnings.push(
        `${person.name}: brought by "${person.broughtBy}", who isn't on the sheet; left out.`,
      );
      person.broughtBy = null;
    }
  }

  const dates = [...new Set(dateCols.map((c) => c.date))].sort();
  return { dates, people, warnings };
}

/** A SQL text value, quoted. SQLite needs only quotes doubled. */
const q = (value: string | null) =>
  value === null ? "NULL" : `'${value.replace(/\0/g, "").replace(/'/g, "''")}'`;

const gatheringId = (slug: string, date: string) => `${slug}-${date}`;

/** The SQL that finds a person: by email, or else by name. */
function personRef(person: { name: string; email: string | null }) {
  return person.email
    ? `(SELECT id FROM people WHERE email = ${q(person.email)})`
    : `(SELECT id FROM people WHERE lower(name) = lower(${q(person.name)}) ORDER BY id LIMIT 1)`;
}

/** The statements that apply a plan. Safe to run more than once. */
export function importStatements(
  plan: ImportPlan,
  options: ImportOptions,
): string[] {
  const { circleSlug: slug, time, timeZone, createCircle } = options;
  const sql: string[] = [];

  if (createCircle) {
    sql.push(
      `INSERT INTO circles (id, slug, name, city, city_key, timezone, pair_names, status, created_by)
       VALUES (lower(hex(randomblob(8))), ${q(slug)}, ${q(createCircle.name)}, ${q(createCircle.city)},
               ${q(cityKey(createCircle.city))}, ${q(timeZone)}, ${q(createCircle.pairNames)},
               'active', 'import')
       ON CONFLICT (slug) DO NOTHING`,
    );
  }

  for (const date of plan.dates) {
    sql.push(
      `INSERT INTO gatherings (id, circle_id, starts_at, status, origin, created_by)
       SELECT ${q(gatheringId(slug, date))}, id, ${q(localToUtc(date, time, timeZone))},
              'completed', 'backfill', 'import'
         FROM circles WHERE slug = ${q(slug)}
       ON CONFLICT DO NOTHING`,
    );
  }

  for (const person of plan.people) {
    if (person.email) {
      // Someone added earlier by name alone gets their email now, rather than
      // becoming a second person.
      sql.push(
        `UPDATE people SET email = ${q(person.email)}
          WHERE id = (SELECT id FROM people WHERE email IS NULL AND lower(name) = lower(${q(person.name)}) ORDER BY id LIMIT 1)
            AND NOT EXISTS (SELECT 1 FROM people WHERE email = ${q(person.email)})`,
        `INSERT INTO people (name, email) VALUES (${q(person.name)}, ${q(person.email)})
         ON CONFLICT (email) DO NOTHING`,
      );
    } else {
      sql.push(
        `INSERT INTO people (name)
         SELECT ${q(person.name)}
          WHERE NOT EXISTS (SELECT 1 FROM people WHERE lower(name) = lower(${q(person.name)}))`,
      );
    }
  }

  const byName = new Map(plan.people.map((p) => [nameKey(p.name), p]));
  for (const person of plan.people) {
    const bringer = person.broughtBy
      ? byName.get(nameKey(person.broughtBy))
      : undefined;
    person.attended.forEach((date, i) => {
      // "Brought by" is recorded on their first gathering.
      const invitedBy = i === 0 && bringer ? personRef(bringer) : "NULL";
      sql.push(
        `INSERT INTO rsvps (gathering_id, person_id, source, status, attended, invited_by_person_id)
         VALUES (${q(gatheringId(slug, date))}, ${personRef(person)}, 'backfill', 'confirmed', 1, ${invitedBy})
         ON CONFLICT (gathering_id, person_id) DO UPDATE SET attended = 1`,
      );
    });
  }

  sql.push(
    `INSERT INTO audit_log (actor_email, action, circle_id, detail)
     SELECT 'import', 'attendance.imported', id,
            ${q(JSON.stringify({ gatherings: plan.dates.length, people: plan.people.length }))}
       FROM circles WHERE slug = ${q(slug)}`,
  );
  return sql;
}
