import type { MetadataRoute } from "next";
import {
  citySlug,
  getProviderCityPriority,
  getPublicProviderCities,
  targetSeoCities,
} from "@/lib/providerCitySeo";
import {
  getProviderPhonePath,
  getProviderProfilePath,
  getPublicProviderCards,
} from "@/lib/publicProviders";
import { getCanonicalProviderSearchRoutes } from "@/lib/providerSearchRoutes";
import { siteUrl } from "@/lib/siteUrl";
import { latestProviderModification } from "@/lib/sitemapDates";

export const dynamic = "force-dynamic";

const getSearchCityRoutePriority = (
  routeKey: string,
  city: { slug: string }
) => {
  if (city.slug === "rionegro") {
    return 1;
  }

  const cityPriority = getProviderCityPriority(city.slug);

  if (cityPriority >= 0.85) {
    return routeKey === "escorts" ? 0.96 : 0.9;
  }

  return routeKey === "escorts" ? 0.84 : 0.8;
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = siteUrl;
  const cities = await getPublicProviderCities();
  const providers = await getPublicProviderCards({ requireAvailable: true });
  const directoryModified = latestProviderModification(providers);
  const targetCitySlugs = new Set(targetSeoCities.map((city) => city.slug));
  const providersByCity = new Map<string, typeof providers>();
  const phoneRoutes = new Map<string, MetadataRoute.Sitemap[number]>();

  for (const provider of providers) {
    const slug = citySlug(provider.city || "");
    const cityProviders = providersByCity.get(slug) ?? [];
    cityProviders.push(provider);
    providersByCity.set(slug, cityProviders);

    const phonePath = getProviderPhonePath(provider);
    if (phonePath && !phoneRoutes.has(phonePath)) {
      phoneRoutes.set(phonePath, {
        url: `${baseUrl}${phonePath}`,
        lastModified: latestProviderModification([provider]),
        changeFrequency: "weekly",
      });
    }
  }

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...getCanonicalProviderSearchRoutes().map((route) => ({
      url: `${baseUrl}/${route.segment}`,
      lastModified: directoryModified,
      changeFrequency: "daily" as const,
      priority: route.key === "escorts" ? 1 : 0.9,
    })),
    {
      url: `${baseUrl}/terminos`,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${baseUrl}/privacidad`,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${baseUrl}/seguridad`,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${baseUrl}/reembolsos`,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${baseUrl}/soporte`,
      changeFrequency: "monthly",
      priority: 0.4,
    },
  ];

  const searchCityRoutes: MetadataRoute.Sitemap = cities.flatMap((city) => {
    const cityProviders = providersByCity.get(city.slug);
    if (!cityProviders) return [];

    const lastModified = latestProviderModification(cityProviders);
    return getCanonicalProviderSearchRoutes(city.slug).map((route) => ({
      url: `${baseUrl}/${route.segment}/${city.slug}`,
      lastModified,
      changeFrequency: "daily" as const,
      priority: getSearchCityRoutePriority(route.key, city),
    }));
  });
  const profileRoutes: MetadataRoute.Sitemap = providers.map((provider) => ({
    url: `${baseUrl}${getProviderProfilePath(provider)}`,
    lastModified: latestProviderModification([provider]),
    changeFrequency: "weekly",
    priority:
      citySlug(provider.city || "") === "rionegro"
        ? 0.9
        : targetCitySlugs.has(citySlug(provider.city || ""))
          ? 0.84
          : 0.72,
  }));
  return [...staticRoutes, ...searchCityRoutes, ...profileRoutes, ...phoneRoutes.values()];
}
