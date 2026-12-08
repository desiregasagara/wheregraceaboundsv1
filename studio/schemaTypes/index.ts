import { homePage } from "./homePage";
import { page } from "./page";
import { rsvpWording } from "./rsvpWording";
import { siteSettings } from "./siteSettings";
import { welcomePage } from "./welcomePage";

export const schemaTypes = [
  homePage,
  welcomePage,
  rsvpWording,
  siteSettings,
  page,
];

/** Document types that exist exactly once and can't be created or deleted. */
export const singletonTypes = new Set([
  "homePage",
  "welcomePage",
  "rsvpWording",
  "siteSettings",
]);
