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
4. **Non-technical people must be able to edit content.** If a change moves copy,
   images or links into code that only developers can edit, it's wrong.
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
for gatherings and RSVPs, **MailerLite** for the mailing list, **Sanity** for content
editing, a **donation platform** for giving, and **Fourthwall or Shopify** for merch.
Each one has its own dashboard that a non-technical person can use. The site itself
moves from a server-rendered app (TanStack Start) to a static **Astro** site on
Cloudflare. That leaves no server to maintain, so it can sit for years without
needing attention.

### Target architecture

| Need                                | Service                                   | Managed in           |
| ----------------------------------- | ----------------------------------------- | -------------------- |
| Website                             | Astro (static), hosted on Cloudflare      | This repo            |
| Copy, images, pages, resources      | Sanity                                    | Sanity Studio        |
| Mailing list                        | MailerLite                                | MailerLite dashboard |
| Gatherings, RSVPs, seats, waitlists | Luma                                      | Luma dashboard       |
| Host interest form (until Luma)     | FormSubmit → wgaworshipnights@gmail.com   | Gmail                |
| Donations                           | Zeffy, Givebutter or Stripe Payment Links | That service         |
| Merch                               | Fourthwall (print on demand) or Shopify   | That service         |

---

## Status

| ID  | Chunk                                      | Type  | Status      |
| --- | ------------------------------------------ | ----- | ----------- |
| 0.1 | Activate FormSubmit                        | HUMAN | Not started |
| 1.1 | Set up MailerLite                          | HUMAN | Not started |
| 1.2 | Privacy policy page                        | BUILD | Not started |
| 1.3 | Mailing list sign-up and CTA refresh       | BUILD | Not started |
| 2.1 | Port the site to Astro (content in files)  | BUILD | Not started |
| 2.2 | Set up Sanity and the content model        | HUMAN | Not started |
| 2.3 | Read content from Sanity                   | BUILD | Not started |
| 2.4 | Rebuild the site when content is published | BUILD | Not started |
| 2.5 | Switch production to the Astro site        | BUILD | Not started |
| 2.6 | Editor guide for the non-technical editor  | BUILD | Not started |
| 3.1 | Set up Luma                                | HUMAN | Not started |
| 3.2 | "Find a Gathering" page                    | BUILD | Not started |
| 3.3 | Host onboarding guide                      | HUMAN | Not started |
| 4.1 | Resources section                          | BUILD | Not started |
| 4.2 | Write the Gathering Playbook               | HUMAN | Not started |
| 4.3 | Playbook as a mailing-list sign-up reward  | BUILD | Not started |
| 5.1 | Choose donation and merch providers        | HUMAN | Not started |
| 5.2 | Support page                               | BUILD | Not started |
| X.1 | Privacy-friendly analytics                 | BUILD | Optional    |

**Order:** Phase 0 → 1 → 2. After that, Phases 3, 4 and 5 can run in any order or in
parallel, each starting when its trigger is met.

---

## Phase 0: Finish the current setup

### 0.1 Activate FormSubmit · `HUMAN`

**Depends on:** the current site being live.

The RSVP and host forms send email through FormSubmit, but nothing is delivered
until the inbox owner confirms it.

1. Submit the RSVP form on the live site.
2. In wgaworshipnights@gmail.com, open the "Activate form" email from FormSubmit and
   click the link. Check spam if it isn't there.
3. Optional: FormSubmit then shows a random alias. Replace the Gmail address in
   `FORM_ENDPOINT` in `src/lib/send-form.ts` with it, so the address isn't visible in
   the page source.

**Done when:** a test RSVP arrives in the inbox.

---

## Phase 1: Mailing list and clearer calls to action

**Why:** most visitors can't get to the one current gathering. The mailing list gives
everyone something to do. Asking for their city shows where demand is, helps find
hosts, and lets us email people when a room opens near them. These chunks can be
built on the current site; 2.1 carries them over to Astro.

### 1.1 Set up MailerLite · `HUMAN`

**Depends on:** none.

1. Create a MailerLite account (the free plan is enough to start).
2. Create a group, e.g. "Where Grace Abounds list".
3. Add a custom field **`city`** (text).
4. Turn on **double opt-in**, so subscribers confirm by email. This is required for
   a worldwide audience.
5. Create an **embedded form** that collects email and city. Copy its form action
   URL into this chunk as a note, or share it with whoever builds 1.3.
6. Write the welcome email (the confirmation follow-up). Suggested tone: "Thank you for
   pulling up a chair. Here's what to expect…"

**Done when:** the form action URL is recorded and a test sign-up appears in
MailerLite with its city filled in.

### 1.2 Privacy policy page · `BUILD`

**Depends on:** none. **Must be live before 1.3 launches.**

We collect names, emails, cities and phone or WhatsApp numbers.

1. Add a `/privacy` page that says what is collected, why, which services process it
   (MailerLite, FormSubmit, and later Luma), how long it's kept, how to unsubscribe
   or ask for deletion, and a contact address.
