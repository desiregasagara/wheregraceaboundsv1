// The wording of guest emails, in one place. Step 6.3 of docs/ROADMAP.md moves
// it into Sanity (with this as the fallback), alongside the confirmation emails.

import { describeLocal } from "../time";

export type AddressEmailData = {
  name: string;
  startsAt: string;
  timeZone: string;
  address: string;
  arrivalNotes: string | null;
  hostName: string | null;
  pairNames: string;
  pairPhone: string | null;
  cancelUrl: string;
  friendUrl: string;
  concernEmail: string;
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** The email 48 hours before a gathering, with the address. */
export function addressEmail(data: AddressEmailData) {
  const when = describeLocal(data.startsAt, data.timeZone);
  const weekday = when.split(" ")[0];
  const lines = [
    `Hi ${firstName(data.name)},`,
    "",
    `Here's where we're meeting on ${when}:`,
    "",
    data.address.trim(),
    ...(data.arrivalNotes ? ["", data.arrivalNotes.trim()] : []),
    "",
    data.hostName
      ? `${data.hostName} is hosting, with ${data.pairNames}.`
      : `Your hosts are ${data.pairNames}.`,
    ...(data.pairPhone
      ? [`If you need anything on the night, call or text ${data.pairPhone}.`]
      : []),
    "Please keep the address to yourself: it's someone's home.",
    "",
    "Can't come any more? Let us know, so someone else can have your chair:",
    data.cancelUrl,
    "",
    "Bringing a friend? They can have their own seat with this link:",
    data.friendUrl,
    "",
    "See you there,",
    "Where Grace Abounds",
    "",
    `Something worrying you? Email ${data.concernEmail}.`,
  ];
  return {
    subject: `The address for ${weekday}'s gathering`,
    text: lines.join("\n"),
  };
}
