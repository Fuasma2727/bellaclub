import { adminDb } from "@/lib/firebaseAdmin";
import { creditApprovedRecharge } from "@/lib/wompiRecharge";

const PAGE_SIZE = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const dateParam = (time: number) => new Date(time).toISOString().slice(0, 10);

type ApprovedPayment = {
  id: string;
  reference: string;
  status: "APPROVED";
  amount_in_cents: number;
  currency: "COP";
};

function isApprovedPayment(value: unknown): value is ApprovedPayment {
  if (!value || typeof value !== "object") return false;
  const payment = value as Partial<ApprovedPayment>;
  return payment.status === "APPROVED" &&
    payment.currency === "COP" &&
    typeof payment.id === "string" && /^[\w-]{1,128}$/.test(payment.id) &&
    typeof payment.reference === "string" && /^BC-\d+-[\w-]+$/.test(payment.reference) &&
    Number.isSafeInteger(payment.amount_in_cents) && Number(payment.amount_in_cents) > 0;
}

export async function reconcileWompiPayments(now = Date.now()) {
  const key = process.env.WOMPI_PRIVATE_KEY?.trim();
  if (!key?.startsWith("prv_prod_")) {
    throw new Error("Wompi production private key is missing");
  }

  const summary = { approved: 0, alreadyApplied: 0, applied: 0, unmatched: 0, failed: 0 };
  const signal = AbortSignal.timeout(45_000);
  for (let page = 1; ; page += 1) {
    const params = new URLSearchParams({
      from_date: dateParam(now - 7 * DAY_MS),
      until_date: dateParam(now + DAY_MS),
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    const response = await fetch(`https://production.wompi.co/v1/transactions?${params}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      cache: "no-store",
      signal,
    });
    if (!response.ok) throw new Error(`Wompi payment lookup returned HTTP ${response.status}`);

    const { data, meta } = await response.json();
    if (!Array.isArray(data) || Number(meta?.page) !== page) {
      throw new Error("Wompi returned an invalid transaction page");
    }
    const payments = data.filter(isApprovedPayment);
    summary.approved += payments.length;
    if (payments.length) {
      const recharges = adminDb.collection("recharges");
      const refs = [...new Set(payments.map((payment) => payment.reference))];
      const snapshots = await adminDb.getAll(...refs.map((ref) => recharges.doc(ref)));
      const records = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot.data()]));

      for (const payment of payments) {
        const recharge = records.get(payment.reference);
        if (!recharge || recharge.provider !== "wompi") {
          summary.unmatched += 1;
          continue;
        }
        if (recharge.status === "APPROVED" &&
          recharge.wompiTransactionId === payment.id &&
          recharge.subscriptionPending !== true) {
          summary.alreadyApplied += 1;
          continue;
        }

        try {
          const result = await creditApprovedRecharge(payment);
          if (!result.credited) {
            summary.failed += 1;
            console.error("Wompi reconciliation could not apply payment", payment.reference, result.reason);
          } else {
            summary.applied += 1;
          }
        } catch (error) {
          summary.failed += 1;
          console.error("Wompi reconciliation hit a processing error", payment.reference, error);
        }
      }
    }

    if (data.length < PAGE_SIZE) return summary;
  }
}
