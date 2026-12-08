import { defineField, defineType } from "sanity";
import { line, paragraph, richText } from "./fields";

// Guides for Pairs, shown in the Pair workspace (/circle): the night-of run
// sheet, the host checklist, how to walk with an apprentice, how to commission
// a new Pair. Each is shown to the people it's for.
export const guide = defineType({
  name: "guide",
  title: "Guide for Pairs",
  type: "document",
  fields: [
    line("title", "Title"),
    defineField({
      name: "slug",
      title: "Web address",
      type: "slug",
      description:
        "Its address in the Pair workspace. Changing it breaks old links.",
      options: { source: "title" },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "audience",
      title: "Who it's for",
      type: "array",
      of: [{ type: "string" }],
      options: {
        list: [
          { title: "Pairs running gatherings", value: "pair" },
          { title: "Apprentices", value: "apprentice" },
          { title: "Pairs commissioning a new Pair", value: "commissioning" },
        ],
        layout: "grid",
      },
      validation: (rule) => rule.required().min(1),
    }),
    defineField({
      name: "order",
      title: "Order",
      type: "number",
      description: "Lower numbers are listed first.",
      initialValue: 10,
    }),
    paragraph("summary", "Summary", "One or two sentences, shown in the list."),
    richText("body", "Text"),
  ],
  orderings: [
    {
      title: "Order",
      name: "order",
      by: [{ field: "order", direction: "asc" }],
    },
  ],
  preview: { select: { title: "title", subtitle: "summary" } },
});
