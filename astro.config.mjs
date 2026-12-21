import { defineConfig, fontProviders } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  // Pages are plain HTML built ahead of time, except the few that opt out with
  // `export const prerender = false` (the RSVP API, /circle, /admin), which the
  // Worker renders on each request. See src/worker.ts and wrangler.jsonc.
  output: "static",
  adapter: cloudflare({
    // Photos are resized at build time, as before; nothing is resized live.
    imageService: "compile",
    // Build the static pages in Node, as before (Sanity, fonts, photos).
    prerenderEnvironment: "node",
  }),
  // No Astro sessions: sign-in has its own, in the database (src/lib/server/auth.ts).
  // Without this the adapter would add a Cloudflare KV store nobody uses.
  session: false,
  // The live address, used for absolute links such as the share-preview image.
  site: "https://www.wheregraceabounds.com",
  // The dev server listens on this computer only. To try it on a phone, run
  // `bun run dev -- --host` on a network you trust: anyone on the network can
  // then reach it.
  server: { port: 8080 },
  // Fonts are downloaded at build time and served from this site, so visitors'
  // browsers never contact Google.
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Cormorant Garamond",
      cssVariable: "--font-cormorant",
      weights: [400, 500, 600],
      styles: ["normal", "italic"],
      fallbacks: ["Georgia", "serif"],
    },
    {
      provider: fontProviders.google(),
      name: "Great Vibes",
      cssVariable: "--font-great-vibes",
      styles: ["normal"],
      fallbacks: ["cursive"],
    },
    {
      provider: fontProviders.google(),
      name: "Plus Jakarta Sans",
      cssVariable: "--font-jakarta",
      weights: [400, 500, 600],
      styles: ["normal"],
      fallbacks: ["system-ui", "sans-serif"],
    },
  ],
  image: {
    // Photos uploaded in Sanity are downloaded at build time and served, resized,
    // from this site.
    domains: ["cdn.sanity.io"],
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
