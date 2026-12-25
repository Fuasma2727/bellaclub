import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { audit, compareReports, inspectPage, robotsRules, sitemapPaths, validIcon } from "./seo-monitor.mjs";

const site = "https://belaclub.co";
const paths = ["/", "/escorts", "/prepagos", "/escorts/rionegro", "/soporte"];
const icon = readFileSync(new URL("../app/favicon.ico", import.meta.url));
const xml = urls => "<urlset>" + urls.map(url => "<url><loc>" + url + "</loc></url>").join("") + "</urlset>";
const robots = "User-Agent: *\nAllow: /\nDisallow: /api/\nSitemap: " + site + "/sitemap.xml";
const response = (body, status = 200, headers = {}) => ({ bytes: Buffer.from(body), status, headers: new Headers(headers) });
const markup = (path, extra = "") => '<html><head><link rel="canonical" href="' + site + path + '">' +
  '<link rel="icon" href="/favicon.ico?v"><title>BelaClub</title>' + extra +
  '</head><body><h1>Inicio</h1>' + paths.map(href => '<a href="' + href + '">Link</a>').join("") + "</body></html>";
const fixture = async path => {
  if (path === "/robots.txt") return response(robots);
  if (path === "/sitemap.xml") return response(xml(paths.map(x => site + x)));
  if (path === "/favicon.ico?v") return response(icon, 200, { "content-type": "image/x-icon" });
  return response(markup(path));
};

test("sitemap accepts only the canonical public routes and rejects truncated input", () => {
  assert.deepEqual(sitemapPaths(xml([site + "/", site + "/telefono/3005550100"])), ["/", "/telefono/3005550100"]);
  for (const value of ["https://example.com/", site + "/admin", site + "/api/", site + "//example.com", site + "/escorts?a=1"]) {
    assert.throws(() => sitemapPaths(xml([value])), /invalidSitemapUrl/);
  }
  assert.throws(() => sitemapPaths(xml([site + "/"]).slice(0, -4)), /invalidSitemap/);
});

test("robots uses longest path and stops on rules that need manual review", () => {
  const rules = robotsRules(robots + "\nAllow: /api/demo");
  assert.equal(rules.sitemap, true);
  assert.equal(rules.allows("/api/private"), false);
  assert.equal(rules.allows("/api/demo"), true);
  assert.throws(() => robotsRules(robots + "\nUser-agent: Googlebot\nDisallow: /"), /reviewRobots/);
});

test("detects conflicting canonical and robots even when serialized React data looks indexable", () => {
  const doc = markup("/escorts", '<meta content="NOINDEX,follow" name="googlebot"><link href="/" rel="canonical">');
  assert.deepEqual(inspectPage("/escorts", doc, new Headers()).problems, ["canonical", "noindex"]);
  const clean = markup("/", '<script>let sample = \' <meta name="robots" content="noindex"> \'</script>');
  assert.deepEqual(inspectPage("/", clean, new Headers()).problems, []);
  assert.deepEqual(inspectPage("/", clean, new Headers({ "x-robots-tag": "googlebot: none" })).problems, ["noindex"]);
  assert.deepEqual(inspectPage("/prepagos", markup("/escorts"), new Headers()).problems, ["canonical"]);
});

test("checks the icon linked by the home page and rejects broken responses", async () => {
  const png = readFileSync(new URL("../public/favicon.png", import.meta.url));
  assert.ok(validIcon(png, "image/png") && icon.includes(png));
  assert.equal(validIcon(icon.subarray(0, 80), "image/x-icon"), false);
  assert.equal(validIcon(icon, "text/html"), false);
  const good = await audit(fixture, 0);
  assert.equal(good.complete, true);
  assert.equal(good.http200, paths.length);
  assert.equal(good.iconOk, true);
  assert.deepEqual(good.issues, []);
  const bad = await audit(path => path.startsWith("/favicon") ? response("Not found", 404) : fixture(path), 0);
  assert.deepEqual(bad.issues, [{ path: "/", code: "favicon" }]);
  const multiple = await audit(path => path === "/"
    ? response(markup("/", '<link rel="icon" href="/second.png">')) : fixture(path), 0);
  assert.equal(multiple.iconOk, false);
});

test("distinguishes new and resolved issues and skips incomplete comparisons", async () => {
  const before = await audit(fixture, 0);
  const after = await audit(path => path === "/escorts" ? response("", 404) : fixture(path), 0);
  assert.deepEqual(compareReports(before, after).appeared, [{ path: "/escorts", code: "http404" }]);
  assert.deepEqual(compareReports(after, before).resolved, [{ path: "/escorts", code: "http404" }]);
  assert.equal(compareReports(before, { ...after, complete: false }), null);
});

test("records redirects without following them, detects missing links, stops on rate limits", async () => {
  const moved = await audit(path => path === "/escorts" ? response("", 308) : fixture(path), 0);
  assert.equal(moved.http200, paths.length - 1);
  assert.deepEqual(moved.issues, [{ path: "/escorts", code: "http308" }]);
  const limited = await audit(path => path === "/escorts" ? response("", 429) : fixture(path), 0);
  assert.equal(limited.complete, false);
  assert.equal(limited.checked, 2);
  const orphan = await audit(path => paths.includes(path)
    ? response(markup(path).replace('<a href="/soporte">Link</a>', "")) : fixture(path), 0);
  assert.deepEqual(orphan.issues, [{ path: "/soporte", code: "orphan" }]);
});
