// Browser behaviour for the homepage forms and the hosting side panel.
//
// Markup contract (see src/components/):
// - <form data-form="rsvp|host|signup"> inside a [data-form-wrap] element
// - [data-done] elements in the wrap are shown on success (the RSVP form has two:
//   data-done="seat" and data-done="waitlist")
// - a [data-error] element inside the form is shown if sending fails; its
//   a[data-fallback] mailto link is filled in with the visitor's details so they
//   can email them instead
import {
  submitToMailerLite,
  type MailerLiteFields,
  type MailerLiteForm,
} from "../lib/mailerlite";

type Kind = "rsvp" | "host" | "signup";

const field = (data: FormData, name: string) =>
  String(data.get(name) ?? "").trim();

type Options = { gathering?: string; source?: string };
export type Submission = { subject: string; fields: Record<string, string> };
type MailerLiteSubmission = { form: MailerLiteForm; fields: MailerLiteFields };

/**
 * What to send to MailerLite for a form. The first entry is the submission
 * itself; an RSVP with "keep me posted" ticked also joins the mailing list.
 * Free of DOM details so it can be tested.
 */
export function mailerLiteSubmissions(
  kind: Kind,
  data: FormData,
  options: Options = {},
): MailerLiteSubmission[] {
  if (kind === "signup") {
    return [
      {
        form: "mailingList",
        fields: {
          email: field(data, "email"),
          city: field(data, "city"),
          signup_source: options.source ?? "Website",
        },
      },
    ];
  }

  const person = {
    email: field(data, "email"),
    name: field(data, "name"),
    phone: field(data, "phone"),
  };

  if (kind === "host") {
    return [
      {
        form: "gatherings",
        fields: {
          ...person,
          form_type: "Hosting interest",
          role: field(data, "role"),
        },
      },
    ];
  }

  const rsvp: MailerLiteSubmission = {
    form: "gatherings",
    fields: {
      ...person,
      form_type: data.has("waitlist") ? "Waitlist" : "RSVP",
      gathering: options.gathering ?? "",
    },
  };
  if (!data.has("keepPosted")) return [rsvp];
  return [
    rsvp,
    {
      form: "mailingList",
      fields: {
        email: person.email,
        name: person.name,
        signup_source: "RSVP form",
      },
    },
  ];
}

/** The same submission written out for a person, used for the fallback email. */
export function buildSubmission(
  kind: Kind,
  data: FormData,
  options: Options = {},
): Submission {
  const [main] = mailerLiteSubmissions(kind, data, options);
  const f = main?.fields ?? {};
  if (kind === "signup") {
    return {
      subject: "Mailing list sign-up",
      fields: { Email: f["email"] ?? "", City: f["city"] ?? "" },
    };
  }
  const person = {
    Name: f["name"] ?? "",
    Email: f["email"] ?? "",
    ...(f["phone"] && { Phone: f["phone"] }),
  };
  if (kind === "host") {
    return {
      subject: "Hosting interest",
      fields: { ...person, Role: f["role"] ?? "" },
    };
  }
  return {
    subject: `${f["form_type"]}: ${f["gathering"]}`,
    fields: {
      ...person,
      Gathering: f["gathering"] ?? "",
      "Keep me posted about new rooms": data.has("keepPosted") ? "Yes" : "No",
    },
  };
}

/** Sends one form submission. Fails only if the main submission fails. */
export async function submitForm(
  kind: Kind,
  data: FormData,
  options: Options = {},
): Promise<void> {
  const [main, ...extra] = mailerLiteSubmissions(kind, data, options);
  if (!main) return;
  await submitToMailerLite(main.form, main.fields);
  for (const { form, fields } of extra) {
    // The RSVP is saved; a failed mailing list opt-in shouldn't undo that.
    await submitToMailerLite(form, fields).catch(console.error);
  }
}

/** A mailto: link that opens the visitor's email app with their details filled in. */
export function mailtoLink(to: string, { subject, fields }: Submission) {
  const body = Object.entries(fields)
    .map(([name, value]) => `${name}: ${value}`)
    .join("\n");
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function showDone(form: HTMLFormElement) {
  const wrap = form.closest("[data-form-wrap]");
  const variant =
    form.dataset["form"] === "rsvp"
      ? new FormData(form).has("waitlist")
        ? "waitlist"
        : "seat"
      : "";
  const done = wrap?.querySelector<HTMLElement>(
    variant ? `[data-done="${variant}"]` : "[data-done]",
  );
  form.hidden = true;
  if (done) done.hidden = false;
}

function initForm(form: HTMLFormElement) {
  const kind = form.dataset["form"] as Kind;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const error = form.querySelector<HTMLElement>("[data-error]");

  // RSVP: the button reads "Join the Waitlist" while the waitlist box is ticked.
  const waitlist = form.querySelector<HTMLInputElement>(
    'input[name="waitlist"]',
  );
  const setRsvpLabel = () => {
    if (!button || !waitlist) return;
    button.textContent = waitlist.checked
      ? (button.dataset["waitlistLabel"] ?? "")
      : (button.dataset["label"] ?? "");
  };
  waitlist?.addEventListener("change", setRsvpLabel);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    // Spam bots fill in the hidden "company" field; pretend it worked.
    if (field(data, "company")) return showDone(form);

    const label = button?.textContent ?? "";
    if (button) {
      button.disabled = true;
      button.textContent = form.dataset["sendingLabel"] ?? label;
    }
    if (error) error.hidden = true;

    const options: Options = {
      ...(form.dataset["gathering"] && {
        gathering: form.dataset["gathering"],
      }),
      ...(form.dataset["source"] && { source: form.dataset["source"] }),
    };
    try {
      await submitForm(kind, data, options);
      showDone(form);
    } catch (err) {
      console.error(err);
      const fallback =
        error?.querySelector<HTMLAnchorElement>("a[data-fallback]");
      if (fallback) {
        const to = fallback.dataset["fallback"] ?? "";
        fallback.href = mailtoLink(to, buildSubmission(kind, data, options));
      }
      if (error) error.hidden = false;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = label;
      }
    }
  });
}

function initHostPanel() {
  const panel = document.querySelector<HTMLDialogElement>("[data-host-panel]");
  if (!panel) return;
  for (const opener of document.querySelectorAll("[data-open-host]")) {
    opener.addEventListener("click", () => panel.showModal());
  }
  panel
    .querySelector("[data-close]")
    ?.addEventListener("click", () => panel.close());
  // A click on the dimmed backdrop lands on the <dialog> element itself.
  panel.addEventListener("click", (event) => {
    if (event.target === panel) panel.close();
  });
}

export function init() {
  document
    .querySelectorAll<HTMLFormElement>("form[data-form]")
    .forEach(initForm);
  initHostPanel();
}
