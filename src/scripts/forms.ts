// Browser behaviour for the homepage forms and the hosting side panel.
//
// - The sign-up form ("Pull up a chair") asks the site for a place at a
//   gathering in the person's city (/api/rsvp, src/lib/server/places.ts). If
//   they tick "keep me posted" or "open to hosting", they're also sent to Kit.
// - The hosting form sends interest in hosting to Kit.
//
// Markup contract (see src/components/):
// - <form data-form="signup|host"> inside a [data-form-wrap] element
// - a [data-done] element in the wrap is shown on success; a [data-name-template]
//   inside it gets the person's first name filled in, and for sign-ups
//   [data-done-heading] and [data-done-text] get the site's reply, and
//   [data-keep-posted-only] is shown only if they ticked "keep me posted"
// - a [data-retry] element inside the form shows "please try again" replies
//   (the robot check, or details that look wrong)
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

/** What the site says after a sign-up (src/lib/rsvp-result.ts). */
export type RsvpReply = { outcome: string; heading: string; text: string };

/** Replies that mean "please fix something and try again", not "it failed". */
const TRY_AGAIN = new Set(["invalid", "check_failed"]);

/** What to send to Kit for a form. Free of DOM details so it can be tested. */
export function kitSubmission(
  kind: Kind,
  data: FormData,
  options: Options = {},
): KitSubmission {
  return kitSubmissions(kind, data, options)[0]!;
}

/**
 * Everything to send to Kit for a form. A sign-up goes to Kit only if they
 * ticked "keep me posted" (the mailing list, which asks them to confirm) or
 * "open to hosting" (the hosting form, so potential hosts are in one place).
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
    const kit: KitSubmission[] = [];
    if (data.has("keepPosted")) {
      kit.push({
        form: "mailingList",
        fields: { ...person, signup_source: options.source ?? "Website" },
      });
    }
    if (data.has("openToHosting")) {
      kit.push({
        form: "gatherings",
        fields: { ...person, form_type: "Open to hosting" },
      });
    }
    return kit;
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
  if (kind === "signup") {
    return {
      subject: "Pulling up a chair",
      fields: {
        Name: field(data, "first_name"),
        Email: field(data, "email"),
        City: field(data, "city"),
        ...(data.has("keepPosted") && { "Keep me posted": "Yes" }),
        ...(data.has("openToHosting") && { "Open to hosting": "Yes" }),
      },
    };
  }
  const f: Record<string, string> = kitSubmission(kind, data, options).fields;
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

/** Asks the site for a place. Throws only if the site can't be reached. */
export async function submitRsvp(data: FormData): Promise<RsvpReply> {
  const res = await fetch("/api/rsvp", { method: "POST", body: data });
  const reply = (await res.json().catch(() => null)) as RsvpReply | null;
  if (!reply || (!res.ok && !TRY_AGAIN.has(reply.outcome))) {
    throw new Error(`RSVP failed (status ${res.status})`);
  }
  return reply;
}

/**
 * Sends one form. A sign-up asks the site for a place, then (if it worked)
 * tells Kit about any ticked boxes; a Kit failure doesn't undo the place.
 * Fails only if the main submission fails.
 */
export async function submitForm(
  kind: Kind,
  data: FormData,
  options: Options = {},
): Promise<RsvpReply | void> {
  if (kind === "signup") {
    const reply = await submitRsvp(data);
    if (!TRY_AGAIN.has(reply.outcome)) {
      for (const { form, fields } of kitSubmissions(kind, data, options)) {
        await submitToKit(form, fields).catch(console.error);
      }
    }
    return reply;
  }
  const [main] = kitSubmissions(kind, data, options);
  if (main) await submitToKit(main.form, main.fields);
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

function showDone(form: HTMLFormElement, reply?: RsvpReply) {
  const done = form
    .closest("[data-form-wrap]")
    ?.querySelector<HTMLElement>("[data-done]");
  const data = new FormData(form);
  const name = field(data, "first_name");
  done?.querySelectorAll<HTMLElement>("[data-name-template]").forEach((el) => {
    el.textContent = withName(el.dataset["nameTemplate"] ?? "", name);
  });
  if (reply) {
    const heading = done?.querySelector<HTMLElement>("[data-done-heading]");
    const text = done?.querySelector<HTMLElement>("[data-done-text]");
    if (heading) heading.textContent = reply.heading;
    if (text) text.textContent = reply.text;
  }
  done
    ?.querySelectorAll<HTMLElement>("[data-keep-posted-only]")
    .forEach((el) => {
      el.hidden = !data.has("keepPosted");
    });
  form.hidden = true;
  if (done) done.hidden = false;
}

/** Turnstile's check can be used once: get a fresh one for another try. */
function resetRobotCheck(form: HTMLFormElement) {
  const turnstile = (window as { turnstile?: { reset: (el: Element) => void } })
    .turnstile;
  const widget = form.querySelector(".cf-turnstile");
  if (turnstile && widget) turnstile.reset(widget);
}

function initForm(form: HTMLFormElement) {
  const kind = form.dataset["form"] as Kind;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const error = form.querySelector<HTMLElement>("[data-error]");
  const retry = form.querySelector<HTMLElement>("[data-retry]");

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
    if (retry) retry.hidden = true;

    const options: Options = {
      ...(form.dataset["source"] && { source: form.dataset["source"] }),
    };
    // "Email us your details instead", filled in, so nobody is ever stuck.
    const offerEmail = () => {
      const fallback =
        error?.querySelector<HTMLAnchorElement>("a[data-fallback]");
      if (fallback) {
        const to = fallback.dataset["fallback"] ?? "";
        fallback.href = mailtoLink(to, buildSubmission(kind, data, options));
      }
      if (error) error.hidden = false;
    };
    try {
      const reply = await submitForm(kind, data, options);
      if (reply && TRY_AGAIN.has(reply.outcome)) {
        // Their details or the robot check need another go: say which.
        if (retry) {
          retry.textContent = reply.text;
          retry.hidden = false;
        }
        // The robot check may never pass for them (a blocked script, a
        // misconfigured widget), so offer the email too.
        if (reply.outcome === "check_failed") offerEmail();
        resetRobotCheck(form);
        return;
      }
      showDone(form, reply ?? undefined);
    } catch (err) {
      console.error(err);
      offerEmail();
      resetRobotCheck(form);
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
