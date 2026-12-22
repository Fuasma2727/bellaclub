import {
  getErrorMessage,
  isTimeoutError,
  withTimeout,
} from "@/lib/asyncTimeout";
import { adminDb } from "@/lib/firebaseAdmin";
import { isProviderSubscriptionPubliclyActive } from "@/lib/providerSubscription";

export type ProviderCitySeo = {
  city: string;
  department: string;
  slug: string;
  count: number;
  priority?: number;
  zones?: string[];
  seoIntro?: string;
  searchFocus?: string[];
  nearbyCities?: string[];
  localContext?: string;
  mobilityContext?: string;
  trustContext?: string;
  routeNotes?: Record<string, string>;
};

type ProviderCityCache = {
  cities: ProviderCitySeo[];
  expiresAt: number;
  staleUntil: number;
  inFlight?: Promise<ProviderCitySeo[]>;
};

const PROVIDER_CITY_CACHE_TTL_MS = 5 * 60 * 1000;
const PROVIDER_CITY_STALE_TTL_MS = 24 * 60 * 60 * 1000;
const PROVIDER_CITY_FIRESTORE_TIMEOUT_MS = Number(
  process.env.PROVIDER_CITY_FIRESTORE_TIMEOUT_MS || 3500
);

export const targetSeoCities: ProviderCitySeo[] = [
  {
    city: "Rionegro",
    department: "Antioquia",
    slug: "rionegro",
    count: 0,
    priority: 1,
    nearbyCities: ["La Ceja", "Marinilla", "Guarne", "El Carmen de Viboral"],
    zones: [
      "San Antonio de Pereira",
      "Centro",
      "Llanogrande",
      "Aeropuerto Jose Maria Cordova",
      "Porvenir",
    ],
    searchFocus: [
      "escorts rionegro",
      "escorts en rionegro",
      "prepagos rionegro",
      "prepagos en rionegro",
      "putas rionegro",
      "putas en rionegro",
    ],
    localContext:
      "Rionegro concentra busquedas del oriente antioqueno, especialmente cerca de San Antonio de Pereira, Llanogrande, el Centro y el corredor del aeropuerto.",
    mobilityContext:
      "La ciudad conecta rapido con La Ceja, Marinilla, Guarne y Medellin, por eso conviene revisar zona disponible y contacto directo antes de coordinar.",
    trustContext:
      "Los perfiles visibles pasan por aprobacion interna y muestran fotos publicas, ubicacion declarada y opciones de contacto para comparar con calma.",
    routeNotes: {
      escorts:
        "Para escorts en Rionegro, la intencion suele ser encontrar perfiles activos por zona y contacto directo, no solo una lista generica de nombres.",
      prepagos:
        "Para prepagos en Rionegro, el contenido prioriza perfiles aprobados, zonas frecuentes y disponibilidad visible dentro de BelaClub.",
      putas:
        "Para busquedas como putas Rionegro, BelaClub mantiene una pagina local con perfiles visibles y alternativas relacionadas como escorts y prepagos.",
    },
    seoIntro:
      "Rionegro es una ciudad prioritaria para BelaClub en el oriente antioqueño. La pagina agrupa perfiles aprobados para busquedas como escorts rionegro, escorts en rionegro, prepagos rionegro y putas rionegro, con foco en San Antonio de Pereira, Centro, Llanogrande y el sector del Aeropuerto Jose Maria Cordova.",
  },
  {
    city: "Medellín",
    department: "Antioquia",
    slug: "medellin",
    count: 0,
    priority: 0.85,
    nearbyCities: ["Envigado", "Itagui", "Sabaneta", "Rionegro"],
    localContext:
      "Medellin tiene busquedas repartidas por sectores; El Poblado, Laureles, Belen, Estadio, Centro y Ciudad del Rio concentran buena parte de la exploracion.",
    mobilityContext:
      "Como el area metropolitana conecta con Envigado, Itagui y Sabaneta, los filtros por ciudad y zona ayudan a evitar revisar perfiles fuera del sector deseado.",
    trustContext:
      "La pagina se alimenta de perfiles aprobados y visibles, con datos de ubicacion y galeria publica para que la comparacion sea mas clara desde movil.",
    routeNotes: {
      escorts:
        "Para escorts en Medellin, el valor esta en diferenciar zonas y perfiles activos dentro de una ciudad con mucha oferta.",
      prepagos:
        "Para prepagos en Medellin, BelaClub organiza perfiles aprobados por ciudad y zonas principales para reducir busquedas repetidas.",
      putas:
        "Para busquedas como putas Medellin, la pagina conecta una intencion amplia con perfiles visibles, categorias cercanas y zonas principales de la ciudad.",
      acompanantes:
        "Para acompanantes en Medellin, la pagina conecta busquedas amplias con perfiles visibles y contacto directo.",
      "damas-de-compania":
        "Para damas de compania en Medellin, se prioriza una lectura ordenada por ciudad, zonas y perfiles aprobados.",
    },
    zones: [
      "El Poblado",
      "Laureles",
      "Belén",
      "Estadio",
      "Centro",
      "Ciudad del Río",
    ],
    seoIntro:
      "Medellín es una de las ciudades con mayor movimiento para encontrar perfiles por zonas como El Poblado, Laureles, Belén, Estadio, Centro y Ciudad del Río.",
  },
  {
    city: "La Ceja",
    department: "Antioquia",
    slug: "la-ceja",
    count: 0,
    priority: 0.9,
    nearbyCities: ["Rionegro", "El Retiro", "El Carmen de Viboral"],
    localContext:
      "La Ceja funciona como una busqueda local del oriente antioqueno, con usuarios que tambien revisan opciones cercanas en Rionegro, El Retiro y El Carmen de Viboral.",
    mobilityContext:
      "En esta ciudad es importante revisar disponibilidad y zona declarada porque muchas busquedas vienen de municipios cercanos.",
    trustContext:
      "BelaClub muestra perfiles aprobados y visibles para mantener una experiencia mas directa que un listado amplio sin contexto local.",
    routeNotes: {
      escorts:
        "Para escorts en La Ceja, la pagina concentra perfiles locales y busquedas cercanas del oriente antioqueno.",
      prepagos:
        "Para prepagos en La Ceja, el foco esta en perfiles aprobados, contacto visible y zonas cercanas.",
      putas:
        "Para busquedas como putas La Ceja, BelaClub ofrece una pagina local con perfiles aprobados y enlaces hacia escorts y prepagos cercanos.",
    },
    zones: ["Centro", "zonas cercanas", "oriente antioqueno"],
    seoIntro:
      "La Ceja conecta usuarios que buscan perfiles en el oriente antioqueño con opciones cercanas y contacto directo.",
  },
  {
    city: "Bello",
    department: "Antioquia",
    slug: "bello",
    count: 0,
    priority: 0.72,
    nearbyCities: ["Medellin", "Copacabana", "Itagui", "Envigado"],
    localContext:
      "Bello aparece en busquedas del norte del area metropolitana de Medellin, donde conviene separar perfiles locales de resultados generales de Antioquia.",
    mobilityContext:
      "La cercania con Medellin, Copacabana e Itagui hace que los enlaces por ciudad ayuden a comparar ubicacion antes de contactar.",
    trustContext:
      "BelaClub prioriza perfiles aprobados, fotos publicas y datos de contacto para que la busqueda local sea mas clara desde movil.",
    routeNotes: {
      acompanantes:
        "Para acompanantes en Bello, la pagina responde a busquedas locales con perfiles visibles y rutas relacionadas en Medellin y el area metropolitana.",
      prepagos:
        "Para prepagos en Bello, BelaClub ordena perfiles aprobados por ciudad y conecta opciones cercanas cuando el usuario quiere ampliar la busqueda.",
      escorts:
        "Para escorts en Bello, el objetivo es distinguir perfiles locales de los resultados generales de Medellin.",
      chicas:
        "Para chicas en Bello, la pagina mantiene una entrada local hacia perfiles activos y categorias relacionadas dentro de BelaClub.",
    },
    zones: ["Centro", "Niquia", "Cabanas", "Madera", "zonas cercanas"],
    searchFocus: [
      "acompanantes bello",
      "acompañantes bello",
      "prepagos bello",
      "escorts bello",
      "chicas bello",
    ],
    seoIntro:
      "Bello suma busquedas locales dentro del area metropolitana de Medellin. BelaClub agrupa perfiles aprobados y categorias relacionadas para usuarios que buscan acompanantes, prepagos, escorts o chicas en Bello.",
  },
  {
    city: "Zipaquirá",
    department: "Cundinamarca",
    slug: "zipaquira",
    count: 0,
    priority: 0.7,
    nearbyCities: ["Bogota", "Chia", "Cajica", "Tocancipa"],
    localContext:
      "Zipaquira concentra busquedas locales de Cundinamarca, especialmente cuando el usuario quiere evitar resultados amplios de Bogota.",
    mobilityContext:
      "La ciudad se conecta con Chia, Cajica, Tocancipa y Bogota, por eso conviene revisar ubicacion declarada y disponibilidad antes de contactar.",
    trustContext:
      "Las paginas locales de BelaClub muestran perfiles visibles y aprobados cuando estan disponibles, con enlaces a categorias relacionadas.",
    routeNotes: {
      acompanantes:
        "Para acompanantes en Zipaquira, la pagina atiende busquedas locales con perfiles visibles y alternativas cercanas en Cundinamarca.",
      prepagos:
        "Para prepagos en Zipaquira, BelaClub prepara una busqueda local conectada con perfiles aprobados y categorias relacionadas.",
      "damas-de-compania":
        "Para damas de compania en Zipaquira, la pagina ayuda a diferenciar una busqueda local de resultados generales de Bogota.",
      chicas:
        "Para chicas en Zipaquira, BelaClub mantiene una entrada local hacia perfiles visibles y opciones cercanas.",
    },
    zones: ["Centro", "zonas cercanas", "Sabana Centro", "Cundinamarca"],
    searchFocus: [
      "acompanantes zipaquira",
      "acompañantes zipaquira",
      "acompañantes en zipaquirá",
      "prepagos zipaquira",
      "damas de compania zipaquira",
      "chicas zipaquira",
    ],
    seoIntro:
      "Zipaquira tiene busquedas locales que necesitan una pagina separada de Bogota. BelaClub conecta esas busquedas con perfiles aprobados, categorias relacionadas y enlaces hacia ciudades cercanas.",
  },
  {
    city: "Bogotá",
    department: "Bogotá D.C.",
    slug: "bogota",
    count: 0,
    seoIntro:
      "Este listado reúne los perfiles que indican Bogotá como su ciudad. Usa el filtro de zona para ver los sectores que aparecen en los perfiles activos.",
    mobilityContext:
      "Revisa la zona de cada perfil si buscas dentro de Bogotá. Para municipios de la Sabana, como Zipaquirá, abre su listado por separado.",
  },
];

