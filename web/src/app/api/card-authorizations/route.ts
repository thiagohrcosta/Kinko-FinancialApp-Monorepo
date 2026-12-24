import { unstable_rethrow } from "next/navigation";
import { ApiError } from "@/lib/api";
import { listCardAuthorizations } from "@/lib/credit";
import { secondsUntil } from "@/lib/credit-text";
import { getToken } from "@/lib/session";

/** The dashboard polls this to ask the card's owner to authorize a purchase. */
export async function GET() {
  if (!(await getToken())) return Response.json({ error: "authentication_required" }, { status: 401 });

  try {
    const { has_card, data } = await listCardAuthorizations();
    const [latest] = data;
    const now = Date.now();
    return Response.json(
      {
        hasCard: has_card,
        // Seconds instead of a timestamp: the customer's clock may be wrong.
        authorization: latest
          ? { ...latest, secondsLeft: secondsUntil(latest.code ? latest.code_expires_at : latest.approval_expires_at, now) }
          : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    unstable_rethrow(err);
    return Response.json({ error: "unavailable" }, { status: err instanceof ApiError && err.status < 500 ? err.status : 502 });
  }
}
