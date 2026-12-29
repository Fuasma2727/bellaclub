// Server-side CLI. Never import credentials, search data or inspection results into Next.js.
import { JWT } from "google-auth-library";
import { mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { sitemapPaths } from "./seo-monitor.mjs";
import { publish, publishFailure } from "./search-console-sheet.mjs";

const origin = "https://belaclub.co";
const properties = ["sc-domain:belaclub.co", origin + "/"];
const base = "https://www.googleapis.com/webmasters/v3/sites";
const inspectUrl = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
const folder = resolve(".runtime-cache/search-console");
export const scope = "https://www.googleapis.com/auth/webmasters.readonly";

class CheckError extends Error {}
// Never log the original Google error. It may include Authorization or request data.
export function errorCode(error) {
  if (error instanceof CheckError) return error.message;
  const status = error.response?.status;
  const reason = error.response?.data?.error?.details?.[0]?.reason;
  if (reason === "SERVICE_DISABLED") return "API_DISABLED";
  if (status === 403) return "ACCESS_DENIED";
  if (status === 401 || error.response?.data?.error === "invalid_grant") return "AUTH_FAILED";
  if (status === 429) return "QUOTA";
  if (status >= 500) return "GOOGLE_UNAVAILABLE";
  return status ? "HTTP_" + status : "REQUEST_FAILED";
}

export function makeClient(env, forSheet = false) {
  const dedicated = env.GSC_CLIENT_EMAIL || env.GSC_PRIVATE_KEY;
  const email = dedicated ? env.GSC_CLIENT_EMAIL : env.FIREBASE_CLIENT_EMAIL;
  const key = dedicated ? env.GSC_PRIVATE_KEY : env.FIREBASE_PRIVATE_KEY;
  if (!key || !email?.endsWith(".iam.gserviceaccount.com")) throw new CheckError("MISSING_CREDENTIALS");
  return new JWT({ email, key: key.replace(/\\n/g, "\n"),
    scopes: [forSheet ? "https://www.googleapis.com/auth/spreadsheets" : scope] });
}

async function request(client, url, data) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await client.request({
        url, method: data ? "POST" : "GET", data, retry: false, timeout: 20000,
      });
      return response.data;
    } catch (error) {
      const code = errorCode(error);
      if (attempt || !["GOOGLE_UNAVAILABLE", "REQUEST_FAILED"].includes(code)) {
        throw new CheckError(code);
      }
      await sleep(1500);
    }
  }
}

export async function propertyFor(client) {
  const { siteEntry = [] } = await request(client, base);
  const site = properties.find(url => siteEntry.some(entry =>
    entry.siteUrl === url && ["siteOwner", "siteFullUser", "siteRestrictedUser"].includes(entry.permissionLevel)
  ));
  if (!site) throw new CheckError("PROPERTY_NOT_SHARED");
  return site;
}

function dayAt(date, timeZone) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(date);
}

function shift(day, n) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

function metrics(row) {
  if (!row) return null;
  const { clicks, impressions, ctr, position } = row;
  if (![clicks, impressions, ctr, position].every(Number.isFinite)) throw new CheckError("INVALID_METRICS");
  return { clicks, impressions, ctr, position };
}

export async function performanceReport(client, site, now) {
  const url = base + "/" + encodeURIComponent(site) + "/searchAnalytics/query";
  const query = async options => {
    const result = await request(client, url, { type: "web", dataState: "final", ...options });
    return result.rows ?? [];
  };
  // Search Console counts days in Pacific time. Do not compare a partial day with a full one.
  const yesterday = shift(dayAt(now, "America/Los_Angeles"), -1);
  const days = await query({ startDate: shift(yesterday, -34), endDate: yesterday, dimensions: ["date"] });
  const end = days.map(d => d.keys[0]).filter(d => d <= yesterday).sort().at(-1);
  if (!end) return { current: null, previous: null, reason: "NO_FINAL_DATA" };
  async function period(endDate) {
    const range = { startDate: shift(endDate, -6), endDate };
    // Google calculates property totals separately. Summing page rows would double-count impressions.
    const totals = await query({ ...range, aggregationType: "byProperty" });
    const byPage = await query({ ...range, dimensions: ["page"], rowLimit: 25000 });
    const pages = {};
    for (const row of byPage) {
      const u = URL.parse(row.keys[0]);
      if (u?.origin === origin && !u.search && !u.hash) pages[u.pathname] = metrics(row);
    }
    return { ...range, totals: metrics(totals[0]), pages };
  }
  const current = await period(end);
  const previous = await period(shift(end, -7));
  return { current, previous };
}

export async function inspect(client, site, path) {
  const response = await request(client, inspectUrl, {
    inspectionUrl: origin + path, siteUrl: site, languageCode: "es-CO",
  });
  const result = response.inspectionResult?.indexStatusResult;
  if (!result) throw new CheckError("NO_INSPECTION_RESULT");
  const { verdict, coverageState, robotsTxtState, indexingState, pageFetchState,
    lastCrawlTime, googleCanonical, userCanonical } = result;
  return { path, verdict: verdict || "VERDICT_UNSPECIFIED", coverageState, robotsTxtState,
    indexingState, pageFetchState, lastCrawlTime, googleCanonical, userCanonical };
}

