import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CatadorSignupInvite from "@/app/prestadores/_components/CatadorSignupInvite";
import PrestadoresPage from "@/app/prestadores/page";
import JsonLd from "@/components/JsonLd";
import PublicPhoneDirectory from "@/components/PublicPhoneDirectory";
import {
  citySlug as toCitySlug,
  findProviderCityBySlug,
  targetSeoCities,
  type ProviderCitySeo,
} from "@/lib/providerCitySeo";
import { getPhoneSeoValues } from "@/lib/providerPhoneSeo";
import { getPublicPhoneDirectory, rionegroPath } from "@/lib/publicPhoneDirectory";
import { getPublicSupportAdvisors } from "@/lib/supportAdvisors.server";
import { getPublicProviderCards, type PublicProviderCard } from "@/lib/publicProviders";
import {
  getCanonicalProviderSearchRoute,
  getCanonicalProviderSearchRoutes,
  providerSearchRoutesByKey,
  type ProviderSearchRouteKey,
} from "@/lib/providerSearchRoutes";
import { absoluteSiteUrl, siteUrl } from "@/lib/siteUrl";

export const PROVIDER_SEARCH_REVALIDATE_SECONDS = 300;

type CityPageProps = {
  params: Promise<{
    citySlug: string;
  }>;
};

const cityDirectoryCopy: Record<string, {
  title: string;
  description: string;
  heading: string;
  paragraphs: string[];
  nearbyCitySlugs: string[];
} | undefined> = {
  "prepagos:bogota": {
    title: "Prepagos en Bogotá",
    description: "Compara las tarifas publicadas por prepagos en Bogotá. Elige una zona para ver las fichas de ese sector con sus fotos y datos de contacto.",
    heading: "Tarifas y zonas de Bogotá",
    paragraphs: [
      "Si buscas en una localidad de Bogotá, selecciona la zona en el filtro. Al quitar el filtro también verás las fichas que indican Bogotá sin especificar un sector.",
      "Los perfiles de Zipaquirá tienen su propio directorio, separado del listado de Bogotá.",
    ],
    nearbyCitySlugs: ["zipaquira"],
  },
  "prepagos:buga": {
    title: "Prepagos en Buga",
    description: "Consulta los perfiles de prepagos en Buga, Valle del Cauca. Revisa las fotos, la tarifa publicada y el número de WhatsApp de cada ficha.",
    heading: "Perfiles de Guadalajara de Buga",
    paragraphs: [
      "Este listado reúne las fichas que indican Buga como ciudad. Si una ficha solo muestra el municipio, consulta el sector directamente en el contacto del perfil.",
    ],
    nearbyCitySlugs: [],
  },
  "prepagos:la-ceja": {
    title: "Prepagos en La Ceja",
    description: "Consulta perfiles de prepagos en La Ceja, Antioquia, con fotos públicas y contacto por WhatsApp. Revisa la zona y la tarifa que indique cada ficha.",
    heading: "Cómo comparar perfiles en La Ceja",
    paragraphs: [
      "Revisa la zona que indica cada perfil para ubicarlo dentro de La Ceja. En la ficha puedes consultar las fotos públicas, la tarifa si está publicada y el tipo de verificación cuando aparezca un distintivo.",
      "Si estás buscando en otro municipio del Oriente antioqueño, puedes abrir el directorio de Rionegro desde los enlaces de abajo.",
    ],
    nearbyCitySlugs: ["rionegro"],
  },
  "escorts:bogota": {
    title: "Escorts y damas de compañía en Bogotá",
    description: "Explora perfiles de escorts y damas de compañía en Bogotá. Consulta fotos públicas, contacto por WhatsApp y los datos de zona y tarifa de cada ficha.",
    heading: "Cómo comparar perfiles en Bogotá",
    paragraphs: [
      "El directorio reúne perfiles que indican Bogotá como su ciudad. Cuando publiquen una zona, puedes usar el filtro para comparar fichas del mismo sector.",
      "Puedes consultar la tarifa cuando esté publicada y pulsar el distintivo para ver qué tipo de verificación tiene un perfil. Para buscar en Zipaquirá, abre su directorio desde los enlaces de abajo.",
    ],
    nearbyCitySlugs: ["zipaquira"],
  },
  "escorts:rionegro": {
    title: "Escorts en Rionegro",
    description: "Explora perfiles de escorts en Rionegro, Antioquia. Filtra por sector o consulta un celular para saber si figura en soporte o en un perfil público de BelaClub.",
    heading: "Cómo elegir una zona de Rionegro",
    paragraphs: [
      "Usa el filtro de zona si buscas en un sector concreto de Rionegro, como Llanogrande o San Antonio de Pereira. Solo aparecen las zonas que indican los perfiles del listado.",
      "Si buscas en La Ceja, abre el directorio de ese municipio para ver sus propias fichas.",
    ],
    nearbyCitySlugs: ["la-ceja"],
  },
};

