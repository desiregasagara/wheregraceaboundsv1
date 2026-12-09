import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import project from "../sanity.project.json";
import { schemaTypes, singletonTypes } from "./schemaTypes";

export default defineConfig({
  name: "default",
  title: "Where Grace Abounds",
  projectId: project.projectId,
  dataset: project.dataset,
  plugins: [
    structureTool({
      structure: (S) =>
        S.list()
          .title("Website")
          .items([
            S.listItem()
              .title("Homepage")
              .id("homePage")
              .child(
                S.document().schemaType("homePage").documentId("homePage"),
              ),
            S.listItem()
              .title("Welcome page")
              .id("welcomePage")
              .child(
                S.document()
                  .schemaType("welcomePage")
                  .documentId("welcomePage"),
              ),
            S.listItem()
              .title("RSVP wording")
              .id("rsvpWording")
              .child(
                S.document()
                  .schemaType("rsvpWording")
                  .documentId("rsvpWording"),
              ),
            S.listItem()
              .title("Email wording")
              .id("emailWording")
              .child(
                S.document()
                  .schemaType("emailWording")
                  .documentId("emailWording"),
              ),
            S.listItem()
              .title("Site settings")
              .id("siteSettings")
              .child(
                S.document()
                  .schemaType("siteSettings")
                  .documentId("siteSettings"),
              ),
            S.divider(),
            S.documentTypeListItem("page").title("Text pages"),
            S.documentTypeListItem("guide").title("Guides for Pairs"),
          ]),
    }),
  ],
  schema: {
    types: schemaTypes,
    // Hide "create new" for the single-copy documents.
    templates: (templates) =>
      templates.filter(({ schemaType }) => !singletonTypes.has(schemaType)),
  },
  document: {
    // No duplicating or deleting the single-copy documents.
    actions: (actions, { schemaType }) =>
      singletonTypes.has(schemaType)
        ? actions.filter(
            ({ action }) =>
              action &&
              ["publish", "discardChanges", "restore"].includes(action),
          )
        : actions,
  },
});
