import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { createPrivateMediaUrl, findPrivateMedia, readPurchasedContent } from "@/lib/privateMediaAccess";
import { authRouteError, requireAuthenticatedUser, requireUserDocument } from "@/lib/serverAuth";
import type { UnlockedContentPage } from "@/lib/unlockedContent";

const pageSize = 12;

type Cursor = {
  time: number;
  key: string;
};

const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status,
  headers: { "Cache-Control": "private, no-store" },
});

const purchaseTime = (value: unknown) => {
  const time = typeof value === "string" ? Date.parse(value)
    : value instanceof Date ? value.getTime()
    : typeof value === "object" && value !== null && "toMillis" in value && typeof value.toMillis === "function"
      ? value.toMillis()
      : 0;
  return Number.isFinite(time) ? time : 0;
};

const compare = (left: Cursor, right: Cursor) => {
  if (left.time !== right.time) return right.time - left.time;
  if (left.key === right.key) return 0;
  return left.key < right.key ? -1 : 1;
};

const readCursor = (value: string): Cursor | null => {
  try {
    const cursor = JSON.parse(value) as Partial<Cursor> | null;
    if (typeof cursor?.time === "number" && Number.isFinite(cursor.time) && typeof cursor.key === "string") {
      return { time: cursor.time, key: cursor.key };
    }
  } catch {
    return null;
  }
  return null;
};

export async function GET(request: Request) {
  try {
    const { uid } = await requireAuthenticatedUser(request);
    const { data } = await requireUserDocument(uid);
    const purchases = readPurchasedContent(data.purchasedContent);
    const { searchParams } = new URL(request.url);
    const sellerId = searchParams.get("sellerId");
    const mediaId = searchParams.get("mediaId");
    const users = adminDb.collection("users");

    if (sellerId !== null || mediaId !== null) {
      if (!sellerId || !mediaId) return json({ error: "Selecciona un archivo." }, 400);
      const purchase = purchases.find((item) => item.sellerId === sellerId && item.mediaId === mediaId);
      if (!purchase) return json({ error: "Este archivo no está disponible." }, 404);

      const seller = await users.doc(purchase.sellerId).get();
      const media = findPrivateMedia(seller.data()?.media, purchase.mediaId);
      if (!media) return json({ error: "Este archivo no está disponible." }, 404);

      return json({ url: createPrivateMediaUrl(request, { buyerId: uid, sellerId, mediaId }) });
    }

    const cursorValue = searchParams.get("cursor");
    const cursor = cursorValue ? readCursor(cursorValue) : null;
    if (cursorValue && !cursor) return json({ error: "La página solicitada no es válida." }, 400);

    const sorted = purchases.map((purchase) => ({
      ...purchase,
      time: purchaseTime(purchase.purchasedAt),
      key: JSON.stringify([purchase.sellerId, purchase.mediaId]),
    })).sort(compare);

    const page = [];
    const seen = new Set<string>();
    for (const purchase of sorted) {
      if (seen.has(purchase.key)) continue;
      seen.add(purchase.key);
      if (cursor && compare(purchase, cursor) <= 0) continue;

      page.push(purchase);
      if (page.length > pageSize) break;
    }

    const hasMore = page.length > pageSize;
    const current = page.slice(0, pageSize);
    const sellerIds = [...new Set(current.map((purchase) => purchase.sellerId))];
    const sellers = sellerIds.length
      ? await adminDb.getAll(...sellerIds.map((id) => users.doc(id)), { fieldMask: ["name", "media"] })
      : [];
    const sellersById = new Map(sellers.map((seller) => [seller.id, seller.data()]));

    const last = current.at(-1);
    const result: UnlockedContentPage = {
      items: current.map(({ sellerId, mediaId, time }) => {
        const seller = sellersById.get(sellerId);
        const media = findPrivateMedia(seller?.media, mediaId);
        return {
          sellerId,
          sellerName: typeof seller?.name === "string" ? seller.name : "",
          mediaId,
          type: media ? media.type === "video" ? "video" : "photo" : null,
          description: typeof media?.description === "string" ? media.description : "",
          purchasedAt: time ? new Date(time).toISOString() : null,
        };
      }),
      nextCursor: hasMore && last ? JSON.stringify({ time: last.time, key: last.key }) : null,
    };
    return json(result);
  } catch (error) {
    const authError = authRouteError(error);
    if (authError.status !== 401 || authError.message !== "No autorizado") {
      return json({ error: authError.message }, authError.status);
    }

    console.error("Error loading unlocked content", error);
    return json({ error: "No pudimos cargar tu contenido." }, 500);
  }
}
