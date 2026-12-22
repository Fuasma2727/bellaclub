import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");
const compiled = new Map();

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

const snapshot = (ids = ["provider-1"]) => ({
  docs: ids.map((id) => ({
    id,
    data: () => ({
      role: "prestador",
      name: "Perfil de prueba",
      city: "Medellin",
      profileVisible: true,
      verificationStatus: "approved",
      photoUrl: "https://example.com/photo.jpg",
    }),
  })),
});

// Execute the actual cache and API code with isolated Firestore and disk I/O.
const setup = ({ query, diskCache, documents = {} } = {}) => {
  let clock = Date.now();
  let queries = 0;
  const writes = [];
  const context = vm.createContext({
    console: { warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    Date: class extends Date {
      static now() { return clock; }
    },
    process: {
      cwd: () => root,
      env: { PUBLIC_PROVIDER_FIRESTORE_TIMEOUT_MS: "15" },
    },
  });
  const firestore = {
    collection() { return this; },
    doc(id) {
      return {
        get: async () => ({
          id,
          exists: Boolean(documents[id]),
          data: () => documents[id],
        }),
      };
    },
    where() { return this; },
    get() {
      queries += 1;
      return query ? query(queries) : Promise.resolve(snapshot());
    },
  };
  const mocks = {
    "@/app/prestadores/_components/CatadorSignupInvite": () => null,
    "@/app/prestadores/_components/ScreenProtection": () => null,
    "@/app/prestadores/page": () => null,
    "@/components/header": () => null,
    "@/components/JsonLd": () => null,
    "@/components/PublicPhoneDirectory": () => null,
    "@/components/SupportAdvisors": () => null,
    "@/lib/supportAdvisors.server": { getPublicSupportAdvisors: async () => [] },
    "./prestadores/PrestadoresClientPage": () => null,
    "fs/promises": {
      mkdir: async () => {},
      readFile: async () => {
        if (!diskCache) throw new Error("ENOENT");
        return JSON.stringify(diskCache);
      },
      stat: async () => ({ mtimeMs: clock }),
      writeFile: async (_file, contents) => { writes.push(JSON.parse(contents)); },
    },
    "@/lib/firebaseAdmin": { adminDb: firestore },
    "@/lib/providerPromotion": {
      getAdminQualityRank: () => 0,
      getPublicVerificationBadge: () => null,
      getVerificationLevelFromBadge: () => null,
      getVerificationRank: () => 0,
    },
    "@/lib/providerSubscription": { isProviderSubscriptionPubliclyActive: () => true },
    "@/lib/mediaCompatibility": {
      isSupportedMediaUrl: () => true,
      isSupportedVideoUrl: () => true,
    },
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
  };
  const modules = new Map();
  const load = (file) => {
    if (modules.has(file)) return modules.get(file).exports;
    if (!compiled.has(file)) {
      compiled.set(file, ts.transpileModule(readFileSync(path.join(root, file), "utf8"), {
        fileName: file,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      }).outputText);
    }
    const loadedModule = { exports: {} };
    modules.set(file, loadedModule);
    const localRequire = (id) => {
      if (id in mocks) return mocks[id];
      if (id.startsWith("@/")) return load(`${id.slice(2)}.ts`);
      return require(id);
    };
    const run = vm.runInContext(`(function(require, module, exports) { ${compiled.get(file)}\n})`, context);
    run(localRequire, loadedModule, loadedModule.exports);
    return loadedModule.exports;
  };
  return {
    load,
    page: (file, props) => load(file).default(props),
    providers: load("lib/publicProviders.ts"),
    api: load("app/api/providers/route.ts"),
    sitemap: load("app/sitemap.ts").default,
    writes,
    get queries() { return queries; },
    advance: (ms) => { clock += ms; },
  };
};

test("national directories include public profiles beyond the old 60-profile limit", async () => {
  const ids = Array.from({ length: 85 }, (_, index) => `provider-${index + 1}`);
  const app = setup({ query: async () => snapshot(ids) });
  const pages = [
    ["app/page.tsx"],
    ["app/escorts/page.tsx"],
    ["app/prepagos/page.tsx"],
    ["components/ProviderSearchLandingPage.tsx", { routeKey: "acompanantes" }],
  ];

  for (const [file, props] of pages) {
    const page = await app.page(file, props);
    const directory = page.props.children.find((child) => child?.props?.initialProviders);
    assert.ok(directory, file);
    assert.deepEqual(Array.from(directory.props.initialProviders, (provider) => provider.id), ids, file);
  }
});

test("home and national listings link every active city once per canonical route", async () => {
  const app = setup({ diskCache: {
    updatedAt: new Date().toISOString(),
    providers: ["Buga", "Sabaneta", "Bogota", "Bogotá", "", "   "].map((city, i) => ({
      id: String(i), city, media: [],
    })),
  } });
  for (const file of ["app/page.tsx", "app/prepagos/page.tsx", "app/escorts/page.tsx"]) {
    const page = await app.page(file);
    const { seoCityLinks, seoContent } = page.props.children.find((child) => child?.props?.initialProviders).props;
    const links = [...seoCityLinks, ...(seoContent?.relatedLinks || [])];
    assert.equal(links.length, 6, file);
    for (const city of ["bogota", "buga", "sabaneta"]) {
      for (const route of ["escorts", "prepagos"]) {
        assert.ok(links.some(({ href }) => href === `/${route}/${city}`), file);
      }
    }
  }
});

test("city summaries only describe public profiles in the requested city", async () => {
  const app = setup({ diskCache: {
    updatedAt: new Date().toISOString(),
    providers: [
      { id: "1", city: "Bogotá", price: "120000", zone: "Usaquén", media: [] },
      { id: "2", city: "Bogotá", zone: "Usaquén", media: [] },
      { id: "3", city: "Buga", price: 90000, zone: "Centro", media: [] },
    ],
  } });
  const params = Promise.resolve({ citySlug: "bogota" });
  const { props } = await app.page("components/ProviderCitySearchPage.tsx", { routeKey: "prepagos", params });
  const [schema, page] = props.children;
  const { seoContent, pageDescription, showZoneShortcuts } = page.props;
  const copy = seoContent.paragraphs.join(" ");
  assert.match(copy, /1 de las 2 fichas incluye la tarifa/);
  assert.match(copy, /Usaquén \(2\)/);
  assert.doesNotMatch(copy, /Centro|Buga/);
  assert.ok(seoContent.relatedLinks.some(({ href }) => href === "/prepagos"));
  assert.equal(showZoneShortcuts, true);
  assert.equal(schema.props.data[0].description, pageDescription);
});

test("phone lookup groups shared numbers, handles dialing formats and skips disabled contacts", () => {
  const app = setup();
  const { getPublicPhoneDirectory, filterPhoneDirectory } = app.load("lib/publicPhoneDirectory.ts");
  const directory = getPublicPhoneDirectory([
    { name: "Ana", phone: "+573005550100", active: true },
    { name: "Luis", phone: "+573005550100", active: true },
    { name: "Oculto", phone: "+573005550101", active: false },
    { name: "Exterior", phone: "+12025550123", active: true },
  ], [
    { name: "Perfil", whatsapp: "300 555-0100", city: "Bogotá", profilePath: "/escorts/bogota/perfil--id", description: "No serializar" },
    { name: "Sin contacto", whatsapp: "" },
  ]);
  assert.equal(directory.length, 2);
  for (const query of ["3005550100", "+57 300 555 0100", "0057-300-555-0100", "(300) 555 0100"]) {
    const matches = filterPhoneDirectory(directory, query);
    assert.equal(matches.length, 1);
    assert.deepEqual(Array.from(matches[0].advisors), ["Ana", "Luis"]);
    assert.equal(matches[0].profiles[0].city, "Bogotá");
  }
  assert.equal(filterPhoneDirectory(directory, "+1 202 555 0123")[0].number, "12025550123");
  assert.equal(filterPhoneDirectory(directory, "3005550101").length, 0);
  assert.equal(filterPhoneDirectory(directory, "abc").length, 0);
  assert.equal(filterPhoneDirectory(directory, "").length, 2);
  assert.doesNotMatch(JSON.stringify(directory), /No serializar|Oculto|Sin contacto/);
});

test("phone numbers and their source are readable in the initial HTML without JavaScript", () => {
  const app = setup();
  const { getPublicPhoneDirectory } = app.load("lib/publicPhoneDirectory.ts");
  const Lookup = app.load("components/PublicPhoneDirectory.tsx").default;
  const contacts = getPublicPhoneDirectory([
    { name: "Asesora", phone: "+573005550100", active: true },
    { name: "Oculto", phone: "+573005550101", active: false },
  ], [
    { name: "Ficha", city: "Bogotá", whatsapp: "300 555 0102", profilePath: "/escorts/bogota/ficha--id" },
  ]);
  const html = renderToStaticMarkup(createElement(Lookup, { contacts }));
  assert.match(html, /id="telefonos"/);
  assert.match(html, /href="tel:\+573005550100"[^>]*>3005550100</);
  assert.match(html, /Soporte · Asesora/);
  assert.match(html, /href="\/telefono\/3005550102"[^>]*>3005550102</);
  assert.match(html, /Perfil · Ficha · Bogotá/);
  assert.doesNotMatch(html, /Oculto|3005550101/);
});

test("Rionegro has the only national phone lookup and never adds other cities to its local listing", async () => {
  const publicProfile = snapshot().docs[0].data();
  const docs = [
    { city: "Rionegro", whatsapp: "3005550101" },
    { city: "Bogotá", whatsapp: "3005550102" },
    { city: "Rionegro", whatsapp: "3005550103", role: "usuario" },
    { city: "Rionegro", whatsapp: "3005550104", profileVisible: false },
    { city: "Rionegro", whatsapp: "3005550105", blocked: true },
    { city: "Bogotá", whatsapp: "3005550106", verificationStatus: "pending" },
  ].map((row, i) => ({ id: String(i), data: () => ({ ...publicProfile, ...row }) }));
  const app = setup({ query: async () => ({ docs }) });
  for (const [routeKey, citySlug, expected] of [
    ["escorts", "rionegro", true],
    ["prepagos", "rionegro", false],
    ["chicas", "rionegro", false],
    ["escorts", "bogota", false],
  ]) {
    const page = await app.page("components/ProviderCitySearchPage.tsx", {
      routeKey, params: Promise.resolve({ citySlug }),
    });
    const [schema, listing] = page.props.children;
    assert.equal(listing.props.initialProviders.length, 1);
    assert.equal(schema.props.data[2].itemListElement.length, 1);
    assert.equal(Boolean(listing.props.phoneDirectory), expected);
    if (expected) {
      assert.equal(listing.props.initialProviders[0].city, "Rionegro");
      assert.deepEqual(Array.from(listing.props.phoneDirectory.props.contacts, r => r.number), ["3005550101", "3005550102"]);
    }
  }
});

test("a cold timeout returns 503, shares the pending query, and recovers its late result", async () => {
  const pending = deferred();
  const app = setup({ query: () => pending.promise });
  assert.equal((await app.providers.getPublicProviderCards()).length, 0);
  assert.equal(app.writes.length, 0);

  const unavailable = await app.api.GET();
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("Retry-After"), "5");
  assert.equal(unavailable.headers.get("Cache-Control"), "no-store");
  assert.equal(app.queries, 1);

  pending.resolve(snapshot());
  await new Promise(setImmediate);
  const recovered = await app.api.GET();
  assert.equal(recovered.status, 200);
  assert.equal((await recovered.json()).providers[0].id, "provider-1");
  assert.equal(app.queries, 1);
  assert.equal(app.writes.length, 1);
});

