import { createHmac } from "node:crypto";
import { adminRest, backendEnv, enforceRateLimit, jsonError, verifyUser } from "@/lib/server";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 120);
  if (!query || query.length < 2) return Response.json({ vendors: [] });
  try {
    if (!(await enforceRateLimit(request, "vendor-search", 30, 60))) {
      return Response.json({ error: "Too many searches right now. Try again in a minute." }, { status: 429 });
    }
    const { identifierHashSecret } = backendEnv();
    if (!identifierHashSecret) return Response.json({ error: "Vendor search is not fully configured." }, { status: 503 });
    const normalized = query.toLowerCase().replace(/[^a-z0-9]/g, "");
    const identifierHash = createHmac("sha256", identifierHashSecret).update(normalized).digest("hex");
    const records = await adminRest("rpc/search_vendors", {
      method: "POST",
      body: JSON.stringify({ search_query: query, identifier_hash: identifierHash }),
    }) as Array<{
      id: string;
      display_name: string;
      instagram_handle: string | null;
      category: string | null;
      location: string | null;
      trust_score: number | null;
      verified: boolean;
      reports_count: number;
      short_description: string | null;
    }>;
    const vendors = records.map((record, index) => {
      const name = record.display_name;
      const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      return {
        id: record.id,
        name,
        handle: record.instagram_handle ?? "Business profile",
        category: record.category ?? "Other",
        location: record.location ?? "Nigeria",
        initials: initials || "VT",
        color: ["lilac", "peach", "mint"][index % 3],
        score: record.trust_score ?? 0,
        reports: record.reports_count,
        status: record.verified ? "verified" : "community",
        description: record.short_description ?? "",
      };
    });
    return Response.json({ vendors });
  } catch (error) {
    console.error("Vendor search failed:", error);
    return Response.json({ error: "Vendor search is temporarily unavailable. Try again shortly." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await verifyUser(request);
    if (!(await enforceRateLimit(request, "create-vendor-profile", 5, 86400, user.id))) {
      return Response.json({ error: "Too many profile submissions. Try again later." }, { status: 429 });
    }
    const body = (await request.json()) as {
      displayName?: unknown;
      instagramHandle?: unknown;
      category?: unknown;
      location?: unknown;
      shortDescription?: unknown;
      phone?: unknown;
      accountName?: unknown;
      accountNumber?: unknown;
    };
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
    const instagramHandle = typeof body.instagramHandle === "string" ? body.instagramHandle.trim().replace(/^@/, "") : "";
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const location = typeof body.location === "string" ? body.location.trim() : "";
    const shortDescription = typeof body.shortDescription === "string" ? body.shortDescription.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.replace(/\D/g, "") : "";
    const accountName = typeof body.accountName === "string" ? body.accountName.trim() : "";
    const accountNumber = typeof body.accountNumber === "string" ? body.accountNumber.replace(/\D/g, "") : "";
    if (displayName.length < 2 || displayName.length > 120) return Response.json({ error: "Enter a business name between 2 and 120 characters." }, { status: 400 });
    if (instagramHandle && !/^[a-zA-Z0-9._]{2,30}$/.test(instagramHandle)) return Response.json({ error: "Enter a valid Instagram username without the @." }, { status: 400 });
    if (category.length > 80 || location.length > 100 || shortDescription.length > 500) return Response.json({ error: "One of the profile fields is too long." }, { status: 400 });
    if (body.phone && (phone.length < 7 || phone.length > 15)) return Response.json({ error: "Enter a valid phone number." }, { status: 400 });
    if (accountName.length > 120) return Response.json({ error: "Bank account name is too long." }, { status: 400 });
    if (body.accountNumber && (accountNumber.length < 8 || accountNumber.length > 16)) return Response.json({ error: "Enter a valid bank account number." }, { status: 400 });
    const { identifierHashSecret } = backendEnv();
    if (!identifierHashSecret) return Response.json({ error: "Identifier privacy is not configured. Try again later." }, { status: 503 });
    const vendorRows = await adminRest("vendors", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        owner_id: user.id,
        display_name: displayName,
        instagram_handle: instagramHandle || null,
        category: category || null,
        location: location || null,
        short_description: shortDescription || null,
        status: "pending",
      }),
    }) as Array<{ id: string }>;
    const vendorId = vendorRows[0]?.id;
    if (!vendorId) throw new Error("Profile was not created.");
    const normalizedValues = [
      ...(instagramHandle ? [{ kind: "instagram", value: instagramHandle }] : []),
      ...(phone ? [{ kind: "phone", value: phone }] : []),
      ...(accountName ? [{ kind: "account_name", value: accountName }] : []),
      ...(accountNumber ? [{ kind: "bank_account", value: accountNumber }] : []),
      { kind: "business_name", value: displayName },
    ];
    const identifiers = normalizedValues.map(({ kind, value }) => ({
      vendor_id: vendorId,
      kind,
      normalized_hash: createHmac("sha256", identifierHashSecret)
        .update(value.toLowerCase().replace(/[^a-z0-9]/g, ""))
        .digest("hex"),
      display_hint: kind === "phone" || kind === "bank_account" ? `••••${value.slice(-4)}` : null,
    }));
    try {
      await adminRest("vendor_identifiers", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify(identifiers),
      });
    } catch (error) {
      await adminRest(`vendors?id=eq.${encodeURIComponent(vendorId)}`, { method: "DELETE" }).catch((cleanupError: unknown) => {
        console.error("Vendor profile rollback failed:", cleanupError);
      });
      throw error;
    }
    return Response.json({ id: vendorId, status: "pending" }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && /session|sign in/i.test(error.message)) return jsonError(error, 401);
    console.error("Vendor profile submission failed:", error);
    return Response.json({ error: "We couldn't submit your vendor profile. Check the setup and try again." }, { status: 503 });
  }
}
