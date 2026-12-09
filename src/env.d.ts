// Types for values the site adds to each live request (see src/middleware.ts),
// and for Worker secrets, which `wrangler types` can't see.
declare namespace App {
  interface Locals {
    viewer?: import("./lib/server/auth").Viewer;
    /** Cloudflare's request context, set by the adapter (waitUntil). */
    cfContext: ExecutionContext;
  }
}

// The Worker's settings are typed as both `Env` and `Cloudflare.Env`.
interface Env {
  /** Cloudflare deploy hook, called by the daily rebuild. */
  DEPLOY_HOOK_URL?: string;
  /** Resend API key, for sending email. */
  RESEND_API_KEY?: string;
  /** Signs links in guest emails (src/lib/server/links.ts). */
  LINK_SECRET?: string;
  /** Checks the "not a robot" answer on RSVP forms. */
  TURNSTILE_SECRET_KEY?: string;
  /** Checks that calls to /api/resend-webhook come from Resend. */
  RESEND_WEBHOOK_SECRET?: string;
  /** Kit's API key (v4): mailing-list sign-ups confirmed from our email. */
  KIT_API_KEY?: string;
  /** Optional Kit tag for those sign-ups. */
  KIT_TAG_ID?: string;
}
declare namespace Cloudflare {
  interface Env {
    DEPLOY_HOOK_URL?: string;
    RESEND_API_KEY?: string;
    LINK_SECRET?: string;
    TURNSTILE_SECRET_KEY?: string;
    RESEND_WEBHOOK_SECRET?: string;
    KIT_API_KEY?: string;
    KIT_TAG_ID?: string;
  }
}
