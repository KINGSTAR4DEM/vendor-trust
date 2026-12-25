import { randomUUID } from "node:crypto";
import { adminRest, backendEnv, enforceRateLimit, jsonError, verifyUser } from "@/lib/server";

const plans = {
  check: { amount: 300, description: "Vendor Trust quick check" },
  verified_vendor: { amount: 5000, description: "Vendor Trust verified vendor — monthly" },
  business: { amount: 15000, description: "Vendor Trust business plan — monthly" },
} as const;

export async function POST(request: Request) {
  let userId = "";
  try {
    const user = await verifyUser(request);
    userId = user.id;
    if (!(await enforceRateLimit(request, "payment-initialize", 8, 3600, user.id))) {
      return Response.json({ error: "Too many checkout attempts. Try again later." }, { status: 429 });
    }
    const body = (await request.json()) as { product?: unknown; idempotencyKey?: unknown; vendorId?: unknown };
    if (typeof body.product !== "string" || !(body.product in plans)) return Response.json({ error: "Choose a valid Vendor Trust plan." }, { status: 400 });
    if (typeof body.idempotencyKey !== "string" || !/^[0-9a-f-]{36}$/i.test(body.idempotencyKey)) {
      return Response.json({ error: "Refresh checkout and try again." }, { status: 400 });
    }
    const product = body.product as keyof typeof plans;
    const plan = plans[product];
    const vendorId = typeof body.vendorId === "string" && /^[0-9a-f-]{36}$/i.test(body.vendorId) ? body.vendorId : null;
    if (product === "verified_vendor" && !vendorId) {
      return Response.json({ error: "Submit a vendor profile before choosing the verification plan." }, { status: 400 });
    }
    if (product === "check" && !vendorId) {
      return Response.json({ error: "Choose an active vendor profile before purchasing a check." }, { status: 400 });
    }
    const { url, serviceKey } = backendEnv();
    const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
    if (!paystackSecret || !appUrl) throw new Error("Payment setup is incomplete.");
    if (product === "check" && vendorId) {
      const publicProfiles = await adminRest(`vendors?id=eq.${vendorId}&status=eq.active&select=id&limit=1`) as Array<{ id: string }>;
      if (!publicProfiles.length) return Response.json({ error: "This vendor profile is not available for a paid check." }, { status: 404 });
    }
    if (product === "verified_vendor" && vendorId) {
      const ownedProfiles = await adminRest(`vendors?id=eq.${vendorId}&owner_id=eq.${user.id}&select=id&limit=1`) as Array<{ id: string }>;
      if (!ownedProfiles.length) return Response.json({ error: "Only the vendor profile owner can purchase verification." }, { status: 403 });
    }
    const existingResponse = await fetch(`${url}/rest/v1/payment_orders?user_id=eq.${encodeURIComponent(user.id)}&idempotency_key=eq.${encodeURIComponent(body.idempotencyKey)}&select=reference,authorization_url,status,product,amount_ngn,vendor_id&limit=1`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, cache: "no-store",
    });
    if (!existingResponse.ok) throw new Error("Could not look up the checkout request.");
    const existing = (await existingResponse.json()) as Array<{ reference: string; authorization_url: string | null; status: string; product: string; amount_ngn: number; vendor_id: string | null }>;
    let reference: string;
    if (existing.length) {
      if (existing[0].product !== product || existing[0].amount_ngn !== plan.amount || existing[0].vendor_id !== vendorId) {
        return Response.json({ error: "This checkout key is already assigned to a different purchase. Refresh and try again." }, { status: 409 });
      }
      if (existing[0].authorization_url) return Response.json({ authorizationUrl: existing[0].authorization_url });
      if (existing[0].status !== "failed") {
        return Response.json({ error: "Checkout is already starting. Please wait a moment and retry." }, { status: 409 });
      }
      reference = existing[0].reference;
      await adminRest(`payment_orders?reference=eq.${encodeURIComponent(reference)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "pending" }),
      });
    } else {
      reference = `vt_${randomUUID()}`;
      try {
        await adminRest("payment_orders", {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            user_id: user.id,
            vendor_id: vendorId,
            product,
            amount_ngn: plan.amount,
            currency: "NGN",
            reference,
            idempotency_key: body.idempotencyKey,
            status: "pending",
          }),
        });
      } catch (error) {
        if (error instanceof Error && /duplicate|unique/i.test(error.message)) {
          return Response.json({ error: "Checkout is already starting. Please retry in a moment." }, { status: 409 });
        }
        throw error;
      }
    }

    const paystackResponse = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${paystackSecret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: user.email,
        amount: plan.amount * 100,
        currency: "NGN",
        reference,
        callback_url: `${appUrl}/payment/return`,
        metadata: { user_id: user.id, product, custom_fields: [{ display_name: "Plan", variable_name: "plan", value: product }] },
      }),
      cache: "no-store",
    });
    const payload = (await paystackResponse.json()) as { status?: boolean; message?: string; data?: { authorization_url?: string; access_code?: string } };
    if (!paystackResponse.ok || !payload.status || !payload.data?.authorization_url) {
      await adminRest(`payment_orders?reference=eq.${encodeURIComponent(reference)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "failed" }),
      });
      console.error("Paystack initialization failed:", payload.message ?? paystackResponse.status);
      return Response.json({ error: "Secure checkout couldn't start. Please try again shortly." }, { status: 502 });
    }
    await adminRest(`payment_orders?reference=eq.${encodeURIComponent(reference)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ authorization_url: payload.data.authorization_url }),
    });
    return Response.json({ authorizationUrl: payload.data.authorization_url });
  } catch (error) {
    if (error instanceof Error && /session|sign in/i.test(error.message)) return jsonError(error, 401);
    console.error("Payment initialization failed:", { userId, error });
    return Response.json({ error: "We couldn't start checkout. Check your payment configuration and try again." }, { status: 503 });
  }
}
