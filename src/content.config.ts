// The site's content, loaded from Sanity (see studio/ for the editor) when the
// site is built. Every field is checked here too: if something is missing or the
// wrong kind of value, `astro build` stops with an error naming the field, and
// the live site keeps its previous version.
import { defineCollection } from "astro:content";
import type { Loader } from "astro/loaders";
import { z } from "astro/zod";
import { RSVP_WORDING } from "./lib/rsvp-wording";
import { EMAIL_WORDING } from "./lib/email-wording";
import { MONTHS, WEEKDAYS, WEEKS } from "./lib/schedule";
import { sanityQuery } from "./lib/sanity";

const text = z.string().trim().min(1);

/** Loads one Sanity document (by id) as the collection's single entry, "main". */
const sanityDocument = (id: string, projection = "..."): Loader => ({
  name: `sanity-${id}`,
  load: async ({ store, parseData }) => {
    const doc = await sanityQuery<Record<string, unknown> | null>(
      `*[_id == "${id}"][0]{${projection}}`,
    );
    if (!doc) {
      throw new Error(
        `Sanity has no published "${id}" document. Open the Studio and publish it.`,
      );
    }
    store.clear();
    store.set({ id: "main", data: await parseData({ id: "main", data: doc }) });
  },
});

/**
 * Like sanityDocument, for a document that may not have been published yet:
 * the entry is then empty, and the site uses its standard wording.
 */
const optionalSanityDocument = (id: string): Loader => ({
  name: `sanity-${id}`,
  load: async ({ store, parseData }) => {
    const doc = await sanityQuery<Record<string, unknown> | null>(
      `*[_id == "${id}"][0]`,
    );
    store.clear();
    store.set({
      id: "main",
      data: await parseData({ id: "main", data: doc ?? {} }),
    });
  },
});

/** Loads every published Sanity text page, keyed by its web address. */
const sanityPages: Loader = {
  name: "sanity-pages",
  load: async ({ store, parseData }) => {
    const pages = await sanityQuery<
      Array<Record<string, unknown> & { slug: string }>
    >(
      `*[_type == "page" && defined(slug.current)]{title, "slug": slug.current, description, updated, body}`,
    );
    store.clear();
    for (const page of pages) {
      store.set({
        id: page.slug,
        data: await parseData({ id: page.slug, data: page }),
      });
    }
  },
};

// Photos come back as their CDN address plus size. Astro downloads them at
// build time and serves resized copies from this site.
const photoProjection = (
  field: string,
) => `"${field}": ${field}{alt, ...asset->{
  url, "width": metadata.dimensions.width, "height": metadata.dimensions.height
}}`;
const homeProjection = `...,
  hero{..., "imageAlt": image.alt, "image": image.asset->{
    url, "width": metadata.dimensions.width, "height": metadata.dimensions.height
  }},
  ${photoProjection("pillarsPhoto")},
  closing{..., ${photoProjection("photo")}}`;

const photo = z.object({
  url: z.url(),
  width: z.number(),
  height: z.number(),
  alt: text,
});
export type Photo = z.infer<typeof photo>;

const site = defineCollection({
  loader: sanityDocument("siteSettings"),
  schema: z.object({
    name: text,
    description: text,
    contactEmail: z.email(),
    // Where gatherings happen, for search engines (e.g. "Cambridge").
    city: text,
    country: z.string().length(2),
    socials: z.array(
      z.object({
        label: text,
        url: z.url(),
        icon: z.enum([
          "instagram",
          "whatsapp",
          "youtube",
          "facebook",
          "eventbrite",
        ]),
      }),
    ),
    footer: z.object({ tagline: text }),
  }),
});

const home = defineCollection({
  loader: sanityDocument("homePage", homeProjection),
  schema: z.object({
    seo: z.object({
      title: text,
      description: text,
      shareTitle: text,
      shareDescription: text,
    }),
    // The repeating pattern; src/lib/schedule.ts works out the next date.
    schedule: z.object({
      week: z.enum(WEEKS),
      weekday: z.enum(WEEKDAYS),
      time: text,
      pausedMonths: z.array(z.enum(MONTHS)).nullish(),
      cancelledDates: z.array(z.iso.date()).nullish(),
    }),
    header: z.object({ button: text }),
    hero: z.object({
      image: z.object({
        url: z.url(),
        width: z.number(),
        height: z.number(),
      }),
      imageAlt: text,
      heading: text,
      headingEmphasis: text,
      intro: text,
      nextGatheringLabel: text,
      signupButton: text,
    }),
    pillars: z.array(z.object({ title: text, text })).min(1),
    pillarsPhoto: photo,
    evening: z.object({
      eyebrow: text,
      heading: text,
      steps: z.array(z.object({ title: text, duration: text, text })).min(1),
    }),
    closing: z.object({ photo, heading: text, text, button: text }),
    forms: z.object({
      firstNamePlaceholder: text,
      emailPlaceholder: text,
      cityPlaceholder: text,
      sending: text,
      signupDoneHeading: text,
      signupDone: text,
      signupConfirm: z.string().trim().nullish(),
      error: text,
      errorFallback: text,
    }),
  }),
});

const welcome = defineCollection({
  loader: sanityDocument("welcomePage"),
  schema: z.object({
    heading: text,
    headingEmphasis: text,
    text,
    followLink: text,
  }),
});

const pages = defineCollection({
  loader: sanityPages,
  schema: z.object({
    title: text,
    slug: text,
    description: text,
    updated: z.string(),
    body: z.array(z.looseObject({ _type: z.string() })),
  }),
});

/** Guides for Pairs (Studio → Guides for Pairs), shown in the workspace. */
const sanityGuides: Loader = {
  name: "sanity-guides",
  load: async ({ store, parseData }) => {
    const guides = await sanityQuery<
      Array<Record<string, unknown> & { slug: string }>
    >(
      `*[_type == "guide" && defined(slug.current)] | order(order asc, title asc){title, "slug": slug.current, audience, order, summary, body}`,
    );
    store.clear();
    for (const guide of guides) {
      store.set({
        id: guide.slug,
        data: await parseData({ id: guide.slug, data: guide }),
      });
    }
  },
};

const guides = defineCollection({
  loader: sanityGuides,
  schema: z.object({
    title: text,
    slug: text,
    audience: z.array(z.enum(["pair", "apprentice", "commissioning"])).min(1),
    order: z.number().nullish(),
    summary: z.string().nullish(),
    body: z.array(z.looseObject({ _type: z.string() })).nullish(),
  }),
});

// RSVP wording (Studio → RSVP wording). Every field may be empty: the site then
// uses the standard wording in src/lib/rsvp-wording.ts.
const rsvp = defineCollection({
  loader: optionalSanityDocument("rsvpWording"),
  schema: z.object(
    Object.fromEntries(
      Object.keys(RSVP_WORDING).map((key) => [key, z.string().nullish()]),
    ),
  ),
});

// HQ's wording for guest emails (Studio → Email wording). Every field is
// optional; an empty one uses the standard wording in src/lib/email-wording.ts.
const email = defineCollection({
  loader: optionalSanityDocument("emailWording"),
  schema: z.object(
    Object.fromEntries(
      Object.keys(EMAIL_WORDING).map((key) => [key, z.string().nullish()]),
    ),
  ),
});

export const collections = { site, home, welcome, pages, rsvp, guides, email };
