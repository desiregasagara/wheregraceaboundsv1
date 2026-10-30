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

| Command              | What it does                                                    |
| -------------------- | --------------------------------------------------------------- |
| `bun run dev`        | Dev server with hot reload on port 8080                         |
| `bun run build`      | Build the site into `dist/`                                     |
| `bun run preview`    | Build, then run it as Cloudflare does, at http://localhost:8787 |
| `bun run check`      | Type-check everything, including `.astro` files                 |
| `bun run test`       | Run the tests once (Vitest)                                     |
| `bun run test:watch` | Re-run the tests on every change                                |
| `bun run lint`       | Check code with ESLint                                          |
| `bun run format`     | Auto-format every file with Prettier                            |

---

## The tech, in plain terms

| Piece                                                | Role                                                                               |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [Astro](https://astro.build)                         | Builds the site into plain HTML files. There's no server to run or maintain.       |
| [Tailwind CSS v4](https://tailwindcss.com)           | Styling through utility classes like `mx-auto px-6 text-lg` written in the markup. |
| [Cloudflare Workers](https://workers.cloudflare.com) | Hosts the built files. `wrangler` is Cloudflare's command-line tool.               |
| [Sanity](https://www.sanity.io)                      | Where all the site's words, links and photos are edited (the "Studio").            |
| [Kit](https://kit.com)                               | Stores every form submission and sends the mailing list emails.                    |
| Cloudflare Web Analytics                             | Counts visits without cookies (the script at the end of `Base.astro`).             |
| TypeScript                                           | JavaScript with types. Your editor flags mistakes before you run anything.         |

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
│   ├── styles.css           ← Colours, fonts and custom classes (btn-primary, field, eyebrow).
│   └── test/                ← Tests.
├── public/                  ← Files served as-is (favicon.png, apple-touch-icon.png, robots.txt).
├── docs/
│   ├── EDITING.md           ← Short version; links to the team guide (a Google Doc).
│   ├── brand/               ← Source logo (wga-monogram.jpg); the favicons are made from it.
│   └── ROADMAP.md           ← Planned work, in chunks.
├── sanity.project.json      ← Sanity project ID, dataset and Studio address (shared).
├── astro.config.mjs         ← Build settings, fonts and allowed image hosts.
├── worker/index.js          ← Cloudflare Worker: redirects to www, and the daily rebuild.
├── wrangler.jsonc           ← Cloudflare settings, including the daily schedule.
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

## Forms

Every form sends to [Kit](https://kit.com) (`src/lib/kit.ts`), which stores each
person as a subscriber. There are two Kit forms:

| Kit form                 | Confirmation email (double opt-in)   | Used by                                                     | Fields sent                                               |
| ------------------------ | ------------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------- |
| **Mailing list**         | On                                   | The sign-up at the top of the page ("Pull up a chair")      | email, `first_name`, `city`, `signup_source`              |
| **Gatherings & hosting** | Off ("Auto-confirm new subscribers") | The hosting panel, and sign-ups that tick "open to hosting" | email, `first_name`, `phone`, `city`, `form_type`, `role` |

`form_type` is `Hosting interest` (the hosting panel) or `Open to hosting` (the sign-up tick box). Add a `city` custom field to the Gatherings & hosting form in Kit to keep the city of "open to hosting" leads. **Only send broadcasts to
subscribers of the Mailing list form**, using a segment of "subscribed via Mailing
list". People in Gatherings & hosting haven't agreed to newsletters.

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
serves static files. It's connected to this GitHub repository.

- **Every push to `main` builds and deploys to production.** There is no staging step,
  so anything merged into `main` goes live within a minute or two.
- **Every Publish in the Studio also rebuilds the site.** A Sanity webhook calls a
  Cloudflare deploy hook, so content changes go live within a couple of minutes.
- **The site also rebuilds every morning at 05:00 UTC**, so the next gathering date
  (worked out from the schedule by `src/lib/schedule.ts`) moves on by itself the day
  after each gathering. The cron trigger is in `wrangler.jsonc`, and
  `worker/index.js` calls the deploy hook. The hook's URL is a Worker secret,
  `DEPLOY_HOOK_URL`, set in the Cloudflare dashboard; it isn't in the repo. Check
  the Worker's logs if the date ever stops moving on.
- To work on something without publishing it, use another branch and merge it into
  `main` when it's ready.
- Build progress, logs and rollbacks are under **Workers & Pages → (this worker) →
  Deployments** in the [Cloudflare dashboard](https://dash.cloudflare.com). To undo a
  bad deploy, roll back to the previous version there, then fix `main`.

On each push, Cloudflare runs `bun run build`, which writes the site to `dist/`, and
then publishes it with `npx wrangler deploy`, which reads `wrangler.jsonc`. The
`name` in `wrangler.jsonc` must match the Worker's name in the Cloudflare dashboard.
`wrangler` is run through `npx` (in package scripts, `npm exec --yes -- wrangler`),
the same way Cloudflare runs it, so it isn't a project dependency.

**Before you push:**

```sh
bun run check     # no type errors
bun run test      # tests pass
bun run preview   # the site works when run the way Cloudflare runs it
```

---

## Tests

Tests live in `src/test/` and use a fake network, so running them never sends real
emails.

- `forms.test.ts` checks what each form sends to Kit, error handling, and the
  fallback email.
- `schedule.test.ts` checks the next gathering date and its start time.
- `portable-text.test.ts` checks how Sanity rich text becomes HTML.

Add new tests there as `*.test.ts` files.

---

## Roadmap

Planned work (the mailing list service, a CMS, finding a gathering, resources, and the
support page) is in [`docs/ROADMAP.md`](docs/ROADMAP.md), split into chunks that can
each be picked up on their own.

---

## License

MIT. See [LICENSE](LICENSE).
