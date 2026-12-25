"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";

type Vendor = {
  id: string;
  name: string;
  handle: string;
  category: string;
  initials: string;
  color: string;
  score: number;
  reports: number;
  status: "sample" | "verified" | "community";
  location: string;
  description: string;
  publicReports?: PublicReport[];
  isOwner?: boolean;
  isUnlocked?: boolean;
};

type PublicReport = {
  id: string;
  reason: string;
  description: string;
  createdAt: string;
  vendorReply: { body: string; createdAt: string } | null;
};

type PaymentTracker = {
  id: string;
  vendorId: string | null;
  counterpartyLabel: string;
  amountNgn: number;
  description: string;
  dueAt: string | null;
  status: string;
  createdAt: string;
  events: { id: string; type: string; note: string | null; createdAt: string }[];
};

type AuthSession = { access_token: string; user: { id: string; email: string } };
type Modal = "report" | "signin" | "plans" | "profile" | "tracker" | "trackers" | "claim" | "reply" | null;

const sampleVendors: Vendor[] = [
  { id: "sample-1", name: "Ada's Closet", handle: "@adascloset.ng", category: "Fashion", initials: "AC", color: "lilac", score: 92, reports: 0, status: "sample", location: "Lagos, Nigeria", description: "Sample vendor profile for preview only. This is not a real trust assessment." },
  { id: "sample-2", name: "Koko Gadgets", handle: "@kokogadgets", category: "Electronics", initials: "KG", color: "peach", score: 78, reports: 0, status: "sample", location: "Abuja, Nigeria", description: "Sample vendor profile for preview only. This is not a real trust assessment." },
  { id: "sample-3", name: "Nneka Beauty Hub", handle: "@nnekabeautyhub", category: "Beauty", initials: "NB", color: "mint", score: 86, reports: 0, status: "sample", location: "Port Harcourt, Nigeria", description: "Sample vendor profile for preview only. This is not a real trust assessment." },
];

const categories = ["All vendors", "Fashion", "Electronics", "Beauty", "Home & living"];
const planOptions = [
  { title: "Quick check", price: "₦300", period: "one check", detail: "A clear, moderated vendor check before you pay.", action: "Check a vendor", featured: false },
  { title: "Verified vendor", price: "₦5,000", period: "per month", detail: "Verification review, badge, and a right-to-reply profile.", action: "Get verified", featured: true },
  { title: "Business", price: "₦15,000", period: "per month", detail: "Tools for teams handling more customer transactions.", action: "Choose Business", featured: false },
];

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    shield: "M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z M9 12l2 2 4-4",
    search: "m21 21-4.35-4.35 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
    check: "m5 12 4 4L19 6",
    arrow: "M5 12h14 M12 5l7 7-7 7",
    close: "M18 6 6 18 M6 6l12 12",
    report: "M12 9v4 M12 17h.01 M10.3 3.9 1.8 18.5A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.5L13.7 3.9a2 2 0 0 0-3.4 0Z",
    heart: "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z",
    arrowUp: "M12 19V5 M5 12l7-7 7 7",
    instagram: "M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5Z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M17.5 6.5h.01",
    user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
    clock: "M12 8v4l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
    lock: "M5 11h14v10H5z M8 11V7a4 4 0 1 1 8 0v4",
    sparkle: "m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z M19 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3Z",
    shieldCheck: "M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z M9 12l2 2 4-4",
    link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7",
    menu: "M4 6h16 M4 12h16 M4 18h16",
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] ?? paths.shield} /></svg>;
}

