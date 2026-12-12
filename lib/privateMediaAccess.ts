import crypto from "crypto";
import { isSupportedVideoUrl } from "@/lib/mediaCompatibility";

type PurchaseRecord = {
  sellerId: string;
  mediaId: string;
  purchasedAt?: unknown;
};

type PrivateMediaItem = {
  id?: string;
  type?: "photo" | "video";
  url?: string;
  private?: boolean;
  description?: string;
  playbackStatus?: "ready" | "failed" | null;
};

export const readPurchasedContent = (value: unknown): PurchaseRecord[] => {
  if (!Array.isArray(value)) return [];

  return value.filter((item): item is PurchaseRecord =>
    typeof item?.sellerId === "string" && Boolean(item.sellerId) && !item.sellerId.includes("/") &&
    typeof item?.mediaId === "string" && Boolean(item.mediaId)
  );
};

export const findPrivateMedia = (value: unknown, mediaId: string) => {
  const media = Array.isArray(value) ? (value as (PrivateMediaItem | null)[]) : [];
  const item = media.find((entry, index) => (entry?.id || `legacy-${index}`) === mediaId);

  if (!item?.private || !item.url) return null;
  if (item.type === "video" && item.playbackStatus === "failed" && isSupportedVideoUrl(item.url)) {
    return null;
  }

  return { ...item, url: item.url };
};

const TOKEN_TTL_SECONDS = 30 * 60;

const getSecret = () => {
  const dedicatedSecret = process.env.PRIVATE_MEDIA_SECRET;
  const fallbackSecret =
    process.env.WOMPI_INTEGRITY_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY ||
    process.env.BUNNY_API_KEY;
  const secret =
    dedicatedSecret ||
    (process.env.NODE_ENV === "production" ? "" : fallbackSecret);

  if (!secret) {
    throw new Error("PRIVATE_MEDIA_SECRET_NOT_CONFIGURED");
  }

  return secret;
};

const sign = (value: string) => {
  return crypto.createHmac("sha256", getSecret()).update(value).digest("hex");
};

export const createPrivateMediaToken = (input: {
  buyerId: string;
  sellerId: string;
  mediaId: string;
  expiresAt?: number;
}) => {
  const expiresAt =
    input.expiresAt || Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const payload = `${input.buyerId}.${input.sellerId}.${input.mediaId}.${expiresAt}`;

  return {
    expiresAt,
    signature: sign(payload),
  };
};

export const createPrivateMediaUrl = (
  _request: Request,
  input: {
    buyerId: string;
    sellerId: string;
    mediaId: string;
  }
) => {
  const { expiresAt, signature } = createPrivateMediaToken(input);
  const url = new URL("/api/private-media", "https://belaclub.local");

  url.searchParams.set("buyerId", input.buyerId);
  url.searchParams.set("sellerId", input.sellerId);
  url.searchParams.set("mediaId", input.mediaId);
  url.searchParams.set("expiresAt", String(expiresAt));
  url.searchParams.set("signature", signature);

  return `${url.pathname}${url.search}`;
};

export const verifyPrivateMediaToken = (input: {
  buyerId: string;
  sellerId: string;
  mediaId: string;
  expiresAt: number;
  signature: string;
}) => {
  if (!input.expiresAt || input.expiresAt < Math.floor(Date.now() / 1000)) {
    return false;
  }

  if (!/^[a-f0-9]{64}$/i.test(input.signature)) {
    return false;
  }

  const expected = createPrivateMediaToken({
    buyerId: input.buyerId,
    sellerId: input.sellerId,
    mediaId: input.mediaId,
    expiresAt: input.expiresAt,
  }).signature;

  const left = Buffer.from(expected, "hex");
  const right = Buffer.from(input.signature, "hex");

  if (left.length !== right.length) return false;

  return crypto.timingSafeEqual(left, right);
};