const globalForProviderCityCache = globalThis as typeof globalThis & {
  __belaclubProviderCityCache?: ProviderCityCache;
};

const providerCityCache =
  globalForProviderCityCache.__belaclubProviderCityCache || {
    cities: [],
    expiresAt: 0,
    staleUntil: 0,
  };

globalForProviderCityCache.__belaclubProviderCityCache = providerCityCache;

export const citySlug = (value: string) => {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
};

// Keep the preferred order, then include every other city in the public listing.
export function getDirectoryCities(providers: readonly { city?: string }[]) {
  const cities = new Map<string, string>();
  for (const provider of providers) {
    const name = provider.city?.trim();
    if (!name) continue;
    const slug = citySlug(name);
    if (slug && !cities.has(slug)) cities.set(slug, name);
  }

  const preferred = [];
  for (const { slug, city } of targetSeoCities) {
    if (cities.delete(slug)) preferred.push({ slug, city });
  }
  const others = Array.from(cities, ([slug, city]) => ({ slug, city }))
    .sort((a, b) => a.city.localeCompare(b.city, "es"));
  return [...preferred, ...others];
}

const isFirestoreQuotaError = (error: unknown) => {
  const typed = error as { code?: unknown; details?: unknown; message?: unknown };
  const message = String(typed.details || typed.message || "");

  return typed.code === 8 || message.includes("Quota exceeded");
};

