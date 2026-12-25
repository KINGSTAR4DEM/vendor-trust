import { adminRest, enforceRateLimit, jsonError, verifyUser } from "@/lib/server";

export async function POST(request: Request) {
  try {
    const user = await verifyUser(request);
    if (!(await enforceRateLimit(request, "submit-report", 5, 3600, user.id))) {
      return Response.json({ error: "You have reached the report limit for now. Try again later." }, { status: 429 });
    }
    const body = (await request.json()) as { vendorName?: unknown; description?: unknown; evidencePath?: unknown };
    const vendorName = typeof body.vendorName === "string" ? body.vendorName.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const evidencePath = typeof body.evidencePath === "string" ? body.evidencePath : "";
    if (vendorName.length < 2 || vendorName.length > 120) return Response.json({ error: "Enter a vendor name between 2 and 120 characters." }, { status: 400 });
    if (description.length < 30 || description.length > 1800) return Response.json({ error: "Describe what happened in 30–1,800 characters." }, { status: 400 });
    if (!evidencePath.startsWith(`${user.id}/`) || evidencePath.includes("..") || evidencePath.length > 220) {
      return Response.json({ error: "Upload evidence to your private evidence folder before submitting." }, { status: 400 });
    }
    await adminRest("reports", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        submitted_by: user.id,
        vendor_name_claimed: vendorName,
        description,
        evidence_path: evidencePath,
        moderation_state: "pending",
      }),
    });
    return Response.json({ status: "pending" }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && /session|sign in/i.test(error.message)) return jsonError(error, 401);
    console.error("Report submission failed:", error);
    return Response.json({ error: "We couldn't submit your report. Check the setup and try again." }, { status: 503 });
  }
}