test("a successful empty query remains a valid empty result", async () => {
  const app = setup({ query: async () => snapshot([]) });
  for (let request = 0; request < 2; request += 1) {
    const response = await app.api.GET();
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).providers, []);
  }
  assert.equal(app.queries, 1);
});

test("quota errors are temporary failures and recover after the retry cooldown", async () => {
  const app = setup({ query: async (count) => {
    if (count === 1) throw Object.assign(new Error("Quota exceeded"), { code: 8 });
    return snapshot();
  } });
  assert.equal((await app.api.GET()).status, 503);
  assert.equal((await app.api.GET()).status, 503);
  assert.equal(app.queries, 1);
  assert.equal(app.writes.length, 0);
  app.advance(61_000);
  const response = await app.api.GET();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).providers.length, 1);
  assert.equal(app.queries, 2);
});

test("stale disk profiles stay visible while a slow refresh runs and fails", async () => {
  const pending = deferred();
  const app = setup({
    query: () => pending.promise,
    diskCache: {
      updatedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      providers: [{ id: "cached-provider" }],
    },
  });
  const response = await app.api.GET();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).providers[0].id, "cached-provider");
  app.providers.invalidatePublicProviderCache();
  assert.equal((await app.api.GET()).status, 200);
  pending.reject(Object.assign(new Error("Quota exceeded"), { code: 8 }));
  await new Promise(setImmediate);
  assert.equal((await app.providers.getPublicProviderCards())[0].id, "cached-provider");
});

