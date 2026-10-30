// Sends form submissions to Kit (kit.com), which stores everyone as a subscriber.
//
// There are two Kit forms (Grow → Landing Pages & Forms in Kit):
// - "Mailing list": confirmation email ON (double opt-in).
// - "Gatherings & hosting": confirmation email OFF ("Auto-confirm new
//   subscribers"). Holds hosting interest, from the hosting panel and from
//   sign-ups that tick "open to hosting", told apart by the `form_type` field.
//
// To connect a form: open it in Kit, click Embed → HTML, and copy the address in
// the <form action="..."> attribute (https://app.kit.com/forms/<id>/subscriptions).
export const KIT_FORMS = {
  mailingList: "https://app.kit.com/forms/10115999/subscriptions",
  gatherings: "https://app.kit.com/forms/10116218/subscriptions",
};

export type KitForm = keyof typeof KIT_FORMS;

/** Subscriber details: `email` plus Kit field keys (first_name, city, ...). */
export type KitFields = { email: string } & Record<string, string>;

export async function submitToKit(form: KitForm, fields: KitFields) {
  const url = KIT_FORMS[form];
  if (!url) throw new Error(`Kit form "${form}" isn't connected yet`);

  // Sent as a plain form post, like Kit's own HTML embed, so the browser needs
  // no extra cross-site permission check.
  const { email, ...rest } = fields;
  const body = new URLSearchParams({ email_address: email });
  for (const [key, value] of Object.entries(rest)) {
    if (value) body.set(`fields[${key}]`, value);
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { Accept: "application/json" },
    body,
  });
  // Kit answers 200 with {"status":"failed","errors":{...}} when it rejects one.
  const data = (await res.json().catch(() => ({}))) as { status?: unknown };
  if (!res.ok || data.status === "failed") {
    throw new Error(`Kit submission failed (status ${res.status})`);
  }
}
