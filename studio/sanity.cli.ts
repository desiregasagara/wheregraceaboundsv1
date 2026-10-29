import { defineCliConfig } from "sanity/cli";
import project from "../sanity.project.json";

export default defineCliConfig({
  api: { projectId: project.projectId, dataset: project.dataset },
  // The editor is published at https://<studioHost>.sanity.studio
  studioHost: project.studioHost,
});
