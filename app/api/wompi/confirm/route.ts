import { NextResponse } from "next/server";
import { creditApprovedRecharge } from "@/lib/wompiRecharge";

export const runtime = "nodejs";

const PRIVATE_KEY = process.env.WOMPI_PRIVATE_KEY?.trim();

export async function GET(request: Request) {
  try {
    const baseUrl = PRIVATE_KEY?.startsWith("prv_prod_")
      ? "https://production.wompi.co/v1"
      : PRIVATE_KEY?.startsWith("prv_test_")
        ? "https://sandbox.wompi.co/v1"
        : null;

    if (!baseUrl) {
      return NextResponse.json(
        { error: "Wompi no esta configurado" },
        { status: 500 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      return NextResponse.json(
        { error: "Transaccion requerida" },
        { status: 400 }
      );
    }

    const response = await fetch(
      `${baseUrl}/transactions/${id}`,
      {
        headers: {
          Authorization: `Bearer ${PRIVATE_KEY}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!response.ok) {
      return NextResponse.json(
        { error: "No pudimos consultar la transaccion" },
        { status: response.status }
      );
    }

    const { data: transaction } = await response.json();
    if (
      transaction?.id !== id ||
      typeof transaction.reference !== "string" ||
      !transaction.reference ||
      transaction.reference.includes("/") ||
      typeof transaction.status !== "string" ||
      !Number.isSafeInteger(transaction.amount_in_cents) ||
      transaction.amount_in_cents <= 0 ||
      typeof transaction.currency !== "string"
    ) {
      return NextResponse.json(
        { error: "Wompi devolvió una transacción inválida" },
        { status: 502 }
      );
    }

    const creditResult = await creditApprovedRecharge(transaction);

    return NextResponse.json({
      status: transaction.status,
      amountInCents: transaction.amount_in_cents,
      credited: creditResult.credited,
      reason: creditResult.reason || null,
    });
  } catch (error) {
    console.error("Error confirmando Wompi:", error);
    return NextResponse.json(
      { error: "Error confirmando el pago" },
      { status: 500 }
    );
  }
}