test("expired profiles do not turn a timed out query into a successful empty response", async () => {
  const pending = deferred();
  const app = setup({
    query: () => pending.promise,
    diskCache: {
      updatedAt: new Date().toISOString(),
      providers: [{ id: "expired-provider" }],
    },
  });
  assert.equal((await app.api.GET()).status, 200);
  app.advance(73 * 60 * 60 * 1000);
  assert.equal((await app.api.GET()).status, 503);
  pending.resolve(snapshot());
  await new Promise(setImmediate);
  assert.equal((await app.api.GET()).status, 200);
});

test("unexpected query failures are not cached as empty profiles", async () => {
  const app = setup({ query: async (count) => {
    if (count === 1) throw new Error("Connection reset");
    return snapshot();
  } });
  assert.equal((await app.api.GET()).status, 500);
  assert.equal((await app.api.GET()).status, 200);
  assert.equal(app.queries, 2);
});

test("profile IDs still resolve after name or city changes and without a city", async () => {
  const publicData = snapshot().docs[0].data();
  const app = setup({ documents: {
    moved: { ...publicData, name: "Nombre actual", city: "Buga" },
    missingCity: { ...publicData, city: "" },
    blankCity: { ...publicData, city: "   " },
  } });

  const moved = await app.providers.getPublicProviderProfileBySlug("nombre-anterior--moved");
  assert.equal(moved.profilePath, "/escorts/buga/nombre-actual--moved");
  for (const id of ["missingCity", "blankCity"]) {
    const provider = await app.providers.getPublicProviderProfileBySlug(`perfil--${id}`);
    assert.equal(provider.profilePath, `/escorts/colombia/perfil-de-prueba--${id}`);
  }
});

