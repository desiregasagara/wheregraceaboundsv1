# Roadmap

Where the Where Grace Abounds site is heading, broken into chunks that can each be
picked up and finished on their own. It's written for developers and coding agents
coming in with no prior context.

_Last updated: 2026-12-09._

---

## How to use this document

- Every chunk has an **ID**, a **type**, what it **depends on**, the **steps**, and a
  **"done when"** checklist. Pick a chunk whose dependencies are finished.
- **Type `HUMAN`** means a person has to do it: create accounts, make decisions, or
  write content. Agents shouldn't attempt these. If you're blocked on one, stop and ask.
- **Type `BUILD`** is code work. Do it on its own branch, never directly on `main`.
- When you finish a chunk, tick it off in [Status](#status) and add anything you
  decided along the way to the [decision log](#decision-log).

### Ground rules (read before any BUILD chunk)

1. **Pushing to `main` deploys to the live site.** Cloudflare runs `bun run build`,
   then `npx wrangler deploy`, on every push. Work on a branch and merge only once
   `bun run test`, `bun run lint` and `bun run preview` all pass. **Anything visitors,
   guests or Pairs will see goes to staging first** (`bun run deploy:staging`, see
   the README) and is checked there before it's merged.
2. **Keep the design as it is.** Colours, fonts and layout are settled (see
   `src/styles.css`). Change the look only when a chunk says to.
3. **Never handle payments or passwords in our own code.** Those go to the
   specialist services named below. Pairs and HQ sign in with emailed links, so
   there are no passwords. **Home addresses**
   are the one exception (decided 2026-11-17, Phase 6): they're kept in the D1
   database, shown only to the gathering's Pair, emailed only to confirmed guests 48
   hours before, and deleted once the gathering is over.
4. **Non-technical people must be able to edit content.** All copy, links and
   images live in Sanity (`studio/schemaTypes/`), never in components. If a change
   puts visible text into code that only developers can edit, it's wrong. Public
   pages and guest emails follow this rule; the screens of the signed-in Pair
   workspace (`/circle`) and HQ (`/admin`) may keep their wording in code.
5. Use Bun (`bun install`, `bun run …`). Inside package scripts, call wrangler as
   `npm exec --yes -- wrangler`, not `npx`. Bun replaces `npx` with its own runner,
   which hangs when it tries to resolve wrangler.
6. **Keep the moving parts few.** Adding a service, an account or a package needs
   a decision-log entry saying why it's worth its upkeep (see
   [Keeping it low-maintenance](#keeping-it-low-maintenance)).

---

## The goal

A site that:

1. helps people **find a living-room gathering near them**,
2. **equips people to start their own**, with guides, the Gathering Playbook and
   downloads,
3. lets people **support the work financially**, through donations and merch,
4. can be **run day to day by the founder and one non-technical person**, without a
   developer.

### The approach in one paragraph

The website presents things and, since Phase 6, runs Circles: gatherings, RSVPs and
the automatic address email. Specialist services handle the rest: **Kit** for the
mailing list, **Resend** for sending email, **Sanity** for content
editing, a **donation platform** for giving, and **Fourthwall or Shopify** for merch.
Each one has its own dashboard that a non-technical person can use. The site itself
moves from a server-rendered app (TanStack Start) to a static **Astro** site on
Cloudflare. That leaves no server to maintain, so it can sit for years without
needing attention.

### Target architecture

| Need                                | Service                                 | Managed in          |
| ----------------------------------- | --------------------------------------- | ------------------- |
| Website                             | Astro (static), hosted on Cloudflare    | This repo           |
| Copy, images, pages, resources      | Sanity                                  | Sanity Studio       |
| Mailing list                        | Kit                                     | Kit dashboard       |
| Gatherings, RSVPs, seats, waitlists | This site: Cloudflare D1 (Phase 6)      | `/circle`, `/admin` |
| All site emails (address, sign-in)  | Resend                                  | Resend dashboard    |
| Sign-in for Pairs and HQ            | Emailed sign-in links (this site)       | `/admin`            |
| Donations                           | Stripe Payment Links, or Fourthwall     | That service        |
| Merch                               | Fourthwall (print on demand) or Shopify | That service        |

---

## Status

| ID  | Chunk                                      | Type  | Status                                      |
| --- | ------------------------------------------ | ----- | ------------------------------------------- |
| 0.1 | ~~Activate FormSubmit~~                    | —     | Retired: replaced by Kit                    |
| 1.1 | Set up Kit                                 | HUMAN | Done (forms 10115999, 10116218)             |
| 1.2 | Privacy policy page                        | BUILD | Built; wording needs founder approval       |
| 1.3 | Mailing list sign-up and CTA refresh       | BUILD | Live; needs one real test per form          |
| 2.1 | Port the site to Astro (content in files)  | BUILD | Done                                        |
| 2.2 | Set up Sanity and the content model        | HUMAN | Done (project `raurlt47`)                   |
| 2.3 | Read content from Sanity                   | BUILD | Done: live 2026-10-29                       |
| 2.4 | Rebuild the site when content is published | BUILD | Done: publish → live in ~1 min              |
| 2.5 | Switch production to the Astro site        | BUILD | Done: live 2026-10-29                       |
| 2.6 | Editor guide for the non-technical editor  | BUILD | Done (rewritten for Sanity)                 |
| 3.1 | ~~Set up Luma~~                            | —     | Retired: replaced by Phase 6                |
| 3.2 | ~~"Find a Gathering" page~~                | —     | Retired: replaced by Phase 6                |
| 3.3 | Host onboarding guide                      | HUMAN | Not started                                 |
| 4.1 | Resources section                          | BUILD | Not started                                 |
| 4.2 | Write the Gathering Playbook               | HUMAN | Not started                                 |
| 4.3 | Playbook as a mailing-list sign-up reward  | BUILD | Not started                                 |
| 5.1 | Choose donation and merch providers        | HUMAN | Not started                                 |
| 5.2 | Support page                               | BUILD | Not started                                 |
| X.1 | Privacy-friendly analytics                 | BUILD | Done: Cloudflare Web Analytics              |
| 6.0 | Circles: accounts and settings             | HUMAN | Not started                                 |
| 6.1 | Circles: foundation, sign-in, staging      | BUILD | Built on `rsvp-portal`; needs 6.0           |
| 6.2 | Circles: people, attendance, past sheets   | BUILD | Built on `rsvp-portal`                      |
| 6.3 | Circles: guests and invitations            | BUILD | Built; to try on staging                    |
| 6.4 | Circles: hourly jobs                       | BUILD | Built, except the Pair's email (with 6.5)   |
| 6.5 | Circles: Pair workspace                    | BUILD | Built; to try on staging                    |
| 6.6 | Circles: HQ and movement health            | BUILD | Built; to try on staging                    |
| 6.7 | Circles: privacy, safeguarding, guides     | BUILD | Privacy notice updated; rest not started    |
| 6.8 | Circles: safety nets (CI, updates, alerts) | BUILD | Built; GitHub and Cloudflare settings to do |

**Order:** Phase 0 → 1 → 2. After that, Phases 3, 4 and 5 can run in any order or in
parallel, each starting when its trigger is met.

**Where things stand (2026-10-29):** the `astro` branch holds the rebuilt site, with
the mailing list sign-up, the new wording, the privacy page and the editor guide. It
isn't merged or pushed yet; that's chunk 2.5. Everything else that's left needs an
account, a decision or writing from a person first.

---

## Phase 0: Finish the current setup

### 0.1 Activate FormSubmit · retired

FormSubmit went down on 2026-10-29: every request returned HTTP 521, which browsers
report as a CORS error, and live form submissions were lost. All forms now use
Kit (1.1 and 1.3) instead.

---

## Phase 1: Mailing list and clearer calls to action

**Why:** most visitors can't get to the one current gathering. The mailing list gives
everyone something to do. Asking for their city shows where demand is, helps find
hosts, and lets us email people when a room opens near them. These chunks can be
built on the current site; 2.1 carries them over to Astro.

### 1.1 Set up Kit · `HUMAN`

**Depends on:** none. **This blocks every form on the site**: until it's done, forms
show the "email us your details instead" fallback.

Kit stores **every** form submission, not just the mailing list. There are two Kit
forms, because RSVPs mustn't get a "confirm your subscription" email while mailing
list sign-ups must.

1. **Create the account** at kit.com on the Free plan.
   - **The Free plan has one login.** For your partner to have their own admin
     access, upgrade to a plan with two seats; Creator was $33/month on 2026-10-29.
     Otherwise, share the one login.
2. **Form 1, "Mailing list":** go to **Grow → Landing Pages & Forms → Create new →
   Form**, and choose any style; the site uses its own design.
   - Fields, added with **+** and **Save as: Custom field** (type a name to create
     it): `city` and `signup_source`. Also add **First name**. Only email should be
     required.
   - Under **Settings → Incentive / Confirmation email**: keep **"Send confirmation
     email"** on, and keep **"Auto-confirm new subscribers"** off. Write the email,
     for example: "Thank you for pulling up a chair. Tap below to confirm, and we'll
     let you know when a room opens near you."
3. **Form 2, "Gatherings & hosting":** another form.
   - Fields: First name, plus custom fields `phone`, `form_type`, `gathering`,
     `role`. Only email required.
   - Confirmation email: **off**, with **"Auto-confirm new subscribers"** on.
4. **Notifications (optional):** Settings → Notifications → turn on **Subscribes**
   to get an hourly email listing new subscribers.
5. **Hand over the HTML:** for each form, click **Embed → HTML** and send the whole
   snippet to whoever does the BUILD step in 1.3. The `action="…"` address is the
   part that matters.

Custom field names must be exactly as written above (lowercase, underscores). Kit
turns a field's label into its key that way.

**Free plan limits (2026-10-29):** up to 10,000 subscribers, unlimited forms, one
login, and no automated email sequences.

**Done when:** both forms exist and their HTML snippets have been handed over.

### 1.2 Privacy policy page · `BUILD`

**Depends on:** none. **Must be live before 1.3 launches.**

We collect names, emails, cities and phone or WhatsApp numbers.

1. Add a `/privacy` page that says what is collected, why, which services process it
   (Kit, and later Luma), how long it's kept, how to unsubscribe
   or ask for deletion, and a contact address.
2. Link to it in the footer and under every form.
3. Keep the text where a non-technical person can edit it: a Markdown file now, Sanity
   after Phase 2.

**Done when:** `/privacy` is live, linked in the footer and next to every form, and the
founder has approved the wording.

**Status:** built as `src/pages/privacy.md`, linked from the footer and under every
form. It describes Kit, our email provider (only if someone emails us) and Cloudflare. It
says the site uses no cookies or tracking (fonts are self-hosted, so Google Fonts
isn't contacted), says RSVPs aren't added to the mailing list without their opt-in,
and gives hello@wheregraceabounds.com as the contact. **Remaining:** the founder reads
and approves it. Add Luma (3.2) to "Who handles it for us" when it goes live.

### 1.3 Mailing list sign-up and CTA refresh · `BUILD`

**Depends on:** 1.1 (form action URL) and 1.2.

The agreed wording. Don't swap in "invite" wording: it clashes with "Come as you are".

| Where                | Copy                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| Hero heading         | "Come as you are." (unchanged)                                                                  |
| Hero sign-up heading | **"There's a seat for you."**                                                                   |
| Hero sign-up text    | "Tell us where you are and we'll let you know when a room opens nearby."                        |
| Hero sign-up button  | **"Pull up a chair"**                                                                           |
| Under the form       | "A short note when new rooms open, plus stories from the circle. Never more than once a month." |
| Header button        | **"Join the Circle"** (scrolls to the hero sign-up)                                             |
| RSVP button          | **"Save my seat for {date}"**, using `nextGathering.date`                                       |
| Footer               | "Not near a room yet? **Keep me posted**", with a small email + city form                       |

Steps:

1. Build one reusable sign-up form (email + city) and use it in the hero and the
   footer. It posts to the Kit form action URL from 1.1. That URL is public,
   so it needs no API key or server.
2. After submitting, show "Check your inbox to confirm", since double opt-in is on.
   On error, show the same retry message the other forms use.
3. Keep "Reserve a seat for Friday" as a smaller second link in the hero, pointing to
   `#rsvp`.
4. Add an **unticked** checkbox to the RSVP form: "Also keep me posted about new
   rooms". If ticked, also send that person to Kit. Don't sign anyone up
   without their tick.
5. Add tests for the sign-up's success and error states, with the network mocked as
   in `src/test/forms.test.ts`.
6. Update the README's Forms section.

**Done when:** sign-ups from the hero, the footer and the RSVP opt-in all reach
Kit with their city; all the copy above is in place; and tests, lint and
preview pass.

**Status:** built and wired to Kit (`src/lib/kit.ts`).

- Sign-ups go to the **Mailing list** form.
- RSVPs, waitlist sign-ups and hosting interest go to **Gatherings & hosting**, told
  apart by `form_type`.
- An RSVP that ticks "keep me posted" is also sent to the Mailing list form, so they
  get the confirmation email. If only that second step fails, the RSVP still counts
  as sent.
- RSVP and host forms require an email address, with an optional WhatsApp or phone
  number.
- If any submission fails, the visitor gets a pre-filled "email us your details
  instead" link to hello@wheregraceabounds.com.

The submission format (`email_address`, then `fields[<key>]` for first name and custom
fields) matches Kit's HTML forms. Kit's endpoint allows submissions from any site
(`access-control-allow-origin: *`) and answers rejections with HTTP 200 and
`{"status":"failed", ...}`, which the site treats as a failure (checked 2026-10-29).
Kit doesn't publicly document this endpoint, so check it against the real embed code.

**Connected 2026-10-29:** Mailing list = Kit form `10115999`, Gatherings & hosting =
Kit form `10116218`. Both forms' input names match what the site sends, and a test
with an invalid email confirmed both accept submissions from the site's domain.

**Still to check before launch:** submit each form once with a real email and confirm
the subscriber appears on the right Kit form with its fields filled in, and that only
the Mailing list form sends a confirmation email.

**Original steps (done except the real test):**

1. Paste the two `action` URLs into `KIT_FORMS` in `src/lib/kit.ts`.
2. Check the snippets' input names match what the site sends: `email_address`,
   `fields[first_name]`, `fields[city]`, `fields[signup_source]`, `fields[phone]`,
   `fields[form_type]`, `fields[gathering]`, `fields[role]`. Adjust
   `kitSubmissions()` in `src/scripts/forms.ts` and `submitToKit()` if Kit uses
   different names.
3. Submit each form once on a preview or live build, and confirm the subscriber shows
   up on the right form with every field filled in, and that only the Mailing list
   form sends a confirmation email.

---

## Phase 2: Rebuild on Astro with Sanity

**Why:** the current stack (TanStack Start + Nitro beta + a server on Cloudflare) is far
more than a content site needs. It pulls in fast-moving dependencies and has server
code that can break. A static Astro site has no server and fits a CMS naturally.
Phases 3–5 assume this is done.

Do this in two steps: port the site with content in local files first (2.1), then move
the content to Sanity (2.3). That keeps each step small and easy to check.

### 2.1 Port the site to Astro, content in files · `BUILD`

**Depends on:** 1.3 is recommended first, so the new copy gets ported.
**Branch:** `astro`. Don't merge to `main` until 2.5.

1. Set up Astro in the repo with Tailwind v4. Bring over `src/styles.css` (colour
   tokens, `btn-primary`, `field`, `eyebrow`) and the Google Fonts link from
   `src/routes/__root.tsx`.
2. Port `src/routes/index.tsx` to Astro components, one per section: Header, Hero,
   Pillars, Evening, Rsvp, Host, Footer, HostPanel. The page should look identical.
3. Move **all** copy, links and image paths into Astro content collections (YAML or
   JSON) with a validation schema, so a missing or malformed field fails the build.
   This includes the `pillars`, `rhythm`, `roles`, `socials` and `nextGathering`
   lists and every inline heading and paragraph.
4. Move the hero image to where content can refer to it (e.g. `public/images/`).
5. Keep the interactive parts as small client-side scripts or islands: the RSVP form,
   the host side panel, the mailing list form, and the form-sending code.
6. Keep the page `<head>`: title, description and Open Graph tags.
7. Build to static files for Cloudflare. Add a `wrangler.jsonc` that serves the
   output as static assets, and make `bun run preview` serve the built site
   through `npm exec --yes -- wrangler dev`.
8. Delete what's no longer needed: TanStack, Nitro, `src/server.ts`, `src/start.ts`,
   `src/lib/error-*.ts`, `src/router.tsx`, `src/routeTree.gen.ts`.
9. Port the tests and update the README.

**Done when:** a side-by-side comparison with the live site shows no visual or copy
differences on desktop and mobile; all forms work; the old framework is gone; and
tests, lint and preview pass.

**Status: done on the `astro` branch.**

- Content lives in `src/content/home.yaml` and `site.yaml`, validated by
  `src/content.config.ts`.
- Components are in `src/components/`. The browser code is in `src/scripts/forms.ts`,
  with no front-end framework.
- Side-by-side screenshots against the old build matched at desktop and phone widths.
  The only differences are the Phase 1 changes.
- A browser run with the form service mocked passed 16 checks: every form, the success and
  error states, the waitlist toggle, the host panel (open, Escape, backdrop click) and
  the honeypot.
- Fonts are self-hosted through Astro's fonts feature, and the page makes no
  third-party requests.
- The hero image is now served as WebP at four sizes (42–141 KB, down from 218 KB).

### 2.2 Set up Sanity and the content model · `HUMAN` (with a developer)

**Depends on:** 2.1, whose content files define the fields.

1. Create a Sanity project on the free plan (check its current limits).
2. Invite the non-technical editor. They log in with email or Google, so no GitHub
   account is needed.
3. Agree the content model with the developer. As a starting point:
   - `siteSettings` (single): site title, description, social links, footer tagline,
     contact email
   - `homePage` (single): hero, pillars, rhythm of the evening, host section, CTA
     copy
   - `nextGathering` (single): date, time, seats left, seats total. It will be
     replaced by Luma in 3.2.
   - `page` (repeatable): title, URL slug, rich text. Used for the privacy policy and
     later pages.
4. The founder and their partner both get **admin** access (decided 2026-10-29). The
   free plan only offers Administrator and Viewer roles, so this fits.

**Done when:** the project exists, both people can log in, and the content model is
agreed.

### 2.3 Read content from Sanity · `BUILD`

**Depends on:** 2.2.

1. Add the Sanity Studio schemas for the model agreed in 2.2. Every field gets a plain
   label and help text written for a non-developer (e.g. "Shown in large type at the
   top of the page"). Mark required fields as required.
2. Copy the current content from the 2.1 files into Sanity once.
3. Change the Astro site to fetch content from Sanity when it builds, not while
   visitors browse. Keep the build-time validation.
4. Images: upload them to Sanity and serve them through Sanity's image URLs, with
   sensible sizes for each layout. Make alt text a required field.
5. Remove the local content files once Sanity is the only source.

**Done when:** editing a field in Sanity and rebuilding changes the site, nothing in
the page code is hard-coded copy, and an empty required field produces a clear error.

**Status (2026-10-29):** done and live (merged to `main`).

- **Studio:** `studio/` is published at https://wheregraceabounds.sanity.studio. It
  shows Homepage and Site settings as single documents (they can't be duplicated or
  deleted), plus Text pages. The Homepage has one tab per section, and every field
  has a plain-English label and hint.
- **Content:** migrated from the old YAML and Markdown files into project `raurlt47`,
  dataset `production`. The YAML files, the migration script and the `yaml` package
  are now removed.
- **Site:** fetches published content at build time through the live API, not the
  CDN, so a build started by a publish sees the change. The same validation as
  before still applies.
- **Images:** the hero photo is downloaded from `cdn.sanity.io` at build time and
  self-hosted.
- **Text pages:** `/privacy` is now a Sanity Text page, rendered by
  `src/lib/portable-text.ts`.
- **Checks:** a build from the real project matched the live site word for word,
  apart from "Last updated" now showing the full date. All 36 browser checks passed.

### 2.4 Rebuild the site when content is published · `BUILD`

**Depends on:** 2.3.

Because the site is static, publishing in Sanity has to trigger a rebuild.

1. In Cloudflare, create a deploy hook (a URL that starts a build) for the production
   branch. Check how Workers Builds currently supports this; if there's no deploy
   hook, use a small authenticated trigger instead.
2. In Sanity, add a webhook that calls it on publish.
3. If a build fails, the previous version must stay live, and someone must be told,
   for example by email from Cloudflare.

**Done when:** publishing a change in Sanity puts it on the live site within a few
minutes, with no git push.

**Status: done (2026-10-29).**

- **Cloudflare:** a deploy hook ("Sanity") on Worker `wheregraceaboundsv1`, branch
  `main`.
- **Sanity:** a webhook, "Rebuild website (Cloudflare)", calls it on create, update
  or delete of `homePage`, `siteSettings` or `page`. Drafts are excluded, so typing
  in the Studio doesn't start builds. The deploy hook URL is stored only in that
  webhook (sanity.io/manage → API → Webhooks), never in the repo. Anyone with the
  URL can start builds, so treat it like a password.
- **Tested end to end:** a published change was live in 51 seconds, and changing it
  back took 82 seconds.

### 2.5 Switch production to the Astro site · `BUILD` (founder approves)

**Depends on:** 2.1, plus the founder's approval of 1.2's wording. _(Re-planned
2026-10-29: the Astro site with content files is complete on its own, so it can go
live before Sanity. Chunks 2.2–2.4 can follow at any time.)_

1. **Update `bun.lock`.** The build session's network couldn't reach the npm registry
   through Bun, so the `astro` branch's dependencies were installed with npm and
   `bun.lock` is out of date. On a normal connection, run `bun install` on the
   `astro` branch and commit the updated `bun.lock`. **Don't merge without this**:
   Cloudflare's install may refuse a lockfile that doesn't match `package.json`.
2. **Confirm the Worker name.** The Worker is `wheregraceaboundsv1`, and
   `wrangler.jsonc` now uses that name. Cloudflare's builds override the name
   anyway, but a mismatch would create a second Worker if someone ran
   `wrangler deploy` by hand.
3. Cloudflare's commands don't change: the build is still `bun run build` and the
   deploy is still `npx wrangler deploy`. The output folder is now `dist/`, which
   `wrangler.jsonc` points to.
4. Optional: push the `astro` branch first. If Cloudflare builds non-production
   branches, check its preview URL.
5. Merge into `main`, then check the live site: every section, all forms (after 1.1 and 1.3),
   `/privacy`, a missing page showing the 404, the share preview, the favicon, and
   `robots.txt`.
6. **Rollback:** if anything is wrong, roll back to the previous deployment in the
   Cloudflare dashboard, revert the merge on `main`, and restore the previous build
   settings.

**Done when:** the Astro site is live at the same address and has worked for a week
with no problems.

**Status: live since 2026-10-29.** Merged to `main` and deployed by Cloudflare Workers
Builds in about 45 seconds. A 36-check browser test against
https://www.wheregraceabounds.com passed, with Kit requests intercepted so no
subscribers were created. It covered: layout at desktop and phone widths, no console
errors, no third-party requests, fonts, every form posting to the right Kit form,
the failure fallback, validation, the honeypot, the privacy page, the 404 page,
`favicon.png` and `robots.txt`.

### 2.6 Editor guide · `BUILD`

**Depends on:** 2.5.

Write a short guide (`docs/EDITING.md`, or a page in Sanity) for the non-technical
editor: how to log in, change copy, replace an image, update the next gathering,
publish, and what to do if the site doesn't update. Include screenshots, and avoid
jargon.

**Done when:** the editor follows it unaided and changes something on the live site.

**Status:** done (2026-10-30). The [team guide](https://docs.google.com/document/d/1RES9D7QIOv4jc8049L9SxnzvOKbEYtJYUJ0Xsnsx61M/edit) (a Google Doc) covers
logins, editing in Sanity, gathering dates, Kit, photos, search engines and
troubleshooting. `docs/EDITING.md` is a short version that links to it.
**Remaining:** screenshots.

---

## Phase 3: Find a gathering near you

> **Retired 2026-11-17.** Gatherings and RSVPs are now built into the site
> instead of Luma: see [Phase 6](#phase-6-rsvp-portal-circles). Kept for history.

**Trigger:** 3 or more gatherings running, or hosts in more than one city.

### 3.1 Set up Luma · `HUMAN`

**Depends on:** none (can start any time).

1. Create a "Where Grace Abounds" calendar in Luma.
2. Agree the settings for every gathering: seat limit (10–20), waitlist on, and **the
   exact address shown only to registered or approved guests**. Check that Luma
   supports this when setting up. Show only the neighbourhood or city publicly.
3. Add hosts as calendar admins, or let them submit events to the calendar.
4. Move the next real gathering into Luma as a test.

**Done when:** the next gathering is on Luma with the address hidden from the public.

### 3.2 "Find a Gathering" page · `BUILD`

**Depends on:** 3.1, and Phase 2 recommended.

1. Add a `/gatherings` page with an intro (copy from Sanity) and the Luma calendar
   embedded.
2. Replace the homepage "Next gathering" section and its RSVP form with upcoming
   gatherings from Luma, or a link to `/gatherings`. Remove `nextGathering` from
   Sanity and `submitRsvp` from the code. Seat counts now come from Luma.
3. Keep the mailing list for people with nothing nearby: "No room near you yet? Pull
   up a chair and we'll let you know."
4. Update the header: "Find a Gathering" becomes the main link, and "Join the Circle"
   stays.
5. A custom map or "near me" search would need Luma's paid API plan. That's a
   separate decision and a separate chunk.

**Done when:** visitors can find and RSVP to any gathering through the site, and no
seat counts are edited by hand anywhere.

### 3.3 Host onboarding guide · `HUMAN`

**Depends on:** 3.1.

A one-page guide for new hosts on creating their gathering in Luma, following the
agreed settings. It can become one of the resources in 4.1.

**Done when:** a new host lists a gathering without help.

---

## Phase 4: Resources for starting a gathering

**Trigger:** the Gathering Playbook (4.2) is drafted.

### 4.1 Resources section · `BUILD`

**Depends on:** Phase 2.

1. Add Sanity content types:
   - `guide`: title, summary, rich text, cover image
   - `download`: title, description, file (PDF etc.)
   - `video`: title, YouTube URL, description
2. Add a `/resources` page that lists them, plus one page per guide.
3. Link Resources from the header and the hosting section.

**Done when:** the editor can publish a new guide or download with no developer, and
it appears on `/resources`.

### 4.2 Write the Gathering Playbook · `HUMAN`

**Depends on:** none.

Content work: how an evening runs, the three roles (Host, Facilitator, Anchor),
practical setup, song suggestions, and frequently asked questions. Publish it as a
guide and/or a PDF download in Sanity.

**Done when:** it's published in Sanity.

### 4.3 Playbook as a mailing-list sign-up reward · `BUILD`

**Depends on:** 1.3, 4.2.

1. Rename the footer link "Request the Gathering Playbook" to something like "Get the
   Gathering Playbook". It collects email + city into Kit with a tag such as
   `playbook`.
2. In Kit, put the playbook link in the confirmation (incentive) email of a
   dedicated "Playbook" form, so it arrives as soon as they confirm. Kit's Free plan
   doesn't include automated sequences, so this is the free way to do it (HUMAN
   step).
3. The playbook is **email-only** (decided 2026-10-29). Don't publish it openly on
   `/resources`; that page can describe it and link to the sign-up.

**Done when:** someone who signs up receives the playbook automatically.

---

## Phase 5: Support the work

**Trigger:** the founder is ready to accept money.

### 5.1 Choose donation and merch providers · `HUMAN`

**Depends on:** none, but decide **charity status first**.

Where Grace Abounds is **not a registered charity** (confirmed 2026-10-29). That
means:

- **Donations aren't tax-deductible**, and the Support page mustn't suggest they are.
  Call it "support" or "giving", and leave out any mention of tax receipts.
- **Nonprofit-only platforms are out**, such as Zeffy, which requires registered
  nonprofit status.
- Money received may count as personal or business income. Get local advice on
  how to account for it before launching.

Steps:

1. Donations: **Stripe Payment Links** is the simplest option. It works for
   individuals and small organisations, supports one-off and monthly amounts, and
   needs no code. Alternatively, **Fourthwall** can take donations alongside merch, so
   there's one dashboard for both. Check its current donation features. Set up the
   account, the giving amounts and the thank-you email.
2. Merch: choose **Fourthwall** (print on demand, no stock to hold, nothing upfront) or
   **Shopify** (more control, you manage stock). Set up the store and the first
   products.

**Done when:** a test donation and a test order work.

### 5.2 Support page · `BUILD`

**Depends on:** 5.1, and Phase 2 recommended.

1. Add a `/support` page: why support matters (copy from Sanity), the donation form
   embedded from the provider, and the merch shown or linked.
2. Add "Support" to the header or footer.
3. No payment code or card data in this repo, only embeds and links.

**Done when:** visitors can donate and buy merch from `/support`, and the editor can
change its copy in Sanity.

---

## Phase 6: Circles (RSVP portal and multiplication)

### The vision this serves

Pair-facilitated living rooms where people slow down, connect and worship
together. As Jesus discipled, **Pairs instruct and disciple other Pairs** in their
region, from central materials and the discipleship they themselves received.
The software's job is to make it as simple as possible for a Pair to run their
gatherings and bring people in, and to help the movement multiply without HQ
becoming a bottleneck.

### Principles

1. **The Pair is the centre, not HQ.** Oversight runs down the family tree: HQ
   starts the first Circles; each Pair commissions and mentors the Circles that
   come from theirs. HQ watches the health of the whole.
2. **Relationships first, website second.** Most people will come because someone
   invited them. Invitation tools (the Circle's share link and QR code, "bring a
   friend", "Seat a guest") come before the homepage form.
3. **Nothing a Pair must remember.** Dates open themselves from the Circle's
   rhythm; the address goes out by itself 48 hours before; the Pair gets one email
   before each gathering with who's coming.
4. **Attendance is the data that matters.** Who came, who's a regular, who brought
   whom: it shows who might be ready to lead, informs future pairings, and shows
   whether the movement is healthy. Kept minimal and private (see 6.7).
5. **Full rooms are a call to multiply**, not a waitlist problem.
6. **Content over code.** Training and run sheets live in Sanity, so HQ changes
   them without a developer. No chat, forum, learning platform or app: WhatsApp
   groups for Pairs, and a home-screen icon for `/circle`, are enough.
7. **Lean.** Build only what's listed here; add only what's missed in practice.

### How it fits together

One Cloudflare Worker (`src/worker.ts`) serves the site, renders the few live
pages, and runs an hourly job. Data lives in Cloudflare **D1**
(`migrations/0001_initial.sql`):

| Table / view                | Holds                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| `circles`                   | Each Circle: its Pair, rhythm, usual home, capacity, and the Circle that commissioned it                  |
| `circle_members`            | Who leads it (role `pair` or `apprentice`); decides who can sign in to what                               |
| `people`                    | Everyone who's come or asked to, once each, across gatherings and Circles                                 |
| `gatherings`                | Each date: opened from the rhythm, by hand, or imported from the past                                     |
| `rsvps`                     | A person's place at a gathering: how they joined, who brought them, whether they came                     |
| `interest`                  | People in cities with no Circle yet                                                                       |
| `attendance` (view)         | Times each person came to gatherings in each city; **regular = 3 of the city's last 10 gathering nights** |
| `circle_generations` (view) | Each Circle's generation: 1 for HQ's, 2 for those their Pairs commissioned, ...                           |

Pairs and HQ **sign in with a link sent by email** (`src/lib/server/auth.ts`); no
passwords, free at any size. **Resend** sends every email, with replies to guests
going to the Pair. **Kit** keeps the newsletter: the "keep me posted" box posts to
the existing Kit form from the browser, as today. **Sanity** holds the wording of
public pages and emails, the default rhythm, and the Pair materials.

### Rules the code must keep

- **Seats.** A guest from the homepage picks a city (and, of its next two
  evenings, which) and is shuffled between its Circles: from the soonest gathering with a
  free chair, any with room in the following week counts, and they get the Circle
  they've been to least recently. If all are full, they join the earliest one's
  waitlist; with no Circle in their city they're recorded as interest. Share links
  and friend links go to that Circle, never shuffled; a friend link for a past
  evening offers the same Circle's next date. Each gathering has one
  `capacity`; a seat is given in a single database statement, so two people can't
  take the last chair. A Pair may seat someone past capacity, after a warning. No
  seat counts are shown publicly; an evening may say "Filling up" (three or
  fewer chairs left, or three quarters taken) or "Full: join the waitlist".
- **Chairs kept for invites.** Each Circle sets how many of each date's chairs
  only personal invites can take (share links, friend links, Seat a guest;
  `circles.invite_chairs`). Someone from the website can take only the rest,
  and waits otherwise; a kept chair never goes to someone from the website on
  the waitlist. One rule (`hasChairFor` in `seats.ts`) decides every seat.
- **Booking ahead.** Guests choose between the next two evenings, never more: on the
  homepage a night in the city (the shuffle still picks the Circle), on a share
  link one of that Circle's dates. A place on one night doesn't stop someone
  booking another.
- **Approve first-timers (optional, per Circle).** When on, a newcomer from the
  website is `pending` until the Pair taps yes; invited guests and people who've
  come before aren't held.
- **The address email, the priority.** Every confirmed guest within 48 hours of
  their gathering who hasn't had it gets it on the next hourly run, however and
  whenever they joined. Failed sends retry the next hour; HQ is emailed if a job
  fails; `/admin` can resend to one guest. The address is the gathering's, or else
  the Circle's usual home.
- **Cancelling.** The link in every email opens a confirmation page; only its
  button cancels. The first person on the waitlist is then seated, and gets the
  address straight away if it's within 48 hours. The Pair is told.
- **Attendance.** When a gathering is completed, confirmed guests the Pair hasn't
  marked are taken to have come; the Pair can untick no-shows. Past gatherings are
  imported from sign-in sheets (6.2).
- **Rhythm.** A Circle's rhythm (e.g. second Friday, 19:00) opens each next date
  by itself, about three months ahead (13 weeks), copying the usual home and capacity. The Pair
  can skip a date or change it. New Circles start with Sanity's second-Friday
  schedule as their rhythm; the homepage keeps that schedule for now.
- **Commissioning.** A Pair who has hosted at least three gatherings can commission
  a new Pair (names, emails, city). The new Circle is `pending` until one of the
  new Pair signs in; it records its parent, so the family tree builds itself.
  Commissioning is vouching: it's how trust passes from Pair to Pair.
- **Mentoring view.** A Pair sees a health summary of the Circles they
  commissioned (gatherings held, how full, regulars, generation), never those
  Circles' guest details.
- **Email wording** for guests comes from Sanity at build time. Four guest emails:
  confirmation (seated, waitlisted or pending), "a chair opened up", the address,
  and "bring a friend" inside each. Pairs get one email two days before each
  gathering, and notices when someone cancels or needs approving.

**Left out on purpose** (add only if missed): held chairs, syncing RSVPs to Kit's
API, chat or forums, a learning platform, maps, an app, donations in the portal,
Cloudflare Access.

### Keeping it low-maintenance

Until Phase 6 the site was static files that could hardly break. Phase 6 adds code
that has to keep working, above all the address email. Once built, expect about
**2–4 developer-hours a month**, plus a little support around each gathering.
These measures keep it there; most are built in 6.8.

1. **Failures are never silent.**
   - Every scheduled job records its last success in `job_runs`, shown on `/admin`.
   - A job that fails emails HQ with what went wrong.
   - The two schedules check each other: the 05:00 daily run emails HQ if the
     hourly job hasn't succeeded for 3 hours. This catches the hourly job
     stopping altogether, when it can't report itself.
   - A failed address email is retried every hour until it's sent; `/admin` can
     resend one by hand.
   - If email itself is what's broken (Resend down, key revoked), those alerts
     can't send. As a second channel, Cloudflare's own notifications for Worker
     errors email HQ too (set up once, 6.8).
2. **Automatic safety nets for dependencies.**
   - A GitHub Action runs `check`, `lint`, `test` and `build` on every pull
     request and push to `main`, and `main` only accepts changes that pass.
   - Dependabot opens one grouped pull request a week for package updates, and
     raises security alerts.
   - Updates to development tools (tests, linting, types) merge themselves once
     the checks pass. Updates to what the site runs on (Astro, the Cloudflare
     adapter, Tailwind, wrangler) wait for a person to try them on staging,
     because merging into `main` deploys.
   - Major upgrades (e.g. Astro 8) happen once a year, on purpose, on a branch
     via staging, not the week they come out.
   - Bun's 24-hour guard against brand-new package versions (`bunfig.toml`) stays.
3. **Data that tidies itself.** Addresses are deleted after each gathering;
   expired sign-in links and sessions are cleared by the hourly job; how long
   email and change logs are kept is decided in 6.7 and enforced by the same job.
4. **Day-to-day fixes without a developer.** `/admin` covers the usual requests:
   resend an address, edit a Circle's members, sign someone out everywhere, pause
   a Circle. A developer is needed only when code breaks.
5. **A runbook.** A short README section for the likely problems ("the address
   emails didn't go out", "a Pair can't sign in", "the site is down"): where to
   look (`/admin` job status, Cloudflare logs, the Resend dashboard) and what to do
   (roll back a deploy, run a job again, resend).
6. **One source of dates, later.** Once Circles run on their own rhythms, the
   homepage's "next gathering" line reads from the database, and the Sanity
   schedule, the daily rebuild and its deploy hook are retired. Revisit when
   there are two Circles.
7. **Few moving parts.** The "left out on purpose" list above, and ground rule 6.

### 6.0 Accounts and settings · `HUMAN`

1. Create the databases: `npm exec --yes -- wrangler d1 create wga-db` and
   `… d1 create wga-db-staging`. Paste each id into `wrangler.jsonc`, then run
   `bun run db:migrate:remote` and `bun run db:migrate:staging`.
2. Resend: create an account, verify `wheregraceabounds.com` for sending (it adds
   DNS records in Cloudflare), and add the `RESEND_API_KEY` secret to both Workers.
3. Turnstile (Cloudflare → Turnstile): create a widget for the RSVP form, add the
   `TURNSTILE_SECRET_KEY` secret, and send the site key to the developer.
4. Turn on 2-step verification for the `hello@` mailbox: whoever can read it can
   sign in as HQ.
5. Add a `LINK_SECRET` secret to both Workers: a long random value that signs the
   links in guest emails, made with `openssl rand -base64 32`. Different for
   production and staging; changing it later breaks links already sent.
6. Deploy staging (`bun run deploy:staging`), put its address in `SITE_URL` under
   `env.staging` in `wrangler.jsonc`, and sign in at `/sign-in` with
   `hello@wheregraceabounds.com`.
7. Fill in past attendance in `docs/templates/attendance.csv`'s layout (see 6.2).

**Done when:** a sign-in link arrives and opens `/admin` on staging.

### 6.1 Foundation, sign-in and staging · `BUILD` · built

Astro's Cloudflare adapter; D1; the Worker entry (www redirect, daily rebuild,
hourly job runner that records each run); email sign-in links and sessions;
`/sign-in`, `/sign-out`; placeholder `/circle` and `/admin`; staging.

### 6.2 People, attendance and the past · `BUILD` · built

The schema above (people, roles, rhythm, lineage, the `attendance` and
`circle_generations` views) and **importing past sign-in sheets**:
`bun run import:attendance -- --file sheet.csv --circle romsey` (see the README).
It creates past gatherings, matches people by email or name, records who brought
whom, can run again safely, and lists the regulars at the end.

### 6.3 Guests and invitations · `BUILD` · built

**Built:** the seating rules (`src/lib/server/seats.ts`) and the RSVP flow with its
emails (`places.ts`); signed cancel and friend links (`links.ts`); `POST /api/rsvp`
and the homepage form (seat by city, "keep me posted" to Kit); `/c/<slug>` share
links; `/g/<gathering>?from=…` friend links; `/cancel`; Turnstile and the honeypot
on every form; the wording guests see on these pages in Sanity (**RSVP wording**).
**Moved:** the share link's printable QR code goes with the workspace that shows the
link (6.5). **Left:** email wording in Sanity (it's in
`src/lib/server/guest-emails.ts`; the hourly job's address email can't read Sanity
content while running, so this needs the wording built into the site, if editors
ask for it). **Done when:** tested on staging, including two people taking the last
chair at once and a cancellation that seats the next person.

### 6.4 The hourly jobs · `BUILD`

Open dates from each rhythm; the Pair's email two days before; **the address
email**; close RSVPs at the start; complete gatherings the next day (unmarked
guests counted as came) and remove the address; clear expired sign-in links and
sessions; HQ emailed if a job fails; the daily run's check that the hourly job is
still succeeding. **Done when:** a gathering run on a fake clock passes every
step, including a guest who joins after the address went out, and a failing job
emails HQ. **Built** (`src/lib/server/jobs.ts`, `address-emails.ts`,
`gathering-jobs.ts`), except the Pair's email two days before, which comes with
the workspace it links to (6.5).

### Cities with several Circles · `BUILD` · built (for February)

A second Cambridge Circle starts in **February 2027**. Built ahead of it
(migration `0003_cities.sql`): shuffling between a city's Circles, public areas
with an optional homepage choice, country, paused months on each rhythm,
city-wide regulars and badges ("first time with you" for the Pair), the city view
(Pair overview and `/admin`), friend links that stay with their Circle, and an
early warning for dates without a location. **Before February:** set Cambridge's
paused months (January, April, September) and area in Settings, and commission
the second Pair (6.5 part 2), or have HQ add the Circle.

### Locations and people · `BUILD` · built (from the founders' site notes, 2026-12-08)

- **Chairs per session:** each date's chairs come from where it meets and can be
  changed for that date; "where, when and how many" is the first thing on a
  date's page.
- **Locations:** each Circle keeps a list of its places (private label, address,
  arrival notes, chairs, one default), managed on its Locations page; each date
  points to one (migration `0004_locations.sql` replaced the single "usual
  location").
- **People and history:** a People page and a page per person with all their
  sessions in the city; the Pair can correct came / didn't come and add a missed
  session, so "returning" and "regular" stay true. A Past gatherings page lists
  every session.
- **Circle page around the next gathering** (2026-12-08): the next date first,
  with its location changed in one tap, chairs taken and newcomers to say yes
  to; later dates each with their own location; **adding a date by hand**
  (`origin = 'pair'`) for extra evenings or a Circle without a rhythm; people,
  past gatherings and the rest as tiles. Settings regrouped, with resting set
  apart and warning that it deletes every location.
- **Messaging guests, HQ's way to /admin, and gentler regulars** (2026-12-08):
  a Pair can email everyone at a date (each guest separately, in the branded
  layout, replies to the Pair; 3 a day per date); HQ sees "HQ admin" in the
  workspace; a regular is now 3 of the city's last 10 nights
  (`0005_regulars.sql`).
- **Booking ahead, step 1** (2026-12-09): dates open about three months ahead;
  guests choose between the next two evenings (homepage and share links), marked
  "Filling up" or "Full" without numbers; confirmation emails link an "add to
  calendar" file (date, time and area, never the address). **Step 2, built
  2026-12-09:**
  - "Still coming?" a week before, to anyone with a chair who booked more than
    three weeks ahead, with one tap to give the chair up (editable in Email
    wording).
  - Chairs kept for invites, set by each Circle; any still free open to the
    website two days before, and whoever was waiting from the website is
    seated and told by the hourly job. Nobody jumps the waitlist meanwhile.
  - Someone booking themselves holds at most two upcoming dates; hosts seating
    someone aren't limited.

  **Step 3, to do:** move from Eventbrite: bring existing bookings across, and
  decide whether an Eventbrite listing stays, pointing to the site.

- **All dates** (2026-12-08): a page with the next six months of dates,
  including those the rhythm will open later; skip one in advance, bring it
  back, or add one by hand. The Circle page shows the next three, however far
  off.
- **Hosts, zero sign-in** (2026-12-09): a location's host gets three emails
  per evening (set, two days before, the morning after), with one-tap
  answers the Pair sees; first names only, never guests' contact details.
- **A minimal Circle page** (2026-12-09): one view of the next gathering (when,
  where with "Change", how many, the guest list and messaging); the next dates
  as a plain list; the invite link; links to the rest. Set-once things (the
  chairs kept for invites, rhythm) moved to Settings, the city view to
  Growing. Workspace pages use lines and space instead of boxed cards.

### 6.5 Pair workspace · `BUILD` · built

**Running a gathering (part 1):** `/circle`, made for a phone, with a home-screen
icon: overview, each gathering's page, settings, the Pair's email two days before
(see the README). **Growing (part 2):** regulars who might be ready, making
apprentices, inviting someone to host, commissioning a new Pair (after 3
gatherings; HQ any time), the mentoring view of Circles a Pair started, the "room
keeps filling" prompt, and guides from Sanity (**Guides for Pairs**: run sheet,
host checklist, apprentice and commissioning guides; see Phase 4, which writes
them). **Done when:** a Cambridge Pair runs a staging gathering from a phone,
and commissions the February Pair.

### 6.6 HQ and movement health · `BUILD` · built

**Emails (built 2026-12-09):** `/admin/emails`, a sent-mail folder of every
email with search and filters, each viewable as sent; content kept 30 days
(address emails 6 months, sign-in links never); the wording of the nine guest
emails in Sanity with previews on `/admin`; delivered and bounced status from
Resend, a warning to the Pair when an address email bounces, and Resend on
any email. The privacy notice covers the email log (2026-12-09).

**The network and HQ's tools (built 2026-12-09):** `/admin` shows the whole
network on one page (`src/lib/server/health.ts`): what's worth a look, totals,
the family tree with generations and each Circle's health (gatherings held,
how full lately, guests who came back, regulars and apprentices), cities with
their next night and people waiting, and when each scheduled job last worked.
HQ can start a Circle (its own, or on behalf of a Pair), pause one (holding
everything that goes to its guests and hosts, optionally skipping its dates),
edit who leads it, sign someone out everywhere, pass people waiting in a city
to a Pair (migration `0011_interest_passed.sql`), resend an address (from the
email log), and read the change log (`/admin/changes`). Logic in
`src/lib/server/hq.ts`; tests in `hq.test.ts` and `health.test.ts`.
**Done when:** HQ can see the whole network on one page, and has tried each
tool on staging.

### 6.7 Privacy, safeguarding and guides · `BUILD` (founder approves)

**Privacy notice updated 2026-12-09** (Sanity text page `/privacy`): places
and attendance, regulars, who brought whom, past sign-in sheets, what Pairs
see, Turnstile and the sign-in cookie, Resend, and how long each thing is kept
(email copies 30 days, address emails 6 months, saved locations until removed
or resting). **Still to do:** the founder approves it; the lawful basis,
including for attendance as special category data (below); telling people from
past sheets in their first email; saying that someone waiting in a city
with no gathering may be passed (name and email) to a nearby Pair to invite
them (6.6); safeguarding.

- **Attendance at a Christian gathering can reveal religious belief**, which UK
  GDPR treats as special category data. Keep only what's listed here; Pairs see
  only their own Circle's guests; nothing about guests is shared outside the
  network; no free-text notes about people. Update the privacy policy (D1, Resend,
  what Pairs see, how long data is kept) and tell people added from past sheets,
  in their next email, with a way to be removed.
- **Saved locations:** a Circle's locations keep their addresses until the Pair
  removes them (which deletes the address) or the Circle rests (which deletes
  them all). The privacy policy should say so; hosts agree to their address being
  kept.
- **Third parties on RSVP pages:** the robot check loads a script from Cloudflare
  (Turnstile); the privacy policy should say so, alongside Cloudflare Web
  Analytics.
- **People already in the database from past sheets (to do with the privacy
  update).** On 2026-12-08, 45 people and their attendance at the Cambridge
  Circle's 8 gatherings from January to November 2026 were imported from the
  founders' session notes, which tracked invitations: everyone invited and not
  marked as unable to come was recorded as having come. Most have no email on
  record yet. The privacy notice must cover this record (what it holds, why, how
  to see or remove it), and each person should be told the first time we email
  them, or in person by the Pair until then.
- **Walking with a new Circle.** For its first months the Pair who commissioned
  a Circle can see its guests (names, emails, who's coming, its addresses), as
  well as its own Pair (2026-12-10). The privacy notice should say that, while
  a Circle is new, the Pair who started it help lead it and can see its guest
  list.
- **Safeguarding:** a short policy (thirtyone:eight is the usual UK reference), a
  Pair agreement that includes it, commissioning as vouching, the
  approve-first-timers switch, and a "raise a concern" contact in every email.
- README, editor guide, and a one-page Pair guide.

---

### 6.8 Safety nets · `BUILD` (with `HUMAN` steps)

Do the first part now, so every later chunk is checked automatically; the rest
lands with 6.4, before launch.

1. **Built:** a GitHub Action (`.github/workflows/ci.yml`) running `check`, `lint`,
   `test` and `build`; Dependabot (`.github/dependabot.yml`) with weekly grouped
   updates; a small workflow that auto-merges development-tool updates once the
   checks pass.
2. **`HUMAN`, in GitHub → Settings:** allow auto-merge; protect `main` so it needs
   the CI check to pass; turn on Dependabot security alerts.
3. **Built with 6.4:** failure emails, the daily cross-check, cleanup of expired
   links and sessions, the runbook in the README.
4. **`HUMAN`, in Cloudflare → Notifications:** email HQ on Worker errors, for both
   Workers.

**Done when:** a pull request with a failing test can't be merged; a simulated job
failure emails HQ; a stopped hourly job is reported by the next daily run.

---

## Optional

### X.1 Privacy-friendly analytics · `BUILD`

Turn on Cloudflare Web Analytics: it's free, uses no cookies, and needs no consent
banner. It shows which pages and sign-up spots are working. Add a note to the privacy
page.

---

## Decision log

Decisions already made, and why. Add new ones at the bottom.

| Date       | Decision                                                                                                                                                                                                                                          | Why                                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-10-29 | Removed Lovable; the founder maintains the code directly                                                                                                                                                                                          | Full ownership                                                                                                                                                                                                                       |
| 2026-10-29 | Host on Cloudflare; pushing to `main` deploys to production                                                                                                                                                                                       | Existing setup                                                                                                                                                                                                                       |
| 2026-10-29 | ~~Forms are emailed via FormSubmit~~ (superseded below)                                                                                                                                                                                           | —                                                                                                                                                                                                                                    |
| 2026-10-29 | Removed the unused shadcn/ui component kit                                                                                                                                                                                                        | Nothing used it                                                                                                                                                                                                                      |
| 2026-10-29 | Move to static Astro instead of TanStack Start                                                                                                                                                                                                    | Fewer moving parts; content-first; no server to maintain                                                                                                                                                                             |
| 2026-10-29 | Sanity for content, rather than a Git-based CMS                                                                                                                                                                                                   | The non-technical editor needs no GitHub account; better for long articles and files                                                                                                                                                 |
| 2026-10-29 | Luma for gatherings and RSVPs; don't build our own                                                                                                                                                                                                | Seats, waitlists, reminders and address privacy are solved problems                                                                                                                                                                  |
| 2026-10-29 | ~~MailerLite for the mailing list~~ (superseded below)                                                                                                                                                                                            | —                                                                                                                                                                                                                                    |
| 2026-10-29 | Main CTA is the mailing list: "There's a seat for you" / "Pull up a chair". Don't use "invite" wording                                                                                                                                            | "Get an invite" clashes with "Come as you are"                                                                                                                                                                                       |
| 2026-10-29 | Payments only through third-party embeds                                                                                                                                                                                                          | No card data or payment code in our code                                                                                                                                                                                             |
| 2026-10-29 | Contact email is wgaworshipnights@gmail.com (replaces hello@wheregraceabounds.org)                                                                                                                                                                | The address that's actually monitored                                                                                                                                                                                                |
| 2026-10-29 | Contact email changed to hello@wheregraceabounds.com                                                                                                                                                                                              | The new address for the site                                                                                                                                                                                                         |
| 2026-10-29 | Not a registered charity; donations via Stripe Payment Links or Fourthwall                                                                                                                                                                        | Nonprofit-only tools don't apply; no tax receipts                                                                                                                                                                                    |
| 2026-10-29 | The Gathering Playbook is email-only                                                                                                                                                                                                              | Grows the mailing list                                                                                                                                                                                                               |
| 2026-10-29 | The founder's partner gets admin access to Sanity and Luma                                                                                                                                                                                        | Two people can run the site day to day                                                                                                                                                                                               |
| 2026-10-29 | Astro can go live before Sanity; content lives in YAML files until then                                                                                                                                                                           | The site is complete without a CMS; Sanity becomes an independent later step                                                                                                                                                         |
| 2026-10-29 | Self-host fonts with Astro's fonts feature                                                                                                                                                                                                        | No visitor data sent to Google; supports the privacy page's "no tracking" claim                                                                                                                                                      |
| 2026-10-29 | ~~Until the mailing list tool exists, mailing list sign-ups are emailed to the inbox~~ (superseded below)                                                                                                                                         | —                                                                                                                                                                                                                                    |
| 2026-10-29 | ~~All forms go to MailerLite~~ (superseded below)                                                                                                                                                                                                 | —                                                                                                                                                                                                                                    |
| 2026-10-29 | RSVP and host forms require email; WhatsApp or phone is optional                                                                                                                                                                                  | The mailing list tool stores people by email address                                                                                                                                                                                 |
| 2026-10-29 | A failed submission offers a pre-filled email to the inbox                                                                                                                                                                                        | No submission is ever silently lost                                                                                                                                                                                                  |
| 2026-10-29 | **All forms go to Kit** (one tool): Mailing list form with confirmation email, plus a Gatherings & hosting form that auto-confirms                                                                                                                | Chosen by the founder over MailerLite; free plan allows 10,000 subscribers (MailerLite: 250), though only one login                                                                                                                  |
| 2026-10-29 | Sanity Studio is hosted by Sanity (`wheregraceabounds.sanity.studio`), not built into the site                                                                                                                                                    | Keeps React and Sanity out of the website; free hosting                                                                                                                                                                              |
| 2026-10-29 | The site fetches Sanity content at build time with plain `fetch`, no Sanity client package                                                                                                                                                        | Fewer dependencies; visitors never contact Sanity                                                                                                                                                                                    |
| 2026-10-29 | The hero photo is downloaded from Sanity at build time and self-hosted                                                                                                                                                                            | Keeps the "no third-party requests" privacy promise                                                                                                                                                                                  |
| 2026-10-29 | Both editors are Sanity Administrators (free plan)                                                                                                                                                                                                | The free plan has only Administrator and Viewer roles                                                                                                                                                                                |
| 2026-10-29 | Gathering dates are worked out from a repeating schedule (second Friday; no gathering in January, April or September), with per-date seats and cancellations                                                                                      | Nobody has to remember to update the date                                                                                                                                                                                            |
| 2026-10-29 | A Cloudflare Worker cron rebuilds the site daily at 05:00 UTC, rather than a GitHub Actions schedule                                                                                                                                              | GitHub pauses scheduled workflows in public repos after 60 days without commits, and content edits happen in Sanity, not git                                                                                                         |
| 2026-10-29 | Page redesign: one main action ("Pull up a chair": first name, email, city) and one secondary ("Open your home"). The RSVP section, seat counts, waitlist and Playbook link were removed                                                          | Fewer competing choices; seat counts and one room's RSVP don't fit a global movement. People are invited to a room near them by email                                                                                                |
| 2026-10-29 | Sign-up has an "open to hosting" tick box that also sends the person to the Gatherings & hosting Kit form                                                                                                                                         | Finds potential hosts, and where they are, with no extra effort for visitors                                                                                                                                                         |
| 2026-10-29 | Footer links: Instagram and Email (WhatsApp to add); no Facebook or YouTube                                                                                                                                                                       | Those accounts don't exist                                                                                                                                                                                                           |
| 2026-10-29 | The hero photo is also the link-preview image (1200×630)                                                                                                                                                                                          | Links shared on WhatsApp and Instagram showed no picture                                                                                                                                                                             |
| 2026-11-17 | The site becomes the RSVP portal (Phase 6) instead of Luma                                                                                                                                                                                        | Circles of Pairs run their own rooms; the flow needs held chairs, address timing and multiplication that Luma doesn't offer                                                                                                          |
| 2026-11-17 | Home addresses are kept in D1 (exception to ground rule 3), deleted after each gathering                                                                                                                                                          | The 48-hour address email must work with nobody logged in                                                                                                                                                                            |
| 2026-11-17 | Guest emails go through Resend; Kit only gets people who tick "keep me posted"                                                                                                                                                                    | Addresses never sit on newsletter profiles; RSVPs aren't added to the newsletter without consent                                                                                                                                     |
| 2026-11-17 | ~~Sign-in by Cloudflare Access~~ (superseded 2026-11-20)                                                                                                                                                                                          | —                                                                                                                                                                                                                                    |
| 2026-11-17 | Guests are given a seat by the city they choose; no seat counts on the page                                                                                                                                                                       | Simplest choice for guests; matches the earlier "no seat counts" decision                                                                                                                                                            |
| 2026-11-17 | Keep the second-Friday schedule from Sanity on the homepage for now                                                                                                                                                                               | Familiar rhythm while Circles start                                                                                                                                                                                                  |
| 2026-11-17 | Pairs may seat a guest past capacity, after a warning                                                                                                                                                                                             | Living rooms can stretch                                                                                                                                                                                                             |
| 2026-11-17 | HQ is hello@wheregraceabounds.com (`HQ_EMAILS`)                                                                                                                                                                                                   | The shared inbox                                                                                                                                                                                                                     |
| 2026-11-17 | Visible changes go to a staging Worker (`wheregraceabounds-staging`, own database) before `main`                                                                                                                                                  | Founder's request                                                                                                                                                                                                                    |
| 2026-11-17 | One Worker with Astro's Cloudflare adapter, not a separate cron Worker                                                                                                                                                                            | The site was already a Worker with a cron; one deploy, one set of settings                                                                                                                                                           |
| 2026-11-20 | Lean scope for Phase 6: one capacity number (no held chairs), no Kit API sync, HQ adds Circles until there's a second Pair, four guest emails                                                                                                     | Less to maintain; the automatic 48-hour address email is the priority                                                                                                                                                                |
| 2026-11-20 | Sign-in with emailed links (our own code, sessions in D1) instead of Cloudflare Access                                                                                                                                                            | Access charges per person past 50 users; email links are just as secure (both prove you own the email) and free at any size                                                                                                          |
| 2026-11-20 | "Continue with Google" may be added later on top of email links; no Apple sign-in                                                                                                                                                                 | Convenience only; Apple costs $99/year and its hidden-email addresses wouldn't match invitations                                                                                                                                     |
| 2026-11-20 | A Circle becomes active the first time one of its Pair signs in                                                                                                                                                                                   | Proves the email works, with no extra step                                                                                                                                                                                           |
| 2026-11-20 | Phase 6 is shaped around multiplication: oversight runs down the family tree of Circles; Pairs commission Pairs (after three gatherings) and see a health summary of the Circles they started                                                     | The vision is Pairs discipling Pairs; HQ mustn't be the bottleneck                                                                                                                                                                   |
| 2026-11-20 | Invitation tools (share link, QR code, "bring a friend", "Seat a guest") come before the homepage form                                                                                                                                            | Most people come because someone invited them                                                                                                                                                                                        |
| 2026-11-20 | A `people` table, so attendance builds up per person; "regular" = came to 3 of the Circle's last 6 gatherings (one rule, in the `attendance` view)                                                                                                | Regulars weren't known; attendance informs future pairings and movement health                                                                                                                                                       |
| 2026-11-20 | Past gatherings are imported from sign-in sheets (`bun run import:attendance`)                                                                                                                                                                    | A few sessions have already happened                                                                                                                                                                                                 |
| 2026-11-20 | When a gathering is completed, unmarked confirmed guests count as having come; the Pair can untick no-shows                                                                                                                                       | Attendance data with no effort from Pairs                                                                                                                                                                                            |
| 2026-11-20 | Each Circle has a rhythm that opens its dates, and a usual home kept with the Pair's consent (removed when it rests)                                                                                                                              | Nothing for Pairs to remember or retype; Sanity's schedule becomes the default rhythm                                                                                                                                                |
| 2026-11-20 | Optional "approve first-timers" per Circle                                                                                                                                                                                                        | Safeguarding: a home address shouldn't go to an unknown stranger if the Pair would rather check                                                                                                                                      |
| 2026-11-20 | Attendance is treated as special category data (religious belief): minimal fields, no notes about people, Pairs see only their own guests                                                                                                         | UK GDPR, and trust                                                                                                                                                                                                                   |
| 2026-11-20 | Failures are never silent: job status on `/admin`, failure emails to HQ, the daily and hourly schedules checking each other, Cloudflare notifications as a second channel                                                                         | A missed address email is the worst failure, and nobody watches logs                                                                                                                                                                 |
| 2026-11-20 | CI on every pull request; Dependabot weekly; development-tool updates merge themselves, updates to what the site runs on wait for a person and staging; majors yearly                                                                             | Updates stay small and safe; merging into `main` deploys                                                                                                                                                                             |
| 2026-11-20 | Ground rule 6: a new service, account or package needs a decision-log entry                                                                                                                                                                       | Each one is upkeep forever                                                                                                                                                                                                           |
| 2026-11-20 | Links in guest emails are signed with `LINK_SECRET` (an id plus a signature), not stored random tokens                                                                                                                                            | The hourly job must rebuild each guest's cancel link for the address email; a link version kills old links when someone rebooks                                                                                                      |
| 2026-12-08 | The wording guests see on RSVP pages is in Sanity (RSVP wording), every field optional with the standard wording in code                                                                                                                          | Editors can change it; a blank field never breaks the site                                                                                                                                                                           |
| 2026-12-08 | Email wording stays in code (`guest-emails.ts`) for now                                                                                                                                                                                           | The hourly job can't read Sanity while it runs; move it only if editors ask                                                                                                                                                          |
| 2026-12-08 | Someone with a place at an upcoming gathering in their city is told "already on the list", not seated again at a later date                                                                                                                       | Found testing: a full room otherwise gave a second place                                                                                                                                                                             |
| 2026-12-08 | No hosting prompts on the public site (the "Open your home" section, its panel, the header link, the welcome page button and the sign-up tick box are gone)                                                                                       | Hosting is for people who've been to gatherings: it's offered to regulars in the Pair workspace (6.5)                                                                                                                                |
| 2026-12-08 | Guests are told about a secret location, never "someone's home"; the Circle's Pair are named as the hosts of the evening                                                                                                                          | Gatherings aren't always in a home, and the secret adds to the allure                                                                                                                                                                |
| 2026-12-08 | QR codes for share links with `uqr` (MIT, no dependencies, from the unjs project)                                                                                                                                                                 | Pairs print cards with their share link; drawing QR codes by hand isn't worth maintaining                                                                                                                                            |
| 2026-12-08 | When a gathering's location changes, anyone who already had it is sent the new one; a moved date emails everyone signed up                                                                                                                        | Nothing for Pairs to remember                                                                                                                                                                                                        |
| 2026-12-08 | The community belongs to the city: homepage guests are shuffled between its Circles (least recently visited first) so each evening feels fresh; regulars and badges are per city, counted by gathering night                                      | Locations change each time and people should meet different Pairs; supersedes "regular = 3 of the Circle's last 6"                                                                                                                   |
| 2026-12-08 | Friend and share links keep people at the same Circle; a friend link for a past evening offers that Circle's next date                                                                                                                            | Friends come together; the invitation stays relational                                                                                                                                                                               |
| 2026-12-08 | Circles have a public area (optional homepage choice when a city has two or more), a country (default GB), and paused months on their rhythm                                                                                                      | A second Cambridge Circle starts in February; without paused months the rhythm would open January                                                                                                                                    |
| 2026-12-08 | Spreading newcomers evenly between rooms is deferred                                                                                                                                                                                              | Shuffling covers it for now; it's a one-line tie-break change later                                                                                                                                                                  |
| 2026-12-08 | Each Circle keeps a list of locations (address, arrival notes, chairs, one default); each date points to one, and its chairs can be changed per date                                                                                              | Locations shift between sessions, and a hall seats more than a living room                                                                                                                                                           |
| 2026-12-08 | Pairs can see each person's sessions and correct them afterwards (came / didn't come, add a missed one)                                                                                                                                           | Badges and regulars come from attendance, so the record must be easy to fix                                                                                                                                                          |
| 2026-12-08 | Only a Circle's Pair (and HQ) can commission a new Pair or make apprentices; apprentices can see and help with gatherings                                                                                                                         | Commissioning is vouching, so it rests with those who carry the Circle                                                                                                                                                               |
| 2026-12-08 | A commissioned Circle copies its parent's city and rhythm and goes live when its Pair first signs in; the parent's Pair sees a mentoring view of numbers only                                                                                     | Little to set up; guests' details stay with their Circle                                                                                                                                                                             |
| 2026-12-08 | Guides for Pairs live in Sanity, marked by who they're for                                                                                                                                                                                        | HQ edits the materials without a developer (content over code)                                                                                                                                                                       |
| 2026-12-08 | The daily rebuild emails HQ when it can't run, and `DEPLOY_HOOK_URL` must be a secret                                                                                                                                                             | From 3 November it silently skipped: the hook's URL had been a plain-text variable, which every deploy removes                                                                                                                       |
| 2026-12-09 | Guests choose between at most two options (the next two evenings), and the homepage no longer asks for an area; areas still show in messages                                                                                                      | Fewer choices make deciding easier; the shuffle is meant to mix the city, and most guests come by personal invite. Bring the area back as a two-step choice ("anywhere" or "somewhere specific") once a city's Circles are far apart |
| 2026-12-09 | Pausing a Circle (HQ only) holds everything that goes to its guests and hosts about coming evenings (address email, "Still coming?", host emails) as well as new places and dates; skipping its dates is a separate choice                        | Pausing is for when something needs looking into: a home address shouldn't go out meanwhile, but guests shouldn't lose their places unless HQ decides so                                                                             |
| 2026-12-09 | HQ passes people waiting in a city to a Pair it chooses (no maps or distances); each person is passed once, to one Circle's Pair, with name and email only                                                                                        | "Nearest" is HQ's judgement; no location data or extra service needed. The privacy notice should say waiting people may be passed to a Pair (6.7)                                                                                    |
| 2026-12-09 | A Circle always keeps at least one of its Pair: HQ can't remove or demote the last one                                                                                                                                                            | A Circle with no Pair has nobody to send its emails' replies to; pause it instead                                                                                                                                                    |
| 2026-12-09 | "Came back" in HQ's numbers is per city (two or more nights in the city), like regulars                                                                                                                                                           | Guests are shuffled between a city's Circles, so coming back to the city is what matters                                                                                                                                             |
| 2026-12-10 | Changing the email someone signs in with in every Circle at once is HQ's (per Circle, whoever looks after its team); the old address is signed out and told, the new one must sign in to count                                                    | Whoever controls the address can open the Circle and its guests; telling the old address catches a takeover by a false request                                                                                                       |
| 2026-12-10 | The Pair who commission a Circle walk with it through its first months (see below; extendable by 3 months, or released early, by them or HQ): they see all of it, read-only, look after who leads it, and are who its Pair ask                    | Pairs disciple Pairs: the sending Pair are responsible for the new one, and HQ isn't the bottleneck. Replaces "numbers only" (2026-12-08) for that time; the privacy notice must cover it (6.7)                                      |
| 2026-12-10 | Who leads a Circle is looked after by those walking with it, then by its own Pair once released; HQ always can. HQ keeps pausing, signing out everywhere, changing an email in every Circle, and Circles with no one to walk with them            | Routine requests go to the people who know the Pair; only what's bigger than one Circle comes to HQ                                                                                                                                  |
| 2026-12-10 | A Pair still being walked with can commission once their Circle has held 3 gatherings, like anyone, and walk with the new Circle themselves                                                                                                       | The founder's call: the same terms for everyone; their own Mentor Pair can still see their Circle, including its Growing page                                                                                                        |
| 2026-12-10 | Walking with a Circle ends after its 3rd gathering, or 6 months after it goes live if that comes first; once extended, only the date ends it. Both Pairs are emailed at release, the Mentor Pair is reminded beforehand and told of warning signs | Three gatherings show a Pair have found their feet; emails mean the Mentor Pair doesn't have to keep checking, and extending is a deliberate choice the gatherings shouldn't override                                                |
| 2026-12-10 | The Pair who commission a Circle are called its **Mentor Pair**; what they do is "walking with" it                                                                                                                                                | The founder's call: they're a Pair, and the name says what they're for                                                                                                                                                               |
| 2026-12-10 | HQ's overview shows only what HQ must act on; a new Circle's early signs go to its Mentor Pair, and HQ's own new Circles get 14 days                                                                                                              | HQ is a simple place to see progress and step in, not a second inbox for what Mentor Pairs handle                                                                                                                                    |
| 2026-12-10 | A Circle's home leads with getting started (new Circles), what needs the Pair, the next gathering, then making disciples, with commissioning one tap away                                                                                         | The goal is making disciples, so the way to it sits beside running gatherings, not behind a link at the bottom                                                                                                                       |
| 2026-12-10 | A concern about someone's safety goes first to the Pair who commissioned the Circle (while walked with and after), who bring HQ in as needed; HQ only where there's no such Pair                                                                  | The founder's call: the people who know the Pair are best placed to respond. Worth checking against the safeguarding policy (6.7)                                                                                                    |
| 2026-12-10 | A new Circle can be anywhere: whoever commissions or starts it chooses its city, country and time zone; its Pair can change them until it first meets, HQ after                                                                                   | Pairs may send people to other parts of the world; dates keep their local time when the zone changes                                                                                                                                 |
| 2026-12-10 | HQ can delete a Circle only if it has never met, sent out no Circles and has no one booked; otherwise it's paused                                                                                                                                 | Mistakes and Circles that never started shouldn't linger; one that has met holds guests' history the city's regulars and "came back" depend on                                                                                       |
| 2026-12-10 | Unused code is found with knip (`bun run unused`, `knip.json`), fetched when run rather than installed; Biome isn't adopted                                                                                                                       | Knip finds dead files and exports; installing it re-resolved a native package and broke `astro check`, so it isn't a dependency. Biome only partly formats `.astro` templates, which Prettier formats fully                          |
| 2026-12-10 | A guest who had the address and whose evening moves gets "A change of place", not the usual address email; every address email has its own send key                                                                                               | A last-minute move must stand out; with one key per place, Resend dropped a resend within a day as a repeat, so the new place might never arrive                                                                                     |
| 2026-12-10 | A Pair seating a guest chooses which emails they get (seat; location and changes; thank-you), all by default; guests who came are thanked the morning after, with the evening's photos if the Pair adds a link                                    | Pairs sometimes tell people themselves; a thank-you (and photos) helps people come back. Only those marked as came are thanked, so no-shows aren't                                                                                   |
| 2026-12-10 | When a guest's name looks like someone who's come to the Circle before, the Pair is asked whether it's them; yes joins the two records                                                                                                            | History imported without emails, and walk-ins, split one person into two; the Pair knows who's who, so the site asks rather than guesses. Only the Circle's own guests are suggested                                                 |
| 2026-12-10 | Guests can be seated without an email; for those with a phone, the Pair sends the same words on WhatsApp from their own phone (a prefilled link), rather than the site sending WhatsApps                                                          | Some guests only use WhatsApp. Sending automatically needs Meta's WhatsApp Business API: a verified business, pre-approved templates and a cost per message. A prefilled link is personal, free and works now                        |

## Open questions

- **`wheregraceabounds.com` (without www) has no DNS record**, so it doesn't load at
  all (found 2026-10-29). In Cloudflare, add the bare domain to the Worker, or add a
  redirect from it to `https://www.wheregraceabounds.com`.
- Does the founder approve the privacy policy wording in `src/pages/privacy.md`? (1.2)
- What is the WhatsApp link (group invite or number) for the footer?
- Kit's free plan has one login. Upgrade so the partner has their own admin access,
  or share the login? (1.1)
