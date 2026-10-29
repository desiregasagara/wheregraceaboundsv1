# Where Grace Abounds

The website for **Where Grace Abounds**: small worship gatherings of 10–20 people,
held in living rooms around the world.

It's a single landing page. It introduces the idea, walks through the rhythm of an
evening, lets visitors reserve a seat at the next gathering, and invites people to
host a room. Form submissions are emailed to **wgaworshipnights@gmail.com**.

> [!WARNING]
> **Pushing to `main` deploys to the live site.** The site runs on Cloudflare, which
> rebuilds and publishes it automatically on every push to `main`. Run `bun run test`
> and `bun run build` before pushing, and use a separate branch for work in progress.
> See [Deployment](#deployment-cloudflare).

---

## Quick start

You need [Node.js](https://nodejs.org) 20+ and [Bun](https://bun.sh). The lockfile is
`bun.lock`, so Bun is the package manager of record. npm also works.

```sh
bun install       # install dependencies
bun run dev       # start the dev server at http://localhost:8080
```

Edit a file and the browser updates on its own.

### All scripts

| Command              | What it does                                                    |
| -------------------- | --------------------------------------------------------------- |
| `bun run dev`        | Dev server with hot reload on port 8080                         |
| `bun run build`      | Production build into `.output/`                                |
| `bun run preview`    | Build, then run it as Cloudflare does, at http://localhost:8787 |
| `bun run test`       | Run the tests once (Vitest)                                     |
| `bun run test:watch` | Re-run the tests on every change                                |
| `bun run lint`       | Check code with ESLint                                          |
| `bun run format`     | Auto-format every file with Prettier                            |

---

## The tech, in plain terms

| Piece                                                | Role                                                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [React](https://react.dev)                           | The UI library: the page is built from React components.                                       |
| [TanStack Start](https://tanstack.com/start)         | The framework around React. It renders pages on the server (good for SEO) and handles routing. |
| [Vite](https://vite.dev)                             | The dev server and bundler. Configured in `vite.config.ts`.                                    |
| [Nitro](https://nitro.build)                         | Packages the production build as a Cloudflare Worker.                                          |
| [Cloudflare Workers](https://workers.cloudflare.com) | Where the site is hosted. `wrangler` is Cloudflare's command-line tool.                        |
| [FormSubmit](https://formsubmit.co)                  | Free service that turns form submissions into emails. No account needed.                       |
| [Tailwind CSS v4](https://tailwindcss.com)           | Styling through utility classes like `mx-auto px-6 text-lg` written right in the markup.       |
| [lucide-react](https://lucide.dev)                   | The icons (Instagram, YouTube, etc.).                                                          |
| TypeScript                                           | JavaScript with types. Your editor will flag mistakes before you run anything.                 |

---

## Where things live

```text
.
├── src/
│   ├── routes/
│   │   ├── index.tsx        ← THE WEBSITE. Every section of the homepage is here.
│   │   ├── __root.tsx       ← The HTML shell around every page: <head>, fonts,
│   │   │                      favicon, site-wide title, 404 page, error page.
│   │   └── README.md        ← Cheat sheet for adding new pages.
│   ├── assets/
│   │   └── hero-bible.jpg   ← The hero image at the top of the page.
│   ├── styles.css           ← Colours, fonts and custom classes (btn-primary, field, eyebrow).
│   ├── lib/
│   │   ├── send-form.ts     ← Emails form submissions via FormSubmit (see "Forms").
│   │   ├── error-page.ts    ← The plain "This page didn't load" page shown if the server crashes.
│   │   └── error-capture.ts ← Makes server errors in the logs readable (see "Error handling").
│   ├── test/                ← Tests and test setup.
│   ├── router.tsx           ← Creates the router. You rarely need to touch it.
│   ├── server.ts            ← Server entry point: wraps every request with error handling.
│   ├── start.ts             ← Server middleware: error handling + CSRF protection.
│   └── routeTree.gen.ts     ← AUTO-GENERATED from src/routes/. Never edit by hand.
├── public/                  ← Files served as-is (favicon.png, robots.txt).
├── vite.config.ts           ← Build configuration (including the Cloudflare target).
├── vitest.config.ts         ← Test configuration.
├── bunfig.toml              ← Bun settings (skips package versions less than 24h old).
└── tsconfig.json / eslint.config.js
```

**Most of the time you will only edit `src/routes/index.tsx` and `src/styles.css`.**

---

## Common edits

### Text on the homepage

Open [`src/routes/index.tsx`](src/routes/index.tsx). The repeating content is kept as
plain lists near the top of the file, so you can change it without touching the layout:

| List      | What it controls                                            |
| --------- | ----------------------------------------------------------- |
| `pillars` | The three columns under the hero ("Why Living Rooms?", ...) |
| `rhythm`  | The four steps of "The rhythm of an evening"                |
| `roles`   | The Host / Facilitator / Anchor cards                       |
| `socials` | Footer links: Instagram, YouTube, Facebook, email           |

Everything else is written inline in the `Index` component. It runs top to bottom in
the same order as the page: header, hero, pillars, `#evening`, `#rsvp`, `#host`, footer,
then the host sign-up side panel.

### The next gathering's date and seat count

Edit the `nextGathering` block near the top of `src/routes/index.tsx` before each
gathering:

```ts
const nextGathering = {
  date: "Friday, October 9",
  time: "7:30 PM",
  seatsLeft: 4,
  seatsTotal: 18,
};
```

The page and the RSVP email subject both read from it. The seat count doesn't update
by itself as people RSVP, so lower `seatsLeft` by hand as replies come in.

### Page title and social-share text

- **Homepage:** the `head` block at the top of `src/routes/index.tsx`.
- **Site-wide defaults** (used on any page that doesn't set its own): the `head` block in
  `src/routes/__root.tsx`.

### Colours and fonts

- **Colours:** the `:root { ... }` block in `src/styles.css`. Change `--primary` (the
  green) or `--background` (the beige) and the whole site follows.
- **Fonts:** loaded from Google Fonts by the long URL in `src/routes/__root.tsx`, then
  named in `--font-serif`, `--font-script` and `--font-sans` at the top of `src/styles.css`.
  To change a font, update both places.

### Images

Put the file in `src/assets/` and import it like the hero image:

```tsx
import heroImg from "@/assets/hero-bible.jpg";
// ...
<img src={heroImg} alt="Describe the image" />;
```

(`@/` is shorthand for `src/`.) Files that need a fixed URL, like the favicon, go in
`public/` instead.

### Adding a new page

Create a file in `src/routes/`. For example, `src/routes/about.tsx` becomes `/about`:

```tsx
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/about")({
  head: () => ({ meta: [{ title: "About — Where Grace Abounds" }] }),
  component: About,
});

function About() {
  return <main className="mx-auto max-w-3xl px-6 py-24">...</main>;
}
```

The dev server updates `routeTree.gen.ts` for you. More URL patterns are listed in
[`src/routes/README.md`](src/routes/README.md).

---

## Forms

The site has two forms: **Reserve a Seat** (which doubles as the waitlist) and the
**host sign-up** panel, opened by "Express Interest in Hosting" or "Request the Gathering
Playbook". Both are emailed to **wgaworshipnights@gmail.com** through
[FormSubmit](https://formsubmit.co). The code is in
[`src/lib/send-form.ts`](src/lib/send-form.ts).

| Form     | Email subject                          | Fields                             |
| -------- | -------------------------------------- | ---------------------------------- |
| RSVP     | `RSVP: Friday, October 9, 7:30 PM`     | Name, Contact, Gathering, Waitlist |
| Waitlist | `Waitlist: Friday, October 9, 7:30 PM` | Name, Contact, Gathering, Waitlist |
| Host     | `Hosting interest`                     | Name, Contact, Role                |

**One-time setup:** the first time someone submits a form, FormSubmit sends an
"Activate form" email to wgaworshipnights@gmail.com. **No submissions are delivered
until you click that link**, so submit a test yourself on the live site right after
deploying. Check the spam folder if it doesn't arrive.

**Optional:** after activating, FormSubmit gives you a random alias such as
`https://formsubmit.co/ajax/a1b2c3...`. Paste it into `FORM_ENDPOINT` in
`src/lib/send-form.ts` so the Gmail address no longer appears in the page source.

A hidden "honeypot" field filters out most spam bots. If sending fails, the visitor sees
a "please try again" message and their entries stay in the form.

---

## Error handling (the "why are these files here?" section)

`src/server.ts`, `src/start.ts`, `src/lib/error-capture.ts` and `src/lib/error-page.ts`
work together so that a crash on the server:

- shows visitors a friendly "This page didn't load" page instead of raw JSON, and
- writes the **full** error (message, stack trace and cause) to your server logs. The
  underlying web server (h3) normally strips this detail.

`start.ts` also turns on CSRF protection for server functions. You can ignore all four
files unless you are debugging a server error.

---

## Deployment (Cloudflare)

The site is a [Cloudflare Worker](https://developers.cloudflare.com/workers/) connected
to this GitHub repository.

- **Every push to `main` builds and deploys to production.** There is no staging step,
  so anything merged into `main` goes live within a minute or two.
- To work on something without publishing it, use another branch and merge it into
  `main` when it's ready.
- Build progress, logs and rollbacks are under **Workers & Pages → (this worker) →
  Deployments** in the [Cloudflare dashboard](https://dash.cloudflare.com). To undo a
  bad deploy, roll back to the previous version there, then fix `main`.

The Cloudflare target is set in `vite.config.ts` (`preset: "cloudflare-module"`).
On each push, Cloudflare runs `bun run build`, then publishes the result with
`npx wrangler deploy`. The build
writes the Worker to `.output/`, along with a generated `.output/server/wrangler.json`
that wrangler picks up, so there is no `wrangler.toml` to maintain. `wrangler` is run
through `npx`, the same way Cloudflare runs it, so it isn't a project dependency.

**Before you push:**

```sh
bun run test      # tests pass
bun run preview   # site works when run the same way Cloudflare runs it
```

---

## Tests

Tests live in `src/test/`:

- `app-routing.test.tsx` checks that the homepage route exists.
- `send-form.test.ts` checks that forms post the right data to FormSubmit. It uses a
  fake network, so running tests never sends real emails.

Add new tests there as `*.test.ts(x)` files.

---

## Roadmap

Planned work (mailing list, the Astro + Sanity rebuild, finding a gathering,
resources, and the support page) is in [`docs/ROADMAP.md`](docs/ROADMAP.md), split into
chunks that can each be picked up on their own.

---

## License

MIT. See [LICENSE](LICENSE).
