// Small helpers so every field has a friendly label, a hint and validation.
import { defineArrayMember, defineField } from "sanity";

/** A required single line of text. */
export const line = (name: string, title: string, description?: string) =>
  defineField({
    name,
    title,
    type: "string",
    ...(description && { description }),
    validation: (rule) => rule.required(),
  });

/** A required longer piece of text (a few sentences). */
export const paragraph = (name: string, title: string, description?: string) =>
  defineField({
    name,
    title,
    type: "text",
    rows: 3,
    ...(description && { description }),
    validation: (rule) => rule.required(),
  });

/**
 * Rich text limited to what the site's pages can show: paragraphs, headings,
 * bullet lists, bold, italic and links. Used by text pages and guides.
 */
export const richText = (name: string, title: string) =>
  defineField({
    name,
    title,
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
  });
