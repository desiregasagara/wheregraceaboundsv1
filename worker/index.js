// The website's Cloudflare Worker. Pages are plain files from dist/ (see
// wrangler.jsonc); this script sends every visitor to the one real address,
// https://www.wheregraceabounds.com, and adds a daily rebuild, so that the
// "next gathering" date moves on by itself the day after each gathering.
//
// The deploy hook URL is a secret (Cloudflare dashboard → this Worker →
// Settings → Variables and Secrets → DEPLOY_HOOK_URL). Never commit it.
const CANONICAL_HOST = "www.wheregraceabounds.com";
const BARE_HOST = "wheregraceabounds.com";

export default {
  // Runs before every request. The address without "www", or plain http,
  // redirects permanently, so search engines see one copy of the site.
  async fetch(request, env) {
    const url = new URL(request.url);
    if (
      url.hostname === BARE_HOST ||
      (url.hostname === CANONICAL_HOST && url.protocol === "http:")
    ) {
      url.hostname = CANONICAL_HOST;
      url.protocol = "https:";
      return Response.redirect(url.href, 301);
    }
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
