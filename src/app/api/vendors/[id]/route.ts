import { adminRest, enforceRateLimit, verifyUser } from "@/lib/server";

type VendorRow = {
  id: string;
  owner_id: string | null;
  display_name: string;
  instagram_handle: string | null;
  category: string | null;
  location: string | null;
  short_description: string | null;
  verified_at: string | null;
  created_at: string;
};
type ReportRow = { id: string; reason: string; description: string; created_at: string };
type ReplyRow = { report_id: string; body: string; created_at: string };
type VendorSummary = { public_report_count: number; vendor_reply_count: number };

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Choose a valid vendor profile." }, { status: 400 });
  try {
    if (!(await enforceRateLimit(request, "vendor-profile", 60, 60))) {
      return Response.json({ error: "Too many profile requests. Try again shortly." }, { status: 429 });
    }
    const vendors = await adminRest(`vendors?id=eq.${id}&status=eq.active&select=id,owner_id,display_name,instagram_handle,category,location,short_description,verified_at,created_at&limit=1`) as VendorRow[];
    const vendor = vendors[0];
    if (!vendor) return Response.json({ error: "This vendor profile is not available." }, { status: 404 });
    const summaries = await adminRest("rpc/public_vendor_summary", {
      method: "POST",
      body: JSON.stringify({ target_vendor_id: id }),
    }) as VendorSummary[];
    const reportCount = summaries[0]?.public_report_count ?? 0;
    let viewerId: string | null = null;
    let isOwner = false;
    if (request.headers.has("authorization")) {
      try {
        const user = await verifyUser(request);
        viewerId = user.id;
        isOwner = user.id === vendor.owner_id;
      } catch {
        viewerId = null;
      }
    }
    const paidChecks = viewerId && !isOwner
      ? await adminRest(`paid_checks?user_id=eq.${viewerId}&vendor_id=eq.${id}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id&limit=1`) as Array<{ id: string }>
      : [];
    const isUnlocked = isOwner || paidChecks.length > 0;
    let reports: ReportRow[] = [];
    let replies: ReplyRow[] = [];
    if (isUnlocked) {
      [reports, replies] = await Promise.all([
        adminRest(`reports?vendor_id=eq.${id}&moderation_state=eq.approved&select=id,reason,description,created_at&order=created_at.desc&limit=50`) as Promise<ReportRow[]>,
        adminRest(`vendor_replies?vendor_id=eq.${id}&moderation_state=eq.approved&select=report_id,body,created_at&order=created_at.asc`) as Promise<ReplyRow[]>,
      ]);
    }
    const repliesByReport = new Map(replies.map((reply) => [reply.report_id, { body: reply.body, createdAt: reply.created_at }]));
    const publicReports = reports.map((report) => ({
      id: report.id,
      reason: report.reason,
      description: report.description,
      createdAt: report.created_at,
      vendorReply: repliesByReport.get(report.id) ?? null,
    }));
    return Response.json({
      vendor: {
        id: vendor.id,
        name: vendor.display_name,
        handle: vendor.instagram_handle ? `@${vendor.instagram_handle}` : "Business profile",
        category: vendor.category ?? "Other",
        location: vendor.location ?? "Nigeria",
        initials: vendor.display_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "VT",
        color: "mint",
        score: Math.max(0, 100 - reportCount * 10),
        reports: reportCount,
        status: vendor.verified_at ? "verified" : "community",
        description: vendor.short_description ?? "",
        publicReports: isUnlocked ? publicReports : [],
        isOwner,
        isUnlocked,
      },
    });
  } catch (error) {
    console.error("Vendor profile load failed:", error);
    return Response.json({ error: "Vendor profile is temporarily unavailable." }, { status: 503 });
  }
}