async function fetchPublicProviderCities(): Promise<ProviderCitySeo[]> {
  const now = new Date();
  const snapshot = await withTimeout(
    adminDb
      .collection("users")
      .where("role", "==", "prestador")
      .where("profileVisible", "==", true)
      .where("verificationStatus", "==", "approved")
      .get(),
    PROVIDER_CITY_FIRESTORE_TIMEOUT_MS,
    "Provider city Firestore query"
  );

  const bySlug = new Map<string, ProviderCitySeo>();

  snapshot.docs.forEach((doc) => {
    const data = doc.data();

    if (data.blocked === true) return;
    if (!isProviderSubscriptionPubliclyActive(data, now)) return;

    const city = String(data.city || "").trim();
    const department = String(data.department || "").trim();
    const slug = citySlug(city);

    if (!city || !slug) return;

    const current = bySlug.get(slug);

    bySlug.set(slug, {
      city,
      department: current?.department || department,
      slug,
      count: (current?.count || 0) + 1,
    });
  });

  targetSeoCities.forEach((city) => {
    const current = bySlug.get(city.slug);

    bySlug.set(city.slug, {
      ...city,
      city: current?.city || city.city,
      department: current?.department || city.department,
      count: current?.count || city.count,
      priority: city.priority,
      zones: current?.zones || city.zones,
      seoIntro: current?.seoIntro || city.seoIntro,
      searchFocus: city.searchFocus,
      nearbyCities: current?.nearbyCities || city.nearbyCities,
      localContext: current?.localContext || city.localContext,
      mobilityContext: current?.mobilityContext || city.mobilityContext,
      trustContext: current?.trustContext || city.trustContext,
      routeNotes: current?.routeNotes || city.routeNotes,
    });
  });

  return Array.from(bySlug.values()).sort((a, b) =>
    a.city.localeCompare(b.city, "es")
  );
}

