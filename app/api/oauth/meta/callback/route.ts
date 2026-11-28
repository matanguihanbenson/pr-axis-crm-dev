import { handleRedirectCallback } from "@/lib/oauth/callback";

/** One Meta callback for Facebook and WhatsApp; the state names the provider. */
export async function GET(request: Request) {
  const provider = new URL(request.url).searchParams.get("provider") ?? "facebook";
  return handleRedirectCallback(request, provider === "whatsapp" ? "whatsapp" : "facebook");
}
