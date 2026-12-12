export const getProviderSubscriptionDate = (value: unknown) => {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (
    typeof value === "object" &&
    "toDate" in value &&
    typeof value.toDate === "function"
  ) {
    return value.toDate() as Date;
  }
  return null;
};

export const isProviderSubscriptionPubliclyActive = (
  user: {
    subscriptionStatus?: unknown;
    subscriptionManualOverride?: unknown;
    subscriptionNextChargeAt?: unknown;
  },
  now = new Date()
) => {
  if (
    user.subscriptionManualOverride === true ||
    user.subscriptionStatus === "admin_override"
  ) {
    return true;
  }

  if (user.subscriptionStatus !== "active") return false;

  const nextChargeAt = getProviderSubscriptionDate(user.subscriptionNextChargeAt);

  return Boolean(nextChargeAt && nextChargeAt.getTime() > now.getTime());
};
