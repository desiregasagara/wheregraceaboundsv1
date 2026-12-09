// Browser behaviour for the homepage sign-up form ("Pull up a chair"). It asks
// the site for a place at a gathering in the person's city (/api/rsvp,
// src/lib/server/places.ts). If they tick "keep me posted", they're also sent
// to Kit's mailing list.
//
// Markup contract (see src/components/SignupForm.astro):
// - <form data-form="signup"> inside a [data-form-wrap] element
// - a [data-done] element in the wrap is shown on success; [data-done-heading]
//   and [data-done-text] get the site's reply, a [data-name-template] gets the
//   person's first name, and [data-keep-posted-only] is shown only if they
//   ticked "keep me posted"
// - a [data-retry] element inside the form shows "please try again" replies
//   (the robot check, or details that look wrong)
// - a [data-error] element inside the form is shown if sending fails; its
//   a[data-fallback] mailto link is filled in with the visitor's details so they
//   can email them instead
import { submitToKit, type KitFields, type KitForm } from "../lib/kit";
import { scrollToElement } from "./scroll";

const field = (data: FormData, name: string) =>
  String(data.get(name) ?? "").trim();

type Options = { source?: string };
export type Submission = { subject: string; fields: Record<string, string> };
type KitSubmission = { form: KitForm; fields: KitFields };

/** What the site says after a sign-up (src/lib/rsvp-result.ts). */
export type RsvpReply = { outcome: string; heading: string; text: string };

/** Replies that mean "please fix something and try again", not "it failed". */
const TRY_AGAIN = new Set(["invalid", "check_failed"]);

/**
 * What to send to Kit for a sign-up: nothing, unless they ticked "keep me
 * posted" (the mailing list, which asks them to confirm). Free of DOM details
 * so it can be tested.
 */
export function kitSubmissions(
  data: FormData,
  options: Options = {},
): KitSubmission[] {
  if (!data.has("keepPosted")) return [];
  return [
    {
      form: "mailingList",
      fields: {
        email: field(data, "email"),
        first_name: field(data, "first_name"),
        city: field(data, "city"),
        signup_source: options.source ?? "Website",
      },
    },
  ];
}

