// Every email HQ can reword (guests', hosts', and Pairs' and their teams'),
// rendered with made-up details, so HQ can see the
// wording in place before (and after) changing it in Sanity.
import { EDITABLE_EMAILS, type EmailWording } from "../email-wording";
import {
  addressEmail,
  declinedEmail,
  interestEmail,
  updatesEmail,
  movedEmail,
  pendingEmail,
  promotedEmail,
  seatedEmail,
  skippedEmail,
  stillComingEmail,
  thanksEmail,
  waitlistedEmail,
} from "./guest-emails";
import type { RenderedEmail } from "./email-layout";
import { hostBriefEmail, hostDateEmail, hostThanksEmail } from "./host-emails";
import {
  apprenticeEmail,
  hostInviteEmail,
  inviteBounceEmail,
  newPairEmail,
  releasedEmail,
  releasedMentorEmail,
  teamAddedEmail,
  walkEndingEmail,
  walkSignEmail,
} from "./team-emails";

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

const romsey = { name: "Romsey", pairNames: place.pairNames };
const newPair = {
  to: "ade@example.com",
  circle: "Mill Road",
  pairNames: "Ade & Jo",
  city: "Cambridge",
  url: `${SITE}/sign-in`,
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
    addressChanged: addressEmail(
      {
        ...place,
        address: "4 Another Road\nCambridge CB1 2BB",
        arrivalNotes: "The blue door, round the side.",
        pairPhone: "07700 900123",
      },
      w,
      true,
    ),
    thanks: thanksEmail(
      {
        ...place,
        photosUrl: "https://photos.app.goo.gl/example",
        againUrl: `${SITE}/c/romsey`,
        // The morning after.
        sentAt: new Date("2027-01-09T09:00:00Z"),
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
    updates: updatesEmail(
      {
        name: place.name,
        updatesUrl: `${SITE}/updates`,
        concernEmail: place.concernEmail,
      },
      w,
    ),
    newPair: newPairEmail({ ...newPair, mentor: place.pairNames }, w),
    startedByHq: newPairEmail({ ...newPair, mentor: null }, w),
    apprentice: apprenticeEmail(
      {
        to: "ada@example.com",
        name: place.name,
        circle: romsey,
        url: `${SITE}/sign-in`,
      },
      w,
    ),
    hostInvite: hostInviteEmail({ name: place.name, circle: romsey }, w),
    teamAdded: teamAddedEmail(
      {
        to: "ada@example.com",
        name: place.name,
        circle: "Romsey",
        city: "Cambridge",
        role: "apprentice",
        url: `${SITE}/sign-in`,
      },
      w,
    ),
    inviteBounce: inviteBounceEmail(
      {
        invited: "jo@exmaple.com",
        circle: "Mill Road",
        teamUrl: `${SITE}/circle/mill-road/team`,
      },
      w,
    ),
    released: releasedEmail(
      {
        circle: "Mill Road",
        why: "Mill Road has held 3 gatherings",
        mentor: {
          pairNames: place.pairNames,
          emails: ["des@example.com", "yolanda@example.com"],
        },
        teamUrl: `${SITE}/circle/mill-road/team`,
        concernEmail: place.concernEmail,
      },
      w,
    ),
    releasedMentor: releasedMentorEmail(
      {
        circle: "Mill Road",
        pairNames: "Ade & Jo",
        why: "Mill Road has held 3 gatherings",
        growUrl: `${SITE}/circle/romsey/grow`,
      },
      w,
    ),
    walkEnding: walkEndingEmail(
      {
        circle: "Mill Road",
        pairNames: "Ade & Jo",
        ending: "after its next gathering (it has held 2 of its 3)",
        months: 3,
        teamUrl: `${SITE}/circle/mill-road/team`,
      },
      w,
    ),
    walkSign: walkSignEmail(
      {
        circle: "Mill Road",
        pairNames: "Ade & Jo",
        signs: ["not-signed-in", "no-date", "quiet", "filling"],
        circleUrl: `${SITE}/circle/mill-road`,
        concernEmail: place.concernEmail,
      },
      w,
    ),
  };
  return EDITABLE_EMAILS.map(([key, title]) => ({
    key,
    title,
    email: emails[key],
  }));
}