export function summarize(pages, total) {
  const counts = { total, inspected: pages.length, indexed: 0, excluded: 0, invalid: 0,
    unknown: 0, unchecked: total - pages.length, otherCanonical: 0 };
  for (const page of pages) {
    const key = { PASS: "indexed", NEUTRAL: "excluded", FAIL: "invalid" }[page.verdict] ?? "unknown";
    counts[key]++;
    if (page.googleCanonical && URL.parse(page.googleCanonical)?.href !== origin + page.path) {
      counts.otherCanonical++;
    }
  }
  return counts;
}

function group(path) {
  if (path.startsWith("/telefono/")) return 3;
  if (path.includes("--")) return 2;
  if (/^\/(escorts|prepagos|putas)(\/|$)/.test(path)) return 1;
  return 0;
}

export async function collect(client, paths, now = new Date(), pause = 350) {
  const site = await propertyFor(client);
  const performance = await performanceReport(client, site, now);
  const pages = [];
  let inspectionError;
  for (const path of paths) {
    if (pause) await sleep(pause);
    try {
      pages.push(await inspect(client, site, path));
    } catch (error) {
      // Stop on a permissions or quota problem. Do not convert skipped URLs to exclusions.
      inspectionError = errorCode(error);
      break;
    }
  }
  const byGroup = [0, 1, 2, 3].map(key =>
    summarize(pages.filter(p => group(p.path) === key), paths.filter(p => group(p) === key).length));
  return { checkedAt: now.toISOString(), site, performance, pages, byGroup,
    counts: summarize(pages, paths.length), inspectionError };
}

export async function atomicJson(dir, name, data) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, name + ".json");
  const temp = file + "." + process.pid + ".tmp";
  await writeFile(temp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
  await rename(temp, file);
}

export async function saveReport(dir, report) {
  const day = dayAt(new Date(report.checkedAt), "America/Bogota");
  if (report.inspectionError || report.counts.unchecked || !report.performance.current?.totals) {
    await atomicJson(dir, "partial", report);
    return;
  }
  await atomicJson(dir, day, report);
  await atomicJson(dir, "latest", report);
  const files = (await readdir(dir)).filter(n => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
  for (const file of files.slice(0, -35)) await unlink(join(dir, file));
}

async function readPaths() {
  const res = await fetch(origin + "/sitemap.xml", { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (res.status !== 200) throw new CheckError("SITEMAP_UNAVAILABLE");
  const paths = [...new Set(sitemapPaths(await res.text()))];
  if (!paths.includes("/")) throw new CheckError("INVALID_SITEMAP");
  return paths;
}

const sheetId = process.env.GSC_SPREADSHEET_ID;
const isTest = process.argv.includes("--access") || process.argv.includes("--check");

// Cron checks at :45. Wait until the technical crawl has finished, then retry
// connection errors without inspecting a successful batch a second time.
export function scheduledAction(now, status, hasSheet) {
  const zone = "America/Bogota";
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(now));
  if (hour < 6) return "skip";
  if (!status || dayAt(new Date(status.checkedAt), zone) !== dayAt(now, zone)) return "collect";
  if (!status.error) return hasSheet && status.sheet !== "UPDATED" ? "sheet" : "skip";
  if (status.counts?.inspected || status.error === "QUOTA") return "skip";
  return "collect";
}

async function syncSheet(report, status) {
  if (!sheetId) return;
  try {
    const client = makeClient(process.env, true);
    if (status.error) await publishFailure(client, sheetId, status.error);
    else await publish(client, sheetId, report, folder);
    status.sheet = "UPDATED";
  } catch (error) {
    status.sheet = errorCode(error);
    process.exitCode = 1;
  }
}

async function main() {
  if (process.argv.includes("--scheduled") && !isTest) {
    let last;
    try {
      last = JSON.parse(await readFile(join(folder, "status.json"), "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    const action = scheduledAction(new Date(), last, Boolean(sheetId));
    if (action === "skip") return;
    if (action === "sheet") {
      const saved = JSON.parse(await readFile(join(folder, "latest.json"), "utf8"));
      if (saved.checkedAt !== last.checkedAt) throw new CheckError("REPORT_MISMATCH");
      await syncSheet(saved, last);
      await atomicJson(folder, "status", last);
      console.log(JSON.stringify(last));
      return;
    }
  }
  const client = makeClient(process.env);
  if (process.argv.includes("--access")) {
    console.log(JSON.stringify({ site: await propertyFor(client), scope }));
    return;
  }
  const check = process.argv.includes("--check");
  const paths = check ? ["/"] : await readPaths();
  const report = await collect(client, paths);
  const { checkedAt, site, counts, performance, inspectionError } = report;
  const error = inspectionError || (!performance.current?.totals ? "NO_FINAL_DATA" : null);
  const status = { checkedAt, site, counts, error, through: performance.current?.endDate };
  if (!check) {
    await saveReport(folder, report);
    await syncSheet(report, status);
    await atomicJson(folder, "status", status);
  }
  console.log(JSON.stringify(status));
  if (error) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(async error => {
    process.exitCode = 1;
    const status = { checkedAt: new Date().toISOString(), error: errorCode(error) };
    if (!isTest) {
      await syncSheet(null, status);
      await atomicJson(folder, "status", status).catch(() => console.error("STATUS_WRITE_FAILED"));
    }
    console.error(JSON.stringify(status));
  });
}
