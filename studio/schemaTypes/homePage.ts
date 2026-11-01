import { defineArrayMember, defineField, defineType } from "sanity";
import { MONTHS, WEEKDAYS, WEEKS } from "../../src/lib/schedule";
import { line, paragraph } from "./fields";

// One tab per section of the homepage, in the order they appear on the page.
const groups = [
  { name: "hero", title: "Top of page", default: true },
  { name: "gathering", title: "Gathering dates" },
  { name: "pillars", title: "Three columns" },
  { name: "evening", title: "The evening" },
  { name: "host", title: "Hosting" },
  { name: "closing", title: "Closing invitation" },
  { name: "forms", title: "Form messages" },
  { name: "header", title: "Menu" },
  { name: "seo", title: "Search & sharing" },
];

const section = (
  name: string,
  title: string,
  group: string,
  fields: ReturnType<typeof defineField>[],
  description?: string,
) =>
  defineField({
    name,
    title,
    type: "object",
    group,
    ...(description && { description }),
    options: { collapsible: false },
    fields,
    validation: (rule) => rule.required(),
  });

/** A photo with a description for screen readers. */
const photo = (name: string, title: string, description: string) =>
  defineField({
    name,
    title,
    type: "image",
    description: `${description} Ideally at least 1600 pixels wide.`,
    fields: [
      defineField({
        name: "alt",
        title: "Photo description",
        type: "string",
        description:
          "Describe the photo in a sentence, for people using screen readers.",
        validation: (rule) => rule.required(),
      }),
    ],
    validation: (rule) => rule.required(),
  });

const list = (
  name: string,
  title: string,
  itemTitle: string,
  fields: ReturnType<typeof defineField>[],
  description?: string,
) =>
  defineField({
    name,
    title,
    type: "array",
    ...(description && { description }),
    of: [
      defineArrayMember({
        type: "object",
        name: itemTitle,
        fields,
        preview: { select: { title: "title", subtitle: "text" } },
      }),
    ],
    validation: (rule) => rule.required().min(1),
  });