function getSession(): AuthSession | null {
  try {
    const raw = window.sessionStorage.getItem("vendor-trust-session");
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

function VendorCard({ vendor, onOpen }: { vendor: Vendor; onOpen: () => void }) {
  return (
    <article className="vendor-card">
      <div className={`vendor-avatar ${vendor.color}`}>{vendor.initials}</div>
      <div className="vendor-card-main">
        <div className="vendor-title-row">
          <h3>{vendor.name}</h3>
          {vendor.status === "verified" && <span className="verified-pill"><Icon name="check" size={13} /> Verified</span>}
        </div>
        <p className="vendor-handle">{vendor.handle} <span>·</span> {vendor.category}</p>
        <p className="sample-label"><span className="sample-dot" />{vendor.status === "sample" ? "Sample profile · no real reports" : `${vendor.reports} moderated ${vendor.reports === 1 ? "report" : "reports"}`}</p>
      </div>
      <div className="vendor-card-action">
        <span className="score-value">{vendor.score}</span>
        <span className="score-caption">{vendor.status === "sample" ? "sample score" : "trust score"}</span>
        <button className="icon-button" type="button" aria-label={`View ${vendor.name} profile`} onClick={onOpen}><Icon name="arrow" size={18} /></button>
      </div>
    </article>
  );
}

export default function VendorTrustApp() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All vendors");
  const [modal, setModal] = useState<Modal>(null);
  const [selectedVendor, setSelectedVendor] = useState<Vendor>(sampleVendors[0]);
  const [remoteVendors, setRemoteVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(false);
  const [reportFile, setReportFile] = useState<File | null>(null);
  const [reportError, setReportError] = useState("");
  const [reportSent, setReportSent] = useState(false);
  const [reportVendorName, setReportVendorName] = useState("");
  const [reportDescription, setReportDescription] = useState("");
  const [reportDraftReady, setReportDraftReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [trackerSaved, setTrackerSaved] = useState(false);
  const [trackerId, setTrackerId] = useState("");
  const [trackerError, setTrackerError] = useState("");
  const [disputeNote, setDisputeNote] = useState("");
  const [disputeSent, setDisputeSent] = useState(false);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState("");
  const [claimedVendorId, setClaimedVendorId] = useState("");
  const paymentKeyRef = useRef<{ scope: string; key: string } | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [replyReportId, setReplyReportId] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replyError, setReplyError] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [replySent, setReplySent] = useState(false);
  const [paymentTrackers, setPaymentTrackers] = useState<PaymentTracker[]>([]);
  const [selectedTracker, setSelectedTracker] = useState<PaymentTracker | null>(null);
  const [trackersLoading, setTrackersLoading] = useState(false);
  const [trackersError, setTrackersError] = useState("");
  const [aiSummary, setAiSummary] = useState("");
  const [aiSummaryError, setAiSummaryError] = useState("");
  const [aiSummaryLoading, setAiSummaryLoading] = useState(false);

  const isDemo = !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(`Check this vendor before you pay — ${process.env.NEXT_PUBLIC_APP_URL || "https://github.com/KINGSTAR4DEM/vendor-trust"}`)}`;

  useEffect(() => {
    const timer = window.setTimeout(() => setSession(getSession()), 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const draft = window.sessionStorage.getItem("vendor-trust-report-draft");
        if (draft) {
          const parsed = JSON.parse(draft) as { vendorName?: unknown; description?: unknown };
          if (typeof parsed.vendorName === "string") setReportVendorName(parsed.vendorName);
          if (typeof parsed.description === "string") setReportDescription(parsed.description);
        }
      } catch {
        window.sessionStorage.removeItem("vendor-trust-report-draft");
      } finally {
        setReportDraftReady(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (reportDraftReady) {
      window.sessionStorage.setItem("vendor-trust-report-draft", JSON.stringify({ vendorName: reportVendorName, description: reportDescription }));
    }
  }, [reportDescription, reportDraftReady, reportVendorName]);
  useEffect(() => {
    if (!query.trim() || isDemo) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setRemoteVendors([]);
      try {
        const response = await fetch(`/api/vendors?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal });
        const data = (await response.json()) as { vendors?: Vendor[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "We couldn't check that search right now.");
        setRemoteVendors(data.vendors ?? []);
      } catch (error) {
        if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : "Search is having a small wahala. Try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, isDemo]);

  const vendors = useMemo(() => {
    const base = !isDemo && query.trim() ? remoteVendors : sampleVendors;
    return base.filter((vendor) => {
      const matchesQuery = !query.trim() || `${vendor.name} ${vendor.handle} ${vendor.category} ${vendor.location}`.toLowerCase().includes(query.toLowerCase());
      const matchesCategory = category === "All vendors" || vendor.category === category;
      return matchesQuery && matchesCategory;
    });
  }, [category, isDemo, query, remoteVendors]);

  async function openVendor(vendor: Vendor) {
    setSelectedVendor(vendor);
    setModal("profile");
    setAiSummary("");
    setAiSummaryError("");
    if (!/^[0-9a-f-]{36}$/i.test(vendor.id)) return;
    setProfileLoading(true);
    try {
      const response = await fetch(`/api/vendors/${vendor.id}`, {
        headers: session ? { Authorization: `Bearer ${session.access_token}` } : {},
      });
      const data = (await response.json()) as { vendor?: Vendor; error?: string };
      if (!response.ok || !data.vendor) throw new Error(data.error ?? "Vendor profile is temporarily unavailable.");
      setSelectedVendor((current) => current.id === vendor.id ? data.vendor! : current);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Vendor profile is temporarily unavailable.");
    } finally {
      setProfileLoading(false);
    }
  }

  async function openTrackers() {
    if (!session) {
      setAuthMode("signin");
      setModal("signin");
      return;
    }
    setModal("trackers");
    setTrackersLoading(true);
    setTrackersError("");
    try {
      const response = await fetch("/api/payment-links", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const data = (await response.json()) as { trackers?: PaymentTracker[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "We couldn't load your payment records.");
      setPaymentTrackers(data.trackers ?? []);
    } catch (error) {
      setTrackersError(error instanceof Error ? error.message : "We couldn't load your payment records.");
    } finally {
      setTrackersLoading(false);
    }
  }

  async function requestAiSummary() {
    if (!/^[0-9a-f-]{36}$/i.test(selectedVendor.id)) return;
    setAiSummaryLoading(true);
    setAiSummaryError("");
    try {
      const response = await fetch("/api/ai/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendorId: selectedVendor.id }),
      });
      const data = (await response.json()) as { summary?: string; disclaimer?: string; error?: string };
      if (!response.ok || !data.summary) throw new Error(data.error ?? "AI summary is temporarily unavailable.");
      setAiSummary(`${data.summary} ${data.disclaimer ?? ""}`.trim());
    } catch (error) {
      setAiSummaryError(error instanceof Error ? error.message : "AI summary is temporarily unavailable.");
    } finally {
      setAiSummaryLoading(false);
    }
  }

  function clearReportDraft() {
    setReportVendorName("");
    setReportDescription("");
    setReportFile(null);
    window.sessionStorage.removeItem("vendor-trust-report-draft");
  }

  async function handleReportSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReportError("");
    if (!reportFile) {
      setReportError("Evidence is required. Add a screenshot, receipt, or chat export so our moderators can review it.");
      return;
    }
    if (reportFile.size > 8 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(reportFile.type)) {
      setReportError("Choose a JPG, PNG, WebP, or PDF file under 8 MB.");
      return;
    }
    if (isDemo) {
      clearReportDraft();
      setReportSent(true);
      return;
    }
    if (!session) {
      setReportError("Please sign in first so we can protect your report and contact you if moderators need more detail.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const vendorName = String(form.get("vendor") ?? "").trim();
    const description = String(form.get("description") ?? "").trim();
    const evidence = reportFile;
    if (!vendorName || description.length < 30) {
      setReportError("Add the vendor name and at least 30 characters describing what happened.");
      return;
    }
    try {
      const safeName = evidence.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100);
      const path = `${session.user.id}/${crypto.randomUUID()}-${safeName}`;
      const upload = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/vendor-evidence/${path}`, {
        method: "POST",
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, Authorization: `Bearer ${session.access_token}`, "Content-Type": evidence.type || "application/octet-stream", "x-upsert": "false" },
        body: evidence,
      });
      if (!upload.ok) throw new Error("Evidence upload failed. Check that the private evidence bucket is set up, then try again.");
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ vendorName, description, evidencePath: path }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "We couldn't submit that report.");
      clearReportDraft();
      setReportSent(true);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "We couldn't submit that report. Please try again.");
    }
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/${authMode === "signup" ? "signup" : "token?grant_type=password"}`, {
        method: "POST",
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await response.json()) as AuthSession & { msg?: string; message?: string; error_description?: string };
      if (!response.ok) throw new Error(data.msg ?? data.message ?? data.error_description ?? "Sign-in failed. Check your details and try again.");
      if (authMode === "signup" && !data.access_token) throw new Error("Account created. Check your email to verify it, then sign in.");
      if (!data.access_token) throw new Error("Sign-in did not return a session. Please try again.");
      window.sessionStorage.setItem("vendor-trust-session", JSON.stringify(data));
      setSession(data);
      setModal(null);
      setNotice(authMode === "signup" ? "Account created. Welcome to Vendor Trust!" : "You're signed in. Your reports are protected.");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "We couldn't sign you in. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function startPayment(product: "check" | "verified_vendor" | "business") {
    if (isDemo) {
      setModal(null);
      setNotice("Payments are in preview mode. Add Paystack and Supabase environment variables to take live payments.");
      return;
    }
    if (product === "check" && !/^[0-9a-f-]{36}$/i.test(selectedVendor.id)) {
      setNotice("Search for a real community profile and open it before purchasing a vendor check.");
      return;
    }
    if (!session) {
      setModal("signin");
      setNotice("Sign in to continue to secure checkout.");
      return;
    }
    const vendorId = product === "check" && /^[0-9a-f-]{36}$/i.test(selectedVendor.id) ? selectedVendor.id : (product === "verified_vendor" ? claimedVendorId : null);
    const scope = `${product}:${vendorId ?? ""}`;
    if (!paymentKeyRef.current || paymentKeyRef.current.scope !== scope) {
      paymentKeyRef.current = { scope, key: crypto.randomUUID() };
    }
    setPaymentBusy(true);
    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ product, idempotencyKey: paymentKeyRef.current.key, vendorId }),
      });
      const data = (await response.json()) as { authorizationUrl?: string; error?: string };
      if (!response.ok || !data.authorizationUrl) throw new Error(data.error ?? "We couldn't start checkout.");
      window.location.assign(data.authorizationUrl);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Checkout could not start. Please try again.");
      setPaymentBusy(false);
    }
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    setReportFile(event.target.files?.[0] ?? null);
    setReportError("");
  }

  async function handleTrackerSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTrackerError("");
    const form = new FormData(event.currentTarget);
    const counterpartyLabel = String(form.get("counterparty") ?? "").trim();
    const amountNgn = Number(form.get("amount"));
    const description = String(form.get("agreement") ?? "").trim();
    const dueAtValue = String(form.get("dueAt") ?? "");
    if (counterpartyLabel.length < 2 || description.length < 3 || !Number.isSafeInteger(amountNgn) || amountNgn <= 0) {
      setTrackerError("Add who the payment is for, the agreed amount, and what it covers.");
      return;
    }
    if (isDemo) {
      const createdAt = new Date().toISOString();
      setSelectedTracker({
        id: "preview",
        vendorId: null,
        counterpartyLabel,
        amountNgn,
        description,
        dueAt: dueAtValue || null,
        status: "created",
        createdAt,
        events: [{ id: "preview-created", type: "created", note: "Preview only. No funds are held.", createdAt }],
      });
      setTrackerSaved(true);
      setTrackerId("preview");
      return;
    }
    if (!session) {
      setTrackerError("Sign in to save a private payment tracker.");
      return;
    }
    try {
      const response = await fetch("/api/payment-links", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          vendorId: /^[0-9a-f-]{36}$/i.test(selectedVendor.id) ? selectedVendor.id : null,
          counterpartyLabel,
          amountNgn,
          description,
          dueAt: dueAtValue || null,
        }),
      });
      const data = (await response.json()) as { id?: string; status?: string; error?: string };
      if (!response.ok || !data.id) throw new Error(data.error ?? "We couldn't save that tracker.");
      setTrackerId(data.id);
      const createdAt = new Date().toISOString();
      setSelectedTracker({
        id: data.id,
        vendorId: /^[0-9a-f-]{36}$/i.test(selectedVendor.id) ? selectedVendor.id : null,
        counterpartyLabel,
        amountNgn,
        description,
        dueAt: dueAtValue || null,
        status: data.status ?? "created",
        createdAt,
        events: [{ id: "created", type: "created", note: "Payment tracker created.", createdAt }],
      });
      setTrackerSaved(true);
    } catch (error) {
      setTrackerError(error instanceof Error ? error.message : "We couldn't save that tracker.");
    }
  }

  async function handleOpenDispute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTracker) {
      setTrackerError("Select a payment tracker first.");
      return;
    }
    if (isDemo && selectedTracker.id === "preview") {
      const createdAt = new Date().toISOString();
      setSelectedTracker((current) => current ? {
        ...current,
        status: "disputed",
        events: [...current.events, { id: "preview-dispute", type: "issue_opened", note: disputeNote.trim(), createdAt }],
      } : current);
      setDisputeSent(true);
      return;
    }
    if (!session || !trackerId) {
      setTrackerError("Sign in again to update this payment tracker.");
      return;
    }
    try {
      const response = await fetch(`/api/payment-links/${trackerId}/disputes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ note: disputeNote.trim() }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "We couldn't update that tracker.");
      const createdAt = new Date().toISOString();
      setSelectedTracker((current) => current ? {
        ...current,
        status: "disputed",
        events: [...current.events, { id: crypto.randomUUID(), type: "issue_opened", note: disputeNote.trim(), createdAt }],
      } : current);
      setDisputeSent(true);
    } catch (error) {
      setTrackerError(error instanceof Error ? error.message : "We couldn't update that tracker.");
    }
  }

  async function handleClaimSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClaimError("");
    if (!session) {
      setClaimError("Sign in first so we can confirm you own this business profile.");
      return;
    }

    setClaimBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/vendors", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          displayName: String(form.get("displayName") ?? ""),
          instagramHandle: String(form.get("instagramHandle") ?? ""),
          category: String(form.get("category") ?? ""),
          location: String(form.get("location") ?? ""),
          shortDescription: String(form.get("shortDescription") ?? ""),
          phone: String(form.get("phone") ?? ""),
          accountName: String(form.get("accountName") ?? ""),
          accountNumber: String(form.get("accountNumber") ?? ""),
        }),
      });
      const data = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !data.id) throw new Error(data.error ?? "We couldn't submit this profile.");
      setClaimedVendorId(data.id);
      setModal("plans");
      setNotice("Profile submitted for review. Choose the verification plan to continue.");
    } catch (error) {
      setClaimError(error instanceof Error ? error.message : "We couldn't submit this profile. Try again.");
    } finally {
      setClaimBusy(false);
    }
  }

  async function handleReplySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReplyError("");
    if (!session) {
      setReplyError("Sign in with the vendor account to reply.");
      return;
    }
    setReplyBusy(true);
    try {
      const response = await fetch(`/api/vendors/${selectedVendor.id}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ reportId: replyReportId, reply: replyText.trim() }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "We couldn't submit your reply.");
      setReplySent(true);
    } catch (error) {
      setReplyError(error instanceof Error ? error.message : "We couldn't submit your reply.");
    } finally {
      setReplyBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#home" aria-label="Vendor Trust home">
          <span className="brand-mark"><Icon name="shield" size={21} /></span>
          <span>vendor<span className="brand-light">trust</span><small>by the people, for the people</small></span>
        </a>
        <nav className="desktop-nav" aria-label="Main navigation">
          <a className="nav-link active" href="#check">Check a vendor</a>
          <a className="nav-link" href="#how-it-works">How it works</a>
          <button className="nav-link nav-button" type="button" onClick={() => setModal("plans")}>For vendors</button>
        </nav>
        <div className="header-actions">
          <a className="whatsapp-link" href={whatsappShareUrl} target="_blank" rel="noreferrer">Share on WhatsApp <Icon name="arrow" size={15} /></a>
          {session && <button className="account-button records-button" type="button" onClick={() => void openTrackers()}><Icon name="link" size={16} /> My records</button>}
          {session ? <button className="account-button" type="button" onClick={() => { window.sessionStorage.removeItem("vendor-trust-session"); setSession(null); setNotice("You are signed out."); }}><Icon name="user" size={17} /> Sign out</button> : <button className="account-button" type="button" onClick={() => { setAuthMode("signin"); setModal("signin"); }}><Icon name="user" size={17} /> Sign in</button>}
        </div>
      </header>

      <main id="home">
        <section className="hero" id="check">
          <div className="hero-noise" />
          <div className="hero-content">
            <span className="eyebrow"><span className="pulse-dot" /> COMMUNITY-POWERED BUYER PROTECTION</span>
            <h1>Check vendor first.<br /><span>No story that touches heart.</span></h1>
            <p>See what the community knows before you send that transfer. Search an Instagram handle, phone number, account name, or business.</p>
            <form className="search-box" onSubmit={(event) => { event.preventDefault(); document.getElementById("directory-title")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} role="search">
              <Icon name="search" size={21} />
              <label className="sr-only" htmlFor="vendor-search">Search by vendor, Instagram handle, phone, or account name</label>
              <input id="vendor-search" value={query} onChange={(event) => { const value = event.target.value; setQuery(value); if (!value.trim()) { setRemoteVendors([]); setLoading(false); } }} placeholder="Instagram handle, phone, or account name..." autoComplete="off" />
              {query && <button type="button" className="clear-search" aria-label="Clear search" onClick={() => setQuery("")}><Icon name="close" size={18} /></button>}
              <button className="search-submit" type="submit"><span>Check vendor</span><Icon name="arrow" size={17} /></button>
            </form>
            <div className="search-meta"><span><Icon name="lock" size={14} /> Your searches stay private</span><span>Check first. Pay with confidence.</span></div>
            {isDemo && <div className="demo-banner" role="status">Preview mode: sample profiles only. No real vendors or trust assessments are shown.</div>}
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-one" /><div className="orbit orbit-two" />
            <div className="shield-illustration"><Icon name="shieldCheck" size={78} /></div>
            <div className="floating-chip chip-top"><span className="chip-icon"><Icon name="check" size={15} /></span> Check before you pay</div>
            <div className="floating-chip chip-bottom"><span className="green-dot" /> Community reviewed</div>
            <div className="hero-spark spark-one">✳</div><div className="hero-spark spark-two">✳</div>
          </div>
        </section>

        <section className="content-section" aria-labelledby="directory-title">
          <div className="section-heading">
            <div><span className="section-kicker">THE COMMUNITY DIRECTORY</span><h2 id="directory-title">{query ? "Search results" : "Start with a sample"}</h2><p>{query ? `Showing profiles that match “${query}”` : "Get familiar with how a vendor profile looks."} <span className="neutral-note">Sample records only</span></p></div>
            <button className="outline-button report-cta" type="button" onClick={() => { setReportSent(false); setReportFile(null); setReportError(""); setModal("report"); }}><Icon name="report" size={17} /> Report a scam</button>
          </div>

          <div className="directory-layout">
            <div className="directory-main">
              <div className="filter-row" role="group" aria-label="Filter vendors by category">
                {categories.map((item) => <button key={item} className={`filter-pill ${category === item ? "selected" : ""}`} type="button" onClick={() => setCategory(item)}>{item}</button>)}
                <span className="result-count">{loading ? "Checking..." : `${vendors.length} sample ${vendors.length === 1 ? "profile" : "profiles"}`}</span>
              </div>
              {loading && <div className="loading-list" aria-label="Loading search results"><span /><span /><span /></div>}
              {!loading && vendors.length > 0 && <div className="vendor-list">{vendors.map((vendor) => <VendorCard key={vendor.id} vendor={vendor} onOpen={() => openVendor(vendor)} />)}</div>}
              {!loading && vendors.length === 0 && <div className="empty-state"><div className="empty-icon"><Icon name="search" size={25} /></div><h3>No sample profiles found</h3><p>Try another name, number, or handle. A missing result does not mean a vendor is unsafe or safe.</p><button type="button" className="text-action" onClick={() => setQuery("")}>Clear search <Icon name="arrow" size={15} /></button></div>}
              <p className="directory-disclaimer"><Icon name="lock" size={14} /> A search result is a starting point, not a guarantee. Always confirm payment details with the vendor directly.</p>
            </div>

            <aside className="sidebar">
              <div className="safety-card">
                <span className="aside-icon"><Icon name="shieldCheck" size={20} /></span>
                <h3>Built for fairness</h3>
                <p>Reports are reviewed before publication. Vendors can reply, and one report never tells the whole story.</p>
                <div className="safety-feature"><span className="feature-check"><Icon name="check" size={12} /></span> Unverified reports stay private</div>
                <div className="safety-feature"><span className="feature-check"><Icon name="check" size={12} /></span> Evidence required for every report</div>
                <div className="safety-feature"><span className="feature-check"><Icon name="check" size={12} /></span> Right to reply for vendors</div>
                <a href="#how-it-works" className="aside-link">Our moderation promise <Icon name="arrow" size={14} /></a>
              </div>
              <div className="share-card">
                <div className="share-illustration"><Icon name="heart" size={21} /></div>
                <div><span className="share-label">PASS IT ON</span><h3>Help one person check before they pay.</h3></div>
                <a href={whatsappShareUrl} target="_blank" rel="noreferrer" className="share-button">Share with a friend <Icon name="arrow" size={15} /></a>
              </div>
            </aside>
          </div>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="how-heading"><span className="section-kicker">SIMPLE. FAIR. COMMUNITY-LED.</span><h2>Three small steps.<br />One smarter purchase.</h2></div>
          <div className="steps-grid">
            <article className="step-card"><span className="step-number">01</span><div className="step-icon"><Icon name="search" size={21} /></div><h3>Search the details</h3><p>Check a public vendor name, Instagram handle, or payment detail before sending money.</p></article>
            <article className="step-card"><span className="step-number">02</span><div className="step-icon"><Icon name="shieldCheck" size={21} /></div><h3>Read the full picture</h3><p>Only moderated reports appear. Check evidence, dates, replies, and context—not just a score.</p></article>
            <article className="step-card"><span className="step-number">03</span><div className="step-icon"><Icon name="heart" size={21} /></div><h3>Share what you know</h3><p>Had an issue? Submit evidence privately. A real moderator reviews it before anything is public.</p></article>
          </div>
        </section>

        <section className="bottom-cta">
          <div><span className="section-kicker">YOUR NEXT TRANSFER CAN WAIT 30 SECONDS</span><h2>Check vendor before you cry.</h2><p>Take a breath. Check the details. Then decide.</p></div>
          <button type="button" className="light-cta" onClick={() => { document.getElementById("vendor-search")?.focus(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Check a vendor <Icon name="arrow" size={17} /></button>
          <div className="cta-flower" aria-hidden="true">✳</div>
        </section>
      </main>

      <footer className="site-footer"><a className="brand footer-brand" href="#home"><span className="brand-mark"><Icon name="shield" size={18} /></span><span>vendor<span className="brand-light">trust</span></span></a><p>Community information, not a guarantee. Stay thoughtful. Stay safe.</p><div><a href="#how-it-works">How it works</a><button type="button" onClick={() => setModal("plans")}>For vendors</button><span>© 2026 Vendor Trust</span></div></footer>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation"><a href="#check" className="bottom-nav-active"><Icon name="search" size={19} /><span>Check</span></a><button type="button" onClick={() => { setReportSent(false); setModal("report"); }}><Icon name="report" size={19} /><span>Report</span></button>{session ? <button type="button" onClick={() => void openTrackers()}><Icon name="link" size={19} /><span>My records</span></button> : <button type="button" onClick={() => setModal("plans")}><Icon name="user" size={19} /><span>For vendors</span></button>}</nav>

      {notice && <div className="toast" role="status">{notice}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><Icon name="close" size={16} /></button></div>}

      {modal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button className="modal-close" type="button" aria-label="Close dialog" onClick={() => setModal(null)}><Icon name="close" size={19} /></button>
        {modal === "report" && <>
          {reportSent ? <div className="success-state">
            <div className="success-icon"><Icon name="check" size={30} /></div>
            <span className="section-kicker">THANK YOU FOR SPEAKING UP</span>
            <h2 id="modal-title">Your report is in review.</h2>
            <p>{isDemo ? "This preview does not send or publish reports. In the live app, a moderator reviews your evidence before any details become public." : "Our moderation team will review your evidence before any details become public. Unverified reports stay private."}</p>
            <button className="primary-button full-button" type="button" onClick={() => setModal(null)}>Done</button>
          </div> : <>
            <span className="section-kicker">PRIVATE UNTIL MODERATED</span>
            <h2 id="modal-title">Report a vendor concern</h2>
            <p className="modal-intro">Share what happened and attach evidence. Your report will not be public until a moderator reviews it.</p>
            <p className="field-hint draft-hint">Your text draft autosaves in this browser tab. Evidence files are never autosaved.</p>
            <form className="modal-form" onSubmit={handleReportSubmit}>
              <label>Vendor name or handle<input name="vendor" value={reportVendorName} onChange={(event) => setReportVendorName(event.target.value)} required minLength={2} placeholder="@vendor or business name" /></label>
              <label>What happened?<textarea name="description" value={reportDescription} onChange={(event) => setReportDescription(event.target.value)} required minLength={30} rows={4} placeholder="Share the facts: what was agreed, what happened, and when. Please don&apos;t include private information." /></label>
              <label className="upload-label"><span className="upload-title">Evidence <span>Required</span></span><span className="file-picker"><Icon name="link" size={17} /> {reportFile ? reportFile.name : "Add screenshot, receipt, or chat export"}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required onChange={handleFile} /></span><span className="field-hint">JPG, PNG, WebP, or PDF. Max 8 MB. Keep account numbers and unrelated personal details covered.</span></label>
              <label className="consent-row"><input type="checkbox" required /> I confirm this report is honest and based on my experience. I understand false or identifying information may be removed.</label>
              {!isDemo && !session && <p className="field-hint auth-required">You&apos;ll need to sign in to submit a report. <button type="button" className="inline-button" onClick={() => setModal("signin")}>Sign in now</button></p>}
              {reportError && <p className="form-error" role="alert">{reportError}</p>}
              <button className="primary-button full-button" type="submit"><Icon name="lock" size={16} /> Submit for private review</button>
              <p className="form-footnote">Evidence is stored privately. A report is not a finding of wrongdoing.</p>
            </form>
          </>}
        </>}
        {modal === "signin" && <><span className="section-kicker">YOUR COMMUNITY ACCOUNT</span><h2 id="modal-title">{authMode === "signup" ? "Create your account" : "Welcome back"}</h2><p className="modal-intro">Sign in to submit reports and manage your vendor profile. Your password goes directly to Supabase Auth.</p><form className="modal-form" onSubmit={handleAuthSubmit}><label>Email address<input name="email" type="email" required autoComplete="email" placeholder="you@example.com" /></label><label>Password<input name="password" type="password" required minLength={8} autoComplete={authMode === "signup" ? "new-password" : "current-password"} placeholder="At least 8 characters" /></label>{authError && <p className="form-error" role="alert">{authError}</p>}<button className="primary-button full-button" type="submit" disabled={authBusy}>{authBusy ? "One moment..." : authMode === "signup" ? "Create account" : "Sign in"} <Icon name="arrow" size={16} /></button><button type="button" className="text-action auth-switch" onClick={() => { setAuthMode(authMode === "signup" ? "signin" : "signup"); setAuthError(""); }}>{authMode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}</button></form></>}
        {modal === "claim" && <><span className="section-kicker">VENDOR PROFILE REVIEW</span><h2 id="modal-title">Add your business profile.</h2><p className="modal-intro">Profiles are private until reviewed. Contact details are stored as keyed hashes for search and are never shown publicly.</p><form className="modal-form" onSubmit={handleClaimSubmit}><label>Business or vendor name<input name="displayName" required minLength={2} maxLength={120} placeholder="Your public business name" /></label><label>Instagram username <span className="field-hint">Optional; don&apos;t include @</span><input name="instagramHandle" maxLength={30} placeholder="yourbusiness.ng" /></label><div className="claim-two-column"><label>Category<input name="category" maxLength={80} placeholder="Fashion, beauty..." /></label><label>Location<input name="location" maxLength={100} placeholder="Lagos, Nigeria" /></label></div><label>Profile description<textarea name="shortDescription" maxLength={500} rows={3} placeholder="What do you sell or provide?" /></label><label>Business phone <span className="field-hint">Optional. Stored privately as a keyed hash.</span><input name="phone" type="tel" inputMode="tel" placeholder="+234..." /></label><label>Bank account number <span className="field-hint">Optional. Converted to a keyed hash before storage.</span><input name="accountNumber" type="tel" inputMode="numeric" autoComplete="off" minLength={8} maxLength={16} placeholder="8–16 digits" /></label><label>Bank account name <span className="field-hint">Optional. Converted to a keyed hash before storage.</span><input name="accountName" maxLength={120} placeholder="Exact bank account name" /></label>{!session && <p className="field-hint auth-required">Sign in first to submit a profile. <button type="button" className="inline-button" onClick={() => { setAuthMode("signin"); setModal("signin"); }}>Sign in</button></p>}{claimError && <p className="form-error" role="alert">{claimError}</p>}<p className="form-footnote">Submitting a profile does not automatically grant a verified badge. A human review is required.</p><button className="primary-button full-button" type="submit" disabled={claimBusy}>{claimBusy ? "Submitting profile..." : "Submit profile for review"} <Icon name="arrow" size={16} /></button></form></>}
        {modal === "reply" && <>{replySent ? <div className="success-state"><div className="success-icon"><Icon name="check" size={30} /></div><span className="section-kicker">REPLY RECEIVED</span><h2 id="modal-title">Your reply is in review.</h2><p>Your response stays private until a moderator reviews it. The original report remains visible while the reply is pending.</p><button className="primary-button full-button" type="button" onClick={() => { setModal("profile"); void openVendor(selectedVendor); }}>Back to profile</button></div> : <><span className="section-kicker">VENDOR RIGHT TO REPLY</span><h2 id="modal-title">Add your response.</h2><p className="modal-intro">Keep it factual and respectful. Your reply is reviewed before it appears alongside the report.</p><form className="modal-form" onSubmit={handleReplySubmit}><label>Your reply<textarea value={replyText} onChange={(event) => setReplyText(event.target.value)} required minLength={10} maxLength={1200} rows={5} placeholder="Share relevant context or explain how you resolved the issue." /></label>{replyError && <p className="form-error" role="alert">{replyError}</p>}<button className="primary-button full-button" type="submit" disabled={replyBusy}>{replyBusy ? "Submitting..." : "Submit reply for review"} <Icon name="arrow" size={16} /></button></form></>}</>}
        {modal === "trackers" && <><span className="section-kicker">YOUR PRIVATE PAYMENT RECORDS</span><h2 id="modal-title">My payment trackers</h2><p className="modal-intro">These records are private to your account. Vendor Trust does not hold funds or resolve payment disputes.</p>{trackersLoading ? <div className="loading-list"><span /><span /></div> : trackersError ? <p className="form-error" role="alert">{trackersError}</p> : paymentTrackers.length ? <div className="tracker-list">{paymentTrackers.map((tracker) => <article className="saved-tracker" key={tracker.id}><div className="saved-tracker-heading"><div><span className={`tracker-status status-${tracker.status}`}>{tracker.status.replaceAll("_", " ")}</span><h3>{tracker.counterpartyLabel}</h3></div><strong>₦{tracker.amountNgn.toLocaleString("en-NG")}</strong></div><p>{tracker.description}</p>{tracker.dueAt && <span className="field-hint">Expected by {new Date(tracker.dueAt).toLocaleDateString("en-NG")}</span>}<div className="saved-events">{tracker.events.map((item) => <div className="saved-event" key={item.id}><span className="timeline-dot current" /><div><strong>{item.type.replaceAll("_", " ")}</strong><p>{item.note ?? ""}</p><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("en-NG")}</time></div></div>)}</div><button type="button" className="outline-button full-button" disabled={tracker.status === "disputed"} onClick={() => { setSelectedTracker(tracker); setTrackerId(tracker.id); setTrackerSaved(true); setTrackerError(""); setDisputeNote(""); setDisputeSent(tracker.status === "disputed"); setModal("tracker"); }}>{tracker.status === "disputed" ? "Issue already recorded" : "Flag a payment issue"}</button></article>)}</div> : <div className="empty-state"><div className="empty-icon"><Icon name="link" size={24} /></div><h3>No payment trackers yet</h3><p>Open a vendor profile to record the amount and terms you agreed on.</p></div>}</>}
        {modal === "plans" && <><span className="section-kicker">CLEAR PLANS. NO HIDDEN FEES.</span><h2 id="modal-title">Choose what works for you.</h2><p className="modal-intro">Vendor Trust never holds money between buyers and sellers. These plans cover checks and profile services only.</p><div className="plan-list">{planOptions.map((plan, index) => <article key={plan.title} className={`plan-card ${plan.featured ? "plan-featured" : ""}`}><div className="plan-heading"><div><h3>{plan.title}{plan.featured && <span className="plan-badge">POPULAR</span>}</h3><p>{plan.detail}</p></div><div className="plan-price">{plan.price}<span>/{plan.period}</span></div></div><button type="button" className={plan.featured ? "primary-button full-button" : "outline-button full-button"} disabled={paymentBusy} onClick={() => { if (index === 1 && !claimedVendorId) setModal("claim"); else void startPayment(index === 0 ? "check" : index === 1 ? "verified_vendor" : "business"); }}>{paymentBusy ? "Opening checkout..." : index === 1 && claimedVendorId ? "Continue to checkout" : plan.action} <Icon name="arrow" size={15} /></button></article>)}</div><p className="form-footnote">Secure checkout by Paystack. A verified badge reflects our review process, not a guarantee of future conduct.</p></>}
        {modal === "profile" && <>
          <div className={`vendor-avatar profile-avatar ${selectedVendor.color}`}>{selectedVendor.initials}</div>
          <span className="section-kicker">{selectedVendor.status === "sample" ? "SAMPLE PROFILE · NO REAL REPORTS" : selectedVendor.status === "verified" ? "VERIFIED VENDOR PROFILE" : "COMMUNITY PROFILE · NOT VERIFIED"}</span>
          <h2 id="modal-title">{selectedVendor.name}</h2>
          <p className="profile-handle">{selectedVendor.handle} · {selectedVendor.category} · {selectedVendor.location}</p>
          <div className="profile-sample-notice"><Icon name="report" size={18} /><span>{selectedVendor.status === "sample" ? "This is a fictional sample profile. The score shown is for interface preview only and is not a real vendor rating." : selectedVendor.status === "verified" ? "Vendor identity has been reviewed. Verification is not a guarantee of future conduct or a payment guarantee." : "This community profile has not been verified. Read only moderated reports; no reports does not mean a vendor is safe."}</span></div>
          <div className="profile-score"><span className="score-ring">{selectedVendor.score}</span><div><strong>{selectedVendor.status === "sample" ? "Sample score" : "Community trust score"}</strong><p>{selectedVendor.status === "sample" ? "No verified or moderated reports are attached." : `${selectedVendor.reports} moderated ${selectedVendor.reports === 1 ? "report" : "reports"}; unverified reports stay private.`}</p></div></div>
          {selectedVendor.isUnlocked && selectedVendor.reports > 0 && <div className="ai-summary-box"><button type="button" className="outline-button full-button" onClick={() => void requestAiSummary()} disabled={aiSummaryLoading}><Icon name="sparkle" size={16} />{aiSummaryLoading ? "Preparing neutral summary..." : "Summarize moderated history"}</button>{aiSummaryError && <p className="form-error" role="alert">{aiSummaryError}</p>}{aiSummary && <p>{aiSummary}</p>}<span>Summary uses public, moderated counts only. Read every report and reply yourself.</span></div>}
          <div className="profile-timeline">
            <div className="timeline-line" />
            <div className="timeline-item"><span className="timeline-dot current" /><div><strong>{selectedVendor.status === "verified" ? "Identity reviewed" : "Community profile"}</strong><p>{selectedVendor.status === "sample" ? "Example profile for product preview" : selectedVendor.status === "verified" ? "Verified status is reviewed separately from report history." : "Not verified · report history is moderated before publication"}</p></div></div>
            {profileLoading ? <p className="profile-loading">Loading moderated reports...</p> : selectedVendor.reports > 0 && !selectedVendor.isUnlocked && !selectedVendor.isOwner ? <div className="locked-report-history"><Icon name="lock" size={17} /><div><strong>{selectedVendor.reports} moderated reports</strong><p>Unlock a 24-hour check to read the reviewed reports and vendor replies. Unverified reports stay private.</p><button type="button" className="text-action" onClick={() => setModal("plans")}>Unlock full check · ₦300 <Icon name="arrow" size={14} /></button></div></div> : selectedVendor.publicReports?.length ? selectedVendor.publicReports.map((report) => <article key={report.id} className="public-report"><span className="allegation-label">COMMUNITY REPORT · ALLEGATION, NOT A FINDING</span><p>{report.description}</p><time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleDateString("en-NG")}</time>{report.vendorReply ? <div className="vendor-reply"><strong>Vendor reply</strong><p>{report.vendorReply.body}</p></div> : selectedVendor.isOwner ? <button type="button" className="text-action" onClick={() => { setReplyReportId(report.id); setReplyText(""); setReplyError(""); setReplySent(false); setModal("reply"); }}>Reply to this report</button> : <span className="reply-prompt">The vendor can reply to this report.</span>}</article>) : <div className="timeline-item"><span className="timeline-dot" /><div><strong>{selectedVendor.reports ? `${selectedVendor.reports} moderated reports` : "No public reports"}</strong><p>Unverified reports remain private during moderation.</p></div></div>}
          </div>
          <button type="button" className="outline-button full-button tracker-button" onClick={() => { setTrackerSaved(false); setTrackerId(""); setTrackerError(""); setDisputeSent(false); setModal("tracker"); }}><Icon name="link" size={16} /> Create a payment tracker</button>
          <p className="form-footnote centered-note">A tracker records agreed payment milestones; it does not hold or protect funds.</p>
          <button type="button" className="text-action profile-check-action" disabled={Boolean(selectedVendor.isUnlocked || selectedVendor.isOwner)} onClick={() => setModal("plans")}>{selectedVendor.isUnlocked || selectedVendor.isOwner ? "Full check history is available" : "Get a full vendor check · ₦300"} {!selectedVendor.isUnlocked && !selectedVendor.isOwner && <Icon name="arrow" size={15} />}</button>
        </>}
        {modal === "tracker" && <>
          {trackerSaved ? <div className="success-state">
            <div className="success-icon"><Icon name="check" size={30} /></div>
            <span className="section-kicker">PAYMENT TRACKER {selectedTracker?.status === "disputed" ? "UPDATED" : "CREATED"}</span>
            <h2 id="modal-title">Your agreement is recorded.</h2>
            <p>{isDemo ? "This is a local preview only; nothing was saved to a live account." : "Your tracker and timeline are saved privately to your account."} Vendor Trust does not hold money or provide escrow protection.</p>
            {selectedTracker && <div className="saved-tracker-summary"><strong>{selectedTracker.counterpartyLabel} · ₦{selectedTracker.amountNgn.toLocaleString("en-NG")}</strong><p>{selectedTracker.description}</p></div>}
            <div className="tracker-event-list">{selectedTracker?.events.map((item) => <div className="tracker-timeline" key={item.id}><span className={`timeline-dot ${item.type === "issue_opened" ? "" : "current"}`} /><div><strong>{item.type.replaceAll("_", " ")}</strong><p>{item.note ?? ""}</p><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("en-NG")}</time></div></div>)}</div>
            {!disputeSent ? <form className="modal-form dispute-form" onSubmit={handleOpenDispute}><label>Need to flag an issue?<textarea value={disputeNote} onChange={(event) => setDisputeNote(event.target.value)} minLength={20} maxLength={1000} rows={3} placeholder="Describe the issue with this payment agreement." /></label>{trackerError && <p className="form-error" role="alert">{trackerError}</p>}<button className="outline-button full-button" type="submit" disabled={disputeNote.trim().length < 20}>Flag a payment issue for review</button></form> : <p className="field-hint dispute-confirmation">Issue noted in this tracker timeline. Follow up directly with the other party.</p>}
            <button className="primary-button full-button tracker-done" type="button" onClick={() => setModal(null)}>Done</button>
          </div> : <><span className="section-kicker">PRIVATE PAYMENT RECORD</span><h2 id="modal-title">Create a payment tracker</h2><p className="modal-intro">Record the amount, what was agreed, and when it is due. This does not create a payment link or hold money.</p><form className="modal-form" onSubmit={handleTrackerSubmit}><label>Who is the payment for?<input name="counterparty" required minLength={2} maxLength={120} defaultValue={selectedVendor.name} placeholder="Vendor or counterparty name" /></label><label>Agreed amount (₦)<input name="amount" type="number" min="1" max="100000000" step="1" required placeholder="e.g. 25000" /></label><label>What was agreed?<textarea name="agreement" required minLength={3} maxLength={500} rows={3} placeholder="Product or service, delivery terms, and payment details." /></label><label>Expected date <input name="dueAt" type="date" min={new Date().toISOString().slice(0, 10)} /></label>{!isDemo && !session && <p className="field-hint">Sign in to save this private tracker. <button type="button" className="inline-button" onClick={() => setModal("signin")}>Sign in</button></p>}{trackerError && <p className="form-error" role="alert">{trackerError}</p>}<p className="form-footnote">Not escrow: Vendor Trust does not receive, hold, or release payment funds.</p><button className="primary-button full-button" type="submit"><Icon name="lock" size={16} /> Save payment record</button></form></>}
        </>}
      </section></div>}
    </div>
  );
}
