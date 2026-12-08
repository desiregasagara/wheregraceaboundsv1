// Turnstile's site key for the RSVP forms. It isn't secret: it's sent in every
// page that shows the "not a robot" check. The secret key that checks the
// answer is the TURNSTILE_SECRET_KEY Worker secret.
//
// Locally, Cloudflare's official test key, which always passes, is used
// instead (with the matching test secret in .dev.vars).
const LIVE_KEY = "0x4AAAAAAGmS4tgXPzqlyTJg";
const TEST_KEY = "1x00000000000000000000AA";

export const TURNSTILE_SITE_KEY = import.meta.env.DEV ? TEST_KEY : LIVE_KEY;
