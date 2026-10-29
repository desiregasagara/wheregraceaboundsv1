// The website's Cloudflare Worker. Pages are plain files served straight from
// dist/ (see wrangler.jsonc); this script only adds a daily rebuild, so that
// the "next gathering" date moves on by itself the day after each gathering.
//
// The deploy hook URL is a secret (Cloudflare dashboard → this Worker →
// Settings → Variables and Secrets → DEPLOY_HOOK_URL). Never commit it.
export default {
  // Only reached for addresses that aren't a file; serves the 404 page.
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },

  async scheduled(_controller, env, ctx) {
    if (!env.DEPLOY_HOOK_URL) {
      console.error(
        "Daily rebuild skipped: the DEPLOY_HOOK_URL secret isn't set.",
      );
      return;
    }
    ctx.waitUntil(
      fetch(env.DEPLOY_HOOK_URL, { method: "POST" }).then(async (res) => {
        console.log(
          `Daily rebuild requested: ${res.status} ${await res.text()}`,
        );
      }),
    );
  },
};
