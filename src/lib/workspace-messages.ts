// Short confirmations shown after an action in the Pair workspace. Pages
// redirect with ?m=<key> after a change, so reloading doesn't repeat it.
const WORKSPACE_MESSAGES: Record<string, string> = {
  seated: "Seated. They've been emailed.",
  seated_no_email:
    "Seated. They have no email, so it's over to you to let them know.",
  seated_phone:
    "Seated. They have no email: use Send on WhatsApp beside their name to let them know.",
  seated_some: "Seated. They'll get only the emails you chose.",
  seated_quiet:
    "Seated. They haven't been emailed: over to you to let them know.",
  approved: "Said yes. They've been emailed.",
  declined: "Done. They've been told, kindly.",
  removed: "Removed. If someone was waiting, they have the chair.",
  marked: "Noted.",
  walkin: "Added.",
  same: "Done: they're one person now, with all their evenings together.",
  different: "Noted: they're different people, and you won't be asked again.",
  photos: "Saved. Everyone who came gets it in their thank-you.",
  changed: "Saved. Guests have been told about anything that changed.",
  skipped: "That date is skipped, and everyone who'd signed up has been told.",
  saved: "Saved.",
  skipped_ahead: "Skipped. That date won't open.",
  unskipped: "Brought back.",
  messaged:
    "Sending now. Each guest gets their own email; replies come to you.",
  added: "Date added. It's open for guests now.",
  moved:
    "Location changed. Anyone who already had the address gets the new one.",
  removed_location: "Removed, and its address deleted.",
  apprentice:
    "Added as an apprentice. They've been emailed an invitation to sign in.",
  host_invited: "Invitation sent, from you. Replies come to your email.",
  commissioned:
    "Commissioned. They've been emailed; their Circle goes live when they first sign in.",
};

export const workspaceMessage = (url: URL) =>
  WORKSPACE_MESSAGES[url.searchParams.get("m") ?? ""] ?? null;
