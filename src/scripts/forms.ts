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
import { initCityCombobox } from "./city-combobox";

const field = (data: FormData, name: string) =>
  String(data.get(name) ?? "").trim();

type Options = { source?: string };
export type Submission = { subject: string; fields: Record<string, string> };
type KitSubmission = { form: KitForm; fields: KitFields };

/** What the site says after a sign-up (src/lib/rsvp-result.ts). */
export type RsvpReply = {
  outcome: string;
  heading: string;
  text: string;
  /** Our email will ask them to confirm updates (see api/rsvp.ts). */
  updatesByEmail?: boolean;
};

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
  // With updatesByEmail, our own email asks them to confirm updates, so Kit
  // isn't sent them here (it would send a second email of its own).
  if (!TRY_AGAIN.has(reply.outcome) && !reply.updatesByEmail) {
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

/**
 * The robot check (Turnstile) answers a moment after the page loads. Waits
 * for its answer, a few seconds at most; without a check on the form, at once.
 */
async function robotCheckReady(form: HTMLFormElement, waitMs = 5000) {
  if (!form.querySelector(".cf-turnstile")) return;
  const answer = () =>
    form.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]')
      ?.value;
  for (let waited = 0; !answer() && waited < waitMs; waited += 100) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function initForm(form: HTMLFormElement) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const error = form.querySelector<HTMLElement>("[data-error]");
  const retry = form.querySelector<HTMLElement>("[data-retry]");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const label = button?.textContent ?? "";
    if (button) {
      button.disabled = true;
      button.textContent = form.dataset["sendingLabel"] ?? label;
    }
    // One press is enough: if the robot check hasn't finished yet, wait for
    // it rather than sending without it and asking them to press again.
    await robotCheckReady(form);
    const data = new FormData(form);
    // Spam bots fill in the hidden "company" field; pretend it worked.
    if (field(data, "company")) return showDone(form);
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
      const input = join?.querySelector<HTMLInputElement>('input[name="city"]');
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

/** An evening the homepage form can offer (src/pages/api/evenings.ts). */
export type Night = {
  night: string;
  label: string;
  fullness: "room" | "filling" | "full";
};

/** The words the evening space uses (rsvp-wording.ts, via data- attributes). */
export type NightWords = {
  prompt: string;
  only: string;
  none: string;
  filling: string;
  full: string;
};

/** What the evening space shows, worked out without the DOM so it can be tested. */
export type NightSlot =
  | { kind: "text"; text: string }
  | {
      kind: "choose";
      options: { label: string; mark: string; value: string }[];
      /** The first evening with a chair. */
      chosen: string;
    };

/**
 * Before a city is typed (or if asking fails): a prompt. Two evenings: a
 * choice between them, marked "filling up" or "full" without numbers. One:
 * which it is. None: that there's no gathering there yet.
 */
export function nightSlot(
  city: string,
  nights: Night[] | null,
  words: NightWords,
): NightSlot {
  if (!city || !nights) return { kind: "text", text: words.prompt };
  const mark = (n: Night) =>
    n.fullness === "full"
      ? words.full
      : n.fullness === "filling"
        ? words.filling
        : "";
  const fill = (template: string, date = "") =>
    template.replaceAll("{city}", city).replaceAll("{date}", date);
  const [first] = nights;
  if (!first) return { kind: "text", text: fill(words.none) };
  if (nights.length === 1) {
    const note = mark(first);
    return {
      kind: "text",
      text: `${fill(words.only, first.label)}${note ? ` ${note}.` : ""}`,
    };
  }
  return {
    kind: "choose",
    options: nights.map((n) => ({
      label: n.label,
      mark: mark(n),
      value: n.night,
    })),
    chosen: (nights.find((n) => n.fullness !== "full") ?? first).night,
  };
}

/**
 * "Which evening?": as the city is typed (after a short pause, not when the
 * field is left, which is when people reach for the button), ask the site for
 * its next two evenings and show what there is in a space that keeps its
 * size. With two, they choose; otherwise the soonest with a chair is theirs.
 */
function initNightChoice(form: HTMLFormElement) {
  const city = form.querySelector<HTMLInputElement>('input[name="city"]');
  const wrap = form.querySelector<HTMLElement>("[data-night]");
  const body = wrap?.querySelector<HTMLElement>("[data-night-body]");
  if (!city || !wrap || !body) return;
  const words: NightWords = {
    prompt: wrap.dataset["prompt"] ?? "",
    only: wrap.dataset["only"] ?? "",
    none: wrap.dataset["none"] ?? "",
    filling: wrap.dataset["filling"] ?? "",
    full: wrap.dataset["full"] ?? "",
  };
  const show = (slot: NightSlot) => {
    if (slot.kind === "text") {
      body.className = "text-muted-foreground";
      body.textContent = slot.text;
      return;
    }
    body.className = "grid grid-cols-2 gap-3";
    body.replaceChildren(
      ...slot.options.map((o) => {
        const label = document.createElement("label");
        label.className =
          "flex cursor-pointer flex-col items-center rounded-full border px-4 py-2 text-center text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";
        const input = document.createElement("input");
        input.type = "radio";
        input.name = "night";
        input.value = o.value;
        input.checked = o.value === slot.chosen;
        input.className = "sr-only";
        const text = document.createElement("span");
        text.textContent = o.label;
        // appendChild, not append: the Worker types clash with the DOM's.
        label.appendChild(input);
        label.appendChild(text);
        if (o.mark) {
          const mark = document.createElement("span");
          mark.className = "text-xs opacity-80";
          mark.textContent = o.mark;
          label.appendChild(mark);
        }
        return label;
      }),
    );
  };
  const asked = new Map<string, Night[]>();
  let latest = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const update = async () => {
    const name = city.value.trim();
    latest = name;
    if (name.length < 2) return show(nightSlot("", null, words));
    try {
      let nights = asked.get(name.toLowerCase());
      if (!nights) {
        const res = await fetch(
          `/api/evenings?city=${encodeURIComponent(name)}`,
        );
        nights = ((await res.json()) as { nights: Night[] }).nights;
        asked.set(name.toLowerCase(), nights);
      }
      if (latest === name) show(nightSlot(name, nights, words));
    } catch {
      // The choice is optional: without it, they get the soonest evening.
      if (latest === name) show(nightSlot("", null, words));
    }
  };
  city.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(update, 400);
  });
  city.addEventListener("change", () => {
    clearTimeout(timer);
    void update();
  });
}

/** The city box's suggestions (city-combobox.ts). */
function initCitySuggestions(form: HTMLFormElement) {
  const city = form.querySelector<HTMLInputElement>('input[name="city"]');
  const id = city?.getAttribute("aria-controls");
  const list = id ? document.getElementById(id) : null;
  if (city && list) initCityCombobox(city, list, city.dataset["here"] ?? "");
}

export function init() {
  document
    .querySelectorAll<HTMLFormElement>("form[data-form]")
    .forEach((form) => {
      initForm(form);
      initNightChoice(form);
      initCitySuggestions(form);
    });
  initSignupLinks();
}
