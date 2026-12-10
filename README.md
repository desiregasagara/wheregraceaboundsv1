# Where Grace Abounds

The website for **Where Grace Abounds**: small worship gatherings of 10–20 people,
held in living rooms around the world.

It's a single landing page, plus text pages such as the privacy policy. It
introduces the idea, shows the next gathering date, walks through the rhythm of an
evening, invites visitors to join the mailing list ("Pull up a chair"), and asks
people to host a room. Form submissions are stored in **Kit**.

> [!WARNING]
> **Pushing to `main` deploys to the live site.** The site runs on Cloudflare, which
> rebuilds and publishes it automatically on every push to `main`. Run `bun run test`
> and `bun run preview` before pushing, and use a separate branch for work in
> progress. See [Deployment](#deployment-cloudflare).

**Editing words, images or links?** Log in to the editor at
<https://wheregraceabounds.sanity.studio>. You don't need to read the rest of this file;
see the [team guide](https://docs.google.com/document/d/1RES9D7QIOv4jc8049L9SxnzvOKbEYtJYUJ0Xsnsx61M/edit).

---

## Quick start

You need [Node.js](https://nodejs.org) 22+ and [Bun](https://bun.sh).

```sh
bun install       # install dependencies
bun run dev       # start the dev server at http://localhost:8080
```

Edit a file and the browser updates on its own.

### All scripts

| Command                                            | What it does                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------- |
| `bun run dev`                                      | Dev server with hot reload on port 8080                               |
| `bun run build`                                    | Build the site into `dist/`                                           |
| `bun run preview`                                  | Build, then run it as Cloudflare does, at http://localhost:8787       |
| `bun run check`                                    | Type-check everything, including `.astro` files                       |
| `bun run test`                                     | Run the tests once (Vitest)                                           |
| `bun run test:watch`                               | Re-run the tests on every change                                      |
| `bun run lint`                                     | Check code with ESLint                                                |
| `bun run format`                                   | Auto-format every file with Prettier                                  |
| `bun run format:check`                             | Check formatting without changing files (CI runs this)                |
| `bun run unused`                                   | Find unused files, exports and dependencies (knip, fetched when run)  |
| `bun run deploy:staging`                           | Build and publish the staging copy (see [Staging](#staging))          |
| `bun run db:migrate:local`                         | Set up or update your local RSVP database                             |
| `bun run db:migrate:remote` / `db:migrate:staging` | Update the live / staging database                                    |
| `bun run cf-typegen`                               | Refresh `worker-configuration.d.ts` after changing `wrangler.jsonc`   |
| `bun run import:attendance`                        | Import a past sign-in sheet (see [Past attendance](#past-attendance)) |

The RSVP pages (`/circle`, `/admin`) need a local database: run
`bun run db:migrate:local` once, and copy `.dev.vars.example` to `.dev.vars`. To
sign in locally, go to http://localhost:8080/sign-in and enter an email that leads
a Circle, or `hello@wheregraceabounds.com` for HQ. Without a Resend key the
sign-in email isn't sent: run `npx astro dev logs` and open the link printed there.

---

## The tech, in plain terms

| Piece                                                | Role                                                                                                |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [Astro](https://astro.build)                         | Builds the site into plain HTML files, plus a few pages rendered live (RSVPs, `/circle`, `/admin`). |
| [Tailwind CSS v4](https://tailwindcss.com)           | Styling through utility classes like `mx-auto px-6 text-lg` written in the markup.                  |
| [Cloudflare Workers](https://workers.cloudflare.com) | Hosts the site and runs its scheduled jobs. `wrangler` is Cloudflare's command-line tool.           |
| Cloudflare D1                                        | The RSVP database: Circles, gatherings, guests (`migrations/`).                                     |
| [Resend](https://resend.com)                         | Sends the site's emails: sign-in links, and guests' confirmations and addresses.                    |
| [Sanity](https://www.sanity.io)                      | Where all the site's words, links and photos are edited (the "Studio").                             |
| [Kit](https://kit.com)                               | Stores every form submission and sends the mailing list emails.                                     |
| Cloudflare Web Analytics                             | Counts visits without cookies (the script at the end of `Base.astro`).                              |
| TypeScript                                           | JavaScript with types. Your editor flags mistakes before you run anything.                          |

Fonts (Cormorant Garamond, Great Vibes, Plus Jakarta Sans) are downloaded from Google
Fonts **at build time** and served from this site, so visitors' browsers never contact
Google. They're set up in `astro.config.mjs`.

---

## Where things live

```text
.
├── studio/                  ← THE EDITOR (Sanity Studio), published at
│   │                          https://wheregraceabounds.sanity.studio
│   ├── schemaTypes/         ← The fields editors see: homePage, siteSettings, page.
│   ├── sanity.config.ts     ← Editor menu (Homepage, Site settings, Text pages).
│   └── sanity.cli.ts        ← Where the editor is published.
├── src/
│   ├── pages/
│   │   ├── index.astro      ← The homepage: puts the sections in order.
│   │   ├── [slug].astro     ← One page per Sanity "Text page" (e.g. /privacy).
│   │   ├── sitemap.xml.ts   ← The page list for search engines.
│   │   └── 404.astro        ← "Page not found".
│   ├── components/          ← One file per homepage section (Hero, Pillars, Footer, ...).
│   ├── layouts/
│   │   ├── Base.astro       ← <head>: title, share previews, fonts, favicon.
│   │   └── Prose.astro      ← Layout for text pages like the privacy policy.
│   ├── scripts/
│   │   ├── forms.ts         ← Browser code: form sending, success/error states, host panel.
│   │   ├── reveal.ts        ← Fades sections in as they scroll into view.
│   │   └── scroll.ts        ← Gentle scrolling for links within the page.
│   ├── lib/
│   │   ├── sanity.ts        ← Reads published content from Sanity at build time.
│   │   ├── portable-text.ts ← Turns Sanity rich text into HTML.
│   │   ├── schedule.ts      ← Works out the next gathering date from the schedule.
│   │   └── kit.ts           ← Sends forms to Kit. The two form addresses go here.
│   ├── content.config.ts    ← Loads content from Sanity and checks every field.
│   ├── worker.ts            ← Cloudflare Worker: www redirect, live pages, scheduled jobs.
│   ├── middleware.ts        ← Sends anyone not signed in from /circle and /admin to /sign-in.
│   ├── lib/server/          ← Code that runs only on Cloudflare: sign-in, database, jobs.
│   ├── styles.css           ← Colours, fonts and custom classes (btn-primary, field, eyebrow).
│   └── test/                ← Tests.
├── public/                  ← Files served as-is (favicon.png, apple-touch-icon.png, robots.txt).
├── docs/
│   ├── EDITING.md           ← Short version; links to the team guide (a Google Doc).
│   ├── brand/               ← Source logo (wga-monogram.jpg); the favicons are made from it.
│   ├── templates/           ← attendance.csv: the layout for past sign-in sheets.
│   └── ROADMAP.md           ← Planned work, in chunks.
├── sanity.project.json      ← Sanity project ID, dataset and Studio address (shared).
├── astro.config.mjs         ← Build settings, fonts and allowed image hosts.
├── migrations/              ← The RSVP database's tables, one numbered file per change.
├── scripts/                 ← import-attendance.ts: imports past sign-in sheets.
├── wrangler.jsonc           ← Cloudflare settings: schedules, database, staging.
└── tsconfig.json / eslint.config.js / vitest.config.ts / bunfig.toml
```

### How a page is put together

1. Editors change content in the **Studio** and press **Publish**. A Sanity webhook
   then starts a Cloudflare build (see [Deployment](#deployment-cloudflare)).
2. During the build, `src/content.config.ts` fetches the published **Homepage**,
   **Site settings** and **Text pages** from Sanity (`src/lib/sanity.ts`) and checks
   every field. A missing field or malformed URL **stops the build** with a message
   naming the field, and the live site keeps its previous version.
3. `src/pages/index.astro` passes each section's content to its component in
   `src/components/`. The components only handle layout. **No visible text is
   written in them.**
4. Photos are downloaded from Sanity's image CDN at build time and served,
   resized, from this site, so visitors never contact Sanity.
5. The interactive parts (sending forms, the host panel, fading sections in, gentle
   scrolling) are plain TypeScript in `src/scripts/`. No front-end framework is
   involved.

### Working on the Studio

The Studio is its own small app with its own packages. It uses npm, not Bun:

```sh
cd studio
npm install
npm run dev       # run the editor locally at http://localhost:3333
npm run deploy    # publish changes to https://wheregraceabounds.sanity.studio
```

You need to be logged in (`npx sanity login`) and a member of the Sanity project
`raurlt47`. Changes to `studio/` only reach editors after `npm run deploy`. Pushing to
`main` doesn't deploy the Studio.

### Common developer tasks

- **Add a field or homepage section:**
  1. Add the field to `studio/schemaTypes/homePage.ts` and run `npm run deploy` in
     `studio/`.
  2. Fill it in and publish it in the Studio.
  3. Add it to the `home` schema in `src/content.config.ts`, and use it in a
     component.

  Do it in that order, because the site's build fails if a required field isn't
  published yet.

- **Add a text page:** no code needed. Create it under **Text pages** in the Studio,
  and it's published at `/<web address>`.
- **Change colours:** the `:root { ... }` block in `src/styles.css`. `--primary` is the
  green and `--background` the beige.
- **Change fonts:** the `fonts` list in `astro.config.mjs`, plus the `--font-serif`,
  `--font-script` and `--font-sans` lines at the top of `src/styles.css`.

---

## Past attendance

Gatherings held before the portal still count towards who's a regular. Put each
Circle's past sign-in sheet in a spreadsheet laid out like
[`docs/templates/attendance.csv`](docs/templates/attendance.csv): one row per
person (`name`, and `email` and `brought by` if known), one column per gathering
headed by its date (`2026-09-11` or `11/09/2026`), and an `x` where they came.
Save it as CSV (Google Sheets: **File → Download → CSV**), then:

```sh
# Try it on your own copy first; this also shows anything odd in the sheet.
bun run import:attendance -- --file sheet.csv --circle romsey \
  --create "Romsey Living Room" --city Cambridge --pair "Sam & Hannah"

# Then the real database (add --dry-run to only preview).
bun run import:attendance -- --file sheet.csv --circle romsey --remote --yes
```

`--create` is only needed the first time, to add the Circle. Gatherings are
taken to have started at 19:00 London time (change with `--time`). The import can
run again with a corrected sheet: people are matched by email, or else by name, so
nobody is added twice; give two people with the same name an email each. At the
end it lists the city's regulars: people who came on at least 3 of the city's last
10 gathering nights (the rule is the `attendance` view, in
`migrations/0005_regulars.sql`).

## HQ (`/admin`)

HQ's pages, for the emails in `HQ_EMAILS`.

**Overview** (`/admin`, `src/lib/server/health.ts`) is for seeing how it's
going and acting only where HQ is needed. It opens with growth, so the first
thing HQ sees is the fruit, then where HQ can help. In order:

- **The last 90 days**, in a sentence: gatherings held, new faces welcomed,
  new Circles begun (and how many a Pair commissioned), Circles released by
  their Mentor Pair. Then four headline numbers (Circles meeting,
  generations, people welcomed, how many came back), the rest in a line
  below, and **Ready to multiply**: Circles full every time lately.

- **Where HQ can help:** a failing or late job, people waiting in a city, and Circles
  with something only HQ can sort (`forHq`): paused, no Pair, no Mentor Pair,
  gone quiet for 75 days. A new Circle's early signs (not signed in, no date
  open) go to its Mentor Pair instead, and HQ's own new Circles are given 14
  days (`HQ_GRACE_DAYS`) before they show. "All's well" when there's nothing. Wording throughout is about the next
  step, not what's missing ("Ready for its next date to be set").

- **Circles**, as the family tree: one line each, under the one that
  commissioned it, marked "HQ can help" or "new, walked with by its Mentor Pair".
- **Cities**, with the next night and people waiting, who can be passed to a
  Pair.
- **System**, folded away unless a job is failing: each scheduled job and when
  it last worked (the `job_runs` table).

"Came back" and "regular" count nights in a city, whichever of its Circles
someone went to. Numbers only: no guest's details.

HQ's tools (`src/lib/server/hq.ts`), each recorded in the change log:

- **Start a Circle** (`/admin/circles/new`): HQ's own (generation 1), or on
  behalf of a Pair (recorded as started from their Circle, copying its
  rhythm). It starts on the homepage's schedule, pending until one of its
  Pair signs in, and they get the same welcome as a commissioned Pair.
- **A Circle's page** (`/admin/circles/<slug>`): what needs HQ, its Mentor
  Pair, its numbers and the Circles it started; who leads it, with each
  person's changes under **Change** (role; email in every Circle; sign out
  everywhere; take off the team, which locks them out at once; a Circle always
  keeps one of its Pair) and **Add someone**; its latest changes; and, set
  apart under "When it needs more support", walking with it longer or
  releasing it, pausing it, and **deleting** it (only one that has never met
  and sent out no Circles, with no one booked; HQ types its name to confirm.
  Its dates, places and team go with it. One that has met stays, since its
  guests' history belongs to the city).
- **Pause** a Circle, e.g. while a concern is looked into: it takes no new
  guests and opens no dates, its share link stops working, and nothing goes
  out about its coming evenings (the address email, "Still coming?", the
  host's emails before a date). Its Pair still sees it, with a note. HQ can
  also skip its upcoming dates, telling the guests. Unpausing sends anything
  still due on the next hourly run.
- **Pass people waiting** in a city to a Pair: one email to that Circle's
  Pair with their names and emails, replies to HQ (migration
  `0011_interest_passed.sql` records to whom and when, so nobody is passed
  twice). Choose the nearest Pair; those in the same city are listed first.
- **Sign someone out everywhere** (on Pairs and hosts): ends every session
  for an email and cancels unused sign-in links.
- **Changes** (`/admin/changes`): the `audit_log`, newest first, by Circle or
  by who made the change.
- **Resend an address**: from the email log (below).

**Emails** (`/admin/emails`), a simple sent-mail folder of everything the site
sends (`src/lib/server/email-log.ts`). Search by recipient, filter by kind or
failures, and open one to see it as it was sent. Every sender logs through
`logEmail`. What an email said is kept 30 days, address emails (which hold the
private address) 6 months, and sign-in links never; the hourly job then clears
it, keeping who, what and when (migration `0007_email_log_content.sql`).
**Email wording** (`/admin/emails/wording`) previews every email whose words
HQ can change, with made-up details: guests', hosts', and Pairs' and their
teams' (inviting a new Pair, an apprentice, a host or a team member; a bounced
invitation; walking with a new Circle and its release). Their words (subject,
heading, message, and for some what follows the button, or each warning sign)
are edited in the Studio (**Email wording**, `src/lib/email-wording.ts` holds
the standard wording, and which parts each email has); the address, links,
buttons, safety contacts and sign-off stay in code (`guest-emails.ts`,
`host-emails.ts`, `team-emails.ts`), so an email can't lose them. Sign-in
links, email-address changes and HQ's alerts keep fixed wording: they're about
security. Changes reach emails once the site rebuilds after
publishing. The Studio shows the new document after `npm run deploy` in
`studio/`.

**Delivery status.** Resend calls `/api/resend-webhook` when an email is
delivered, delayed, bounces or is marked as spam; each call's signature is
checked (`src/lib/server/resend-webhook.ts`, migration `0008_email_status.sql`).
The log shows the status, and a bounce on an email about an upcoming
gathering emails its Pair. **Resend** on an email sends it again; an address
email is sent again as the location is now, once it's due. To set it up: in
Resend → Webhooks, add `https://www.wheregraceabounds.com/api/resend-webhook`
(and the staging address) for the delivered, delayed, bounced and complained
events, then save each webhook's signing secret as the Worker secret
`RESEND_WEBHOOK_SECRET`. Until then the endpoint answers "Not set up".

## The Pair workspace (`/circle`)

Where each Circle's Pair runs their gatherings, made for a phone (it can be added
to the home screen, `public/circle.webmanifest`). After signing in, a Pair sees
their Circle (`src/pages/circle/`, logic in `src/lib/server/workspace.ts`):

- **Overview**, in the order a Pair needs it:
  - Under its name, what it has grown to: gatherings so far, people welcomed,
    how many came back, Circles sent out.
  - **Welcome**, for a new Circle until it's ready: add where you meet,
    choose when (a rhythm, or one date), invite your first guests. Each step
    ticks itself off.
    - **Your next steps**: mark who came last time, newcomers waiting for a yes, dates
      with no place yet. Only shown when there's something.
  - The next gathering: chairs taken, where it meets (changed in one tap), the
    guest list and messaging guests.
  - **Making disciples**: commissioning a new Pair (or how many of the 3
    gatherings are held), regulars who might be ready, and the Circles it's
    Mentor Pair to.
  - The later dates; **Add a date** by hand; the share link with a QR code; and
    links to everything else. HQ also sees a link to `/admin` in the header.
- **A gathering:** where, when and how many first (choose one of the Circle's
  locations; its chairs fill in and can be changed for that date); who's coming,
  with _first time_, _returning_ and _regular_ badges and who brought them;
  approve or decline newcomers; remove someone who can't come (the chair
  passes on); the waitlist; **Seat a guest**, with a warning before adding a
  chair past capacity, and a choice of which emails the site sends them (their seat now; the
  location and anything that changes; a thank-you after), all ticked unless
  the Pair unticks them (`rsvps.email_seat`, `email_updates`, `email_thanks`,
  migration 0017; Message guests still reaches everyone); **Photos from the
  evening**, a link to a shared album for the thank-you; and **the same
  person, recorded twice** (`src/lib/server/people-merge.ts`, migration
  0018): seating someone whose name looks like a past guest of the Circle
  asks "Have you welcomed them before?", and the guest list asks "Same
  person?" about any that slipped through. Yes joins the records (keeping the
  one with an email, their evenings, details and fuller name; links already
  emailed still work); no is remembered. A guest can be seated with no email
  (just a name, and a phone if they have one): the site emails them nothing,
  and **Send on WhatsApp** beside anyone with a phone opens WhatsApp with the
  same words as the emails written (their seat, the location, a change of
  place, thank you), for the Pair to send themselves (`src/lib/whatsapp.ts`,
  `whatsapp-messages.ts`); the Circle's home page has **Add a guest**; recording who came, and adding anyone who came but wasn't on the
  list; **Message guests** (below); skipping the date (guests are told).
- **Thank you for coming** (`src/lib/server/thanks-emails.ts`, hourly): the
  morning after (once the gathering is completed, within a week), each guest
  marked as came is thanked, in HQ's wording, with a "See the photos" button
  if the Pair has added an album link, and a way to choose their next evening.
  Marking who came is what sends it.
- **Message guests:** the Pair writes a subject and message to everyone with a
  chair (after the evening, everyone who came), and the waitlist if they choose.
  Each guest gets their own email in the branded layout
  (`src/lib/server/email-layout.ts`), greeted by name and signed from the Pair,
  with replies going to whoever sent it. Up to 3 messages a day per date.
- **Hosts** (`src/lib/server/host-emails.ts`, migration `0010_hosts.sql`): a
  location can say whose home it is (name and email). The host never signs
  in: the hourly job sends them three short emails about each evening there:
  when it's set ("Looks good"), two days before (headcount and first names
  only, who's new or a regular, and that the Pair handles late arrivals and
  closes on time), and the morning after ("Happy to host again" or "Ready
  for a rest"). Taps go through signed links and a confirm page (`/host`);
  the Pair sees the answers on the date and Locations pages. Removing a
  location or resting deletes the host's details with the address.
- **Locations:** the places the Circle meets, each with its private address,
  arrival notes and chairs, and one default for new dates. Locations change from
  one gathering to the next, so each date points to one. Changing an address,
  or moving a date to another place, sends guests who already had it the new
  one, as "A change of place" (it says the plan has changed, in HQ's wording,
  not as the usual address email; `rsvps.address_changed`, migration 0015);
  removing a location deletes its address.
- **People:** everyone who's had a place, how often they've come across the city
  and when they last came. Each person's page shows all their sessions; the Pair
  can mark this Circle's as came / didn't come and add a session that was
  missed, so badges stay true after the event.
- **Past gatherings:** every gathering held, with how many came.
- **All dates** (`ahead.astro`, `src/lib/server/planning.ts`): the next six
  months of dates, including those the rhythm hasn't opened yet (worked out
  from the rhythm, not stored). A Pair can skip one in advance (stored as
  skipped under the id the rhythm would give it, so the hourly job never opens
  it), bring it back, or add a date by hand. The overview shows the next date and
  the one after it, however far off. Dates open about three months ahead
  (`OPEN_DAYS_AHEAD`).
- **Settings:** where it meets (city, country, time zone: changeable until
  its first gathering, and by HQ after; open dates keep their local time,
  `src/lib/server/circle-place.ts`), names, area and phone, the rhythm that opens dates by itself and
  the months it skips, chairs for new dates (only when there's no usual
  location), approving newcomers, and resting (which deletes every location).
- **Warnings:** a date within two weeks with no location yet is flagged on the
  overview, since locations often change from one gathering to the next.

- **Making disciples** (`grow.astro`, `src/lib/server/growth.ts`): Pairs
  disciple Pairs. Commissioning comes first.
  - _Regulars who might be ready_: the city's regulars who've come to this
    Circle, have an email and aren't leading yet, most faithful first (with how
    many people they've brought).
  - _Make apprentice_: they join the Circle as an apprentice and are emailed an
    invitation to sign in. Apprentices can see and help with gatherings, but
    can't commission or make apprentices.
  - _Invite to host_: a short email from the Pair, replies to them.
  - _Commission a new Pair_: once the Circle has held 3 gatherings (HQ any
    time). They choose where it'll meet (city, country and time zone,
    anywhere in the world; prefilled with their own). Their Circle starts
    _pending_ with the same rhythm,
    recording this Circle as its parent, and goes live the first time one of the
    new Pair signs in. Commissioning is vouching: trust passes from Pair to Pair.
  - _Circles you started_: how each is doing (generation, gatherings held, how
    full the last one was, how many came back), and whether you're still
    walking with it.
  - A prompt when the room has been full 3 times running.
- **Walking with a new Circle** (`src/lib/server/discipling.ts`): the Pair who
  commission a Circle are its **Mentor Pair** (`mentor` in the code), and are
  responsible for it while its new Pair find their feet. From commissioning until it has held 3 gatherings, or 6 months after it
  goes live if that comes first, they:
  - see all of it in their workspace, read-only, since it's the new Pair's to
    run (`src/middleware.ts` refuses their changes everywhere but its Team page);
  - look after who leads it on its **Team** page;
  - are who its new Pair are told to ask, about anything;
  - are emailed (`src/lib/server/walk-with-jobs.ts`, hourly) when it shows a
    warning sign (its Pair not signing in after a week, no date open for 3
    weeks, full 3 times running), each sign once while it lasts, and before
    it's released (one gathering left, or 2 weeks before its date).

  They, or HQ, can walk with it 3 months longer (from then only the date ends
  it, not its gatherings) or release it early. When it's released both Pairs
  are emailed; its own Pair look after their team from then, and the
  commissioning Pair see only its numbers. A Pair still being walked with can
  commission once their Circle has held 3 gatherings, like anyone, and walk
  with the new Circle in turn. HQ walks with any Circle whose parent is paused
  or has no Pair (flagged on `/admin`, and no one is emailed), and with the
  ones HQ started. A concern about someone's safety goes to the Pair who
  commissioned the Circle (`safetyContact`), while walked with and after;
  they bring HQ in as needed. HQ is the contact only for Circles with no such
  Pair.

- **Team** (`/circle/<slug>/team`, `src/lib/server/team.ts`): who leads the
  Circle, and how each invitation is going (sent, arrived, bounced). Whoever
  looks after the team (above) can add one of the Pair or an apprentice, change
  roles, take someone off (a Circle always keeps one of its Pair), correct the
  email someone signs in with for this Circle, and send an invitation again
  (once an hour). Everyone else on the team is told who to ask.
- **Guides:** written by HQ in the editor (**Guides for Pairs**), each marked for
  Pairs, apprentices or commissioning, and shown to the people they're for.

Two days before each gathering the Pair is emailed who's coming
(`src/lib/server/pair-digest.ts`). Every change is recorded in `audit_log`.

## Signing in (Pairs and HQ)

Pairs (`/circle`) and HQ (`/admin`) sign in with a link sent to their email; there
are no passwords. The link works once, for 15 minutes, and opens a page with a
**Continue** button. A session then lasts 30 days. Who may sign in is decided by
the database: Circle members (`circle_members`) and the emails in `HQ_EMAILS`
(`wrangler.jsonc`). Removing someone from a Circle locks them out at once. The code
and its reasoning are in `src/lib/server/auth.ts`.

## Forms

**"Pull up a chair"** (the homepage sign-up) asks the site for a place in the
person's city. If their city has no Circle yet, their interest is noted for HQ.
They get an email either way. The rules are in `src/lib/server/places.ts` and
`seats.ts`; the wording they see is in Sanity (**Studio → RSVP wording**), with
the standard wording in `src/lib/rsvp-wording.ts` used for any empty field.

### Cities with several Circles

The community belongs to the city: guests are **shuffled between its Circles** so
each evening feels fresh, and locations change from one gathering to the next.

- **Which gathering someone gets** (`chooseGathering` in `seats.ts`): from the
  soonest gathering with a free chair, any gathering with room in the following
  week counts, and they get the Circle they've been to least recently (one
  they've never been to first), then the earliest. If all are full, they join the
  earliest one's waitlist. Someone already booked in the city is told so (on
  the same night, if they chose one).
- **The homepage form** (`SignupForm.astro`, `src/scripts/forms.ts`): one
  column in the order people fill it in: city (with suggestions that narrow as
  they type, cities with a Circle first, from `/api/cities` and
  `src/data/uk-places.ts`), which evening, name and email, the update tick box,
  and the button last. The evening space keeps its size, so nothing moves
  under the pointer, and it updates as the city is typed: two evenings to
  choose between (`nightsOfCity`, from `/api/evenings`; the shuffle then picks
  the Circle), which one it is, or that there's none yet. The button waits for
  the robot check instead of asking for a second press. Share links offer the
  Circle's next two dates (`datesOfCircle`). Evenings are marked "Filling up"
  or "Full: join the waitlist", never with numbers. Confirmation emails link
  `/calendar/<gathering>.ics`, an "add to calendar" file with the date, time
  and area, never the address.
- **Areas.** Each Circle can have a public area (e.g. "Romsey", never the
  location), set by its Pair. Messages say "See you on Friday 12 February in
  Romsey". The homepage doesn't ask for one: guests are shuffled across the
  city. (The seat rules still accept an area, and `areasOfCity` lists them, for
  bringing it back as a two-step choice where a city's Circles are far apart.)
- **Chairs kept for invites.** On the Circle page the Pair sets how many of
  each date's chairs are kept for people they invite (share links, friend
  links, Seat a guest); the website can fill the rest, and the next gathering
  shows both as bars. Lowering the number seats anyone waiting from the
  website. Two days before a date, any kept chairs still free open to the
  website, and the hourly job seats whoever was waiting from it. The rules are
  `keptChairs` and `hasChairFor` in `seats.ts`, used wherever a seat is given;
  nobody takes a chair while someone waiting could have it (migration
  `0006_invite_chairs.sql`).
- **Two dates at a time.** Someone booking themselves (homepage, share and
  friend links) holds at most two upcoming dates (`MAX_FUTURE_PLACES`); hosts
  seating someone aren't limited.
- **Still coming?** A week before a gathering, anyone with a chair who booked
  more than three weeks ahead gets one email with a single "I can't come any
  more" button (`still-coming.ts`, migration `0009_still_coming.sql`).
- **Friends stay together.** Share links (`/c/<slug>`) and friend links go to
  that Circle, never shuffled. A friend link for an evening that has passed
  offers the same Circle's next date, still crediting the friend.
- **Regulars and badges are per city**, by gathering night (two Circles meeting
  the same Friday count once). The Pair's roster also notes "first time with you".
- **Country.** Circles and interest have a country (ISO code, default GB), so
  Cambridge (GB) and Cambridge (US) are different cities. The homepage uses the
  site's country from Site settings.
- **City view.** Pairs see the whole city's next nights on their overview once it
  has more than one Circle; HQ sees every city at `/admin`.
- **Paused months.** Each Circle's rhythm can skip months (Settings), e.g.
  January, April and September for Cambridge, so dates aren't opened by mistake.

Spreading newcomers evenly between rooms is a later step: it would be a change
to `chooseGathering`'s tie-break.

The same form posts to [Kit](https://kit.com) (`src/lib/kit.ts`) only if the
person ticks "keep me posted", to the **Mailing list** form, which sends a
confirmation email first (double opt-in). The site no longer has a hosting form or
hosting prompts: hosting is offered to people who've been to gatherings. Kit's
**Gatherings & hosting** form keeps the hosting interest gathered before.
**Only send broadcasts to
subscribers of the Mailing list form**, using a segment of "subscribed via Mailing
list". People in Gatherings & hosting, and people who only RSVP'd, haven't agreed
to newsletters.

**Other RSVP pages**, all rendered live and kept out of search results:

| Page                    | What it's for                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `/c/<slug>`             | A Circle's share link, e.g. `/c/cambridge`, for the Pair to send to people they invite   |
| `/g/<gathering>?from=…` | The "bring a friend" link in guest emails; records who brought whom                      |
| `/cancel?t=…`           | The cancel link in guest emails. Opening it only shows what it's for; the button cancels |

Every RSVP form has Cloudflare **Turnstile**'s "not a robot" check
(`src/components/Turnstile.astro`) and the hidden honeypot field. Locally, Turnstile
uses Cloudflare's test keys, which always pass.

**Connecting the forms:** paste each form's address into `KIT_FORMS` in
`src/lib/kit.ts`. Find it in Kit by opening the form and clicking **Embed → HTML**:
it's the `action="…"` URL, which looks like `https://app.kit.com/forms/<id>/subscriptions`.
The setup steps are in [docs/ROADMAP.md](docs/ROADMAP.md), chunk 1.1. Until a form is
connected, submitting it fails and shows the fallback below.

**If sending fails** for any reason, the visitor sees a "please try again" message
with an **"email us your details instead"** link. It opens their email app with a
message to hello@wheregraceabounds.com, with the subject and all their details already
filled in, so nobody is lost. A hidden "honeypot" field filters out most spam bots.

**Kit's free plan** allows up to 10,000 subscribers and unlimited forms, but only
**one login**. A second login (for a partner) needs a paid plan.

---

## Deployment (Cloudflare)

The site is a [Cloudflare Worker](https://developers.cloudflare.com/workers/) that
serves static files and renders the RSVP pages live. It's connected to this GitHub
repository.

- **Every push to `main` builds and deploys to production**, so anything merged into
  `main` goes live within a minute or two. Try visible changes on
  [staging](#staging) first.
- **Every Publish in the Studio also rebuilds the site.** A Sanity webhook calls a
  Cloudflare deploy hook, so content changes go live within a couple of minutes.
- **The site also rebuilds every morning at 05:00 UTC**, so the next gathering date
  (worked out from the schedule by `src/lib/schedule.ts`) moves on by itself the day
  after each gathering. The cron trigger is in `wrangler.jsonc`, and
  `src/worker.ts` calls the deploy hook. The hook's URL is the Worker **secret**
  `DEPLOY_HOOK_URL` (it isn't in the repo). It must be a _secret_, not a plain-text
  variable: every deploy removes plain-text variables added in the dashboard, which
  is how the rebuild silently stopped from 3 November to 8 December 2026. If it's
  missing or the hook refuses, HQ is now emailed.
- **Every hour**, the same Worker runs the gathering jobs (`src/lib/server/jobs.ts`).
- To work on something without publishing it, use another branch and merge it into
  `main` when it's ready.
- Build progress, logs and rollbacks are under **Workers & Pages → (this worker) →
  Deployments** in the [Cloudflare dashboard](https://dash.cloudflare.com). To undo a
  bad deploy, roll back to the previous version there, then fix `main`.

On each push, Cloudflare runs `bun run build`, which writes the site to `dist/`, and
then publishes it with `npx wrangler deploy`, which reads `wrangler.jsonc`. The
`name` in `wrangler.jsonc` must match the Worker's name in the Cloudflare dashboard.
The build also writes the Worker's settings to `dist/server/wrangler.json`, which
`wrangler deploy` picks up. In package scripts, wrangler is called as
`npm exec --yes -- wrangler`.

### Staging

A separate copy of the site, the `wheregraceabounds-staging` Worker, with its own
empty database and no daily rebuild. Search engines are told not to list it.
`bun run deploy:staging` builds and publishes your current branch there (you need
to be logged in: `npm exec --yes -- wrangler login`). Check it on staging, then
merge into `main`.

The staging settings are the `env.staging` block in `wrangler.jsonc`. Cloudflare
chooses them while the site is built (`CLOUDFLARE_ENV=staging`), not when it's
deployed.

**Before you push:**

```sh
bun run check     # no type errors
bun run test      # tests pass
bun run preview   # the site works when run the way Cloudflare runs it
```

### Automatic checks and updates

- **CI** (`.github/workflows/ci.yml`) runs the type check, lint, formatting check,
  tests and a full build on every pull request and every push to `main`. `main`
  only accepts changes that pass.
- **Dependabot** (`.github/dependabot.yml`) opens a few grouped pull requests each
  Monday. The **dev-tools** group (tests, linting, formatting, types) merges itself
  once CI passes. The **site** group (Astro, Tailwind, wrangler) waits for you:
  deploy its branch to staging, check the site, then merge. Major versions are left
  for a deliberate yearly upgrade; security fixes still come through.

---

## Tests

Tests live in `src/test/` and use a fake network, so running them never sends real
emails.

- `schedule.test.ts` checks the next gathering date and its start time.
- `portable-text.test.ts` checks how Sanity rich text becomes HTML.
- `auth.test.ts` checks signing in: links work once and expire, sessions end,
  and only Circle members and HQ can sign in.
- `schema.test.ts` checks the database rules and the family tree of Circles on a
  temporary local database.
- `attendance-import.test.ts` checks reading sign-in sheets, importing them
  twice without duplicates, and who counts as a regular.
- `time.test.ts` checks converting local times to UTC across clock changes.
- `seats.test.ts` checks the seating rules: the last chair, the waitlist,
  approving first-timers, cancelling, and shuffling guests between a city's
  Circles (areas, countries).
- `places.test.ts` checks the RSVP flow and its emails, including friend links
  staying with their Circle.
- `workspace.test.ts` checks the Pair workspace: badges, approving, removing,
  attendance, changing or skipping a date, settings, the city view, and the
  Pair's email two days before.
- `forms.test.ts` checks the homepage form: the RSVP, "keep me posted" to Kit,
  "try again" replies and the fallback email.
- `rsvp-wording.test.ts` checks Sanity's wording over the standard wording.
- `links.test.ts` checks that signed links in emails can't be forged or altered.
- `address-emails.test.ts` checks the 48-hour address email: every confirmed
  guest gets it once, including late joiners, and failures are retried and reported.
- `gathering-jobs.test.ts` and `jobs.test.ts` check the other hourly steps, and
  that failures email HQ without repeating every hour.
- `canonical.test.ts` checks the redirect to the www address.
- `hq.test.ts` checks HQ's tools: starting and pausing Circles (a paused
  Circle's emails are held, then sent once it's unpaused), editing who leads
  one, signing out everywhere, passing people waiting to a Pair, the jobs'
  status and the change log.
- `member-email.test.ts` checks the invitation's sign-in link, HQ changing the
  email a Pair signs in with, and commissioning the same Pair twice.
- `discipling.test.ts` checks walking with a new Circle (who, until when,
  extending and releasing), who can see and change what, the Team tools, and
  invitations that bounce.
- `health.test.ts` checks the network's numbers, flags, family tree and
  demand by city.

Add new tests there as `*.test.ts` files.

---

## When something goes wrong

Problems are reported by email to `HQ_EMAILS`, with subjects starting
"[Where Grace Abounds]". Three places tell you most things:

- **Job status:** **System** at the bottom of `/admin` (open by itself when a
  job needs a look): each job's state (working,
  failing, late, not run yet), when it last worked and its last error. Or:
  `npm exec --yes -- wrangler d1 execute wga-db --remote --config wrangler.jsonc --command "SELECT * FROM job_runs"`
- **Logs:** Cloudflare dashboard → Workers & Pages → the Worker → **Logs**.
- **Emails:** the [Resend dashboard](https://resend.com/emails) shows every email
  sent, and whether it was delivered or bounced.

**Guests didn't get the address.** Look at `last_error` for `address-emails`.
Usually one of:

- a secret is missing: `RESEND_API_KEY` or `LINK_SECRET` (Worker → Settings →
  Variables and Secrets);
- the email domain isn't verified in Resend any more (Resend → Domains);
- the gathering has no address: add the Circle's usual home, or the gathering's own.

Once it's fixed, the next hourly run sends to everyone still waiting, and nobody
gets it twice. To see who has had it:
`… --command "SELECT p.name, r.address_sent_at FROM rsvps r JOIN people p ON p.id = r.person_id WHERE r.gathering_id = 'romsey-2026-12-11'"`

**The homepage's next date hasn't moved on** (or "The daily rebuild failed").
The 05:00 rebuild needs the `DEPLOY_HOOK_URL` secret. Check the Worker's
**Settings → Variables and Secrets** lists it as a _Secret_. If not: **Settings →
Builds → Deploy hooks**, copy the hook's URL (or create one for `main`), then
`npm exec --yes -- wrangler secret put DEPLOY_HOOK_URL --config wrangler.jsonc --env=""`
and paste it. To rebuild straight away, run the deploy hook from that page, or
publish anything in the Studio.

**"The hourly job has stopped."** Check the Worker's **Settings → Triggers** still
lists both schedules, and its **Deployments** for a failed deploy. Roll back to the
last good version if needed.

**A Pair can't sign in.** Their email must match their `circle_members` row exactly
(see who leads it on the Circle's page in `/admin`). Invitations link to the
sign-in page with the right address filled in; the usual slip is typing another
of their addresses, which by design gets no reply. Sign-in emails can land in
spam, and each address can ask for 3 links per 15 minutes. If an invitation
bounces, whoever sent it is emailed, with the Circle's Team page, where it can
be corrected or sent again.

**A Pair has a new email address.** For one Circle, whoever looks after its team
can correct it on its Team page. For every Circle at once: the Circle's page in
`/admin` → **Change** under their name → **Change their email, in every Circle**. It moves them in every Circle they help lead, keeps their role, signs
the old address out everywhere, emails the new one a link to sign in, and tells
the old one (if it was ever used), in case the request wasn't really theirs.
Check a request like this with the person, by phone or face to face, before
making it: whoever controls the new address can open the Circle and its guests.
HQ's own addresses are the `HQ_EMAILS` setting.

**A phone is lost, or someone shouldn't be signed in any more.** `/admin` →
Pairs and hosts → **Sign someone out everywhere**; to stop them signing in
again, take them off their Circle's team as well.

**Something about a Circle needs looking into.** Pause it from its page in
`/admin`: nothing more goes to its guests or hosts (including the address)
until it's unpaused.

**The site is down, or a deploy broke it.** Cloudflare → the Worker →
**Deployments** → roll back to the previous version, then fix `main`.

## Roadmap

Planned work (the mailing list service, a CMS, finding a gathering, resources, and the
support page) is in [`docs/ROADMAP.md`](docs/ROADMAP.md), split into chunks that can
each be picked up on their own.

---

## License

MIT. See [LICENSE](LICENSE).
