import { defineType } from "sanity";
import { line, paragraph } from "./fields";

// The page people land on after confirming their email in Kit
// (wheregraceabounds.com/welcome). The next gathering date comes from
// Homepage → Gathering dates, and the hosting form from Homepage → Hosting.
export const welcomePage = defineType({
  name: "welcomePage",
  title: "Welcome page",
  type: "document",
  fields: [
    line("heading", "Heading", "The first, plain part, e.g. “Your chair”."),
    line("headingEmphasis", "Heading (green italic part)", "e.g. “is saved.”"),
    paragraph("text", "Text", "One or two sentences on what happens next."),
    line("hostPrompt", "Hosting invitation", "The line above the button."),
    line("hostButton", "Hosting button", "Opens the hosting form."),
    line(
      "followLink",
      "Instagram link text",
      "Links to the Instagram account in Site settings → Social links.",
    ),
  ],
  preview: { prepare: () => ({ title: "Welcome page" }) },
});
