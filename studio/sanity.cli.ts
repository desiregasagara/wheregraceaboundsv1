import { defineCliConfig } from "sanity/cli";
import project from "../sanity.project.json";

export default defineCliConfig({
  api: { projectId: project.projectId, dataset: project.dataset },
  // The editor is published at https://<studioHost>.sanity.studio
  studioHost: project.studioHost,
  deployment: { appId: "so855uh7c9g8mxybdaprg54l" },
});
