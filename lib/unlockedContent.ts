export type UnlockedContentItem = {
  sellerId: string;
  sellerName: string;
  mediaId: string;
  type: "photo" | "video" | null;
  description: string;
  purchasedAt: string | null;
};

export type UnlockedContentPage = {
  items: UnlockedContentItem[];
  nextCursor: string | null;
};
