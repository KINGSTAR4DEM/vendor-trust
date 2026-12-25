import { adminRest, enforceRateLimit, jsonError, verifyUser } from "@/lib/server";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifyUser(request);
    if (!(await enforceRateLimit(request, "vendor-reply", 10, 3600, user.id))) {
      return Response.json({ error: "Too many replies. Try again later." }, { status: 429 });
    }
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Choose a valid vendor profile." }, { status: 400 });
    const body = (await request.json()) as { reportId?: unknown; reply?: unknown };
    const reportId = typeof body.reportId === "string" ? body.reportId : "";
    const reply = typeof body.reply === "string" ? body.reply.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(reportId)) return Response.json({ error: "Choose a valid report." }, { status: 400 });
    if (reply.length < 10 || reply.length > 1200) return Response.json({ error: "Write a reply between 10 and 1,200 characters." }, { status: 400 });
    const vendors = await adminRest(`vendors?id=eq.${id}&owner_id=eq.${user.id}&status=eq.active&select=id&limit=1`) as Array<{ id: string }>;
    if (!vendors.length) return Response.json({ error: "Only the listed vendor can reply to this profile." }, { status: 403 });
    const reports = await adminRest(`reports?id=eq.${reportId}&vendor_id=eq.${id}&moderation_state=eq.approved&select=id&limit=1`) as Array<{ id: string }>;
    if (!reports.length) return Response.json({ error: "That public report is not available for a reply." }, { status: 404 });
    await adminRest("vendor_replies", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        report_id: reportId,
        vendor_id: id,
        author_id: user.id,
        body: reply,
        moderation_state: "pending",
      }),
    });
    return Response.json({ status: "pending_review" }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && /session|sign in/i.test(error.message)) return jsonError(error, 401);
    if (error instanceof Error && /duplicate|unique/i.test(error.message)) {
      return Response.json({ error: "A reply for this report is already awaiting review." }, { status: 409 });
    }
    console.error("Vendor reply submission failed:", error);
    return Response.json({ error: "We couldn't submit your reply. Check the setup and try again." }, { status: 503 });
  }
}
