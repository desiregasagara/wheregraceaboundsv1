// Short confirmations shown after an action in the Pair workspace. Pages
// redirect with ?m=<key> after a change, so reloading doesn't repeat it.
export const WORKSPACE_MESSAGES: Record<string, string> = {
  seated: "Seated. They've been emailed.",
  approved: "Said yes. They've been emailed.",
  declined: "Done. They've been told, kindly.",
  removed: "Removed. If someone was waiting, they have the chair.",
  marked: "Noted.",
  walkin: "Added.",
  changed: "Saved. Guests have been told about anything that changed.",
  skipped: "That date is skipped, and everyone who'd signed up has been told.",
  saved: "Saved.",
  removed_location: "Removed, and its address deleted.",
};

export const workspaceMessage = (url: URL) =>
  WORKSPACE_MESSAGES[url.searchParams.get("m") ?? ""] ?? null;
