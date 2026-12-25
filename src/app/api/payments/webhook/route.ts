import { createHmac, timingSafeEqual } from "node:crypto";
import { adminRest, backendEnv } from "@/lib/server";

export async function POST(request: Request) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return Response.json({ error: "Webhook is not configured." }, { status: 503 });
  const signature = request.headers.get("x-paystack-signature");
  const rawBody = await request.text();
  if (!signature || !/^[a-f0-9]{128}$/i.test(signature)) return Response.json({ error: "Invalid signature." }, { status: 401 });
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const supplied = Buffer.from(signature, "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return Response.json({ error: "Invalid signature." }, { status: 401 });
  }

  try {
    const event = JSON.parse(rawBody) as {
      event?: string;
      data?: { reference?: string; status?: string; amount?: number; currency?: string; id?: number };
    };
    if (event.event !== "charge.success" || !event.data?.reference || event.data.status !== "success") {
      return Response.json({ received: true });
    }
    const { url, serviceKey } = backendEnv();
    const reference = event.data.reference;
    const lookup = await fetch(`${url}/rest/v1/payment_orders?reference=eq.${encodeURIComponent(reference)}&select=id,amount_ngn,currency,status&limit=1`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, cache: "no-store",
    });
    if (!lookup.ok) throw new Error("Could not verify the payment order.");
    const rows = (await lookup.json()) as Array<{ id: string; amount_ngn: number; currency: string; status: string }>;
    if (!rows.length) return Response.json({ error: "Unknown payment reference." }, { status: 404 });
    const order = rows[0];
    if (event.data.currency !== order.currency || event.data.amount !== order.amount_ngn * 100) {
      console.error("Paystack amount or currency did not match order:", reference);
      return Response.json({ error: "Payment amount mismatch." }, { status: 400 });
    }
    if (order.status === "paid") return Response.json({ received: true });
    const result = await adminRest("rpc/complete_payment", {
      method: "POST",
      body: JSON.stringify({ payment_reference: reference, gateway_transaction_id: String(event.data.id ?? "") }),
    });
    if (result !== true) throw new Error("Payment completion could not be confirmed.");
    return Response.json({ received: true });
  } catch (error) {
    console.error("Paystack webhook processing failed:", error);
    return Response.json({ error: "Webhook processing failed. Paystack can safely retry this event." }, { status: 500 });
  }
}
