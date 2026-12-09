import { defineField, defineType } from "sanity";
import {
  EDITABLE_EMAILS,
  EMAIL_WORDING,
  type EmailWordingKey,
} from "../../src/lib/email-wording";

// The words of the emails guests get. Every field is optional: an empty one
// uses the standard wording shown as its hint (from src/lib/email-wording.ts).
// The address itself, links, buttons and the sign-off are added by the site,
// so an email can't lose them. Previews: /admin/emails/wording on the site.
const PLACEHOLDERS =
  "Filled in where they fit: {name} (first name), {date} (e.g. Friday 11 December), {when} (with the time), {weekday} (e.g. Friday), {circle}, {pairNames}, {city}, and {was} (a moved date's old time). In a message, a blank line starts a new paragraph.";

const field = (name: EmailWordingKey, title: string, group: string) => {
  const long = name.endsWith("Message");
  return defineField({
    name,
    title,
    group,
    type: long ? "text" : "string",
    ...(long && { rows: 5 }),
    placeholder: EMAIL_WORDING[name],
    description: `Leave empty for: “${EMAIL_WORDING[name]}”`,
  });
};

export const emailWording = defineType({
  name: "emailWording",
  title: "Email wording",
  type: "document",
  description: PLACEHOLDERS,
  groups: [
    ...EDITABLE_EMAILS.map(([name, title], i) => ({
      name,
      title,
      ...(i === 0 && { default: true }),
    })),
    { name: "signOff", title: "Sign-off" },
  ],
  fields: [
    ...EDITABLE_EMAILS.flatMap(([name]) => [
      field(`${name}Subject` as EmailWordingKey, "Subject", name),
      field(`${name}Heading` as EmailWordingKey, "Heading", name),
      field(`${name}Message` as EmailWordingKey, "Message", name),
    ]),
    field("signature", "Signed by (under “With love,”)", "signOff"),
  ],
  preview: { prepare: () => ({ title: "Email wording" }) },
});
