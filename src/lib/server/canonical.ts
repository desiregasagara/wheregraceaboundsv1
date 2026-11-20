// Sends every visitor to the one real address, https://www.wheregraceabounds.com.
const CANONICAL_HOST = "www.wheregraceabounds.com";
const BARE_HOST = "wheregraceabounds.com";

/** The www address, if the request is for the bare domain or plain http. */
export function canonicalRedirect(request: Request): string | null {
  const url = new URL(request.url);
  if (
    url.hostname === BARE_HOST ||
    (url.hostname === CANONICAL_HOST && url.protocol === "http:")
  ) {
    url.hostname = CANONICAL_HOST;
    url.protocol = "https:";
    return url.href;
  }
  return null;
}