test("old slugs never resolve missing, hidden, blocked or unapproved profiles", async () => {
  const publicData = snapshot().docs[0].data();
  const app = setup({ documents: {
    hidden: { ...publicData, profileVisible: false },
    blocked: { ...publicData, blocked: true },
    unapproved: { ...publicData, verificationStatus: "pending" },
    noPhoto: { ...publicData, photoUrl: "" },
  } });

  for (const id of ["missing", "hidden", "blocked", "unapproved", "noPhoto"]) {
    assert.equal(await app.providers.getPublicProviderProfileBySlug(`anterior--${id}`), null);
  }
  assert.equal(await app.providers.getPublicProviderProfileBySlug("sin-identificador"), null);
});

test("sitemap rebuilds profile paths from records instead of trusting obsolete cached URLs", async () => {
  const app = setup({ diskCache: {
    updatedAt: new Date().toISOString(),
    providers: [{
      id: "no-city",
      name: "Perfil",
      city: "   ",
      profilePath: "/escorts//perfil--no-city",
      media: [],
    }],
  } });
  const entries = await app.sitemap();
  const profileUrls = entries.filter(entry => entry.url.includes("--"));
  assert.equal(profileUrls.length, 1);
  assert.equal(profileUrls[0].url, "https://belaclub.co/escorts/colombia/perfil--no-city");
});

