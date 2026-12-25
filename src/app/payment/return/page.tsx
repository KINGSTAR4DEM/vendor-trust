import { Suspense } from "react";
import PaymentReturn from "@/components/payment-return";

async function PaymentReturnContent({ searchParams }: { searchParams: Promise<{ reference?: string }> }) {
  const { reference = "" } = await searchParams;
  return <PaymentReturn reference={reference} />;
}

export default function PaymentReturnPage({ searchParams }: { searchParams: Promise<{ reference?: string }> }) {
  return (
    <Suspense fallback={<main className="return-page"><div className="return-card"><h1>Loading payment status…</h1></div></main>}>
      <PaymentReturnContent searchParams={searchParams} />
    </Suspense>
  );
}
