// Form submissions are emailed to this inbox by FormSubmit (https://formsubmit.co).
// The very first submission triggers a one-time "Activate form" email to this
// address; nothing is delivered until that link is clicked. After activating,
// FormSubmit offers a random alias you can paste here instead of the address
// to keep it out of the page source.
const FORM_ENDPOINT = "https://formsubmit.co/ajax/wgaworshipnights@gmail.com";

export async function sendForm(
  subject: string,
  fields: Record<string, string>,
): Promise<void> {
  const res = await fetch(FORM_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ _subject: subject, _template: "table", ...fields }),
  });
  const data = (await res.json().catch(() => ({}))) as { success?: unknown };
  if (!res.ok || String(data.success) !== "true") {
    throw new Error(`Form submission failed (status ${res.status})`);
  }
}