/** The sign-up written out for a person, used for the fallback email. */
export function buildSubmission(data: FormData): Submission {
  return {
    subject: "Pulling up a chair",
    fields: {
      Name: field(data, "first_name"),
      Email: field(data, "email"),
      City: field(data, "city"),
      ...(data.has("keepPosted") && { "Keep me posted": "Yes" }),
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
 * Sends a sign-up: asks the site for a place, then (if it worked) tells Kit
 * about "keep me posted"; a Kit failure doesn't undo the place. Fails only if
 * the site can't be reached.
 */
export async function submitForm(
  data: FormData,
  options: Options = {},
): Promise<RsvpReply> {
  const reply = await submitRsvp(data);
  if (!TRY_AGAIN.has(reply.outcome)) {
    for (const { form, fields } of kitSubmissions(data, options)) {
      await submitToKit(form, fields).catch(console.error);
    }
  }
  return reply;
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
        fallback.href = mailtoLink(to, buildSubmission(data));
      }
      if (error) error.hidden = false;
    };
    try {
      const reply = await submitForm(data, options);
      if (TRY_AGAIN.has(reply.outcome)) {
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
      showDone(form, reply);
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

/** An evening the homepage form can offer (src/pages/api/areas.ts). */
export type Night = {
  night: string;
  label: string;
  fullness: "room" | "filling" | "full";
};

/**
 * The "which evening?" options: each of the (two) evenings, marked "filling
 * up" or "full" without numbers, with the first that isn't full chosen. Free
 * of DOM details so it can be tested.
 */
export function nightOptions(
  nights: Night[],
  words: { filling: string; full: string },
): { options: { text: string; value: string }[]; chosen: string } {
  const mark = (n: Night) =>
    n.fullness === "full"
      ? ` · ${words.full}`
      : n.fullness === "filling"
        ? ` · ${words.filling}`
        : "";
  return {
    options: nights.map((n) => ({
      text: `${n.label}${mark(n)}`,
      value: n.night,
    })),
    chosen:
      (nights.find((n) => n.fullness !== "full") ?? nights[0])?.night ?? "",
  };
}

/**
 * The optional choices once a city is typed: "where in the city?" (only for a
 * city with two or more areas, defaulting to "anywhere", shuffled between its
 * Circles) and "which evening?" (its next two, the first with a chair chosen). Choosing an area asks again for that area's evenings.
 */
function initAreaChoice(form: HTMLFormElement) {
  const city = form.querySelector<HTMLInputElement>('input[name="city"]');
  // The selects are typed as inputs: this project's DOM types lack
  // HTMLSelectElement, and the two share what's used here (value, events).
  const wrap = form.querySelector<HTMLElement>("[data-area]");
  const select = wrap?.querySelector<HTMLInputElement>("select");
  const label = wrap?.querySelector<HTMLElement>("[data-area-label]");
  const nightWrap = form.querySelector<HTMLElement>("[data-night]");
  const nightSelect = nightWrap?.querySelector<HTMLInputElement>("select");
  if (!city || !wrap || !select || !label) return;
  const option = (text: string, value: string) => {
    const el = document.createElement("option");
    el.textContent = text;
    el.setAttribute("value", value);
    return el;
  };
  // Hidden, the choice is "anywhere" (an empty area).
  const hide = () => {
    wrap.hidden = true;
    select.replaceChildren(option("", ""));
  };
  // Hidden, the evening is the soonest with a chair (an empty night).
  const showNights = (nights: Night[]) => {
    if (!nightWrap || !nightSelect) return;
    // Worth asking only when there are two evenings to choose between.
    if (nights.length < 2) {
      nightWrap.hidden = true;
      nightSelect.replaceChildren(option("", ""));
      return;
    }
    const before = nightSelect.value;
    const { options, chosen } = nightOptions(nights, {
      filling: nightSelect.dataset["filling"] ?? "",
      full: nightSelect.dataset["full"] ?? "",
    });
    nightSelect.replaceChildren(...options.map((o) => option(o.text, o.value)));
    nightSelect.value = options.some((o) => o.value === before)
      ? before
      : chosen;
    nightWrap.hidden = false;
  };
  const ask = async (name: string, area = "") => {
    const res = await fetch(
      `/api/areas?city=${encodeURIComponent(name)}&area=${encodeURIComponent(area)}`,
    );
    return (await res.json()) as { areas: string[]; nights?: Night[] };
  };
  let asked = "";
  const update = async () => {
    const name = city.value.trim();
    if (!name || name === asked) return;
    asked = name;
    try {
      const { areas, nights = [] } = await ask(name);
      if (asked !== name) return; // they've typed something else since
      showNights(nights);
      if (areas.length < 2) return hide();
      const fill = (template: string) => template.replaceAll("{city}", name);
      label.textContent = fill(label.dataset["template"] ?? "");
      select.replaceChildren(
        option(fill(select.dataset["anywhere"] ?? ""), ""),
        ...areas.map((area) => option(area, area)),
      );
      wrap.hidden = false;
    } catch {
      hide(); // the choice is optional: without it, it's "anywhere"
    }
  };
  city.addEventListener("change", update);
  city.addEventListener("blur", update);
  select.addEventListener("change", async () => {
    try {
      const { nights = [] } = await ask(asked, select.value);
      showNights(nights);
    } catch {
      // Keep the evenings already shown.
    }
  });
}

export function init() {
  document
    .querySelectorAll<HTMLFormElement>("form[data-form]")
    .forEach((form) => {
      initForm(form);
      initAreaChoice(form);
    });
  initSignupLinks();
}
