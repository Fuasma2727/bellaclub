import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CatadorSignupInvite from "@/app/prestadores/_components/CatadorSignupInvite";
import PrestadoresPage from "@/app/prestadores/page";
import JsonLd from "@/components/JsonLd";
import {
  findProviderCityBySlug,
  targetSeoCities,
  type ProviderCitySeo,
} from "@/lib/providerCitySeo";
import { getPhoneSeoValues } from "@/lib/providerPhoneSeo";
import { getPublicProviderCards } from "@/lib/publicProviders";
import {
  getCanonicalProviderSearchRoute,
  getCanonicalProviderSearchRoutes,
  getRelatedProviderSearchText,
  type ProviderSearchRoute,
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

type CityFaq = {
  question: string;
  answer: string;
};

const cityDirectoryCopy: Record<string, {
  title: string;
  description: string;
  heading: string;
  paragraphs: string[];
  nearbyCitySlugs: string[];
} | undefined> = {
  "prepagos:la-ceja": {
    title: "Prepagos en La Ceja",
    description: "Consulta perfiles de prepagos en La Ceja, Antioquia. Filtra por zona y revisa fotos públicas, tarifas cuando estén publicadas y contacto por WhatsApp.",
    heading: "Cómo comparar perfiles en La Ceja",
    paragraphs: [
      "Revisa la zona que indica cada perfil para ubicarlo dentro de La Ceja. En la ficha puedes consultar las fotos públicas, la tarifa si está publicada y el tipo de verificación cuando aparezca un distintivo.",
      "Si estás buscando en otro municipio del Oriente antioqueño, puedes abrir el directorio de Rionegro desde los enlaces de abajo.",
    ],
    nearbyCitySlugs: ["rionegro"],
  },
  "escorts:bogota": {
    title: "Escorts y damas de compañía en Bogotá",
    description: "Explora perfiles de escorts y damas de compañía en Bogotá. Filtra por zona y consulta las fotos, tarifas publicadas y números de WhatsApp de cada ficha.",
    heading: "Cómo comparar perfiles en Bogotá",
    paragraphs: [
      "El directorio reúne perfiles que indican Bogotá como su ciudad. Usa el filtro para comparar fichas que publicaron una zona y abre cada perfil para revisar sus fotos y la información de contacto.",
      "Puedes consultar la tarifa cuando esté publicada y pulsar el distintivo para ver qué tipo de verificación tiene un perfil. Para buscar en Zipaquirá, abre su directorio desde los enlaces de abajo.",
    ],
    nearbyCitySlugs: ["zipaquira"],
  },
};

const uniqueTexts = (items: string[]) =>
  Array.from(new Set(items.filter(Boolean)));

const localCtrFocusRoutes = new Set<string>([
  "escorts:rionegro",
  "prepagos:rionegro",
  "putas:rionegro",
  "escorts:medellin",
  "prepagos:medellin",
  "putas:medellin",
  "escorts:la-ceja",
  "prepagos:la-ceja",
  "putas:la-ceja",
  "acompanantes:bello",
  "prepagos:bello",
  "escorts:bello",
  "acompanantes:zipaquira",
  "prepagos:zipaquira",
  "damas-de-compania:zipaquira",
]);

const localCtrFocusTerms: Record<string, string[]> = {
  "escorts:rionegro": [
    "escorts rionegro",
    "escorts en rionegro",
    "prepagos rionegro",
    "putas rionegro",
  ],
  "prepagos:rionegro": [
    "prepagos rionegro",
    "prepagos en rionegro",
    "escorts rionegro",
    "putas rionegro",
  ],
  "putas:rionegro": [
    "putas rionegro",
    "putas en rionegro",
    "escorts rionegro",
    "prepagos rionegro",
  ],
  "escorts:medellin": [
    "escorts medellin",
    "escorts en medellin",
    "prepagos medellin",
    "acompanantes medellin",
  ],
  "prepagos:medellin": [
    "prepagos medellin",
    "prepagos en medellin",
    "escorts medellin",
    "acompanantes medellin",
  ],
  "putas:medellin": [
    "putas medellin",
    "putas en medellin",
    "escorts medellin",
    "prepagos medellin",
  ],
  "escorts:la-ceja": [
    "escorts la ceja",
    "escorts en la ceja",
    "prepagos la ceja",
    "putas la ceja",
  ],
  "prepagos:la-ceja": [
    "prepagos la ceja",
    "prepagos en la ceja",
    "escorts la ceja",
    "putas la ceja",
  ],
  "putas:la-ceja": [
    "putas la ceja",
    "putas en la ceja",
    "escorts la ceja",
    "prepagos la ceja",
  ],
  "acompanantes:bello": [
    "acompanantes bello",
    "acompañantes bello",
    "acompanantes en bello",
    "prepagos bello",
  ],
  "prepagos:bello": [
    "prepagos bello",
    "prepagos en bello",
    "escorts bello",
    "acompanantes bello",
  ],
  "escorts:bello": [
    "escorts bello",
    "escorts en bello",
    "prepagos bello",
    "acompanantes bello",
  ],
  "acompanantes:zipaquira": [
    "acompanantes zipaquira",
    "acompañantes zipaquira",
    "acompañantes en zipaquirá",
    "damas de compania zipaquira",
  ],
  "prepagos:zipaquira": [
    "prepagos zipaquira",
    "prepagos en zipaquira",
    "acompanantes zipaquira",
    "damas de compania zipaquira",
  ],
  "damas-de-compania:zipaquira": [
    "damas de compania zipaquira",
    "damas de compañía zipaquira",
    "acompanantes zipaquira",
    "prepagos zipaquira",
  ],
};

const getCityRouteKey = (
  routeKey: ProviderSearchRouteKey,
  citySlug: string
) => `${routeKey}:${citySlug}`;

const isLocalCtrFocusRoute = (
  routeKey: ProviderSearchRouteKey,
  citySlug: string
) => localCtrFocusRoutes.has(getCityRouteKey(routeKey, citySlug));

const getLocalCtrFocusTerms = (
  routeKey: ProviderSearchRouteKey,
  citySlug: string
) => localCtrFocusTerms[getCityRouteKey(routeKey, citySlug)] || [];

const formatList = (items: string[]) => {
  if (items.length <= 1) return items[0] || "";

  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
};

const routeIntentFallback: Record<ProviderSearchRouteKey, string> = {
  escorts:
    "Esta categoria ayuda a revisar perfiles activos por ciudad, zona y contacto directo, con una lectura rapida desde movil.",
  prepagos:
    "Esta busqueda se organiza para comparar perfiles aprobados, fotos publicas y zonas disponibles dentro de la misma ciudad.",
  acompanantes:
    "La pagina conecta busquedas de acompanantes con perfiles visibles y datos practicos de ubicacion.",
  "damas-de-compania":
    "La vista agrupa perfiles aprobados para quienes buscan damas de compania por ciudad y zonas cercanas.",
  chicas:
    "La categoria sirve para explorar perfiles activos con fotos publicas, ubicacion y contacto directo.",
  masajistas:
    "La pagina ordena perfiles por ciudad para que la busqueda sea mas precisa y menos repetitiva.",
  universitarias:
    "La vista concentra perfiles visibles y relacionados con busquedas locales dentro de BelaClub.",
  putas:
    "La pagina conecta esta busqueda con perfiles visibles y categorias relacionadas como escorts y prepagos.",
};

const isRionegroPrepagos = (route: ProviderSearchRoute, city: ProviderCitySeo) =>
  route.key === "prepagos" && city.slug === "rionegro";

const buildCityMetaTitle = (
  route: ProviderSearchRoute,
  city: ProviderCitySeo
) => {
  const title = `${route.title} en ${city.city}`;

  if (isRionegroPrepagos(route, city)) return title;

  if (isLocalCtrFocusRoute(route.key, city.slug)) {
    return `${route.title} ${city.city} | ${title}`;
  }

  return `${title} | Perfiles aprobados`;
};

const buildCityMetaDescription = (
  route: ProviderSearchRoute,
  city: ProviderCitySeo,
  place: string
) => {
  if (isRionegroPrepagos(route, city)) {
    return "Consulta perfiles aprobados de prepagos en Rionegro, Antioquia. Revisa fotos públicas, zonas como San Antonio de Pereira y Llanogrande, y contacta por WhatsApp.";
  }

  if (isLocalCtrFocusRoute(route.key, city.slug)) {
    const focusTerms = getLocalCtrFocusTerms(route.key, city.slug);
    const focusText =
      focusTerms.length > 0
        ? ` Busquedas relacionadas: ${formatList(focusTerms.slice(0, 4))}.`
        : "";

    return `Encuentra ${route.pluralNoun} en ${place}: perfiles aprobados, fotos publicas, zonas disponibles y contacto directo por WhatsApp en BelaClub.${focusText}`;
  }

  return `Consulta perfiles de ${route.pluralNoun} en ${place}. Filtra por zona y revisa fotos públicas y datos de contacto en BelaClub.`;
};

const buildCityFaqs = (
  route: ProviderSearchRoute,
  city: ProviderCitySeo,
  place: string,
  profileCount: number,
  relatedSearchText: string
): CityFaq[] => {
  const profileText =
    profileCount > 0
      ? `${profileCount} perfiles visibles y aprobados`
      : "perfiles visibles y aprobados cuando esten disponibles";
  const zonesText =
    city.zones && city.zones.length > 0
      ? formatList(city.zones.slice(0, 5))
      : "las zonas disponibles en cada perfil";
  const nearbyText =
    city.nearbyCities && city.nearbyCities.length > 0
      ? `Tambien puedes revisar busquedas cercanas en ${formatList(
          city.nearbyCities.slice(0, 4)
        )}.`
      : "Tambien puedes revisar otras ciudades disponibles dentro de BelaClub.";

  return [
    {
      question: `Donde encontrar ${route.pluralNoun} en ${city.city}?`,
      answer: `En BelaClub puedes revisar ${profileText} en ${place}. La pagina prioriza perfiles activos, fotos publicas y contacto directo por WhatsApp.`,
    },
    {
      question: `Que zonas de ${city.city} se pueden revisar?`,
      answer: `Las busquedas se organizan alrededor de ${zonesText}. ${nearbyText}`,
    },
    {
      question: `La pagina de ${route.title} en ${city.city} se actualiza?`,
      answer:
        "Si. La pagina usa los perfiles activos, visibles y aprobados dentro de BelaClub, por eso el listado puede cambiar cuando se aprueban, pausan o actualizan perfiles.",
    },
    {
      question: `Tambien sirve para buscar ${relatedSearchText} en ${city.city}?`,
      answer:
        "Si. BelaClub conecta busquedas relacionadas con paginas filtradas por ciudad para que el usuario pueda comparar categorias sin salir del contexto local.",
    },
  ];
};

const buildCityContentParagraphs = ({
  route,
  city,
  profileCount,
  relatedSearchText,
}: {
  route: ProviderSearchRoute;
  city: ProviderCitySeo;
  profileCount: number;
  relatedSearchText: string;
}) => {
  const routeNote = city.routeNotes?.[route.key] || routeIntentFallback[route.key];
  const zonesText =
    city.zones && city.zones.length > 0
      ? `Zonas utiles para comparar: ${formatList(city.zones.slice(0, 6))}.`
      : "";
  const profileText =
    profileCount > 0
      ? `Actualmente se muestran ${profileCount} perfiles activos en ${city.city}; el listado cambia cuando un perfil se aprueba, se pausa o actualiza su informacion.`
      : `Esta pagina queda preparada para mostrar perfiles activos en ${city.city} tan pronto sean aprobados y visibles dentro de BelaClub.`;

  return uniqueTexts([
    city.seoIntro || "",
    city.localContext || "",
    routeNote,
    profileText,
    zonesText,
    city.mobilityContext || "",
    `Tambien se conectan busquedas relacionadas como ${relatedSearchText}, manteniendo el foco principal en perfiles de ${city.city}.`,
    city.trustContext || "",
  ]);
};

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

  const place = city.department
    ? `${city.city}, ${city.department}`
    : city.city;
  const directoryCopy = cityDirectoryCopy[getCityRouteKey(routeKey, city.slug)];
  const title = directoryCopy?.title || `${route.title} en ${city.city}`;
  const description = directoryCopy?.description || buildCityMetaDescription(route, city, place);
  const canonicalRoute = getCanonicalProviderSearchRoute(routeKey, city.slug);
  const canonicalPath = `/${canonicalRoute.segment}/${city.slug}`;

  return {
    title: directoryCopy?.title || buildCityMetaTitle(route, city),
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

  const directoryCopy = cityDirectoryCopy[getCityRouteKey(routeKey, city.slug)];
  const title = directoryCopy?.title || `${route.title} en ${city.city}`;
  const place = city.department
    ? `${city.city}, ${city.department}`
    : city.city;
  const canonicalRoute = getCanonicalProviderSearchRoute(routeKey, city.slug);
  const nationalRoute = getCanonicalProviderSearchRoute(routeKey);
  const pageUrl = absoluteSiteUrl(`/${canonicalRoute.segment}/${city.slug}`);
  const cityProviders = await getPublicProviderCards({ citySlug: city.slug });
  const relatedSearchText = getRelatedProviderSearchText(route.key);
  const faqs = directoryCopy
    ? []
    : buildCityFaqs(route, city, place, cityProviders.length, relatedSearchText);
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
  const cityDescription = directoryCopy?.description || (
    isRionegroPrepagos(route, city)
      ? buildCityMetaDescription(route, city, place)
      : isLocalCtrFocusRoute(route.key, city.slug)
        ? `Perfiles aprobados en ${place}, para busquedas como ${formatList(
            getLocalCtrFocusTerms(route.key, city.slug).slice(0, 4)
          )}, con fotos publicas, zonas disponibles y contacto directo por WhatsApp en BelaClub.`
        : `Perfiles aprobados en ${place}, con fotos publicas, zonas disponibles y contacto directo por WhatsApp en BelaClub.`
  );
  const cityContentParagraphs = directoryCopy?.paragraphs || buildCityContentParagraphs({
    route,
    city,
    profileCount: cityProviders.length,
    relatedSearchText,
  });

  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: title,
            description: directoryCopy?.description || `${route.title} con perfiles aprobados en ${city.city}${
              city.department ? `, ${city.department}` : ""
            }, fotos públicas, zonas disponibles y contacto por WhatsApp dentro de BelaClub. Búsquedas relacionadas: ${relatedSearchText}.`,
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
          ...(faqs.length > 0 ? [{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqs.map((faq) => ({
              "@type": "Question",
              name: faq.question,
              acceptedAnswer: {
                "@type": "Answer",
                text: faq.answer,
              },
            })),
          }] : []),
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
        seoContent={{
          heading: directoryCopy?.heading || `${route.title} en ${city.city}: perfiles, zonas y contexto local`,
          paragraphs: cityContentParagraphs,
          faqs,
          zones: directoryCopy ? undefined : city.zones,
          relatedLinks: directoryCopy ? relatedCityLinks : [...sameCityLinks, ...relatedCityLinks],
        }}
        showPageIntro={Boolean(directoryCopy)}
        showZoneShortcuts={Boolean(directoryCopy)}
      />
    </>
  );
}
