// Runs before every page rendered live. The Pair workspace and HQ pages need
// someone signed in (src/lib/server/auth.ts): anyone else is sent to /sign-in.
// HQ's pages need HQ. Each Circle page then decides what that person may see; a Mentor Pair's changes to a
// Circle they only walk with are refused here.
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

    // HQ's pages are for HQ only: checked here, once, for all of them.
    if (/^\/(api\/)?admin(\/|$)/.test(pathname) && !viewer.isHq) {
      return new Response("This page is for HQ only.", {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    // The Pair walking with a Circle can see all of it, but it's its own
    // Pair's to run: their changes are refused here, except on its Team page
    // (who leads it), which they look after (src/lib/server/discipling.ts).
    const workspace = /^\/circle\/([^/]+)(\/.*)?$/.exec(pathname);
    if (
      workspace &&
      context.request.method !== "GET" &&
      context.request.method !== "HEAD" &&
      !/^\/team\/?$/.test(workspace[2] ?? "")
    ) {
      const { onlyMentors } = await import("./lib/server/circle-access");
      if (onlyMentors(viewer, workspace[1]!)) {
        return new Response(
          "You're this Circle's Mentor Pair, so you can see all of it, but it's its Pair's to run. You can change who leads it on its Team page.",
          {
            status: 403,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          },
        );
      }
    }
  }

  const response = await next();
  // Pages about a signed-in person, or holding a sign-in secret, are never cached.
  if (PRIVATE.test(pathname)) {
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
  }
  return response;
});
