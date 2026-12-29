import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collect, errorCode, makeClient, propertyFor, saveReport, scheduledAction, scope } from "./search-console.mjs";
import { publish, publishFailure, sheetData } from "./search-console-sheet.mjs";

const site = "sc-domain:belaclub.co";
const now = new Date("2026-12-28T12:00:00Z");
const directory = "/escorts/la-ceja";
const paths = ["/", directory, "/telefono/3005550100", "/escorts/buga/privado--id"];
const metrics = { clicks: 9, impressions: 100, ctr: 0.09, position: 11.2 };
const publicRow = { ...metrics, keys: ["https://belaclub.co" + directory] };

test("scheduled retries reuse successful inspections and respect the Bogotá day", () => {
  const status = { checkedAt: now.toISOString(), error: null, sheet: "UPDATED" };
  assert.equal(scheduledAction(new Date("2026-12-28T10:45:00Z"), null, true), "skip");
  assert.equal(scheduledAction(new Date("2026-12-29T11:45:00Z"), status, true), "collect");
  assert.equal(scheduledAction(now, status, true), "skip");
  assert.equal(scheduledAction(now, { ...status, sheet: "API_DISABLED" }, true), "sheet");
  assert.equal(scheduledAction(now, { ...status, error: "PROPERTY_NOT_SHARED" }, true), "collect");
  assert.equal(scheduledAction(now, { ...status, error: "QUOTA" }, true), "skip");
});

function fake(options = {}) {
  const calls = [];
  return { calls, request: async ({ url, data, method }) => {
    calls.push({ url, data, method });
    if (url.endsWith("/sites")) return { data: { siteEntry: options.sites ?? [
      { siteUrl: "sc-domain:example.org", permissionLevel: "siteOwner" },
      { siteUrl: site, permissionLevel: "siteRestrictedUser" },
    ] } };
    if (url.endsWith("/searchAnalytics/query")) {
      assert.ok(url.includes("sc-domain%3Abelaclub.co/"));
      assert.equal(data.dataState, "final");
      if (data.dimensions?.[0] === "date") {
        return { data: { rows: options.empty ? [] : [{ keys: ["2026-12-24"] }, { keys: ["2026-12-20"] }] } };
      }
      if (data.dimensions?.[0] === "page") return { data: { rows: [
        publicRow, { ...metrics, keys: ["https://belaclub.co/telefono/3005550100"] },
        { ...metrics, keys: ["https://example.org/unrelated"] },
      ] } };
      return { data: { rows: [metrics] } };
    }
    if (!url.endsWith("/urlInspection/index:inspect")) throw new Error("Unexpected API");
    if (data.inspectionUrl.endsWith(options.deny ?? "/never")) {
      throw { response: { status: 403, config: { authorization: "secret" } } };
    }
    const path = new URL(data.inspectionUrl).pathname;
    return { data: { inspectionResult: { indexStatusResult: {
      verdict: ["PASS", "NEUTRAL", "FAIL", "VERDICT_UNSPECIFIED"][paths.indexOf(path)],
      coverageState: "Private reason", lastCrawlTime: "2026-12-20T02:00:00Z",
      googleCanonical: "https://belaclub.co" + (path === directory ? "/escorts" : path),
    } } } };
  } };
}

test("Search Console and Sheets use distinct scopes and do not mix key sources", () => {
  const env = { FIREBASE_CLIENT_EMAIL: "bot@test.iam.gserviceaccount.com", FIREBASE_PRIVATE_KEY: "test" };
  assert.deepEqual(makeClient(env).scopes, [scope]);
  assert.deepEqual(makeClient(env, true).scopes, ["https://www.googleapis.com/auth/spreadsheets"]);
  assert.throws(() => makeClient({ ...env, GSC_CLIENT_EMAIL: env.FIREBASE_CLIENT_EMAIL }), /MISSING_CREDENTIALS/);
});

