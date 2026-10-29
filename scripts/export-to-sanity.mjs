// One-off migration: turns the old content files (src/content/*.yaml and
// src/content/privacy.md) into a Sanity import file at scripts/out/content.ndjson.
//
//   node scripts/export-to-sanity.mjs
//   cd studio && npm run import-content
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "yaml";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");

let keyCount = 0;
const key = () => `k${(keyCount++).toString(36).padStart(4, "0")}`;

/** Sanity needs a unique _key on every object inside an array. */
function withKeys(value) {
  if (Array.isArray(value)) {
    return value.map((item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? { _key: key(), ...withKeys(item) }
        : withKeys(item),
    );
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, withKeys(v)]),
    );
  }
  return value;
}

// --- Markdown (as used in privacy.md) to Portable Text ------------------------

/** Curly quotes and apostrophes, as the old Markdown page showed them. */
const smartQuotes = (text) =>
  text
    .replace(/"([^"]*)"/g, "\u201c$1\u201d")
    .replace(/(\w)'(\w)/g, "$1\u2019$2")
    .replace(/'([^']*)'/g, "\u2018$1\u2019");

/** Inline markdown: **bold**, *italic* and [links](url). */
function inline(markdown) {
  const text = smartQuotes(markdown);
  const children = [];
  const markDefs = [];
  const pattern = /\*\*(.+?)\*\*|\*(.+?)\*|\[(.+?)\]\((.+?)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) {
      children.push({
        _type: "span",
        _key: key(),
        text: text.slice(last, match.index),
        marks: [],
      });
    }
    const [, bold, italic, linkText, href] = match;
    if (bold)
      children.push({
        _type: "span",
        _key: key(),
        text: bold,
        marks: ["strong"],
      });
    else if (italic)
      children.push({
        _type: "span",
        _key: key(),
        text: italic,
        marks: ["em"],
      });
    else {
      const markKey = key();
      markDefs.push({ _type: "link", _key: markKey, href });
      children.push({
        _type: "span",
        _key: key(),
        text: linkText,
        marks: [markKey],
      });
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    children.push({
      _type: "span",
      _key: key(),
      text: text.slice(last),
      marks: [],
    });
  }
  return { children, markDefs };
}

const block = (text, extra = {}) => ({
  _type: "block",
  _key: key(),
  style: "normal",
  ...inline(text),
  ...extra,
});

function markdownToPortableText(markdown) {
  const body = markdown.replace(/<!--[\s\S]*?-->/g, "").trim();
  const blocks = [];
  for (const chunk of body.split(/\n\s*\n/)) {
    const lines = chunk.split("\n");
    if (lines[0].startsWith("## ")) {
      blocks.push(block(lines[0].slice(3).trim(), { style: "h2" }));
    } else if (lines[0].startsWith("- ")) {
      // Each "- " starts a bullet; indented lines continue the previous one.
      const items = [];
      for (const line of lines) {
        if (line.startsWith("- ")) items.push(line.slice(2).trim());
        else items[items.length - 1] += ` ${line.trim()}`;
      }
      for (const item of items)
        blocks.push(block(item, { listItem: "bullet", level: 1 }));
    } else {
      blocks.push(block(lines.map((l) => l.trim()).join(" ")));
    }
  }
  return blocks;
}

function parseMarkdownPage(source) {
  const [, frontmatter, body] = source.match(
    /^---\n([\s\S]*?)\n---\n([\s\S]*)$/,
  );
  return { meta: parse(frontmatter), body: markdownToPortableText(body) };
}

// --- Documents ---------------------------------------------------------------

const site = parse(read("src/content/site.yaml"));
const home = parse(read("src/content/home.yaml"));
const privacy = parseMarkdownPage(read("src/content/privacy.md"));

const { image, imageAlt, ...hero } = home.hero;
const imagePath = resolve(root, "src/content", image);

const docs = [
  withKeys({ _id: "siteSettings", _type: "siteSettings", ...site }),
  withKeys({
    _id: "homePage",
    _type: "homePage",
    ...home,
    hero: {
      ...hero,
      image: {
        _type: "image",
        // Uploaded to Sanity by `sanity dataset import`.
        _sanityAsset: `image@${pathToFileURL(imagePath).href}`,
        alt: imageAlt,
      },
    },
  }),
  {
    _id: "page-privacy",
    _type: "page",
    title: privacy.meta.title,
    slug: { _type: "slug", current: "privacy" },
    description: privacy.meta.description,
    updated: new Date().toISOString().slice(0, 10),
    body: privacy.body,
  },
];

const outDir = join(root, "scripts/out");
mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, "content.ndjson"),
  docs.map((d) => JSON.stringify(d)).join("\n") + "\n",
);
console.log(`Wrote ${docs.length} documents to scripts/out/content.ndjson`);
