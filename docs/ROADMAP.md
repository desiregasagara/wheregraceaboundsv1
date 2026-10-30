# Roadmap

Where the Where Grace Abounds site is heading, broken into chunks that can each be
picked up and finished on their own. It's written for developers and coding agents
coming in with no prior context.

_Last updated: 2026-10-29._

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
   `bun run test`, `bun run lint` and `bun run preview` all pass.
2. **Keep the design as it is.** Colours, fonts and layout are settled (see
   `src/styles.css`). Change the look only when a chunk says to.
3. **Never handle payments, passwords or home addresses in our own code.** Those go
   to the specialist services named below.
4. **Non-technical people must be able to edit content.** All copy, links and
   images live in Sanity (`studio/schemaTypes/`), never in components. If a change
   puts visible text into code that only developers can edit, it's wrong.
5. Use Bun (`bun install`, `bun run …`). Inside package scripts, call wrangler as
   `npm exec --yes -- wrangler`, not `npx`. Bun replaces `npx` with its own runner,
   which hangs when it tries to resolve wrangler.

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

The website only presents things. Specialist services handle the hard parts: **Luma**
for gatherings and RSVPs, **Kit** for the mailing list and form submissions, **Sanity** for content
editing, a **donation platform** for giving, and **Fourthwall or Shopify** for merch.
Each one has its own dashboard that a non-technical person can use. The site itself
moves from a server-rendered app (TanStack Start) to a static **Astro** site on
Cloudflare. That leaves no server to maintain, so it can sit for years without
needing attention.

### Target architecture

| Need                                | Service                                 | Managed in     |
| ----------------------------------- | --------------------------------------- | -------------- |
| Website                             | Astro (static), hosted on Cloudflare    | This repo      |
| Copy, images, pages, resources      | Sanity                                  | Sanity Studio  |
| Mailing list                        | Kit                                     | Kit dashboard  |
| Gatherings, RSVPs, seats, waitlists | Luma                                    | Luma dashboard |
| Form submissions (until Luma)       | Kit                                     | Kit dashboard  |
| Donations                           | Stripe Payment Links, or Fourthwall     | That service   |
| Merch                               | Fourthwall (print on demand) or Shopify | That service   |

---

## Status

| ID  | Chunk                                      | Type  | Status                                |
| --- | ------------------------------------------ | ----- | ------------------------------------- |
| 0.1 | ~~Activate FormSubmit~~                    | —     | Retired: replaced by Kit              |
| 1.1 | Set up Kit                                 | HUMAN | Done (forms 10115999, 10116218)       |
| 1.2 | Privacy policy page                        | BUILD | Built; wording needs founder approval |
| 1.3 | Mailing list sign-up and CTA refresh       | BUILD | Live; needs one real test per form    |
| 2.1 | Port the site to Astro (content in files)  | BUILD | Done                                  |
| 2.2 | Set up Sanity and the content model        | HUMAN | Done (project `raurlt47`)             |
| 2.3 | Read content from Sanity                   | BUILD | Done: live 2026-10-29                 |
| 2.4 | Rebuild the site when content is published | BUILD | Done: publish → live in ~1 min        |
| 2.5 | Switch production to the Astro site        | BUILD | Done: live 2026-10-29                 |
| 2.6 | Editor guide for the non-technical editor  | BUILD | Done (rewritten for Sanity)           |
| 3.1 | Set up Luma                                | HUMAN | Not started                           |
| 3.2 | "Find a Gathering" page                    | BUILD | Not started                           |
| 3.3 | Host onboarding guide                      | HUMAN | Not started                           |
| 4.1 | Resources section                          | BUILD | Not started                           |
| 4.2 | Write the Gathering Playbook               | HUMAN | Not started                           |
| 4.3 | Playbook as a mailing-list sign-up reward  | BUILD | Not started                           |
| 5.1 | Choose donation and merch providers        | HUMAN | Not started                           |
| 5.2 | Support page                               | BUILD | Not started                           |
| X.1 | Privacy-friendly analytics                 | BUILD | Done: Cloudflare Web Analytics        |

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

**Status:** `docs/EDITING.md` covers editing the content files on GitHub: changing
text, updating the next gathering, list items, swapping a photo, the privacy page, and
what to do if the site doesn't update. Until Sanity exists, your partner needs a
GitHub account with write access to the repo. **Remaining:** rewrite it for Sanity
after 2.3, and add screenshots.

---

## Phase 3: Find a gathering near you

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

## Optional

### X.1 Privacy-friendly analytics · `BUILD`

Turn on Cloudflare Web Analytics: it's free, uses no cookies, and needs no consent
banner. It shows which pages and sign-up spots are working. Add a note to the privacy
page.

---

## Decision log

Decisions already made, and why. Add new ones at the bottom.

