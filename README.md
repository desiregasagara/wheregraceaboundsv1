# Where Grace Abounds

The website for **Where Grace Abounds**: small worship gatherings of 10–20 people,
held in living rooms around the world.

- **The public site:** the homepage, text pages such as the privacy policy, and
  the "Pull up a chair" form for asking for a place at a gathering.
- **The Pair workspace** (`/circle`): where the Pair leading each Circle runs its
  gatherings, guests, locations, hosts and new Circles.
- **HQ** (`/admin`): how the whole network is doing, and HQ's tools.

> [!WARNING]
> **`main` is the live site.** Every merge into `main` deploys automatically. Try
> changes on a branch and on [staging](#staging) first.

> [!IMPORTANT]
> **This repository is public.** See
> [What never goes in this repository](#what-never-goes-in-this-repository).

**Editing words, images or links?** Use the editor at
<https://wheregraceabounds.sanity.studio>. The
[team guide](https://docs.google.com/document/d/1RES9D7QIOv4jc8049L9SxnzvOKbEYtJYUJ0Xsnsx61M/edit)
(open to the team by invitation) explains how. You don't need the rest of this
file.

---

## Quick start

You need [Node.js](https://nodejs.org) 22+ and [Bun](https://bun.sh).

```sh
bun install
cp .dev.vars.example .dev.vars
bun run db:migrate:local    # create your local database
bun run dev                 # http://localhost:8080
```

To sign in locally, go to `/sign-in` and enter an email that leads a Circle in
your local database, or `hello@wheregraceabounds.com` for HQ. No email is sent
locally: run `npx astro dev logs` and open the link printed there.

| Command                                            | What it does                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| `bun run dev`                                      | Dev server with hot reload                                         |
| `bun run preview`                                  | Build, then run it the way Cloudflare does (port 8787)             |
| `bun run check` / `lint` / `format` / `test`       | Type-check, lint, format, run the tests                            |
| `bun run unused`                                   | Find unused files, exports and dependencies                        |
| `bun run deploy:staging`                           | Build and publish your branch to [staging](#staging)               |
| `bun run db:migrate:remote` / `db:migrate:staging` | Update the live / staging database                                 |
| `bun run cf-typegen`                               | Refresh `worker-configuration.d.ts` after editing `wrangler.jsonc` |

---

## How it works

| Piece                    | Role                                                                             |
| ------------------------ | -------------------------------------------------------------------------------- |
| Astro + Tailwind CSS     | Builds the public pages as plain HTML; renders the workspace, HQ and forms live. |
| Cloudflare Workers       | Hosts the site and runs the scheduled jobs (`src/worker.ts`, `wrangler.jsonc`).  |
| Cloudflare D1            | The database: Circles, gatherings, people, places, sign-ins (`migrations/`).     |
| Sanity                   | Where words, photos, email wording and Pairs' guides are edited (`studio/`).     |
| Resend                   | Sends every email.                                                               |
| Kit                      | The mailing list.                                                                |
| Turnstile, Web Analytics | Cloudflare's "not a robot" check on public forms, and cookie-free visit counts.  |

**Public pages** are built ahead of time from Sanity content. The build checks
every field (`src/content.config.ts`): if something is missing or invalid, the
build stops and the live site keeps its previous version. Components hold layout
only; all visible text comes from Sanity. Fonts and photos are downloaded at
build time and served from this site, so visitors never contact Google or Sanity.

**Live pages** (`export const prerender = false`) read the database on each
request. Their logic is in `src/lib/server/`, one file per job (seating, emails,
the workspace, HQ, sign-in), each starting with a comment explaining it. The
rules the code must keep, and the reasons behind them, are in
[`docs/ROADMAP.md`](docs/ROADMAP.md) (Phase 6).

```text
studio/            The Sanity editor (its own app; uses npm)
src/pages/         Every page: public, circle/ (workspace), admin/ (HQ), api/
src/components/    Homepage sections, forms, page frames
src/lib/           Shared code; server/ runs only on Cloudflare
src/scripts/       Browser code for the homepage
src/test/          Tests (fake network, temporary database)
migrations/        Database changes, one numbered file each
docs/              ROADMAP.md, EDITING.md, brand files
```

### Sign-in

Pairs and HQ sign in with a one-time link emailed to them; there are no passwords.
Who may sign in is decided by `circle_members` and `HQ_EMAILS` in
`wrangler.jsonc`, checked on every request, so removing someone locks them out at
once. See `src/lib/server/auth.ts`.

### The mailing list

Only people who tick **"keep me posted"** join the mailing list. A place at a
gathering never subscribes anyone. With the `KIT_API_KEY` secret set, the site's
own email asks them to confirm (`/updates`); without it, the browser sends them to
Kit's Mailing list form, and Kit asks.

**Only send newsletters to people who joined through the mailing list.** Kit's
older Gatherings & hosting form, and people who only asked for a place, haven't
agreed to newsletters.

---

## Common tasks

- **Add a homepage field:** add it to `studio/schemaTypes/homePage.ts` and deploy
  the Studio; fill it in and publish; then add it to `src/content.config.ts` and
  use it. In that order, or the build fails on the missing field.
- **Add a text page:** no code needed. Create it under **Text pages** in the
  Studio.
- **Change the database:** add the next file in `migrations/`, run
  `bun run db:migrate:local`, and after merging, the staging and remote
  migrations. Deploys don't migrate the database.
- **Change colours or fonts:** `src/styles.css`, and the font list in
  `astro.config.mjs`.
- **Update the Studio:** in `studio/`, `npm install`, `npm run dev`, then
  `npm run deploy`. Pushing to `main` doesn't deploy it.

---

## Deployment

- **Merging into `main`** builds and deploys to production through Cloudflare.
  CI (type check, lint, formatting, tests, build) must pass first.
- **Publishing in the Studio** rebuilds the site through a deploy hook.
- **Every morning at 05:00 UTC** the site rebuilds, so the homepage's next date
  moves on.
- **Every hour** the Worker runs the gathering jobs (`src/lib/server/jobs.ts`):
  opening dates, the address emails, reminders, thank-yous and clean-up. A missed
  hour is caught up by the next.
- **Dependabot** opens grouped updates each Monday. Dev tools merge themselves
  once CI passes; site and Studio updates wait for you to try on staging.

To undo a bad deploy: Cloudflare dashboard → Workers & Pages → the Worker →
**Deployments** → roll back, then fix `main`.

### Staging

A separate Worker (`wheregraceabounds-staging`) with its own database, hidden from
search engines. `bun run deploy:staging` publishes your current branch there (log
in first with `npm exec --yes -- wrangler login`). Its settings are the
`env.staging` block in `wrangler.jsonc`.

### Secrets

Settings that aren't secret are in `wrangler.jsonc`. Secrets are set in Cloudflare
(**Worker → Settings → Variables and Secrets**) and, locally, in `.dev.vars`.
They're never committed.

| Secret                  | Used for                                    |
| ----------------------- | ------------------------------------------- |
| `RESEND_API_KEY`        | Sending email                               |
| `LINK_SECRET`           | Signing links in emails                     |
| `TURNSTILE_SECRET_KEY`  | The "not a robot" check                     |
| `DEPLOY_HOOK_URL`       | The daily rebuild                           |
| `RESEND_WEBHOOK_SECRET` | Delivery reports from Resend                |
| `KIT_API_KEY`           | Adding confirmed people to the mailing list |
| `KIT_TAG_ID`            | Tagging them in Kit (optional)              |

Always add these as **secrets**, never plain-text variables: each deploy deletes
plain-text variables added in the dashboard. That's how the daily rebuild
silently stopped from 3 November to 8 December 2026.

---

## When something goes wrong

Problems are emailed to `HQ_EMAILS`. Then look at:

- **System** at the bottom of `/admin`: each scheduled job, when it last worked
  and its last error.
- **Emails** in `/admin`: everything the site sent, and whether it was delivered.
- **Logs:** Cloudflare dashboard → the Worker → **Logs**.

| Problem                           | Usual cause and fix                                                                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guests didn't get the address     | A missing `RESEND_API_KEY` or `LINK_SECRET`, the domain unverified in Resend, or no location set for the gathering. The next hourly run catches up. |
| The homepage date hasn't moved on | `DEPLOY_HOOK_URL` is missing or not a secret. Copy the hook from **Settings → Builds → Deploy hooks** and save it with `wrangler secret put`.       |
| The hourly job has stopped        | Check **Settings → Triggers** lists both schedules, and **Deployments** for a failed deploy.                                                        |
| A Pair can't sign in              | Their email must match exactly the one on the Circle's team. Check spam, and the Circle's page in `/admin`.                                         |
| A phone is lost                   | `/admin` → **Pairs and hosts** → **Sign someone out everywhere**, and take them off the team if needed.                                             |
| A Circle needs looking into       | **Pause** it from its page in `/admin`: nothing more goes to its guests or hosts.                                                                   |

**Before changing a Pair's email address, confirm the request with them by phone
or in person.** Whoever controls the new address can see the Circle and its
guests.

---

## What never goes in this repository

Anyone can read this repository, and a commit stays in its history even after the
file is deleted. Never commit:

- guests' details: session notes, sign-in sheets, attendance files;
- homes and hosts: lists of locations or the people who host;
- the team's pastoral and safety material, including the shepherding and safety
  guides;
- secrets: API keys, `.dev.vars`, deploy hook URLs, passwords.

Keep these files outside this folder. `.gitignore` blocks the usual names, but it
can't catch everything, so check `git status` before committing. If something
private is pushed, tell HQ at once.

---

MIT licensed. See [LICENSE](LICENSE).
