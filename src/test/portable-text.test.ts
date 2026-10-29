import { describe, expect, it } from "vitest";

import { portableTextToHtml, type Block } from "../lib/portable-text";

const span = (text: string, marks: string[] = []) => ({
  _type: "span" as const,
  text,
  marks,
});
const block = (children: Block["children"], extra: Partial<Block> = {}) => ({
  _type: "block" as const,
  style: "normal",
  children,
  markDefs: [],
  ...extra,
});

describe("portableTextToHtml", () => {
  it("renders paragraphs and headings", () => {
    expect(
      portableTextToHtml([
        block([span("What we collect")], { style: "h2" }),
        block([span("Only what you type.")]),
      ]),
    ).toBe("<h2>What we collect</h2>\n<p>Only what you type.</p>");
  });

  it("groups consecutive bullet items into one list", () => {
    expect(
      portableTextToHtml([
        block([span("One")], { listItem: "bullet" }),
        block([span("Two")], { listItem: "bullet" }),
        block([span("After")]),
      ]),
    ).toBe("<ul>\n<li>One</li>\n<li>Two</li>\n</ul>\n<p>After</p>");
  });

  it("renders bold, italic and links", () => {
    expect(
      portableTextToHtml([
        block(
          [
            span("Kit", ["strong"]),
            span(" and "),
            span("email us", ["em", "m1"]),
          ],
          { markDefs: [{ _key: "m1", _type: "link", href: "mailto:a@b.co" }] },
        ),
      ]),
    ).toBe(
      '<p><strong>Kit</strong> and <a href="mailto:a@b.co"><em>email us</em></a></p>',
    );
  });

  it("escapes text so content can't inject HTML", () => {
    expect(
      portableTextToHtml([
        block([span('<script>alert("x")</script> & co', ["m1"])], {
          markDefs: [{ _key: "m1", _type: "link", href: 'x" onclick="y' }],
        }),
      ]),
    ).toBe(
      '<p><a href="x&quot; onclick=&quot;y">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co</a></p>',
    );
  });
});
