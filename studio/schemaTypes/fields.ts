// Small helpers so every field has a friendly label, a hint and validation.
import { defineField } from "sanity";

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
