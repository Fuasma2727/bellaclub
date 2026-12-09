import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { reconcileWompiPayments } from "@/lib/wompiReconciliation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = request.headers.get("authorization");
  const expected = Buffer.from(`Bearer ${secret}`);
  const supplied = Buffer.from(auth || "");
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const summary = await reconcileWompiPayments();
    return NextResponse.json({ summary }, { status: summary.failed ? 500 : 200 });
  } catch (error) {
    console.error("Wompi reconciliation failed:", error);
    return NextResponse.json({ error: "No pudimos conciliar los pagos" }, { status: 503 });
  }
}
