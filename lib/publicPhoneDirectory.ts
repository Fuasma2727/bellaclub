import { getPhoneSeoValues } from "@/lib/providerPhoneSeo";
import type { PublicProviderCard } from "@/lib/publicProviders";
import type { SupportAdvisor } from "@/lib/supportAdvisors";

export const rionegroPath = "/escorts/rionegro";
export const phoneDirectoryPath = `${rionegroPath}#telefonos`;

export type PhoneContact = {
  number: string;
  international: string;
  advisors: string[];
  profiles: { name: string; city: string; href: string }[];
};

// Accept only the existing public feeds. Never serialize a user or provider record.
export function getPublicPhoneDirectory(
  advisors: readonly SupportAdvisor[],
  providers: readonly PublicProviderCard[]
) {
  const contacts = new Map<string, PhoneContact>();
  function entryFor(raw: string | undefined, source: "support" | "profile") {
    const phone = getPhoneSeoValues(raw);
    // A profile link needs a routable /telefono URL. Support uses a direct tel link.
    if (source === "profile" && !phone.canonicalDigits) return;
    const international = phone.internationalDigits || phone.digits;
    if (!/^[1-9]\d{7,14}$/.test(international)) return;
    const existing = contacts.get(international);
    if (existing) return existing;
    const contact: PhoneContact = {
      number: phone.canonicalDigits || international,
      international,
      advisors: [],
      profiles: [],
    };
    contacts.set(international, contact);
    return contact;
  }

  for (const advisor of advisors) {
    if (advisor.active) entryFor(advisor.phone, "support")?.advisors.push(advisor.name);
  }
  for (const provider of providers) {
    entryFor(provider.whatsapp, "profile")?.profiles.push({
      name: provider.name?.trim() || "Ver perfil",
      city: provider.city?.trim() || "",
      href: provider.profilePath,
    });
  }
  return Array.from(contacts.values()).sort((a, b) =>
    a.number.localeCompare(b.number)
  );
}

export function filterPhoneDirectory(contacts: PhoneContact[], query: string) {
  if (!query.trim()) return contacts;
  const digits = query.replace(/\D/g, "").replace(/^00/, "");
  if (!digits) return [];
  return contacts.filter(({ number, international }) =>
    number.startsWith(digits) || international.startsWith(digits)
  );
}
