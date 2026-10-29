import { defineConfig, fontProviders } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Static site: `astro build` writes plain HTML/CSS/JS to dist/, which
  // Cloudflare serves as-is (see wrangler.jsonc).
  output: "static",
  // The live address, used for absolute links such as the share-preview image.
  site: "https://www.wheregraceabounds.com",
  server: { host: true, port: 8080 },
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
    // from this site. SANITY_API_URL is only set by tests (see src/lib/sanity.ts).
    domains: [
      "cdn.sanity.io",
      ...(process.env.SANITY_API_URL
        ? [new URL(process.env.SANITY_API_URL).hostname]
        : []),
    ],
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
