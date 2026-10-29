// Sends form submissions to MailerLite, which stores everyone as a subscriber.
//
// There are two MailerLite embedded forms (Forms → Embedded forms in MailerLite):
// - "Mailing list": double opt-in ON, adds people to the "Mailing list" group.
// - "Gatherings & hosting": double opt-in OFF, adds RSVPs, waitlist sign-ups and
//   hosting interest to the "Gatherings & hosting" group, told apart by the
//   `form_type` field.
//
// To connect a form: open it in MailerLite, go to Overview → "Embed form to your
// website" → HTML, and copy the address in the <form action="..."> attribute.
export const MAILERLITE_FORMS = {
  mailingList: "",
  gatherings: "",
};

export type MailerLiteForm = keyof typeof MAILERLITE_FORMS;

/** Subscriber fields, keyed by MailerLite field name (e.g. email, name, city). */
export type MailerLiteFields = Record<string, string>;

export async function submitToMailerLite(
  form: MailerLiteForm,
  fields: MailerLiteFields,
): Promise<void> {
  const url = MAILERLITE_FORMS[form];
  if (!url) throw new Error(`MailerLite form "${form}" isn't connected yet`);

  // Sent as a plain form post (like MailerLite's own embed code) so the browser
  // needs no extra cross-site permission check.
  const body = new URLSearchParams();
  for (const [name, value] of Object.entries(fields)) {
    if (value) body.set(`fields[${name}]`, value);
  }
  body.set("ml-submit", "1");
  body.set("anticsrf", "true");

  const res = await fetch(url, {
    method: "POST",
    headers: { Accept: "application/json" },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as { success?: unknown };
  if (!res.ok || data.success === false) {
    throw new Error(`MailerLite submission failed (status ${res.status})`);
  }
}
