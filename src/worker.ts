// The website's Cloudflare Worker (wrangler.jsonc points here).
//
// - fetch: sends every visitor to the one real address,
//   https://www.wheregraceabounds.com, then lets Astro answer: a built page from
//   dist/, or one rendered live (the RSVP API, /circle, /admin).
// - scheduled: the daily rebuild (so the homepage's next date moves on) and the
//   hourly gathering jobs (src/lib/server/jobs.ts).
//
// Secrets (Cloudflare dashboard → this Worker → Settings → Variables and
// Secrets) are never committed: DEPLOY_HOOK_URL, RESEND_API_KEY, LINK_SECRET,
// and later TURNSTILE_SECRET_KEY.
import { handle } from "@astrojs/cloudflare/handler";
import { canonicalRedirect } from "./lib/server/canonical";
import { checkHourlyJobs, runHourlyJobs } from "./lib/server/jobs";

// Only the default export may be exported from this file: Cloudflare treats
// every named export as another entry point.
const DAILY_REBUILD_CRON = "0 5 * * *";
const HOURLY_CRON = "0 * * * *";

async function requestRebuild(env: Env) {
  if (!env.DEPLOY_HOOK_URL) {
    console.error(
      "Daily rebuild skipped: the DEPLOY_HOOK_URL secret isn't set.",
    );
    return;
  }
  const res = await fetch(env.DEPLOY_HOOK_URL, { method: "POST" });
  console.log(`Daily rebuild requested: ${res.status} ${await res.text()}`);
}

export default {
  async fetch(request, env, ctx) {
    // Permanent redirect, so search engines see one copy of the site.
    const redirect = canonicalRedirect(request);
    if (redirect) return Response.redirect(redirect, 301);
    const response = await handle(request, env, ctx);
    if (env.SITE_ENV !== "staging") return response;
    // Keep the staging copy out of search results.
    const marked = new Response(response.body, response);
    marked.headers.set("X-Robots-Tag", "noindex, nofollow");
    return marked;
  },

  async scheduled(controller, env, ctx) {
    const now = new Date(controller.scheduledTime);
    if (controller.cron === DAILY_REBUILD_CRON) {
      ctx.waitUntil(requestRebuild(env));
      ctx.waitUntil(checkHourlyJobs(env, now));
    } else if (controller.cron === HOURLY_CRON) {
      ctx.waitUntil(runHourlyJobs(env, now));
    } else {
      console.error(`No job for cron "${controller.cron}".`);
    }
  },
} satisfies ExportedHandler<Env>;
