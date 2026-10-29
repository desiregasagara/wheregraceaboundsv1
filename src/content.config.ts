// Shapes of the editable content in src/content/. If a content file is missing a
// field or has the wrong kind of value, `astro build` stops with an error naming
// the field, so a typo can't reach the live site.
import { defineCollection } from "astro:content";
import { file } from "astro/loaders";
import { z } from "astro/zod";
import { parse } from "yaml";

const text = z.string().trim().min(1);

// Each content file holds a single entry, loaded under the id "main".
const single = (path: string) =>
  file(path, { parser: (raw) => ({ main: parse(raw) }) });

const site = defineCollection({
  loader: single("src/content/site.yaml"),
  schema: z.object({
    name: text,
    description: text,
    contactEmail: z.email(),
    socials: z.array(
      z.object({
        label: text,
        url: z.url(),
        icon: z.enum(["instagram", "youtube", "facebook", "email"]),
      }),
    ),
    footer: z.object({
      tagline: text,
      signupHeading: text,
      signupButton: text,
      playbookLink: text,
    }),
  }),
});

const home = defineCollection({
  loader: single("src/content/home.yaml"),
  schema: ({ image }) =>
    z.object({
      seo: z.object({
        title: text,
        description: text,
        shareTitle: text,
        shareDescription: text,
      }),
      nextGathering: z.object({
        date: text,
        time: text,
        seatsLeft: z.number().int().min(0),
        seatsTotal: z.number().int().min(1),
      }),
      header: z.object({ eveningLink: text, hostLink: text, button: text }),
      hero: z.object({
        image: image(),
        imageAlt: text,
        heading: text,
        headingEmphasis: text,
        intro: text,
        signupHeading: text,
        signupText: text,
        signupButton: text,
        signupSmallPrint: text,
        rsvpLink: text,
        eveningLink: text,
      }),
      pillars: z.array(z.object({ title: text, text })).min(1),
      evening: z.object({
        eyebrow: text,
        heading: text,
        steps: z.array(z.object({ title: text, duration: text, text })).min(1),
      }),
      rsvp: z.object({
        eyebrow: text,
        location: text,
        seatsLabel: text,
        namePlaceholder: text,
        emailPlaceholder: text,
        phonePlaceholder: text,
        waitlistLabel: text,
        waitlistLabelEmphasis: text,
        keepPostedLabel: text,
        button: text,
        waitlistButton: text,
        doneHeading: text,
        doneText: text,
        waitlistDoneHeading: text,
        waitlistDoneText: text,
      }),
      host: z.object({
        eyebrow: text,
        heading: text,
        headingEmphasis: text,
        intro: text,
        roles: z.array(z.object({ title: text, shortName: text, text })).min(1),
        button: text,
      }),
      hostPanel: z.object({
        eyebrow: text,
        heading: text,
        namePlaceholder: text,
        emailPlaceholder: text,
        phonePlaceholder: text,
        roleQuestion: text,
        button: text,
        doneHeading: text,
        doneText: text,
      }),
      forms: z.object({
        emailPlaceholder: text,
        cityPlaceholder: text,
        sending: text,
        signupDoneHeading: text,
        signupDone: text,
        signupConfirm: z.string().trim().optional(),
        error: text,
        errorFallback: text,
        privacyNote: text,
        privacyLink: text,
      }),
    }),
});

export const collections = { site, home };
