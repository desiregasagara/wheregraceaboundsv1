// Sends email through Resend (resend.com). Used for sign-in links now, and for
// guest emails (confirmation, the 48-hour address) in the next phases.
//
// Needs the RESEND_API_KEY secret and the EMAIL_FROM setting (wrangler.jsonc).
// Without a key, local development prints the email to the terminal instead;
// a deployed site logs an error (never the email, which may hold a sign-in link).

export type Email = {
  to: string;
  subject: string;
  text: string;
  /** The branded version (email-layout.ts); text is always sent too. */
  html?: string;
  /** Where replies go, e.g. the Pair's email. */
  replyTo?: string;
};

export type EmailSettings = {
  apiKey?: string | undefined;
  from: string;
  dev: boolean;
};

/**
 * Sends one email; returns Resend's id for it. Throws if sending fails. With an
 * idempotency key, Resend ignores a repeat of the same email for 24 hours.
 */
export async function sendEmail(
  email: Email,
  { apiKey, from, dev }: EmailSettings,
  idempotencyKey?: string,
): Promise<string | null> {
  if (!apiKey) {
    if (dev) {
      console.log(
        `\n--- Email (not sent: no RESEND_API_KEY) ---\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n---\n`,
      );
      return null;
    }
    throw new Error("Email not sent: the RESEND_API_KEY secret isn't set.");
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
    },
    body: JSON.stringify({
      from,
      to: [email.to],
      subject: email.subject,
      text: email.text,
      ...(email.html && { html: email.html }),
      ...(email.replyTo && { reply_to: email.replyTo }),
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend refused the email (status ${res.status})`);
  }
  const { id } = (await res.json()) as { id?: string };
  return id ?? null;
}
