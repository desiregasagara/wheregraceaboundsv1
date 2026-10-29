import { homePage } from "./homePage";
import { page } from "./page";
import { siteSettings } from "./siteSettings";

export const schemaTypes = [homePage, siteSettings, page];

/** Document types that exist exactly once and can't be created or deleted. */
export const singletonTypes = new Set(["homePage", "siteSettings"]);
