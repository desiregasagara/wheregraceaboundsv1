import { defineArrayMember, defineField, defineType } from "sanity";
import { line, paragraph } from "./fields";

// Simple text pages such as the privacy policy. The rich text is limited to
// what the site's page layout can show: paragraphs, headings, bullet lists,
// bold, italic and links.
export const page = defineType({
  name: "page",
  title: "Text page",
  type: "document",
  fields: [
    line("title", "Title"),
    defineField({
      name: "slug",
      title: "Web address",
      type: "slug",
      description:
        "The page is published at wheregraceabounds.com/<this>. Changing it breaks old links.",
      options: { source: "title" },
      validation: (rule) => rule.required(),
    }),
    paragraph("description", "Search result description"),
    defineField({
      name: "updated",
      title: "Last updated",
      type: "date",
      description: "Shown under the title. Update it when you change the page.",
      options: { dateFormat: "D MMMM YYYY" },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "body",
      title: "Text",
      type: "array",
      of: [
        defineArrayMember({
          type: "block",
          styles: [
            { title: "Normal", value: "normal" },
            { title: "Heading", value: "h2" },
          ],
          lists: [{ title: "Bullet list", value: "bullet" }],
          marks: {
            decorators: [
              { title: "Bold", value: "strong" },
              { title: "Italic", value: "em" },
            ],
            annotations: [
              defineArrayMember({
                name: "link",
                type: "object",
                title: "Link",
                fields: [
                  defineField({
                    name: "href",
                    title: "Link",
                    type: "url",
                    validation: (rule) =>
                      rule
                        .required()
                        .uri({ scheme: ["http", "https", "mailto"] }),
                  }),
                ],
              }),
            ],
          },
        }),
      ],
      validation: (rule) => rule.required(),
    }),
  ],
  preview: { select: { title: "title", subtitle: "slug.current" } },
});
