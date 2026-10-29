# Where Grace Abounds

The website for **Where Grace Abounds**: small worship gatherings of 10–20 people,
held in living rooms around the world.

It's a single landing page, plus a privacy policy. It introduces the idea, walks
through the rhythm of an evening, invites visitors to join the mailing list, lets
them reserve a seat at the next gathering, and asks people to host a room. Form
submissions are stored in **MailerLite**.

> [!WARNING]
> **Pushing to `main` deploys to the live site.** The site runs on Cloudflare, which
> rebuilds and publishes it automatically on every push to `main`. Run `bun run test`
> and `bun run preview` before pushing, and use a separate branch for work in
> progress. See [Deployment](#deployment-cloudflare).

**Editing words, images or links?** You don't need to read the rest of this file. See
[docs/EDITING.md](docs/EDITING.md).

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
| [MailerLite](https://www.mailerlite.com)             | Stores every form submission and sends the mailing list emails.                    |
| TypeScript                                           | JavaScript with types. Your editor flags mistakes before you run anything.         |

Fonts (Cormorant Garamond, Great Vibes, Plus Jakarta Sans) are downloaded from Google
Fonts **at build time** and served from this site, so visitors' browsers never contact
Google. They're set up in `astro.config.mjs`.

---

## Where things live

```text
.
├── src/
│   ├── content/             ← ALL WORDS, LINKS AND IMAGES. Editors work here.
│   │   ├── home.yaml        ← Every piece of text on the homepage, top to bottom.
│   │   ├── site.yaml        ← Site name, contact email, social links, footer.
│   │   └── images/          ← Images used by the content files.
│   ├── pages/
│   │   ├── index.astro      ← The homepage: puts the sections in order.
│   │   ├── privacy.md       ← The privacy policy, in plain Markdown.
│   │   └── 404.astro        ← "Page not found".
│   ├── components/          ← One file per homepage section (Hero, Rsvp, Footer, ...).
│   ├── layouts/
│   │   ├── Base.astro       ← <head>: title, share previews, fonts, favicon.
│   │   └── Prose.astro      ← Layout for text pages like the privacy policy.
│   ├── scripts/forms.ts     ← Browser code: form sending, success/error states, host panel.
│   ├── lib/
│   │   └── mailerlite.ts    ← Sends forms to MailerLite. The two form addresses go here.
│   ├── content.config.ts    ← The shape every content file must have (checked on build).
│   ├── styles.css           ← Colours, fonts and custom classes (btn-primary, field, eyebrow).
│   └── test/                ← Tests.
├── public/                  ← Files served as-is (favicon.png, robots.txt).
├── docs/
│   ├── EDITING.md           ← Guide for non-technical editors.
│   └── ROADMAP.md           ← Planned work, in chunks.
├── astro.config.mjs         ← Build settings and fonts.
├── wrangler.jsonc           ← Cloudflare settings.
└── tsconfig.json / eslint.config.js / vitest.config.ts / bunfig.toml
```

### How a page is put together

1. `src/content.config.ts` loads `home.yaml` and `site.yaml` and checks every field.
   A missing field, an empty heading or a malformed URL **stops the build** with a
   message naming the field, so a typo can't reach the live site.
2. `src/pages/index.astro` reads the content and passes each section's part to its
   component in `src/components/`.
3. The components only handle layout. **No visible text is written in them**: it all
   comes from the content files, so editors never need to open a `.astro` file.
4. The interactive parts (sending forms, the waitlist toggle, the host panel) are
   plain TypeScript in `src/scripts/forms.ts`. No front-end framework is involved.

### Common developer tasks

- **Add a homepage section:** add its text to `home.yaml`, add the fields to the
  `home` schema in `src/content.config.ts`, create a component in
  `src/components/`, and add it to `src/pages/index.astro`.
- **Add a text page:** create `src/pages/<name>.md` with the same frontmatter as
  `privacy.md`. It's published at `/<name>`.
- **Change colours:** the `:root { ... }` block in `src/styles.css`. `--primary` is the
  green and `--background` the beige.
- **Change fonts:** the `fonts` list in `astro.config.mjs`, plus the `--font-serif`,
  `--font-script` and `--font-sans` lines at the top of `src/styles.css`.

---

## Forms

Every form sends to [MailerLite](https://www.mailerlite.com) (`src/lib/mailerlite.ts`),
which stores each person as a subscriber. There are two MailerLite embedded forms:

| MailerLite form          | Double opt-in | Used by                                                                                   | Fields sent                                                |
| ------------------------ | ------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **Mailing list**         | On            | "Pull up a chair" (hero), "Keep me posted" (footer), and RSVPs that tick "keep me posted" | `email`, `city`, `name`, `signup_source`                   |
| **Gatherings & hosting** | Off           | RSVP, waitlist, and the hosting panel                                                     | `email`, `name`, `phone`, `form_type`, `gathering`, `role` |

`form_type` is `RSVP`, `Waitlist` or `Hosting interest`, so you can filter by it in
MailerLite. **Only send campaigns to the Mailing list group.** People in Gatherings &
hosting haven't agreed to newsletters.

**Connecting the forms:** paste each form's address into `MAILERLITE_FORMS` in
`src/lib/mailerlite.ts`. Find it in MailerLite under **Forms → Embedded forms → (the
form) → Overview → Embed form to your website → HTML**: it's the `action="…"` URL. The
setup steps are in [docs/ROADMAP.md](docs/ROADMAP.md), chunk 1.1. Until a form is
connected, submitting it fails and shows the fallback below.

**If sending fails** for any reason, the visitor sees a "please try again" message
with an **"email us your details instead"** link. It opens their email app with a
message to wgaworshipnights@gmail.com, with the subject and all their details already
filled in, so nobody is lost. A hidden "honeypot" field filters out most spam bots.

**Free plan limits:** MailerLite's free plan allows 250 subscribers and 3 forms.
Everyone who RSVPs or offers to host counts toward the 250, not just the mailing
list. Above 250, MailerLite locks sending until you upgrade.

---

## Deployment (Cloudflare)

The site is a [Cloudflare Worker](https://developers.cloudflare.com/workers/) that
serves static files. It's connected to this GitHub repository.

- **Every push to `main` builds and deploys to production.** There is no staging step,
  so anything merged into `main` goes live within a minute or two.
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

- `forms.test.ts` checks what each form sends to MailerLite, the RSVP "keep me
  posted" opt-in, error handling, and the fallback email.

Add new tests there as `*.test.ts` files.

---

## Roadmap

Planned work (the mailing list service, a CMS, finding a gathering, resources, and the
support page) is in [`docs/ROADMAP.md`](docs/ROADMAP.md), split into chunks that can
each be picked up on their own.

---

## License

MIT. See [LICENSE](LICENSE).
