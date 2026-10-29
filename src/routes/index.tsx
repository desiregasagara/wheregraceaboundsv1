import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import {
  Facebook,
  Instagram,
  Mail,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import heroImg from "@/assets/hero-bible.jpg";
import { sendForm } from "@/lib/send-form";

// Update before each gathering.
const nextGathering = {
  date: "Friday, October 9",
  time: "7:30 PM",
  seatsLeft: 4,
  seatsTotal: 18,
};

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Where Grace Abounds — Worship in living rooms worldwide" },
      {
        name: "description",
        content:
          "Intimate worship gatherings of up to 20 people in living rooms around the world. Come as you are.",
      },
      {
        property: "og:title",
        content: "Where Grace Abounds — Come as you are",
      },
      {
        property: "og:description",
        content:
          "Slow down, worship deeply, and connect honestly in God's presence.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Logo({ size = "sm" }: { size?: "sm" | "lg" }) {
  const lg = size === "lg";
  return (
    <a
      href="#top"
      className="relative inline-flex flex-col items-center leading-none"
      aria-label="Where Grace Abounds"
    >
      <span
        className={`font-serif tracking-[0.35em] ${lg ? "text-2xl" : "text-[0.7rem]"}`}
      >
        WHERE
      </span>
      <span
        className={`font-script text-primary ${lg ? "-my-3 text-6xl" : "-my-1.5 text-3xl"}`}
        style={{ color: lg ? "inherit" : undefined }}
      >
        Grace
      </span>
      <span
        className={`font-serif tracking-[0.35em] ${lg ? "text-2xl" : "text-[0.7rem]"}`}
      >
        ABOUNDS
      </span>
    </a>
  );
}

function Honeypot() {
  return (
    <input
      type="text"
      name="company"
      tabIndex={-1}
      autoComplete="off"
      aria-hidden
      className="hidden"
    />
  );
}

function SendError() {
  return (
    <p role="alert" className="text-sm opacity-90">
      Sorry, that didn't go through. Please check your connection and try again.
    </p>
  );
}

const pillars: [string, string][] = [
  [
    "Why Living Rooms?",
    "Because the living room is the heartbeat of community—an everyday space where walls come down, strangers become family, and authentic life is shared.",
  ],
  [
    "No Stage, One Focus.",
    "There is no performer or front-of-room agenda. We sit in a circle around the person of Jesus alone, leaving space for everyone to contribute.",
  ],
  [
    "Intimate by Design.",
    "Every gathering is intentionally capped at 10 to 20 people so the room always feels like a home, never a crowd.",
  ],
];

const rhythm: [string, string, string, string][] = [
  [
    "01",
    "The Threshold",
    "20–30 mins",
    "Arrive, grab a herbal tea, take your coat off, and settle into unhurried conversation.",
  ],
  [
    "02",
    "Setting the Table",
    "2 mins",
    "A brief 60-second welcome framing our open, ear-led space.",
  ],
  [
    "03",
    "The Open Circle",
    "60–75 mins",
    "Collective worship. We sing together, read Scripture, share testimonies of what God is doing, pray for one another, and honor silence.",
  ],
  [
    "04",
    "The Landing & Bonus Jams",
    "20+ mins",
    "Soft lights come back up as people linger and chat—often spilling into relaxed, spontaneous acoustic jam sessions around the living room.",
  ],
];

const roles: [string, string][] = [
  [
    "The Host",
    "Opens the home, puts the kettle on, and welcomes guests at the door.",
  ],
  [
    "The Facilitator",
    "Gently guides the circle's shared focus, opening and closing the evening.",
  ],
  [
    "The Anchor",
    "Sits in the circle unburdened by logistics, praying and looking out for the peace of the room.",
  ],
];

const socials: [string, string, LucideIcon][] = [
  ["Instagram", "https://instagram.com/wheregraceabounds", Instagram],
  ["YouTube", "https://youtube.com/@wheregraceabounds", Youtube],
  ["Facebook", "https://facebook.com/wheregraceabounds", Facebook],
  ["Email", "mailto:hello@wheregraceabounds.org", Mail],
];

function Index() {
  const [waitlist, setWaitlist] = useState(false);
  const [rsvpDone, setRsvpDone] = useState(false);
  const [hostOpen, setHostOpen] = useState(false);
  const [hostDone, setHostDone] = useState(false);
  const [role, setRole] = useState("The Host");
  const [sending, setSending] = useState<"rsvp" | "host" | null>(null);
  const [sendError, setSendError] = useState<"rsvp" | "host" | null>(null);

  const submit = async (
    form: "rsvp" | "host",
    e: FormEvent<HTMLFormElement>,
    subject: string,
    extra: Record<string, string>,
    onDone: () => void,
  ) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    // Hidden honeypot field: real visitors leave it empty, spam bots fill it in.
    if (data.get("company")) return onDone();
    setSending(form);
    setSendError(null);
    try {
      await sendForm(subject, {
        Name: String(data.get("name") ?? ""),
        Contact: String(data.get("contact") ?? ""),
        ...extra,
      });
      onDone();
    } catch (error) {
      console.error(error);
      setSendError(form);
    } finally {
      setSending(null);
    }
  };

  const gatheringLabel = `${nextGathering.date}, ${nextGathering.time}`;
  const submitRsvp = (e: FormEvent<HTMLFormElement>) =>
    submit(
      "rsvp",
      e,
      `${waitlist ? "Waitlist" : "RSVP"}: ${gatheringLabel}`,
      { Gathering: gatheringLabel, Waitlist: waitlist ? "Yes" : "No" },
      () => setRsvpDone(true),
    );
  const submitHost = (e: FormEvent<HTMLFormElement>) =>
    submit("host", e, "Hosting interest", { Role: role }, () =>
      setHostDone(true),
    );

  return (
    <div id="top" className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Logo />
          <nav className="flex items-center gap-6 text-sm md:gap-10">
            <a href="#evening" className="hidden hover:underline sm:inline">
              The Evening
            </a>
            <a href="#host" className="hidden hover:underline sm:inline">
              Open a Room
            </a>
            <a
              href="#rsvp"
              className="btn-primary !px-4 !py-2.5 !text-[0.7rem]"
            >
              Join a Gathering
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-6 pb-24 pt-10 text-center md:pt-16">
          <img
            src={heroImg}
            alt="An open Bible resting on a hand-woven rug in a warmly lit living room"
            width={1600}
            height={1008}
            className="mx-auto w-full max-w-4xl border border-border object-cover"
          />
          <div className="mx-auto mt-14 max-w-3xl">
            <h1 className="text-6xl md:text-8xl">
              Come as <em className="text-primary">you are.</em>
            </h1>
            <p className="mx-auto mt-8 max-w-xl text-lg text-muted-foreground">
              We're creating welcoming spaces where people can slow down,
              worship deeply, and connect honestly with each other in God's
              presence—intentionally capped at 20 people in living rooms around
              the world.
            </p>
            <div className="mt-12 flex flex-col items-center justify-center gap-6 sm:flex-row sm:gap-10">
              <a href="#rsvp" className="btn-primary">
                Reserve a Seat
              </a>
              <a
                href="#evening"
                className="text-sm underline underline-offset-4"
              >
                Explore how our evenings work ↓
              </a>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6">
          <div className="grid border-y border-border md:grid-cols-3">
            {pillars.map(([t, d], i) => (
              <div
                key={t}
                className={`px-2 py-14 md:px-10 ${i > 0 ? "border-t border-border md:border-t-0 md:border-l" : ""}`}
              >
                <h3 className="text-3xl">{t}</h3>
                <p className="mt-4 text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section
          id="evening"
          className="mx-auto max-w-4xl scroll-mt-24 px-6 py-32"
        >
          <p className="eyebrow text-primary">Two unhurried hours</p>
          <h2 className="mt-4 text-5xl md:text-6xl">
            The rhythm of an evening
          </h2>
          <ol className="mt-16">
            {rhythm.map(([n, t, dur, d]) => (
              <li
                key={n}
                className="grid gap-4 border-t border-border py-10 md:grid-cols-[6rem_1fr_8rem]"
              >
                <span className="font-serif text-4xl italic text-primary">
                  {n}
                </span>
                <div>
                  <h3 className="text-3xl">{t}</h3>
                  <p className="mt-3 max-w-xl text-muted-foreground">{d}</p>
                </div>
                <span className="eyebrow md:pt-3 md:text-right">{dur}</span>
              </li>
            ))}
          </ol>
        </section>

        <section id="rsvp" className="scroll-mt-16 bg-ink text-ink-foreground">
          <div className="mx-auto grid max-w-6xl gap-16 px-6 py-28 md:grid-cols-2">
            <div>
              <p className="eyebrow opacity-90">The next gathering</p>
              <h2 className="mt-6 text-5xl md:text-6xl">
                {nextGathering.date}
                <br />
                <em>{nextGathering.time}</em>
              </h2>
              <p className="mt-6 opacity-90">
                Find a living room near you — exact address shared upon RSVP
              </p>
              <span className="eyebrow mt-8 inline-block rounded-full bg-primary px-4 py-1.5 text-primary-foreground">
                {nextGathering.seatsLeft} of {nextGathering.seatsTotal} seats
                remaining
              </span>
            </div>
            <div>
              {rsvpDone ? (
                <div className="border border-ink-foreground/40 p-10">
                  <h3 className="text-4xl">
                    {waitlist ? "You're on the list." : "Your seat is held."}
                  </h3>
                  <p className="mt-4 opacity-90">
                    {waitlist
                      ? "We'll send you first invite to the next session."
                      : "We'll be in touch with the address and a warm welcome."}
                  </p>
                </div>
              ) : (
                <form onSubmit={submitRsvp} className="space-y-6">
                  <Honeypot />
                  <input
                    required
                    name="name"
                    className="field"
                    placeholder="Your name"
                    aria-label="Name"
                  />
                  <input
                    required
                    name="contact"
                    className="field"
                    placeholder="Email or WhatsApp"
                    aria-label="Email or WhatsApp"
                  />
                  <label className="flex cursor-pointer items-start gap-3 pt-2 text-sm opacity-90">
                    <input
                      type="checkbox"
                      checked={waitlist}
                      onChange={(e) => setWaitlist(e.target.checked)}
                      className="mt-1 accent-primary"
                    />
                    <span>
                      <em className="font-serif text-base">Room full?</em> Join
                      the waitlist to get first invite to the next session.
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={sending === "rsvp"}
                    className="btn-primary w-full disabled:opacity-60"
                  >
                    {sending === "rsvp"
                      ? "Sending…"
                      : waitlist
                        ? "Join the Waitlist"
                        : "Reserve a Seat"}
                  </button>
                  {sendError === "rsvp" && <SendError />}
                </form>
              )}
            </div>
          </div>
        </section>

        <section
          id="host"
          className="mx-auto max-w-6xl scroll-mt-24 px-6 py-32"
        >
          <div className="max-w-3xl">
            <p className="eyebrow text-primary">Open your living room</p>
            <h2 className="mt-4 text-5xl md:text-6xl">
              Have a living room and a kettle?{" "}
              <em className="text-primary">
                Help us open the next room, wherever you are.
              </em>
            </h2>
            <p className="mt-8 text-lg text-muted-foreground">
              You don't need a show-home or musical ability to host Where Grace
              Abounds. Every room is cared for by a team of three so no one
              carries the evening alone:
            </p>
          </div>
          <div className="mt-16 grid gap-6 md:grid-cols-3">
            {roles.map(([t, d]) => (
              <div key={t} className="border border-border bg-card p-10">
                <h3 className="text-3xl">{t}</h3>
                <p className="mt-4 text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
          <button
            onClick={() => setHostOpen(true)}
            className="btn-primary mt-14"
          >
            Express Interest in Hosting
          </button>
        </section>
      </main>

      <footer className="bg-ink text-ink-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-8 px-6 py-20 text-center">
          <Logo size="lg" />
          <p className="max-w-md font-serif text-xl italic opacity-90">
            Welcoming spaces to slow down, worship deeply, and connect honestly
            in God's presence.
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-3">
            {socials.map(([label, href, Icon]) => (
              <li key={label}>
                <a
                  href={href}
                  target={href.startsWith("mailto:") ? undefined : "_blank"}
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-ink-foreground/35 px-4 py-2 text-sm opacity-90 transition hover:bg-ink-foreground/12 hover:opacity-100"
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {label}
                </a>
              </li>
            ))}
          </ul>
          <button
            onClick={() => setHostOpen(true)}
            className="text-sm underline underline-offset-4 opacity-90 hover:opacity-100"
          >
            Request the Gathering Playbook
          </button>
        </div>
      </footer>

      {hostOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-ink/50"
          onClick={() => setHostOpen(false)}
        >
          <aside
            role="dialog"
            aria-label="Express interest in hosting"
            className="h-full w-full max-w-md overflow-y-auto bg-background p-10"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setHostOpen(false)}
              className="eyebrow float-right"
            >
              Close ✕
            </button>
            <p className="eyebrow mt-12 text-primary">The Gathering Playbook</p>
            {hostDone ? (
              <>
                <h3 className="mt-4 text-4xl">Thank you.</h3>
                <p className="mt-4 text-muted-foreground">
                  We'll reach out gently to talk about opening the next room
                  together.
                </p>
              </>
            ) : (
              <form onSubmit={submitHost} className="mt-4 space-y-6">
                <h3 className="text-4xl">Express interest in hosting</h3>
                <Honeypot />
                <input
                  required
                  name="name"
                  className="field"
                  placeholder="Your name"
                  aria-label="Name"
                />
                <input
                  required
                  name="contact"
                  className="field"
                  placeholder="Email or phone"
                  aria-label="Contact"
                />
                <fieldset>
                  <legend className="eyebrow mb-4">
                    Which role resonates?
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {roles.map(([t]) => (
                      <button
                        type="button"
                        key={t}
                        onClick={() => setRole(t)}
                        className={`rounded-full border px-4 py-2 text-sm transition ${role === t ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}
                      >
                        {t.replace("The ", "")}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <button
                  type="submit"
                  disabled={sending === "host"}
                  className="btn-primary w-full disabled:opacity-60"
                >
                  {sending === "host" ? "Sending…" : "Send"}
                </button>
                {sendError === "host" && <SendError />}
              </form>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
