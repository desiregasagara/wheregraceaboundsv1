// Imports a past sign-in sheet (see src/lib/attendance-import.ts for the
// layout, and docs/templates/attendance.csv for an example).
//
//   bun run import:attendance -- --file sheet.csv --circle romsey
//
// Options:
//   --file <csv>       the sheet, saved as CSV (Google Sheets: File → Download → CSV)
//   --circle <slug>    which Circle the gatherings belonged to
//   --create "<name>" --city <city> --pair "<names>"
//                      create that Circle first, if it isn't in the database yet
//   --time 19:00       when the gatherings started, local time (default 19:00)
//   --timezone <zone>  default Europe/London
//   --local | --staging | --remote
//                      which database (default --local, your own copy)
//   --yes              needed for --staging and --remote
//   --dry-run          only show what would happen
//
// Safe to run again with a corrected sheet: nobody is added twice.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { importStatements, planImport } from "../src/lib/attendance-import.ts";

const { values } = parseArgs({
  options: {
    file: { type: "string" },
    circle: { type: "string" },
    create: { type: "string" },
    city: { type: "string" },
    pair: { type: "string" },
    time: { type: "string", default: "19:00" },
    timezone: { type: "string", default: "Europe/London" },
    local: { type: "boolean" },
    staging: { type: "boolean" },
    remote: { type: "boolean" },
    yes: { type: "boolean" },
    "dry-run": { type: "boolean" },
  },
});

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

if (!values.file || !values.circle) {
  fail("Usage: bun run import:attendance -- --file sheet.csv --circle <slug>");
}
if (!/^\d{2}:\d{2}$/.test(values.time!)) fail("--time looks like 19:00.");
if (values.create && (!values.city || !values.pair)) {
  fail('--create also needs --city and --pair, e.g. --pair "Sam & Hannah".');
}

const target = values.remote ? "remote" : values.staging ? "staging" : "local";
const database = target === "staging" ? "wga-db-staging" : "wga-db";
const wranglerArgs = [
  "d1",
  "execute",
  database,
  target === "local" ? "--local" : "--remote",
  ...(target === "staging" ? ["--env", "staging"] : []),
  "--config",
  "wrangler.jsonc",
];

function wrangler(...args: string[]) {
  const result = spawnSync(
    "npm",
    ["exec", "--yes", "--", "wrangler", ...wranglerArgs, ...args],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    fail(`The database refused it:\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function query<T>(sql: string): T[] {
  const out = wrangler("--json", "--command", sql);
  const parsed = JSON.parse(out.slice(out.indexOf("["))) as Array<{
    results: T[];
  }>;
  return parsed[0]?.results ?? [];
}

// 1. Read the sheet.
let plan;
try {
  plan = planImport(readFileSync(values.file!, "utf8"));
} catch (err) {
  fail(`Couldn't read the sheet: ${(err as Error).message}`);
}
const visits = plan.people.reduce((n, p) => n + p.attended.length, 0);
console.log(
  `\nThe sheet has ${plan.dates.length} gatherings (${plan.dates[0]} to ${plan.dates.at(-1)}), ${plan.people.length} people and ${visits} visits.`,
);
if (plan.warnings.length) {
  console.log(
    `\nPlease check:\n${plan.warnings.map((w) => `  - ${w}`).join("\n")}`,
  );
}

// 2. Write the SQL.
const sql = importStatements(plan, {
  circleSlug: values.circle!,
  time: values.time!,
  timeZone: values.timezone!,
  createCircle: values.create
    ? { name: values.create, city: values.city!, pairNames: values.pair! }
    : undefined,
});
const file = join(mkdtempSync(join(tmpdir(), "wga-import-")), "import.sql");
writeFileSync(file, sql.join(";\n") + ";\n");

if (values["dry-run"]) {
  console.log(`\nDry run: nothing changed. The SQL is in ${file}\n`);
  process.exit(0);
}
if (target !== "local" && !values.yes) {
  fail(`This changes the ${target} database. Check the above, then add --yes.`);
}

// 3. Check the Circle exists (unless creating it), then import.
if (!values.create) {
  const found = query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM circles WHERE slug = '${values.circle!.replace(/'/g, "''")}'`,
  );
  if (!found[0]?.n) {
    fail(
      `There's no Circle "${values.circle}" in the ${target} database. Add --create "<name>" --city <city> --pair "<names>" to create it.`,
    );
  }
}
wrangler("--file", file, "--yes");

// 4. Show who the data says are regulars.
const regulars = query<{ name: string; times: number; of_recent: number }>(
  `SELECT p.name, a.times_attended AS times, a.of_recent
     FROM attendance a
     JOIN people p ON p.id = a.person_id
     JOIN circles c ON c.country = a.country AND c.city_key = a.city_key
    WHERE c.slug = '${values.circle!.replace(/'/g, "''")}' AND a.is_regular
    ORDER BY a.of_recent DESC, a.times_attended DESC, p.name`,
);
console.log(`\nImported into the ${target} database.`);
console.log(
  regulars.length
    ? `\nRegulars in this city (came on at least 3 of its last 10 gathering nights):\n${regulars
        .map(
          (r) =>
            `  - ${r.name}: ${r.of_recent} of the last 10, ${r.times} in all`,
        )
        .join("\n")}\n`
    : "\nNo regulars yet (at least 3 of the city's last 10 gathering nights).\n",
);
