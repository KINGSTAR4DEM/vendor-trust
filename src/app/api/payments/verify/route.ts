import { adminRest, enforceRateLimit, jsonError, verifyUser } from "@/lib/server";
import { unstable_rethrow } from "next/navigation";

type PaymentOrder = {
  reference: string;
  product: string;
  amount_ngn: number;
  currency: string;
  vendor_id: string | null;
  status: string;
};

export async function GET(request: Request) {
  try {
    const user = await verifyUser(request);
    if (!(await enforceRateLimit(request, "payment-verify", 12, 3600, user.id))) {
      return Response.json({ error: "Too many payment verification attempts. Try again later." }, { status: 429 });
    }
    const reference = new URL(request.url).searchParams.get("reference") ?? "";
    if (!/^vt_[0-9a-f-]{36}$/i.test(reference)) return Response.json({ error: "Invalid payment reference." }, { status: 400 });
    const orders = await adminRest(`payment_orders?reference=eq.${encodeURIComponent(reference)}&user_id=eq.${user.id}&select=reference,product,amount_ngn,currency,vendor_id,status&limit=1`) as PaymentOrder[];
    const order = orders[0];
    if (!order) return Response.json({ error: "This payment reference does not belong to your account." }, { status: 404 });
    if (order.status === "paid") {
      return Response.json({ status: "paid", product: order.product, vendorId: order.vendor_id });
    }
    if (order.status !== "pending") return Response.json({ status: order.status, product: order.product, vendorId: order.vendor_id });

    const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
    if (!paystackSecret) throw new Error("Payment verification is not configured.");
    const verifyResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${paystackSecret}` },
      cache: "no-store",
    });
    const payload = (await verifyResponse.json()) as {
      status?: boolean;
      message?: string;
      data?: { reference?: string; status?: string; amount?: number; currency?: string; id?: number };
    };
    if (!verifyResponse.ok || !payload.status || !payload.data) {
      console.error("Paystack verification request failed:", verifyResponse.status, payload.message ?? "");
      return Response.json({ error: "We couldn't verify this payment yet. Please retry shortly." }, { status: 502 });
    }
    if (payload.data.reference !== order.reference || payload.data.currency !== order.currency || payload.data.amount !== order.amount_ngn * 100) {
      console.error("Paystack verification amount or reference mismatch:", reference);
      return Response.json({ error: "Payment details did not match this purchase." }, { status: 400 });
    }
    if (payload.data.status !== "success") {
      return Response.json({ status: payload.data.status ?? "pending", product: order.product, vendorId: order.vendor_id });
    }
    const completed = await adminRest("rpc/complete_payment", {
      method: "POST",
      body: JSON.stringify({ payment_reference: reference, gateway_transaction_id: String(payload.data.id ?? "") }),
    });
    if (completed !== true) throw new Error("Payment completion could not be confirmed.");
    return Response.json({ status: "paid", product: order.product, vendorId: order.vendor_id });
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Error && /session|sign in/i.test(error.message)) return jsonError(error, 401);
    console.error("Payment verification failed:", error);
    return Response.json({ error: "We couldn't verify your payment. Please try again shortly." }, { status: 503 });
  }
}
