import { handleRedirectCallback } from "@/lib/oauth/callback";

export async function GET(request: Request) {
  return handleRedirectCallback(request, "google");
}
