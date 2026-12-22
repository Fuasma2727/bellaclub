import type { Metadata } from "next";
import PrestadoresPage from "@/app/prestadores/page";
import JsonLd from "@/components/JsonLd";
import { getDirectoryCities } from "@/lib/providerCitySeo";
import { getPublicProviderCards } from "@/lib/publicProviders";
import {
  getCanonicalProviderSearchRoutes,
  providerSearchRoutesByKey,
} from "@/lib/providerSearchRoutes";
import { absoluteSiteUrl, siteHomeUrl } from "@/lib/siteUrl";

export const dynamic = "force-dynamic";

const pageTitle = providerSearchRoutesByKey.prepagos.baseTitle;
const pageDescription =
  "Explora el directorio de prepagos en Colombia. Elige una ciudad para ver perfiles aprobados, fotos públicas y opciones de contacto por WhatsApp.";

export const metadata: Metadata = {
  title: pageTitle,
  description: pageDescription,
  alternates: {
    canonical: "/prepagos",
  },
  openGraph: {
    title: `${pageTitle} | BelaClub`,
    description: pageDescription,
    url: "/prepagos",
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
    title: `${pageTitle} | BelaClub`,
    description: pageDescription,
    images: ["/og-image.png"],
  },
};

export default async function PrepagosPage() {
  const pageUrl = absoluteSiteUrl("/prepagos");
  const initialProviders = await getPublicProviderCards();
  const cities = getDirectoryCities(initialProviders);
  const cityLinks = cities.map((city) => ({
    href: `/prepagos/${city.slug}`,
    label: `Prepagos en ${city.city}`,
  }));
  const relatedCitySearchLinks = cities.flatMap((city) =>
    getCanonicalProviderSearchRoutes(city.slug)
      .filter((route) => route.key !== "prepagos")
      .map((route) => ({
        href: `/${route.segment}/${city.slug}`,
        label: `${route.title} en ${city.city}`,
      }))
  );

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: pageTitle,
          description: pageDescription,
          url: pageUrl,
          isPartOf: {
            "@type": "WebSite",
            name: "BelaClub",
            url: siteHomeUrl,
          },
        }}
      />
      <PrestadoresPage
        pageTitle={pageTitle}
        pageEyebrow="Explora por ciudad"
        pageDescription={pageDescription}
        initialProviders={initialProviders}
        seoCityLinks={cityLinks}
        seoContent={{
          heading: "Prepagos por ciudad en BelaClub",
          paragraphs: [
            "Usa el filtro por departamento o elige una ciudad para consultar sus perfiles y las zonas indicadas en cada ficha.",
          ],
          relatedLinks: relatedCitySearchLinks,
        }}
      />
    </>
  );
}
