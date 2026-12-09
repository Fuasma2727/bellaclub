import { adminDb, adminFieldValue } from "@/lib/firebaseAdmin";
import { setLedgerEntry } from "@/lib/ledger";
import { processProviderSubscription } from "@/lib/providerSubscription";
import { invalidatePublicProviderCache } from "@/lib/publicProviders";

type WompiTransactionStatus =
  | "APPROVED"
  | "DECLINED"
  | "ERROR"
  | "PENDING"
  | "VOIDED";

type WompiTransaction = {
  id: string;
  reference: string;
  status: WompiTransactionStatus;
  amount_in_cents: number;
  currency: string;
};

export async function creditApprovedRecharge(transaction: WompiTransaction) {
  if (transaction.status !== "APPROVED") {
    return { credited: false, reason: "not_approved" };
  }

  if (transaction.currency !== "COP") {
    return { credited: false, reason: "currency_mismatch" };
  }

  const rechargeRef = adminDb.collection("recharges").doc(transaction.reference);
  const registration = await adminDb.runTransaction(async (tx) => {
    const recharge = (await tx.get(rechargeRef)).data();
    if (!recharge) return { credited: false, reason: "recharge_not_found" } as const;
    if (!recharge.userId) return { credited: false, reason: "missing_user" } as const;
    if (Number(recharge.amountInCents) !== transaction.amount_in_cents) {
      return { credited: false, reason: "amount_mismatch" } as const;
    }

    if (recharge.status === "APPROVED") {
      if (recharge.wompiTransactionId && recharge.wompiTransactionId !== transaction.id) {
        return { credited: false, reason: "transaction_mismatch" } as const;
      }
      return {
        credited: true,
        recharge,
        processSubscription: recharge.subscriptionPending === true,
      } as const;
    }

    tx.update(adminDb.collection("users").doc(recharge.userId), {
      balance: adminFieldValue.increment(transaction.amount_in_cents / 100),
    });

    tx.update(rechargeRef, {
      status: "APPROVED",
      wompiTransactionId: transaction.id,
      subscriptionPending: true,
      approvedAt: adminFieldValue.serverTimestamp(),
      updatedAt: adminFieldValue.serverTimestamp(),
    });

    setLedgerEntry(tx, {
      userId: recharge.userId,
      type: "recharge",
      direction: "credit",
      amount: transaction.amount_in_cents / 100,
      status: "completed",
      sourceCollection: "recharges",
      sourceId: transaction.reference,
      metadata: {
        provider: "wompi",
        wompiTransactionId: transaction.id,
      },
    });

    return { credited: true, recharge, processSubscription: true } as const;
  });

  if (!registration.credited) return registration;

  if (registration.processSubscription) {
    const { recharge } = registration;
    const subscriptionResult = await processProviderSubscription(recharge.userId, {
      planId: typeof recharge.providerSubscriptionPlanId === "string"
        ? recharge.providerSubscriptionPlanId
        : null,
      rechargeRef,
    });
    if (subscriptionResult === "paid") invalidatePublicProviderCache();
  }

  return { credited: true };
}
