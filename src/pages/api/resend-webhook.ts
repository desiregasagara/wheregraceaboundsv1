// Resend calls this when an email is delivered, delayed, bounces or is marked
// as spam (src/lib/server/resend-webhook.ts). Set up in Resend → Webhooks,
// pointing at https://<site>/api/resend-webhook, with its signing secret saved
// as the Worker secret RESEND_WEBHOOK_SECRET.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { placeDeps } from "../../lib/server/requests";
import {
  recordEvent,
  verifyWebhook,
  type WebhookEvent,
} from "../../lib/server/resend-webhook";

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  const secret = env.RESEND_WEBHOOK_SECRET;
  if (!secret) return new Response("Not set up", { status: 503 });
  const body = await request.text();
  const genuine = await verifyWebhook(
    secret,
    {
      id: request.headers.get("svix-id"),
      timestamp: request.headers.get("svix-timestamp"),
      signature: request.headers.get("svix-signature"),
    },
    body,
    new Date(),
  );
  if (!genuine) return new Response("Bad signature", { status: 401 });
  let event: WebhookEvent;
  try {
    event = JSON.parse(body) as WebhookEvent;
  } catch {
    return new Response("Bad body", { status: 400 });
  }
  await recordEvent(placeDeps(locals), event);
  return new Response("OK");
};
