import { defineField, defineType } from "sanity";
import { line, paragraph, richText } from "./fields";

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
    richText("body", "Text"),
  ],
  preview: { select: { title: "title", subtitle: "slug.current" } },
});
