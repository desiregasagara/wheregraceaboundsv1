import { defineArrayMember, defineField, defineType } from "sanity";
import { line, paragraph } from "./fields";

export const siteSettings = defineType({
  name: "siteSettings",
  title: "Site settings",
  type: "document",
  fields: [
    line("name", "Site name"),
    paragraph(
      "description",
      "Site description",
      "Shown in search results and link previews, unless a page sets its own.",
    ),
    defineField({
      name: "contactEmail",
      title: "Contact email",
      type: "string",
      description:
        "Shown in the footer and the privacy policy, and offered to visitors if a form fails to send.",
      validation: (rule) => rule.required().email(),
    }),
    line(
      "city",
      "City",
      "Where gatherings happen, e.g. Cambridge. Tells search engines where to show the site; homes' addresses are never published.",
    ),
    defineField({
      name: "country",
      title: "Country code",
      description: "Two letters, e.g. GB for the United Kingdom.",
      type: "string",
      validation: (rule) => rule.required().length(2).uppercase(),
    }),
    defineField({
      name: "socials",
      title: "Social links",
      description:
        "The buttons in the footer, next to Email (added automatically). Drag to reorder.",
      type: "array",
      of: [
        defineArrayMember({
          type: "object",
          name: "social",
          fields: [
            line("label", "Label", "e.g. Instagram"),
            defineField({
              name: "url",
              title: "Link",
              description:
                "For WhatsApp, use your invite link or https://wa.me/ followed by the number.",
              type: "url",
              validation: (rule) => rule.required(),
            }),
            defineField({
              name: "icon",
              title: "Icon",
              type: "string",
              options: {
                list: [
                  "instagram",
                  "whatsapp",
                  "youtube",
                  "facebook",
                  "eventbrite",
                ],
                layout: "radio",
              },
              validation: (rule) => rule.required(),
            }),
          ],
          preview: { select: { title: "label", subtitle: "url" } },
        }),
      ],
    }),
    defineField({
      name: "footer",
      title: "Footer",
      type: "object",
      fields: [
        paragraph("tagline", "Tagline", "The italic line under the logo."),
      ],
    }),
  ],
  preview: { prepare: () => ({ title: "Site settings" }) },
});