2. Link to it in the footer and under every form.
3. Keep the text where a non-technical person can edit it: a Markdown file now, Sanity
   after Phase 2.

**Done when:** `/privacy` is live, linked in the footer and next to every form, and the
founder has approved the wording.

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
   footer. It posts to the MailerLite form action URL from 1.1. That URL is public,
   so it needs no API key or server.
2. After submitting, show "Check your inbox to confirm", since double opt-in is on.
   On error, show the same retry message the other forms use.
3. Keep "Reserve a seat for Friday" as a smaller second link in the hero, pointing to
   `#rsvp`.
4. Add an **unticked** checkbox to the RSVP form: "Also keep me posted about new
   rooms". If ticked, also send that person to MailerLite. Don't sign anyone up
   without their tick.
5. Add tests for the sign-up's success and error states, with the network mocked as
   in `src/test/send-form.test.ts`.
6. Update the README's Forms section.

**Done when:** sign-ups from the hero, the footer and the RSVP opt-in all reach
MailerLite with their city; all the copy above is in place; and tests, lint and
preview pass.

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
   the host side panel, the mailing list form, and `src/lib/send-form.ts`.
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
4. Decide who can publish. With a small team, both people can.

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

### 2.5 Switch production to the Astro site · `BUILD` (founder approves)

**Depends on:** 2.1, 2.3, 2.4.

1. Write down the Cloudflare build and deploy commands the new site needs. Update the
   Cloudflare settings at the same moment the `astro` branch is merged into `main`.
2. Merge, then check the live site: every section, all forms, Open Graph preview,
   favicon, `robots.txt`.
3. **Rollback:** if anything is wrong, roll back to the previous deployment in the
   Cloudflare dashboard, revert the merge on `main`, and restore the previous build
   settings.

**Done when:** the Astro site is live at the same address and has worked for a week
with no problems.

### 2.6 Editor guide · `BUILD`

**Depends on:** 2.5.

Write a short guide (`docs/EDITING.md`, or a page in Sanity) for the non-technical
editor: how to log in, change copy, replace an image, update the next gathering,
publish, and what to do if the site doesn't update. Include screenshots, and avoid
jargon.

**Done when:** the editor follows it unaided and changes something on the live site.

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
   Gathering Playbook". It collects email + city into MailerLite with a tag such as
   `playbook`.
2. In MailerLite, set the welcome email for that tag to include the playbook link
   (HUMAN step).
3. Decide whether the playbook stays email-only or is also open on `/resources`.
   Email-only grows the list; open is more generous. Record the choice in the
   decision log.

**Done when:** someone who signs up receives the playbook automatically.

---

## Phase 5: Support the work

**Trigger:** the founder is ready to accept money.

### 5.1 Choose donation and merch providers · `HUMAN`

**Depends on:** none, but decide **charity status first**.

1. **Is Where Grace Abounds, or will it become, a registered charity?** This decides
   whether donors can get tax receipts, and which providers you can use. Get local
   advice.
2. Donations: choose between **Zeffy** (free for registered US and Canadian
   nonprofits), **Givebutter**, and **Stripe Payment Links**. Set up the account,
   one-off and monthly giving, and the thank-you email.
3. Merch: choose **Fourthwall** (print on demand, no stock to hold, nothing upfront) or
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

| Date       | Decision                                                                                               | Why                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| 2026-10-29 | Removed Lovable; the founder maintains the code directly                                               | Full ownership                                                                       |
| 2026-10-29 | Host on Cloudflare; pushing to `main` deploys to production                                            | Existing setup                                                                       |
| 2026-10-29 | Forms are emailed via FormSubmit to wgaworshipnights@gmail.com                                         | No backend or account needed                                                         |
| 2026-10-29 | Removed the unused shadcn/ui component kit                                                             | Nothing used it                                                                      |
| 2026-10-29 | Move to static Astro instead of TanStack Start                                                         | Fewer moving parts; content-first; no server to maintain                             |
| 2026-10-29 | Sanity for content, rather than a Git-based CMS                                                        | The non-technical editor needs no GitHub account; better for long articles and files |
| 2026-10-29 | Luma for gatherings and RSVPs; don't build our own                                                     | Seats, waitlists, reminders and address privacy are solved problems                  |
| 2026-10-29 | MailerLite for the mailing list, with a `city` field and double opt-in                                 | Easy for non-technical users; city data shows where to open rooms                    |
| 2026-10-29 | Main CTA is the mailing list: "There's a seat for you" / "Pull up a chair". Don't use "invite" wording | "Get an invite" clashes with "Come as you are"                                       |
| 2026-10-29 | Payments only through third-party embeds                                                               | No card data or payment code in our code                                             |

## Open questions

- Is Where Grace Abounds a registered charity, or planning to be? This blocks 5.1.
- Does the playbook stay email-only, or is it also open to everyone? (4.3)
- Who besides the founder can publish in Sanity and act as a Luma admin?
- Is the footer address `hello@wheregraceabounds.org` real and monitored? It's in
  `socials` on the homepage.