function directoryDescription(routeKey: ProviderSearchRouteKey, city: ProviderCitySeo) {
  const place = city.department && city.slug !== "bogota"
    ? `${city.city}, ${city.department}`
    : city.city;
  if (routeKey === "prepagos") {
    if (city.slug === "rionegro") {
      return "Consulta perfiles aprobados de prepagos en Rionegro, Antioquia. Revisa fotos públicas, zonas como San Antonio de Pereira y Llanogrande, y contacta por WhatsApp.";
    }
    return `Consulta las tarifas que publican los perfiles de prepagos en ${place}. Filtra por zona y revisa las fotos y el contacto de cada ficha.`;
  }
  const route = providerSearchRoutesByKey[routeKey];
  return `Explora perfiles de ${route.pluralNoun} en ${place}. Consulta las fotos públicas, el sector y los distintivos de verificación de cada perfil.`;
}

function citySummary(
  routeKey: ProviderSearchRouteKey,
  city: ProviderCitySeo,
  providers: PublicProviderCard[]
) {
  if (!providers.length) return [];

  const count = providers.length;
  const profiles = count === 1 ? "un perfil" : `${count} perfiles`;
  const zones = new Map<string, number>();
  for (const provider of providers) {
    const zone = provider.zone?.trim();
    if (zone) zones.set(zone, (zones.get(zone) || 0) + 1);
  }

  if (routeKey === "prepagos") {
    const withPrice = providers.filter(({ price }) => Number(price) > 0).length;
    const priceText = withPrice === 0
      ? "Las tarifas se pueden consultar directamente con cada perfil."
      : withPrice === count
        ? count === 1
          ? "La ficha incluye la tarifa."
          : "Todas las fichas incluyen la tarifa."
        : `${withPrice} de las ${count} fichas ${withPrice === 1 ? "incluye" : "incluyen"} la tarifa.`;
    const sectors = [...zones]
      .sort(([a, n], [b, m]) => m - n || a.localeCompare(b, "es"))
      .slice(0, 6)
      .map(([zone, total]) => `${zone} (${total})`);

    return [
      `Hay ${profiles} en ${city.city}. ${priceText}`,
      ...(sectors.length ? [`Fichas por zona en ${city.city} · ${sectors.join(" · ")}`] : []),
    ];
  }

  const badges = providers.filter(({ verificationBadge }) => verificationBadge).length;
  const summary = [`En ${city.city} hay ${profiles} con fotos públicas.`];
  if (badges) {
    const badgeText = badges === 1
      ? "Una ficha muestra un distintivo de verificación."
      : `${badges} fichas muestran un distintivo de verificación.`;
    summary.push(`${badgeText} Pulsa el distintivo para ver cómo se verificó el perfil.`);
  }
  return summary;
}

export async function generateProviderCityStaticParams() {
  return [];
}

export async function generateProviderCityMetadata(
  routeKey: ProviderSearchRouteKey,
  { params }: CityPageProps
): Promise<Metadata> {
  const route = providerSearchRoutesByKey[routeKey];
  const { citySlug } = await params;
  const city = await findProviderCityBySlug(citySlug);

  if (!city) {
    return {
      title: `${route.title} por ciudad`,
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const directoryCopy = cityDirectoryCopy[`${routeKey}:${city.slug}`];
  const title = directoryCopy?.title || `${route.title} en ${city.city}`;
  const description = directoryCopy?.description || directoryDescription(routeKey, city);
  const canonicalRoute = getCanonicalProviderSearchRoute(routeKey, city.slug);
  const canonicalPath = `/${canonicalRoute.segment}/${city.slug}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title: `${title} | BelaClub`,
      description,
      url: canonicalPath,
      siteName: "BelaClub",
      images: [
        {
          url: "/og-image.png",
          width: 1200,
          height: 630,
          alt: "BelaClub",
        },
      ],
      type: "website",
      locale: "es_CO",
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | BelaClub`,
      description,
      images: ["/og-image.png"],
    },
  };
}