test("only the domain or exact HTTPS prefix is accepted", async () => {
  const prefix = { siteUrl: "https://belaclub.co/", permissionLevel: "siteFullUser" };
  assert.equal(await propertyFor(fake({ sites: [prefix] })), prefix.siteUrl);
  await assert.rejects(propertyFor(fake({ sites: [{ ...prefix, siteUrl: "https://belaclub.co.dev/" }] })), /PROPERTY_NOT_SHARED/);
  await assert.rejects(propertyFor(fake({ sites: [{ ...prefix, permissionLevel: "siteUnverifiedUser" }] })), /PROPERTY_NOT_SHARED/);
});

test("compares consecutive seven-day periods using final Pacific dates and independent property totals", async () => {
  const client = fake();
  const report = await collect(client, paths, now, 0);
  const { current, previous } = report.performance;
  assert.equal(client.calls[1].data.endDate, "2026-12-27");
  assert.deepEqual([current.startDate, current.endDate, previous.startDate, previous.endDate],
    ["2026-12-18", "2026-12-24", "2026-12-11", "2026-12-17"]);
  assert.deepEqual(current.totals, metrics);
  assert.deepEqual(current.pages[directory], metrics);
  assert.equal(current.pages["/unrelated"], undefined);
  assert.deepEqual(report.counts, { total: 4, inspected: 4, indexed: 1, excluded: 1,
    invalid: 1, unknown: 1, unchecked: 0, otherCanonical: 1 });
  assert.deepEqual(report.byGroup.map(g => g.total), [1, 1, 1, 1]);
});

test("a denied inspection or missing analytics is never reported as a negative verdict or zero clicks", async () => {
  const result = await collect(fake({ deny: directory }), paths, now, 0);
  assert.equal(result.inspectionError, "ACCESS_DENIED");
  assert.equal(result.counts.unchecked, 3);
  assert.equal(result.counts.excluded, 0);
  const none = await collect(fake({ empty: true }), paths, now, 0);
  assert.equal(none.performance.current, null);
  assert.equal(errorCode({ response: { status: 403, data: { error: { details: [{ reason: "SERVICE_DISABLED" }] } } } }), "API_DISABLED");
  assert.equal(errorCode({ response: { status: 429 } }), "QUOTA");
});

test("sheet contains no individual contacts, profile slugs, canonical URLs or arbitrary strings from Google", async () => {
  const report = await collect(fake(), paths, now, 0);
  report.pages.push({ path: "/escorts/3005550100" }, { path: "/prepagos/slug--id" });
  const rows = sheetData(report, [report]);
  assert.doesNotMatch(JSON.stringify(rows), /3005550100|privado|--id|Private reason|https:|telefono\//);
  const dirs = rows.at(-1).values;
  assert.equal(dirs.length, 100);
  assert.equal(dirs[0][0], directory);
  assert.equal(dirs[0][1], "Excluida");
  assert.equal(dirs[0][3], metrics.clicks);
  assert.ok(dirs[1].every(v => v === ""));
});

test("partial reads preserve latest, and status-only updates never overwrite the last good metrics", async t => {
  const temp = await mkdtemp(join(tmpdir(), "belaclub-gsc-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const full = await collect(fake(), paths, now, 0);
  await saveReport(temp, full);
  await saveReport(temp, await collect(fake({ deny: directory }), paths, now, 0));
  assert.equal(JSON.parse(await readFile(join(temp, "latest.json"))).counts.indexed, 1);
  assert.equal(JSON.parse(await readFile(join(temp, "latest.json"))).counts.unchecked, 0);
  assert.equal(JSON.parse(await readFile(join(temp, "partial.json"))).counts.unchecked, 3);
  const writes = [];
  const client = { request: async req => {
    if (req.method === "POST") { writes.push(req.data); return {}; }
    return { data: { valueRanges: ["Periodo", "Control", "Ruta pública"].map(label => ({ values: [[label]] })) } };
  } };
  const id = "example-sheet-id-for-testing";
  await publish(client, id, full, temp);
  assert.equal(writes[0].valueInputOption, "RAW");
  assert.equal(writes[0].data.find(d => d.range.startsWith("Historial")).values.length, 35);
  await publishFailure(client, id, "ACCESS_DENIED");
  assert.deepEqual(writes[1].data.map(d => d.range), ["Resumen!A3"]);
  await assert.rejects(publishFailure({ request: async () => ({ data: { valueRanges: [] } }) }, id, "API_DISABLED"), /Wrong spreadsheet/);
});
