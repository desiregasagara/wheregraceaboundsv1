// Runs before every page rendered live. The Pair workspace and HQ pages need
// someone signed in (src/lib/server/auth.ts): anyone else is sent to /sign-in.
// Each page then decides what that person may see.
//
// Astro itself rejects form posts sent from other sites (security.checkOrigin).
import { defineMiddleware } from "astro:middleware";

const PROTECTED = /^\/(circle|admin|api\/circle|api\/admin)(\/|$)/;
const PRIVATE =
  /^\/(circle|admin|api|sign-in|sign-out|c|g|cancel|updates|calendar|host)(\/|$)/;

export const onRequest = defineMiddleware(async (context, next) => {
  if (context.isPrerendered) return next();
  const { pathname, search } = context.url;

  if (PROTECTED.test(pathname)) {
    const { currentViewer } = await import("./lib/server/viewer");
    const viewer = await currentViewer(context.cookies, context.url);
    if (!viewer) {
      if (pathname.startsWith("/api/")) {
        return Response.json({ error: "Not signed in" }, { status: 401 });
      }
      const nextPath = encodeURIComponent(pathname + search);
      return context.redirect(`/sign-in?next=${nextPath}`, 303);
    }
    context.locals.viewer = viewer;
  }

  const response = await next();
  // Pages about a signed-in person, or holding a sign-in secret, are never cached.
  if (PRIVATE.test(pathname)) {
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
  }
  return response;
});