export default async function ProviderCitySearchPage({
  routeKey,
  params,
}: CityPageProps & {
  routeKey: ProviderSearchRouteKey;
}) {
  const route = providerSearchRoutesByKey[routeKey];
  const { citySlug } = await params;
  const city = await findProviderCityBySlug(citySlug);

  if (!city) notFound();

  const directoryCopy = cityDirectoryCopy[`${routeKey}:${city.slug}`];
  const title = directoryCopy?.title || `${route.title} en ${city.city}`;
  const canonicalRoute = getCanonicalProviderSearchRoute(routeKey, city.slug);
  const nationalRoute = getCanonicalProviderSearchRoute(routeKey);
  const pageUrl = absoluteSiteUrl(`/${canonicalRoute.segment}/${city.slug}`);
  const showPhones = `/${route.segment}/${city.slug}` === rionegroPath;
  const [providers, advisors] = await Promise.all([
    getPublicProviderCards(showPhones ? undefined : { citySlug: city.slug }),
    showPhones ? getPublicSupportAdvisors() : [],
  ]);
  // The phone lookup is national. Cards, filters and structured data stay local.
  const cityProviders = showPhones
    ? providers.filter((provider) => toCitySlug(provider.city || "") === city.slug)
    : providers;
  const contacts = showPhones ? getPublicPhoneDirectory(advisors, providers) : [];
  const relatedRoutes = targetSeoCities
    .filter((item) => directoryCopy
      ? directoryCopy.nearbyCitySlugs.includes(item.slug)
      : item.slug !== city.slug
    )
    .slice(0, 6);
  const sameCityLinks = getCanonicalProviderSearchRoutes(city.slug)
    .filter((item) => item.key !== route.key)
    .map((item) => ({
      href: `/${item.segment}/${city.slug}`,
      label: `${item.title} en ${city.city}`,
    }));
  const relatedCityLinks = relatedRoutes.map((item) => {
    const cityRoute = getCanonicalProviderSearchRoute(route.key, item.slug);
    return {
      href: `/${cityRoute.segment}/${item.slug}`,
      label: `${cityRoute.title} en ${item.city}`,
    };
  });
  const cityDescription = directoryCopy?.description || directoryDescription(routeKey, city);
  const cityContentParagraphs = [
    ...citySummary(routeKey, city, cityProviders),
    ...(directoryCopy?.paragraphs ?? []),
  ];

  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: title,
            description: cityDescription,
            url: pageUrl,
            isPartOf: {
              "@type": "WebSite",
              name: "BelaClub",
              url: siteUrl,
            },
            spatialCoverage: {
              "@type": "City",
              name: city.city,
              containedInPlace: city.department
                ? {
                    "@type": "AdministrativeArea",
                    name: city.department,
                  }
                : undefined,
            },
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: "BelaClub",
                item: siteUrl,
              },
              {
                "@type": "ListItem",
                position: 2,
                name: nationalRoute.label,
                item: absoluteSiteUrl(`/${nationalRoute.segment}`),
              },
              {
                "@type": "ListItem",
                position: 3,
                name: city.city,
                item: pageUrl,
              },
            ],
          },
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `Perfiles de ${route.pluralNoun} en ${city.city}`,
            itemListElement: cityProviders
              .slice(0, 30)
              .map((provider, index) => {
                const phoneSeo = getPhoneSeoValues(provider.whatsapp);

                return {
                  "@type": "ListItem",
                  position: index + 1,
                  name: phoneSeo.canonicalDigits
                    ? `${provider.name || `Perfil en ${city.city}`} WhatsApp ${phoneSeo.canonicalDigits}`
                    : provider.name || `Perfil en ${city.city}`,
                  url: `${siteUrl}${provider.profilePath}`,
                  item: {
                    "@type": "Person",
                    name: provider.name || `Perfil en ${city.city}`,
                    telephone:
                      phoneSeo.formattedInternational ||
                      phoneSeo.raw ||
                      undefined,
                    identifier: phoneSeo.canonicalDigits || undefined,
                    url: `${siteUrl}${provider.profilePath}`,
                  },
                };
              }),
          },
        ]}
      />
      <PrestadoresPage
        signupInvite={<CatadorSignupInvite />}
        initialCity={city.city}
        initialDepartment={city.department}
        pageTitle={title}
        pageEyebrow={directoryCopy ? "" : `${route.label} por ciudad`}
        pageDescription={cityDescription}
        seoCityLinks={sameCityLinks}
        initialProviders={cityProviders}
        phoneDirectory={contacts.length > 0 && <PublicPhoneDirectory contacts={contacts} />}
        seoContent={{
          heading: directoryCopy?.heading || (routeKey === "prepagos"
            ? `Tarifas y zonas de ${city.city}`
            : `Perfiles de ${city.city}`),
          paragraphs: cityContentParagraphs,
          relatedLinks: [
            { href: `/${nationalRoute.segment}`, label: nationalRoute.baseTitle },
            ...relatedCityLinks,
          ],
        }}
        showPageIntro={Boolean(directoryCopy)}
        showZoneShortcuts={Boolean(directoryCopy) || routeKey === "prepagos"}
      />
    </>
  );
}