| Date       | Decision                                                                                                                                                                                 | Why                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-10-29 | Removed Lovable; the founder maintains the code directly                                                                                                                                 | Full ownership                                                                                                                        |
| 2026-10-29 | Host on Cloudflare; pushing to `main` deploys to production                                                                                                                              | Existing setup                                                                                                                        |
| 2026-10-29 | ~~Forms are emailed via FormSubmit~~ (superseded below)                                                                                                                                  | —                                                                                                                                     |
| 2026-10-29 | Removed the unused shadcn/ui component kit                                                                                                                                               | Nothing used it                                                                                                                       |
| 2026-10-29 | Move to static Astro instead of TanStack Start                                                                                                                                           | Fewer moving parts; content-first; no server to maintain                                                                              |
| 2026-10-29 | Sanity for content, rather than a Git-based CMS                                                                                                                                          | The non-technical editor needs no GitHub account; better for long articles and files                                                  |
| 2026-10-29 | Luma for gatherings and RSVPs; don't build our own                                                                                                                                       | Seats, waitlists, reminders and address privacy are solved problems                                                                   |
| 2026-10-29 | ~~MailerLite for the mailing list~~ (superseded below)                                                                                                                                   | —                                                                                                                                     |
| 2026-10-29 | Main CTA is the mailing list: "There's a seat for you" / "Pull up a chair". Don't use "invite" wording                                                                                   | "Get an invite" clashes with "Come as you are"                                                                                        |
| 2026-10-29 | Payments only through third-party embeds                                                                                                                                                 | No card data or payment code in our code                                                                                              |
| 2026-10-29 | Contact email is wgaworshipnights@gmail.com (replaces hello@wheregraceabounds.org)                                                                                                       | The address that's actually monitored                                                                                                 |
| 2026-10-29 | Contact email changed to hello@wheregraceabounds.com                                                                                                                                     | The new address for the site                                                                                                          |
| 2026-10-29 | Not a registered charity; donations via Stripe Payment Links or Fourthwall                                                                                                               | Nonprofit-only tools don't apply; no tax receipts                                                                                     |
| 2026-10-29 | The Gathering Playbook is email-only                                                                                                                                                     | Grows the mailing list                                                                                                                |
| 2026-10-29 | The founder's partner gets admin access to Sanity and Luma                                                                                                                               | Two people can run the site day to day                                                                                                |
| 2026-10-29 | Astro can go live before Sanity; content lives in YAML files until then                                                                                                                  | The site is complete without a CMS; Sanity becomes an independent later step                                                          |
| 2026-10-29 | Self-host fonts with Astro's fonts feature                                                                                                                                               | No visitor data sent to Google; supports the privacy page's "no tracking" claim                                                       |
| 2026-10-29 | ~~Until the mailing list tool exists, mailing list sign-ups are emailed to the inbox~~ (superseded below)                                                                                | —                                                                                                                                     |
| 2026-10-29 | ~~All forms go to MailerLite~~ (superseded below)                                                                                                                                        | —                                                                                                                                     |
| 2026-10-29 | RSVP and host forms require email; WhatsApp or phone is optional                                                                                                                         | The mailing list tool stores people by email address                                                                                  |
| 2026-10-29 | A failed submission offers a pre-filled email to the inbox                                                                                                                               | No submission is ever silently lost                                                                                                   |
| 2026-10-29 | **All forms go to Kit** (one tool): Mailing list form with confirmation email, plus a Gatherings & hosting form that auto-confirms                                                       | Chosen by the founder over MailerLite; free plan allows 10,000 subscribers (MailerLite: 250), though only one login                   |
| 2026-10-29 | Sanity Studio is hosted by Sanity (`wheregraceabounds.sanity.studio`), not built into the site                                                                                           | Keeps React and Sanity out of the website; free hosting                                                                               |
| 2026-10-29 | The site fetches Sanity content at build time with plain `fetch`, no Sanity client package                                                                                               | Fewer dependencies; visitors never contact Sanity                                                                                     |
| 2026-10-29 | The hero photo is downloaded from Sanity at build time and self-hosted                                                                                                                   | Keeps the "no third-party requests" privacy promise                                                                                   |
| 2026-10-29 | Both editors are Sanity Administrators (free plan)                                                                                                                                       | The free plan has only Administrator and Viewer roles                                                                                 |
| 2026-10-29 | Gathering dates are worked out from a repeating schedule (second Friday; no gathering in January, April or September), with per-date seats and cancellations                             | Nobody has to remember to update the date                                                                                             |
| 2026-10-29 | A Cloudflare Worker cron rebuilds the site daily at 05:00 UTC, rather than a GitHub Actions schedule                                                                                     | GitHub pauses scheduled workflows in public repos after 60 days without commits, and content edits happen in Sanity, not git          |
| 2026-10-29 | Page redesign: one main action ("Pull up a chair": first name, email, city) and one secondary ("Open your home"). The RSVP section, seat counts, waitlist and Playbook link were removed | Fewer competing choices; seat counts and one room's RSVP don't fit a global movement. People are invited to a room near them by email |
| 2026-10-29 | Sign-up has an "open to hosting" tick box that also sends the person to the Gatherings & hosting Kit form                                                                                | Finds potential hosts, and where they are, with no extra effort for visitors                                                          |
| 2026-10-29 | Footer links: Instagram and Email (WhatsApp to add); no Facebook or YouTube                                                                                                              | Those accounts don't exist                                                                                                            |
| 2026-10-29 | The hero photo is also the link-preview image (1200×630)                                                                                                                                 | Links shared on WhatsApp and Instagram showed no picture                                                                              |

## Open questions

- **`wheregraceabounds.com` (without www) has no DNS record**, so it doesn't load at
  all (found 2026-10-29). In Cloudflare, add the bare domain to the Worker, or add a
  redirect from it to `https://www.wheregraceabounds.com`.
- Does the founder approve the privacy policy wording in `src/pages/privacy.md`? (1.2)
- What is the WhatsApp link (group invite or number) for the footer?
- Kit's free plan has one login. Upgrade so the partner has their own admin access,
  or share the login? (1.1)
