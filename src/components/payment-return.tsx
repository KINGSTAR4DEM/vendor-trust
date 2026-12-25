"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type CheckResult = {
  name: string;
  handle: string;
  status: string;
  score: number;
  reports: number;
  publicReports?: Array<{
    id: string;
    description: string;
    createdAt: string;
    vendorReply: { body: string; createdAt: string } | null;
  }>;
};

type Verification = { status?: string; product?: string; vendorId?: string | null; error?: string };

export default function PaymentReturn({ reference }: { reference: string }) {
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState<"checking" | "paid" | "pending" | "error">("checking");
  const [message, setMessage] = useState("");
  const [checkResult, setCheckResult] = useState<CheckResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (!reference) {
        setStatus("error");
        setMessage("This return link is missing its payment reference. Check your Paystack receipt or return to the app.");
        return;
      }
      let accessToken = "";
      try {
        const raw = window.sessionStorage.getItem("vendor-trust-session");
        if (raw) accessToken = (JSON.parse(raw) as { access_token?: string }).access_token ?? "";
      } catch {
        window.sessionStorage.removeItem("vendor-trust-session");
      }
      if (!accessToken) {
        setStatus("error");
        setMessage("Sign in again in this browser to verify your payment. The payment itself is still checked securely on the server.");
        return;
      }
      try {
        const response = await fetch(`/api/payments/verify?reference=${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        });
        const result = (await response.json()) as Verification;
        if (!response.ok) throw new Error(result.error ?? "Payment verification failed.");
        if (result.status !== "paid") {
          setStatus("pending");
          setMessage("Paystack has not confirmed this payment yet. Wait a moment and verify again.");
          return;
        }
        if (result.product === "check" && result.vendorId) {
          const checkResponse = await fetch(`/api/vendors/${result.vendorId}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: "no-store",
          });
          const checkData = (await checkResponse.json()) as { vendor?: CheckResult; error?: string };
          if (!checkResponse.ok || !checkData.vendor) throw new Error(checkData.error ?? "Your check was paid, but its profile could not be loaded.");
          if (!cancelled) setCheckResult(checkData.vendor);
        }
        if (!cancelled) {
          setMessage("Paystack verified your payment and the server unlocked the purchase.");
          setStatus("paid");
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : "We couldn't verify the payment yet.");
          setStatus("error");
        }
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [reference, retry]);

  return (
    <main className="return-page">
      <div className="return-card">
        <span className={`return-mark ${status === "error" ? "return-error" : ""}`}>{status === "paid" ? "✓" : status === "error" ? "!" : "…"}</span>
        <span className="section-kicker">SECURE PAYMENT RETURN</span>
        <h1>{status === "paid" ? "Payment confirmed." : status === "pending" ? "Still confirming your payment." : status === "error" ? "We couldn't confirm that yet." : "We’re confirming your payment."}</h1>
        <p>{message || "Paystack is verifying your transaction. This page alone is not proof of payment."}</p>
        {status === "paid" && checkResult && <section className="paid-check-result"><span className="section-kicker">24-HOUR VENDOR CHECK · {checkResult.status === "verified" ? "VERIFIED IDENTITY" : "NOT VERIFIED"}</span><h2>{checkResult.name}</h2><p>{checkResult.handle} · community trust score {checkResult.score} · {checkResult.reports} moderated reports</p>{checkResult.publicReports?.length ? checkResult.publicReports.map((report) => <article className="public-report" key={report.id}><span className="allegation-label">COMMUNITY REPORT · ALLEGATION, NOT A FINDING</span><p>{report.description}</p><time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleDateString("en-NG")}</time>{report.vendorReply && <div className="vendor-reply"><strong>Vendor reply</strong><p>{report.vendorReply.body}</p></div>}</article>) : <p>No moderated reports are attached to this profile. That is not a guarantee of safety.</p>}<p className="form-footnote">Read the full context before deciding. A score is not a finding or guarantee.</p></section>}
        {(status === "pending" || status === "error") && <button className="outline-button return-button" type="button" onClick={() => { setStatus("checking"); setMessage(""); setRetry((value) => value + 1); }}>Verify again</button>}
        <Link className="primary-button return-button" href="/">Return to Vendor Trust</Link>
        <p className="form-footnote">Payments are verified server-side against Paystack and signed webhooks. Never share your password or one-time code.</p>
      </div>
    </main>
  );
}
