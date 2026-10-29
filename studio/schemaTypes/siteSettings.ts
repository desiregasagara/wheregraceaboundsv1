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
    defineField({
      name: "socials",
      title: "Social links",
      description: "The buttons in the footer. Drag to reorder.",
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
              type: "url",
              validation: (rule) => rule.required(),
            }),
            defineField({
              name: "icon",
              title: "Icon",
              type: "string",
              options: {
                list: ["instagram", "youtube", "facebook", "email"],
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
        line(
          "signupHeading",
          "Sign-up heading",
          "Small heading above the footer sign-up form.",
        ),
        line("signupButton", "Sign-up button"),
        line("playbookLink", "Playbook link text"),
      ],
    }),
  ],
  preview: { prepare: () => ({ title: "Site settings" }) },
});
