// The look of every automated email (seats, the location, sign-in links, the
// Pair's emails), matching the Kit newsletter template: a beige background, a
// cream card, the monogram, a Georgia heading and the square green button.
//
// Each email is written once as simple content (paragraphs, a button, small
// print), and turned into both HTML and plain text from it, so the two never
// disagree. The plain-text version helps emails reach the inbox, and is what
// some email apps show.
//
// The colours are the site's (src/styles.css); keep them in step with the Kit
// template (README, "Email").

export const BRAND = {
  background: "#F6F0E0",
  card: "#FDFAF1",
  text: "#181614",
  muted: "#393430",
  green: "#006C43",
  buttonText: "#F6F0E0",
  /** Shown in emails at 72px. Public, so staging emails show it too. */
  logo: "https://www.wheregraceabounds.com/icon-192.png",
};

export type Block =
  /** A paragraph. A blank line inside it starts a new line. */
  | { p: string }
  /** Lines kept together, e.g. an address. */
  | { lines: string[] }
  /** The main action: a green button (in text, the label and the link). */
  | { button: string; url: string }
  /** A link that isn't the main action, written out as a sentence. */
  | { link: string; url: string }
  /** Quieter text, e.g. "Something worrying you? Email …". */
  | { small: string }
  /** A few links on one line: "Add it to your calendar: Google · Outlook". */
  | { links: { label: string; url: string }[]; intro: string }
  /**
   * How it ends: a closing ("With love,") and who it's from, "The team at
   * Where Grace Abounds" unless said. Added by render if an email has none.
   */
  | { signOff: string; by?: string };

/** Who every automated email is signed by, unless a person signs it. */
export const TEAM = "The team at Where Grace Abounds";

type EmailContent = {
  subject: string;
  /** Shown after the subject in most inboxes. */
  preheader?: string;
  heading?: string;
  blocks: Block[];
  /** Signed by a person (a Pair's own message or invitation), not the team. */
  personal?: boolean;
};

/**
 * The blocks, signed by the team unless it's signed already. The sign-off
 * follows the last of the main text: small notes just before it move below
 * it, as footnotes, so it isn't set larger than the line above it.
 */
const withSignOff = (content: EmailContent): Block[] => {
  const blocks =
    content.personal || content.blocks.some((b) => "signOff" in b)
      ? [...content.blocks]
      : [...content.blocks, { signOff: "With love," }];
  const at = blocks.findIndex((b) => "signOff" in b);
  if (at < 0) return blocks;
  let start = at;
  while (start > 0 && "small" in blocks[start - 1]!) start--;
  if (start === at) return blocks;
  const [signOff] = blocks.splice(at, 1);
  blocks.splice(start, 0, signOff!);
  return blocks;
};

export type RenderedEmail = { subject: string; text: string; html: string };

const escape = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const body = `font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:${BRAND.text};margin:0 0 16px`;

/** The plain-text version. */
function toText(content: EmailContent): string {
  const parts = withSignOff(content).map((block) => {
    if ("signOff" in block) return `${block.signOff}\n${block.by ?? TEAM}`;
    if ("links" in block)
      return [
        block.intro,
        ...block.links.map((l) => `${l.label}: ${l.url}`),
      ].join("\n");
    if ("p" in block) return block.p;
    if ("lines" in block) return block.lines.join("\n");
    if ("button" in block) return `${block.button}:\n${block.url}`;
    if ("link" in block) return `${block.link}\n${block.url}`;
    return block.small;
  });
  return parts.join("\n\n");
}

/** The HTML version: tables and inline styles, which every email app understands. */
function toHtml(content: EmailContent): string {
  const blocks = withSignOff(content)
    .map((block) => {
      if ("signOff" in block) {
        return `<p style="${body}">${escape(block.signOff)}<br>${escape(block.by ?? TEAM)}</p>`;
      }
      if ("links" in block) {
        const links = block.links
          .map(
            (l) =>
              `<a href="${escape(l.url)}" style="color:${BRAND.green}">${escape(l.label)}</a>`,
          )
          .join(" &middot; ");
        return `<p style="${body}">${escape(block.intro)} ${links}</p>`;
      }
      if ("p" in block) {
        return `<p style="${body}">${escape(block.p).replace(/\n/g, "<br>")}</p>`;
      }
      if ("lines" in block) {
        return `<p style="${body};font-size:18px;font-family:Georgia,'Times New Roman',serif">${block.lines.map(escape).join("<br>")}</p>`;
      }
      if ("button" in block) {
        return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td style="background:${BRAND.green}">
<a href="${escape(block.url)}" style="display:inline-block;padding:14px 28px;font-family:Helvetica,Arial,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:${BRAND.buttonText};text-decoration:none">${escape(block.button)}</a>
</td></tr></table>`;
      }
      if ("link" in block) {
        return `<p style="${body}"><a href="${escape(block.url)}" style="color:${BRAND.green}">${escape(block.link)}</a></p>`;
      }
      return `<p style="${body};font-size:13px;color:${BRAND.muted}">${escape(block.small)}</p>`;
    })
    .join("\n");

  const heading = content.heading
    ? `<h1 style="font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:28px;line-height:1.2;color:${BRAND.text};margin:0 0 24px">${escape(content.heading)}</h1>`
    : "";
  // Hidden text some inboxes show after the subject.
  const preheader = content.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(content.preheader)}</div>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escape(content.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.background}">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.background}">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td align="center" style="padding:0 0 24px">
<img src="${BRAND.logo}" width="72" height="72" alt="Where Grace Abounds" style="display:block;border:0">
</td></tr>
<tr><td style="background:${BRAND.card};padding:36px 32px">
${heading}
${blocks}
</td></tr>
<tr><td align="center" style="padding:24px 16px;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:${BRAND.muted}">
Where Grace Abounds · <a href="https://www.wheregraceabounds.com" style="color:${BRAND.muted}">wheregraceabounds.com</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/**
 * Plain text in the site's look: each blank-line-separated part a paragraph.
 * For emails written as plain text (HQ alerts), and for showing any logged
 * email that only has its plain text.
 */
export function textToHtml(subject: string, text: string): string {
  return toHtml({ subject, heading: subject, blocks: paragraphs(text) });
}

/** Text as paragraphs: a blank line starts a new one. */
export const paragraphs = (text: string): { p: string }[] =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({ p }));

/** An email ready to send: its subject, plain text and HTML. */
export function render(content: EmailContent): RenderedEmail {
  return {
    subject: content.subject,
    text: toText(content),
    html: toHtml(content),
  };
}
