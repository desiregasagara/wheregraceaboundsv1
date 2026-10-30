// Browser behaviour for the homepage forms and the hosting side panel.
//
// Markup contract (see src/components/):
// - <form data-form="signup|host"> inside a [data-form-wrap] element
// - a [data-done] element in the wrap is shown on success; a [data-name-template]
//   inside it gets the person's first name filled in
// - a [data-error] element inside the form is shown if sending fails; its
//   a[data-fallback] mailto link is filled in with the visitor's details so they
//   can email them instead
import { submitToKit, type KitFields, type KitForm } from "../lib/kit";
import { scrollToElement } from "./scroll";

type Kind = "signup" | "host";

const field = (data: FormData, name: string) =>
  String(data.get(name) ?? "").trim();

type Options = { source?: string };
export type Submission = { subject: string; fields: Record<string, string> };
type KitSubmission = { form: KitForm; fields: KitFields };

/** What to send to Kit for a form. Free of DOM details so it can be tested. */
export function kitSubmission(
  kind: Kind,
  data: FormData,
  options: Options = {},
): KitSubmission {
  return kitSubmissions(kind, data, options)[0]!;
}

/**
 * Everything to send to Kit for a form. The first entry is the submission
 * itself; a sign-up with "open to hosting" ticked is also sent to the hosting
 * form, so potential hosts are all in one place.
 */
export function kitSubmissions(
  kind: Kind,
  data: FormData,
  options: Options = {},
): KitSubmission[] {
  if (kind === "signup") {
    const person = {
      email: field(data, "email"),
      first_name: field(data, "first_name"),
      city: field(data, "city"),
    };
    const signup: KitSubmission = {
      form: "mailingList",
      fields: { ...person, signup_source: options.source ?? "Website" },
    };
    if (!data.has("openToHosting")) return [signup];
    return [
      signup,
      {
        form: "gatherings",
        fields: { ...person, form_type: "Open to hosting" },
      },
    ];
  }
  return [
    {
      form: "gatherings",
      fields: {
        email: field(data, "email"),
        first_name: field(data, "name"),
        phone: field(data, "phone"),
        form_type: "Hosting interest",
        role: field(data, "role"),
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
  const f: Record<string, string> = kitSubmission(kind, data, options).fields;
  if (kind === "signup") {
    return {
      subject: "Mailing list sign-up",
      fields: {
        Name: f["first_name"] ?? "",
        Email: f["email"] ?? "",
        City: f["city"] ?? "",
        ...(data.has("openToHosting") && { "Open to hosting": "Yes" }),
      },
    };
  }
  return {
    subject: "Hosting interest",
    fields: {
      Name: f["first_name"] ?? "",
      Email: f["email"] ?? "",
      ...(f["phone"] && { Phone: f["phone"] }),
      Role: f["role"] ?? "",
    },
  };
}

/** Sends one form submission. Fails only if the main submission fails. */
export async function submitForm(
  kind: Kind,
  data: FormData,
  options: Options = {},
): Promise<void> {
  const [main, ...extra] = kitSubmissions(kind, data, options);
  if (!main) return;
  await submitToKit(main.form, main.fields);
  for (const { form, fields } of extra) {
    // The sign-up is saved; a failed hosting note shouldn't undo that.
    await submitToKit(form, fields).catch(console.error);
  }
}

/** A mailto: link that opens the visitor's email app with their details filled in. */
export function mailtoLink(to: string, { subject, fields }: Submission) {
  const body = Object.entries(fields)
    .map(([name, value]) => `${name}: ${value}`)
    .join("\n");
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Fills "{name}" in a message. Without a name, "{name}" and the comma or space
 * before it are dropped: "Thank you, {name}." becomes "Thank you."
 */
export function withName(template: string, name: string) {
  return name
    ? template.replaceAll("{name}", name)
    : template.replace(/,?\s*\{name\}/g, "");
}

function showDone(form: HTMLFormElement) {
  const done = form
    .closest("[data-form-wrap]")
    ?.querySelector<HTMLElement>("[data-done]");
  const name = field(new FormData(form), "first_name");
  done?.querySelectorAll<HTMLElement>("[data-name-template]").forEach((el) => {
    el.textContent = withName(el.dataset["nameTemplate"] ?? "", name);
  });
  form.hidden = true;
  if (done) done.hidden = false;
}

function initForm(form: HTMLFormElement) {
  const kind = form.dataset["form"] as Kind;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const error = form.querySelector<HTMLElement>("[data-error]");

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

/** Links that point at the sign-up form also put the cursor in its first box. */
function initSignupLinks() {
  for (const link of document.querySelectorAll("[data-focus-signup]")) {
    link.addEventListener("click", (event) => {
      const join = document.getElementById("join");
      const input = join?.querySelector<HTMLInputElement>(
        'input[name="first_name"]',
      );
      if (!join || !input) return;
      // Scroll here rather than following the link, which would move the
      // cursor back to the link itself. The cursor goes in once the scroll
      // ends, so a phone's keyboard doesn't pop up halfway.
      event.preventDefault();
      scrollToElement(join, () => input.focus({ preventScroll: true }));
      history.replaceState(null, "", "#join");
    });
  }
}

export function init() {
  document
    .querySelectorAll<HTMLFormElement>("form[data-form]")
    .forEach(initForm);
  initHostPanel();
  initSignupLinks();
}