export const homePage = defineType({
  name: "homePage",
  title: "Homepage",
  type: "document",
  groups,
  fields: [
    section("hero", "Top of page", "hero", [
      defineField({
        name: "image",
        title: "Photo",
        type: "image",
        description:
          "Not shown on the page: used as the picture when the site is shared, e.g. on WhatsApp. Ideally at least 1600 pixels wide.",
        options: { hotspot: true },
        fields: [
          defineField({
            name: "alt",
            title: "Photo description",
            type: "string",
            description:
              "Describe the photo in a sentence, for people using screen readers.",
            validation: (rule) => rule.required(),
          }),
        ],
        validation: (rule) => rule.required(),
      }),
      line(
        "heading",
        "Heading",
        "The first, plain part of the big heading, e.g. “Come as”.",
      ),
      line("headingEmphasis", "Heading (green italic part)", "e.g. “you are.”"),
      paragraph(
        "intro",
        "Introduction",
        "One or two sentences. {week} and {weekday} are filled in from the gathering dates, e.g. “second” and “Friday”.",
      ),
      line(
        "nextGatheringLabel",
        "Next gathering line",
        "{date} and {time} are filled in automatically, e.g. “Next gathering: {date}, {time}”.",
      ),
      line("signupButton", "Sign-up button"),
      line(
        "signupNote",
        "Line under the sign-up form",
        "Tells people what happens next.",
      ),
    ]),

    defineField({
      name: "schedule",
      title: "Gathering dates",
      type: "object",
      group: "gathering",
      description:
        "The website works out the next date by itself from this pattern, and moves on to the following one the day after each gathering.",
      options: { collapsible: false },
      fields: [
        defineField({
          name: "week",
          title: "Which week of the month",
          type: "string",
          options: {
            list: [...WEEKS],
            layout: "radio",
            direction: "horizontal",
          },
          initialValue: "second",
          validation: (rule) => rule.required(),
        }),
        defineField({
          name: "weekday",
          title: "Day",
          type: "string",
          options: { list: [...WEEKDAYS] },
          initialValue: "Friday",
          validation: (rule) => rule.required(),
        }),
        line("time", "Time", "e.g. 7:30 PM"),
        defineField({
          name: "pausedMonths",
          title: "Months with no gathering",
          type: "array",
          of: [{ type: "string" }],
          options: { list: [...MONTHS], layout: "grid" },
        }),
        defineField({
          name: "cancelledDates",
          title: "Cancelled dates",
          description:
            "Add a date to skip it. The website then shows the next one instead.",
          type: "array",
          of: [
            defineArrayMember({
              type: "date",
              options: { dateFormat: "dddd D MMMM YYYY" },
            }),
          ],
        }),
      ],
      validation: (rule) => rule.required(),
    }),

    list(
      "pillars",
      "Three columns",
      "pillar",
      [line("title", "Title"), paragraph("text", "Text")],
      "The columns under the top section. Drag to reorder.",
    ),
    {
      ...photo("pillarsPhoto", "Photo", "Shown above the three columns."),
      group: "pillars",
    },

    section("evening", "The evening", "evening", [
      line("eyebrow", "Small heading"),
      line("heading", "Heading"),
      list(
        "steps",
        "Steps",
        "step",
        [
          line("title", "Title"),
          line("duration", "How long", "e.g. 20–30 mins"),
          paragraph("text", "Text"),
        ],
        "Numbered automatically. Drag to reorder.",
      ),
    ]),

    section("host", "Hosting section", "host", [
      photo("photo", "Photo", "Shown beside the introduction."),
      line("eyebrow", "Small heading"),
      line("heading", "Heading"),
      line("headingEmphasis", "Heading (green italic part)"),
      paragraph("intro", "Introduction"),
      list("roles", "Roles", "role", [
        line("title", "Title", "e.g. The Host"),
        line(
          "shortName",
          "Short name",
          "Used on the role buttons in the sign-up panel, e.g. Host.",
        ),
        paragraph("text", "Text"),
      ]),
      line("button", "Button"),
    ]),

    section(
      "hostPanel",
      "Hosting sign-up panel",
      "host",
      [
        line("eyebrow", "Small heading"),
        line("heading", "Heading"),
        line("namePlaceholder", "Name box hint"),
        line("emailPlaceholder", "Email box hint"),
        line("phonePlaceholder", "Phone box hint"),
        line("roleQuestion", "Role question"),
        line("button", "Button"),
        line("doneHeading", "Thank-you heading"),
        paragraph("doneText", "Thank-you text"),
      ],
      "The side panel that opens from the hosting button.",
    ),

    section(
      "closing",
      "Closing invitation",
      "closing",
      [
        photo("photo", "Photo", "Shown above the heading."),
        line("heading", "Heading"),
        paragraph("text", "Text"),
        line("button", "Button", "Takes people back up to the sign-up form."),
      ],
      "The band at the bottom of the page, just above the footer.",
    ),

    section(
      "forms",
      "Form messages",
      "forms",
      [
        line("firstNamePlaceholder", "Sign-up: first name box hint"),
        line("emailPlaceholder", "Sign-up: email box hint"),
        line("cityPlaceholder", "Sign-up: city box hint"),
        line(
          "openToHostingLabel",
          "Sign-up: “open to hosting” tick box",
          "If ticked, the person is also added to the Gatherings & hosting form in Kit as “Open to hosting”.",
        ),
        line("sending", "Button text while sending"),
        line(
          "signupDoneHeading",
          "Sign-up thank-you heading",
          "{name} is filled in with the person's first name.",
        ),
        paragraph("signupDone", "Sign-up thank-you text"),
        defineField({
          name: "signupConfirm",
          title: "Sign-up “confirm your email” line",
          type: "string",
          description:
            "Leave empty if the Kit form's confirmation email is ever turned off.",
        }),
        line(
          "error",
          "Error message",
          "Shown if a form fails to send. It continues with the link below.",
        ),
        line(
          "errorFallback",
          "Error message link",
          "Opens the visitor's email app with their details filled in.",
        ),
        line("privacyNote", "Note under the hosting form"),
        line("privacyLink", "Privacy policy link text"),
      ],
      "Messages shared by the forms on the page.",
    ),

    section("header", "Menu", "header", [
      line("hostLink", "Link to hosting"),
      line("button", "Button", "Takes people to the sign-up form."),
    ]),

    section("seo", "Search & sharing", "seo", [
      line("title", "Browser tab title"),
      paragraph("description", "Search result description"),
      line("shareTitle", "Title when shared on social media"),
      paragraph("shareDescription", "Description when shared on social media"),
    ]),
  ],
  preview: { prepare: () => ({ title: "Homepage" }) },
});
