import { sendForm } from "./send-form";

export type Subscriber = { email: string; city: string; source: string };

// Until MailerLite is set up (docs/ROADMAP.md, chunk 1.1), sign-ups are emailed to
// the inbox like the other forms, so none are lost. Once it exists, replace the
// body of this function with a call to MailerLite; nothing else needs to change.
export async function subscribe({ email, city, source }: Subscriber) {
  await sendForm("Mailing list sign-up", {
    Email: email,
    City: city,
    "Signed up from": source,
  });
}
