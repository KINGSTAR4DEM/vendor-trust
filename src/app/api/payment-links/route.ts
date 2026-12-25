import { adminRest, enforceRateLimit, jsonError, verifyUser } from "@/lib/server";

type PaymentLinkRow = {
  id: string;
  vendor_id: string | null;
  counterparty_label: string;
  amount_ngn: number;
  description: string;
  due_at: string | null;
  status: string;
  created_at: string;
};
type TimelineRow = { id: string; payment_link_id: string; event_type: string; note: string | null; created_at: string };

export async function GET(request: Request) {
  try {
    const user = await verifyUser(request);
    if (!(await enforceRateLimit(request, "list-payment-links", 60, 3600, user.id))) {
      return Response.json({ error: "Too many payment record requests. Try again later." }, { status: 429 });
    }
    const links = await adminRest(`payment_links?created_by=eq.${user.id}&select=id,vendor_id,counterparty_label,amount_ngn,description,due_at,status,created_at&order=created_at.desc&limit=100`) as PaymentLinkRow[];
    if (!links.length) return Response.json({ trackers: [] });
    const ids = links.map((link) => link.id).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    const events = await adminRest(`dispute_events?payment_link_id=in.(${ids.join(",")})&select=id,payment_link_id,event_type,note,created_at&order=created_at.asc`) as TimelineRow[];
    const eventsByLink = new Map<string, TimelineRow[]>();
    for (const event of events) {
      const current = eventsByLink.get(event.payment_link_id) ?? [];
      current.push(event);
      eventsByLink.set(event.payment_link_id, current);
    }
    return Response.json({
      trackers: links.map((link) => ({
        id: link.id,
        vendorId: link.vendor_id,
        counterpartyLabel: link.counterparty_label,
        amountNgn: link.amount_ngn,
        description: link.description,
        dueAt: link.due_at,
        status: link.status,
        createdAt: link.created_at,
        events: (eventsByLink.get(link.id) ?? []).map((event) => ({
          id: event.id,
          type: event.event_type,
          note: event.note,
          createdAt: event.created_at,
        })),
      })),
    });
  } catch (error) {
    if (error instanceof Error && /session|sign in/i.test(error.message)) return jsonError(error, 401);
    console.error("Payment tracker list failed:", error);
    return Response.json({ error: "We couldn't load your payment records." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await verifyUser(request);
    if (!(await enforceRateLimit(request, "create-payment-link", 20, 3600, user.id))) {
      return Response.json({ error: "Too many payment records. Try again later." }, { status: 429 });
    }
    const body = (await request.json()) as {
      vendorId?: unknown;
      counterpartyLabel?: unknown;
      amountNgn?: unknown;
      description?: unknown;
      dueAt?: unknown;
    };
    const label = typeof body.counterpartyLabel === "string" ? body.counterpartyLabel.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const amount = Number(body.amountNgn);
    const vendorId = typeof body.vendorId === "string" && /^[0-9a-f-]{36}$/i.test(body.vendorId) ? body.vendorId : null;
    const dueAt = typeof body.dueAt === "string" && body.dueAt ? new Date(body.dueAt) : null;
    if (label.length < 2 || label.length > 120) return Response.json({ error: "Enter a counterparty name between 2 and 120 characters." }, { status: 400 });
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000000) return Response.json({ error: "Enter a valid amount in naira." }, { status: 400 });
    if (description.length < 3 || description.length > 500) return Response.json({ error: "Describe the agreed payment in 3–500 characters." }, { status: 400 });
    if (dueAt && (Number.isNaN(dueAt.getTime()) || dueAt.getTime() < Date.now() - 86400000 || dueAt.getTime() > Date.now() + 365 * 86400000)) {
      return Response.json({ error: "Choose a due date within the next 12 months." }, { status: 400 });
    }
    const id = await adminRest("rpc/create_payment_link", {
      method: "POST",
      body: JSON.stringify({
        requester_id: user.id,
        target_vendor_id: vendorId,
        other_party_label: label,
        payment_amount: amount,
        payment_description: description,
        payment_due_at: dueAt?.toISOString() ?? null,
      }),
    });
    if (typeof id !== "string") throw new Error("Payment record was not created.");
    return Response.json({ id, status: "created" }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && /session|sign in/i.test(error.message)) return jsonError(error, 401);
    console.error("Payment tracker creation failed:", error);
    return Response.json({ error: "We couldn't create that payment tracker. Check the setup and try again." }, { status: 503 });
  }
}
