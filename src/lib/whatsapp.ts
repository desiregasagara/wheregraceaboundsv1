// "Send on WhatsApp" for a guest with a phone number: a link that opens
// WhatsApp on the Pair's phone with the message already written (the same
// words as the email), for the Pair to check and send themselves. Nothing
// is sent by the site, so there's no WhatsApp account or cost to run.

/** Country calling codes for local numbers ("07700 900123" in GB). */
const CALLING_CODES: Record<string, string> = {
  GB: "44",
  IE: "353",
  US: "1",
  CA: "1",
  AU: "61",
  NZ: "64",
  NG: "234",
  GH: "233",
  KE: "254",
  UG: "256",
  TZ: "255",
  RW: "250",
  ZM: "260",
  ZW: "263",
  MW: "265",
  ZA: "27",
  BI: "257",
  CD: "243",
  CM: "237",
  FR: "33",
  DE: "49",
  NL: "31",
  BE: "32",
  ES: "34",
  PT: "351",
  IT: "39",
  IN: "91",
};

/**
 * A phone number as WhatsApp wants it, with its country code and digits only
 * ("447700900123"), or null if it can't tell: a number starting + or 00 is
 * taken as written; a local one (starting 0) gets the Circle's country code.
 */
export function whatsappNumber(phone: string, country: string): string | null {
  const raw = phone.trim();
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) {
    // As written.
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && CALLING_CODES[country]) {
    digits = CALLING_CODES[country] + digits.slice(1);
  } else if (digits.length < 11) {
    return null;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** A link that opens WhatsApp to that number with the message written. */
export const whatsappLink = (number: string, text: string) =>
  `https://wa.me/${number}?text=${encodeURIComponent(text.trim())}`;
