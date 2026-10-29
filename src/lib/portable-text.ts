// Turns Sanity rich text ("Portable Text") into HTML. It handles exactly what the
// text-page editor offers (studio/schemaTypes/page.ts): paragraphs, headings,
// bullet lists, bold, italic and links.

export type Span = { _type: "span"; text: string; marks?: string[] };
export type MarkDef = { _key: string; _type: string; href?: string };
export type Block = {
  _type: "block";
  style?: string;
  listItem?: string;
  children: Span[];
  markDefs?: MarkDef[];
};

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function renderSpan(span: Span, markDefs: MarkDef[]): string {
  let html = escape(span.text).replaceAll("\n", "<br>");
  for (const mark of span.marks ?? []) {
    if (mark === "strong") html = `<strong>${html}</strong>`;
    else if (mark === "em") html = `<em>${html}</em>`;
    else {
      const def = markDefs.find((d) => d._key === mark);
      if (def?._type === "link" && def.href) {
        html = `<a href="${escape(def.href)}">${html}</a>`;
      }
    }
  }
  return html;
}

const renderChildren = (block: Block) =>
  block.children.map((s) => renderSpan(s, block.markDefs ?? [])).join("");

export function portableTextToHtml(blocks: Block[]): string {
  const out: string[] = [];
  let inList = false;
  for (const block of blocks) {
    if (block._type !== "block") continue;
    if (block.listItem && !inList) {
      out.push("<ul>");
      inList = true;
    } else if (!block.listItem && inList) {
      out.push("</ul>");
      inList = false;
    }
    const inner = renderChildren(block);
    if (block.listItem) out.push(`<li>${inner}</li>`);
    else if (block.style === "h2") out.push(`<h2>${inner}</h2>`);
    else out.push(`<p>${inner}</p>`);
  }
  if (inList) out.push("</ul>");
  return out.join("\n");
}