export async function getPublicProviderCities(): Promise<ProviderCitySeo[]> {
  const now = Date.now();

  if (providerCityCache.cities.length > 0) {
    if (providerCityCache.expiresAt > now) {
      return providerCityCache.cities;
    }

    if (providerCityCache.inFlight) {
      return providerCityCache.cities;
    }
  }

  if (providerCityCache.inFlight) {
    return providerCityCache.inFlight;
  }

  providerCityCache.inFlight = fetchPublicProviderCities()
    .then((cities) => {
      const refreshedAt = Date.now();

      providerCityCache.cities = cities;
      providerCityCache.expiresAt = refreshedAt + PROVIDER_CITY_CACHE_TTL_MS;
      providerCityCache.staleUntil =
        refreshedAt + PROVIDER_CITY_STALE_TTL_MS;

      return cities;
    })
    .catch((error) => {
      if (
        providerCityCache.cities.length > 0 &&
        providerCityCache.staleUntil > Date.now()
      ) {
        console.warn(
          `Error refreshing provider city cache; serving stale cities: ${getErrorMessage(
            error
          )}`
        );
        return providerCityCache.cities;
      }

      if (isFirestoreQuotaError(error)) {
        const failedAt = Date.now();

        providerCityCache.cities = targetSeoCities;
        providerCityCache.expiresAt = failedAt + PROVIDER_CITY_CACHE_TTL_MS;
        providerCityCache.staleUntil = failedAt + PROVIDER_CITY_STALE_TTL_MS;
        console.warn(
          `Provider cities unavailable because Firestore quota is exhausted: ${getErrorMessage(
            error
          )}`
        );
        return targetSeoCities;
      }

      if (isTimeoutError(error)) {
        const failedAt = Date.now();

        providerCityCache.cities = targetSeoCities;
        providerCityCache.expiresAt = failedAt + PROVIDER_CITY_CACHE_TTL_MS;
        providerCityCache.staleUntil = failedAt + PROVIDER_CITY_STALE_TTL_MS;
        console.warn(
          `Provider cities timed out; serving target SEO cities: ${getErrorMessage(
            error
          )}`
        );
        return targetSeoCities;
      }

      throw error;
    })
    .finally(() => {
      providerCityCache.inFlight = undefined;
    });

  return providerCityCache.inFlight;
}

export async function findProviderCityBySlug(slug: string) {
  const cities = await getPublicProviderCities();
  return cities.find((city) => city.slug === slug) || null;
}

export function getProviderCityPriority(slug: string) {
  return targetSeoCities.find((city) => city.slug === slug)?.priority || 0.7;
}
