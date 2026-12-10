import { defineField, defineType } from "sanity";
import {
  EDITABLE_EMAILS,
  EMAIL_WORDING,
  PART_TITLES,
  partsOf,
  type EmailWordingKey,
} from "../../src/lib/email-wording";

// The words of the emails the site sends: to guests, hosts, and Pairs and
// their teams. Every field is optional: an empty one uses the standard
// wording shown as its hint (from src/lib/email-wording.ts). The address,
// links, buttons, safety contacts and the sign-off are added by the site, so
// an email can't lose them. Previews: /admin/emails/wording on the site.
const PLACEHOLDERS =
  "Filled in where they fit: {name} (first name), {date} (e.g. Friday 11 December), {when} (with the time), {weekday} (e.g. Friday), {circle}, {pairNames}, {city}, {was} (a moved date's old time); for hosts, {chairs} and {guests}; for Pairs and their teams, {mentor} (their Mentor Pair), {mentorEmails}, {role}, {why} (why a Circle was released), {ending} (when walking with it ends), {months} and {invited} (the address an invitation went to); in the thank-you, {evening} (“last night”, or “on Friday” if sent later). In a message, a blank line starts a new paragraph.";

const field = (name: EmailWordingKey, title: string, group: string) => {
  const long = !/(Subject|Heading|signature)$/.test(name);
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
    ...EDITABLE_EMAILS.flatMap(([name]) =>
      partsOf(name).map((part) =>
        field(
          `${name}${part}` as EmailWordingKey,
          PART_TITLES[part] ?? part,
          name,
        ),
      ),
    ),
    field("signature", "Signed by (under “With love,”)", "signOff"),
  ],
  preview: { prepare: () => ({ title: "Email wording" }) },
});