test("sitemap uses recorded modification dates and omits unknown dates", async () => {
  const createdAt = "2026-08-01T00:00:00.000Z";
  const updatedAt = "2026-08-02T00:00:00.000Z";
  const app = setup({ diskCache: {
    updatedAt: new Date().toISOString(),
    providers: [
      { id: "updated", name: "Perfil actualizado", city: "Medellin", media: [], createdAt, updatedAt },
      { id: "created", name: "Perfil nuevo", city: "Rionegro", media: [], createdAt },
      { id: "unknown", name: "Perfil sin fecha", city: "Rionegro", media: [], updatedAt: "invalid" },
    ],
  } });
  const entries = await app.sitemap();
  const modificationDate = (path) => {
    const entry = entries.find(({ url }) => url === `https://belaclub.co${path}`);
    assert.ok(entry, `${path} should appear in the sitemap`);
    return entry.lastModified?.toISOString();
  };
  assert.equal(modificationDate("/escorts"), updatedAt);
  assert.equal(modificationDate("/escorts/medellin"), updatedAt);
  assert.equal(modificationDate("/prepagos/rionegro"), createdAt);
  assert.equal(modificationDate("/escorts/rionegro/perfil-nuevo--created"), createdAt);
  assert.equal(modificationDate("/escorts/rionegro/perfil-sin-fecha--unknown"), undefined);
  assert.equal(modificationDate("/"), undefined);
  assert.equal(modificationDate("/terminos"), undefined);
  app.advance(1000);
  assert.deepEqual(await app.sitemap(), entries);
});

test("sitemap lists populated directories, profiles and distinct public phone URLs", async () => {
  const app = setup({ diskCache: {
    updatedAt: new Date().toISOString(),
    providers: [
      { id: "bogota", name: "Perfil Bogotá", city: "Bogotá", whatsapp: "+57 300 555 0100", media: [] },
      { id: "duplicate", name: "Perfil adicional", city: "Bogotá", whatsapp: "3005550100", media: [] },
      { id: "rionegro", name: "Perfil Rionegro", city: "Rionegro", media: [] },
    ],
  } });
  const sitemapPaths = Array.from(await app.sitemap(), ({ url }) => new URL(url).pathname);
  const paths = new Set(sitemapPaths);

  for (const pathname of ["/escorts/bogota", "/prepagos/bogota", "/putas/rionegro"]) {
    assert.ok(paths.has(pathname), pathname);
  }
  assert.ok([...paths].some((pathname) => pathname.endsWith("--bogota")));
  assert.deepEqual(sitemapPaths.filter((pathname) => pathname.startsWith("/telefono/")), ["/telefono/3005550100"]);

  for (const pathname of ["/masajistas", "/chicas/bogota", "/putas/bogota", "/escorts/bello"]) {
    assert.equal(paths.has(pathname), false, pathname);
  }
});

test("national and city directory metadata identifies the same canonical URL", async () => {
  const app = setup();
  const landing = app.load("components/ProviderSearchLandingPage.tsx");
  const cities = app.load("components/ProviderCitySearchPage.tsx");
  const national = await landing.generateProviderSearchLandingMetadata("masajistas");
  const nationalPage = await landing.default({ routeKey: "masajistas" });
  assert.equal(national.alternates.canonical, "/escorts");
  assert.equal(national.openGraph.url, "/escorts");
  assert.equal(nationalPage.props.children[0].props.data.url, "https://belaclub.co/escorts");

  for (const [routeKey, citySlug, canonicalPath, parentPath] of [
    ["chicas", "bogota", "/escorts/bogota", "/escorts"],
    ["damas-de-compania", "bogota", "/escorts/bogota", "/escorts"],
    ["prepagos", "bogota", "/prepagos/bogota", "/prepagos"],
    ["putas", "rionegro", "/putas/rionegro", "/escorts"],
  ]) {
    const params = Promise.resolve({ citySlug });
    const metadata = await cities.generateProviderCityMetadata(routeKey, { params });
    const page = await cities.default({ routeKey, params });
    const [collection, breadcrumb] = page.props.children[0].props.data;
    assert.equal(metadata.alternates.canonical, canonicalPath);
    assert.equal(metadata.openGraph.url, canonicalPath);
    assert.equal(collection.url, `https://belaclub.co${canonicalPath}`);
    assert.equal(breadcrumb.itemListElement[1].item, `https://belaclub.co${parentPath}`);
    assert.equal(breadcrumb.itemListElement[2].item, collection.url);
  }
});

