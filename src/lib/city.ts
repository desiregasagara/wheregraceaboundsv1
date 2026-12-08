// Cities are typed freely ("Cambridge", "cambridge, UK", "Cambridge "), so
// they're matched on a simplified key.

const COUNTRY_SUFFIX =
  /,?\s*(uk|u\.k\.|united kingdom|england|scotland|wales|northern ireland|gb|great britain)$/;

/** The key a city is matched on, e.g. "Cambridge, UK" → "cambridge". */
export function cityKey(city: string): string {
  return city
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // é → e
    .toLowerCase()
    .trim()
    .replace(COUNTRY_SUFFIX, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
