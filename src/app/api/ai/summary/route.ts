import { enforceRateLimit } from "@/lib/server";

type Summary = { public_report_count: number; vendor_reply_count: number };

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const vendorId = (await request.json().catch(() => null) as { vendorId?: unknown } | null)?.vendorId;
  if (typeof vendorId !== "string" || !/^[0-9a-f-]{36}$/i.test(vendorId)) {
    return Response.json({ error: "Choose a valid vendor profile." }, { status: 400 });
  }
  if (!url || !anonKey) return Response.json({ error: "Vendor summary is unavailable." }, { status: 503 });
  try {
    if (!(await enforceRateLimit(request, "ai-summary", 10, 3600))) {
      return Response.json({ error: "Too many summaries requested. Try again later." }, { status: 429 });
    }
    const summaryResponse = await fetch(`${url}/rest/v1/rpc/public_vendor_summary`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ target_vendor_id: vendorId }),
      cache: "no-store",
    });
    if (!summaryResponse.ok) return Response.json({ error: "No public vendor summary is available." }, { status: 404 });
    const summaries = (await summaryResponse.json()) as Summary[];
    if (!summaries.length) return Response.json({ error: "No public vendor summary is available." }, { status: 404 });
    const summary = summaries[0];
    const safeSummary = {
      publicReportCount: Math.max(0, Math.min(10000, Number(summary.public_report_count) || 0)),
      vendorReplyCount: Math.max(0, Math.min(10000, Number(summary.vendor_reply_count) || 0)),
    };
    const prompt = `In 2 short, neutral sentences, summarize these aggregate counts only. Do not infer guilt, safety, fraud, or intent. Remind readers a report is an allegation, and the vendor can reply. Do not mention that you are an AI. Counts: ${JSON.stringify(safeSummary)}`;
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const model = encodeURIComponent(process.env.GEMINI_MODEL || "gemini-2.5-flash");
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 130 } }),
          cache: "no-store",
        });
        if (response.ok) {
          const result = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
          const text = result.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
          if (text) return Response.json({ summary: text, disclaimer: "AI-generated summary of public, moderated counts—not a finding or recommendation." });
        } else {
          console.error("Gemini summary unavailable:", response.status);
        }
      } catch (error) {
        console.error("Gemini summary request failed:", error);
      }
    }
    const openaiKey = process.env.OPENAI_API_KEY;
    if (openaiKey) {
      try {
        const response = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-4o", temperature: 0.2, max_tokens: 130, messages: [{ role: "user", content: prompt }] }),
          cache: "no-store",
        });
        if (response.ok) {
          const result = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
          const text = result.choices?.[0]?.message?.content?.trim();
          if (text) return Response.json({ summary: text, disclaimer: "AI-generated summary of public, moderated counts—not a finding or recommendation." });
        } else {
          console.error("OpenAI fallback unavailable:", response.status);
        }
      } catch (error) {
        console.error("OpenAI fallback request failed:", error);
      }
    }
    return Response.json({ error: "AI summaries are temporarily unavailable. Review the public report count and vendor reply directly." }, { status: 503 });
  } catch (error) {
    console.error("AI summary request failed:", error);
    return Response.json({ error: "AI summary is temporarily unavailable." }, { status: 503 });
  }
}