test("La Ceja and Bogotá have local copy, zone shortcuts and self-canonical URLs", async () => {
  const app = setup();
  const cityPages = app.load("components/ProviderCitySearchPage.tsx");

  for (const [routeKey, citySlug, title, nearbyPath] of [
    ["prepagos", "la-ceja", "Prepagos en La Ceja", "/prepagos/rionegro"],
    ["escorts", "bogota", "Escorts y damas de compañía en Bogotá", "/escorts/zipaquira"],
  ]) {
    const params = Promise.resolve({ citySlug });
    const metadata = await cityPages.generateProviderCityMetadata(routeKey, { params });
    const page = await cityPages.default({ routeKey, params });
    const [schema, directory] = page.props.children;

    assert.equal(metadata.title, title);
    assert.equal(metadata.alternates.canonical, `/${routeKey}/${citySlug}`);
    assert.equal(directory.props.pageTitle, title);
    assert.equal(directory.props.pageDescription, metadata.description);
    assert.equal(directory.props.showPageIntro, true);
    assert.equal(directory.props.showZoneShortcuts, true);
    assert.equal(directory.props.seoContent.zones, undefined);
    assert.ok(directory.props.seoContent.relatedLinks.some(({ href }) => href === nearbyPath));
    assert.equal(schema.props.data[0].name, title);
    assert.ok(!schema.props.data.some((item) => item["@type"] === "FAQPage"));
  }
});

test("profile editors offer Bogotá localities and La Ceja zones", () => {
  const app = setup();
  const { getProviderZoneOptions } = app.load("lib/providerZones.ts");
  const bogota = getProviderZoneOptions("  Bogotá ");
  const laCeja = getProviderZoneOptions("La Ceja");

  assert.equal(bogota.length, 20);
  assert.ok(bogota.includes("Chapinero"));
  assert.ok(laCeja.includes("San Cayetano"));
  assert.ok(!laCeja.includes("Chapinero"));
  assert.deepEqual(Array.from(getProviderZoneOptions("Rionegro")), ["San Antonio", "Centro"]);
});

test("public phone lookup uses its own canonical URL and links to the matching profile", async () => {
  const provider = {
    role: "prestador",
    name: "Perfil Bogotá",
    city: "Bogotá",
    whatsapp: "3005550100",
    photoUrl: "https://example.com/photo.jpg",
    profileVisible: true,
    verificationStatus: "approved",
  };
  const app = setup({
    documents: { bogota: provider },
    query: async () => ({ docs: [{ id: "bogota", data: () => provider }] }),
  });
  const lookup = app.load("app/telefono/[phoneSlug]/page.tsx");
  const routing = app.load("lib/publicProfileRoute.ts");
  const params = Promise.resolve({ phoneSlug: provider.whatsapp });
  const metadata = await lookup.generateMetadata({ params });
  const page = await lookup.default({ params });
  const [webpage, breadcrumb] = page.props.children[1].props.data;
  const canonicalPath = "/telefono/3005550100";
  const profilePath = "/escorts/bogota/perfil-bogota-3005550100--bogota";
  assert.equal(metadata.alternates.canonical, canonicalPath);
  assert.equal(metadata.openGraph.url, canonicalPath);
  assert.match(metadata.title, /^3005550100 WhatsApp/);
  assert.equal(webpage.url, `https://belaclub.co${canonicalPath}`);
  assert.equal(webpage.mainEntity.url, `https://belaclub.co${profilePath}`);
  assert.equal(breadcrumb.itemListElement[1].item, webpage.url);
  assert.equal(await routing.getPublicPhoneRedirectPath("/telefono/573005550100"), canonicalPath);
  assert.equal(await routing.getPublicPhoneRedirectPath(canonicalPath), null);
});

test("an outdated phone lookup does not redirect to a changed or unpublished contact", async () => {
  const publicData = {
    ...snapshot().docs[0].data(),
    whatsapp: "3005550100",
  };
  const documents = { changed: { ...publicData, whatsapp: "3005550101" }, hidden: { ...publicData, profileVisible: false } };
  const app = setup({
    documents,
    query: async () => ({ docs: Object.keys(documents).map((id) => ({ id, data: () => publicData })) }),
  });
  const routing = app.load("lib/publicProfileRoute.ts");
  const lookup = app.load("app/telefono/[phoneSlug]/page.tsx");
  const params = Promise.resolve({ phoneSlug: "3005550100" });
  assert.equal(await app.providers.getPublicProviderProfileByPhone("3005550100"), null);
  assert.equal(await routing.getPublicPhoneRedirectPath("/telefono/573005550100"), null);
  assert.equal((await lookup.generateMetadata({ params })).robots.index, false);
});
