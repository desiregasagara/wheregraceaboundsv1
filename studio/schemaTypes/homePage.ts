import { defineArrayMember, defineField, defineType } from "sanity";
import { line, paragraph } from "./fields";

// One tab per section of the homepage, in the order they appear on the page.
const groups = [
  { name: "gathering", title: "Next gathering", default: true },
  { name: "hero", title: "Top of page" },
  { name: "pillars", title: "Three columns" },
  { name: "evening", title: "The evening" },
  { name: "rsvp", title: "RSVP" },
  { name: "host", title: "Hosting" },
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
    section(
      "nextGathering",
      "Next gathering",
      "gathering",
      [
        line("date", "Date", "e.g. Friday, October 9"),
        line("time", "Time", "e.g. 7:30 PM"),
        defineField({
          name: "seatsLeft",
          title: "Seats left",
          type: "number",
          description: "Lower this as RSVPs come in.",
          validation: (rule) => rule.required().integer().min(0),
        }),
        defineField({
          name: "seatsTotal",
          title: "Total seats",
          type: "number",
          validation: (rule) => rule.required().integer().min(1),
        }),
      ],
      "Update before each gathering.",
    ),

    section("hero", "Top of page", "hero", [
      defineField({
        name: "image",
        title: "Photo",
        type: "image",
        description:
          "Ideally at least 1600 pixels wide. Smaller copies for phones are made automatically.",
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
      paragraph("intro", "Introduction"),
      line("signupHeading", "Sign-up heading"),
      paragraph("signupText", "Sign-up text"),
      line("signupButton", "Sign-up button"),
      paragraph("signupSmallPrint", "Small print under the sign-up form"),
      line("rsvpLink", "Link to the RSVP section"),
      line("eveningLink", "Link to “The evening” section"),
    ]),

    list(
      "pillars",
      "Three columns",
      "pillar",
      [line("title", "Title"), paragraph("text", "Text")],
      "The columns under the top section. Drag to reorder.",
    ),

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

    section("rsvp", "RSVP", "rsvp", [
      line("eyebrow", "Small heading"),
      line("location", "Location line"),
      line(
        "seatsLabel",
        "Seats label",
        "{left} and {total} are filled in from the next gathering's seats.",
      ),
      line("namePlaceholder", "Name box hint"),
      line("emailPlaceholder", "Email box hint"),
      line("phonePlaceholder", "Phone box hint"),
      line(
        "waitlistLabelEmphasis",
        "Waitlist tick box (italic start)",
        "e.g. “Room full?”",
      ),
      line("waitlistLabel", "Waitlist tick box"),
      line("keepPostedLabel", "Mailing list tick box"),
      line(
        "button",
        "Button",
        "{date} is filled in from the next gathering's date.",
      ),
      line("waitlistButton", "Button when joining the waitlist"),
      line("doneHeading", "Thank-you heading"),
      line("doneText", "Thank-you text"),
      line("waitlistDoneHeading", "Waitlist thank-you heading"),
      line("waitlistDoneText", "Waitlist thank-you text"),
    ]),

    section("host", "Hosting section", "host", [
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
      "The side panel that opens from “Express Interest in Hosting”.",
    ),

    section(
      "forms",
      "Form messages",
      "forms",
      [
        line("emailPlaceholder", "Mailing list: email box hint"),
        line("cityPlaceholder", "Mailing list: city box hint"),
        line("sending", "Button text while sending"),
        line("signupDoneHeading", "Mailing list thank-you heading"),
        paragraph("signupDone", "Mailing list thank-you text"),
        defineField({
          name: "signupConfirm",
          title: "Mailing list “confirm your email” line",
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
        line("privacyNote", "Note under every form"),
        line("privacyLink", "Privacy policy link text"),
      ],
      "Messages shared by every form on the page.",
    ),

    section("header", "Menu", "header", [
      line("eveningLink", "Link to “The evening”"),
      line("hostLink", "Link to hosting"),
      line("button", "Button"),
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
