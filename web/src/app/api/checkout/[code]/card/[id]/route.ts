import { ApiError } from "@/lib/api";
import { getCheckoutAuthorization } from "@/lib/credit";
import { getCheckout } from "@/lib/kinko";
import { normalizePaymentCode } from "@/lib/payment-code";
import { safeExternalUrl } from "@/lib/redirects";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** The checkout page polls this while the customer answers in their Kinko app. */
export async function GET(_req: Request, ctx: RouteContext<"/api/checkout/[code]/card/[id]">) {
  const { code: raw, id } = await ctx.params;
  const code = normalizePaymentCode(raw);
  if (!code) return Response.json({ error: "invalid_payment_code" }, { status: 422 });

  try {
    const { status } = await getCheckoutAuthorization(code, id);
    const redirectTo = status === "approved" ? safeExternalUrl((await getCheckout(code)).success_redirect_url) : null;
    return Response.json({ status, redirectTo }, NO_STORE);
  } catch (err) {
    const status = err instanceof ApiError && err.status < 500 ? err.status : 502;
    return Response.json({ error: "unavailable" }, { status });
  }
}
