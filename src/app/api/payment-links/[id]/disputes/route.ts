import { adminRest, enforceRateLimit, jsonError, verifyUser } from "@/lib/server";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifyUser(request);
    if (!(await enforceRateLimit(request, "open-payment-dispute", 5, 3600, user.id))) {
      return Response.json({ error: "Too many issue reports. Try again later." }, { status: 429 });
    }
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Choose a valid payment tracker." }, { status: 400 });
    const body = (await request.json()) as { note?: unknown };
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length < 20 || note.length > 1000) return Response.json({ error: "Describe the payment issue in 20–1,000 characters." }, { status: 400 });
    const result = await adminRest("rpc/open_payment_dispute", {
      method: "POST",
      body: JSON.stringify({ target_link_id: id, requester_id: user.id, issue_note: note }),
    });
    if (result !== true) return Response.json({ error: "This tracker is unavailable or you do not have permission to update it." }, { status: 404 });
    return Response.json({ status: "disputed" });
  } catch (error) {
    if (error instanceof Error && /session|sign in/i.test(error.message)) return jsonError(error, 401);
    console.error("Payment issue submission failed:", error);
    return Response.json({ error: "We couldn't update that tracker. Check the setup and try again." }, { status: 503 });
  }
}
