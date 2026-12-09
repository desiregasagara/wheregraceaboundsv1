// Every email HQ can reword, rendered with made-up details, so HQ can see the
// wording in place before (and after) changing it in Sanity.
import { EDITABLE_EMAILS, type EmailWording } from "../email-wording";
import {
  addressEmail,
  declinedEmail,
  interestEmail,
  movedEmail,
  pendingEmail,
  promotedEmail,
  seatedEmail,
  skippedEmail,
  stillComingEmail,
  waitlistedEmail,
} from "./guest-emails";
import type { RenderedEmail } from "./email-layout";
import { hostBriefEmail, hostDateEmail, hostThanksEmail } from "./host-emails";

const SITE = "https://www.wheregraceabounds.com";
const place = {
  name: "Ada Lovelace",
  startsAt: "2027-01-08T19:00:00Z",
  timeZone: "Europe/London",
  circleName: "Romsey",
  pairNames: "Des & Yolanda",
  cancelUrl: `${SITE}/cancel`,
  friendUrl: `${SITE}/g/example`,
  calendar: {
    google: `${SITE}/calendar/add/google/example`,
    outlook: `${SITE}/calendar/add/outlook/example`,
    other: `${SITE}/calendar/example.ics`,
  },
  concernEmail: "hello@wheregraceabounds.com",
};

const host = {
  hostName: "Stephen Okafor",
  startsAt: place.startsAt,
  timeZone: place.timeZone,
  pairNames: place.pairNames,
};

export function emailPreviews(
  w: EmailWording,
): { key: string; title: string; email: RenderedEmail }[] {
  const emails: Record<(typeof EDITABLE_EMAILS)[number][0], RenderedEmail> = {
    seated: seatedEmail(place, w),
    waitlisted: waitlistedEmail(place, w),
    pending: pendingEmail(place, w),
    promoted: promotedEmail({ ...place, addressFollows: false }, w),
    stillComing: stillComingEmail(place, w),
    address: addressEmail(
      {
        ...place,
        address: "12 Example Street\nCambridge CB1 1AA",
        arrivalNotes: "Ring the top bell.",
        pairPhone: "07700 900123",
      },
      w,
    ),
    moved: movedEmail({ ...place, oldStartsAt: "2027-01-01T19:00:00Z" }, w),
    skipped: skippedEmail({ ...place, siteUrl: SITE }, w),
    declined: declinedEmail({ ...place, siteUrl: SITE }, w),
    hostDate: hostDateEmail({ ...host, chairs: 14, okUrl: `${SITE}/host` }, w),
    hostBrief: hostBriefEmail(
      {
        ...host,
        firstNames: ["Ada", "Ben", "Chioma", "Dev", "Esther"],
        firstTimers: 2,
        regulars: 1,
        pairPhone: "07700 900123",
      },
      w,
    ),
    hostThanks: hostThanksEmail(
      { ...host, againUrl: `${SITE}/host`, restUrl: `${SITE}/host` },
      w,
    ),
    interest: interestEmail(
      { name: place.name, city: "Ely", concernEmail: place.concernEmail },
      w,
    ),
  };
  return EDITABLE_EMAILS.map(([key, title]) => ({
    key,
    title,
    email: emails[key],
  }));
}
