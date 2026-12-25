// Checks the public site from outside Next.js. No Firebase access or Google credentials.
import { mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import html from "next/dist/compiled/node-html-parser/index.js";

const origin = "https://belaclub.co";
const directory = resolve(".runtime-cache/seo");
const limit = 1000;
const blocked = /(?:^|[\s,:])(noindex|none)(?:$|[\s,])/i;
const types = /^\/(?:escorts|prepagos|putas)(?:\/[^/]+)?$/;
const publicPath = /^\/(?:(?:escorts|prepagos|putas)(?:\/[\w-]+){0,2}|telefono\/\d+|terminos|privacidad|seguridad|reembolsos|soporte)?$/;

function localPath(value, base = origin) {
  if (!value) return null;
  const url = URL.parse(value, base);
  return url?.origin === origin && !url.search && !url.hash ? url.pathname : null;
}

export function sitemapPaths(xml) {
  const root = html.parse(xml);
  const entries = root.querySelectorAll("urlset > url");
  if (!entries.length || entries.length > limit || !/<\/urlset>\s*$/i.test(xml)) {
    throw new Error("invalidSitemap");
  }
  const paths = entries.map(entry => {
    const value = entry.querySelector("loc")?.text.trim();
    const path = localPath(value);
    if (!path || !publicPath.test(path) || new URL(origin + path).href !== value) {
      throw new Error("invalidSitemapUrl");
    }
    return path;
  });
  return paths;
}

// BelaClub emits a single '*' group. Match the longest path, with Allow winning ties.
// Surface changed group syntax rather than reporting an unverified robots.txt as valid.
export function robotsRules(text) {
  const lines = text.split(/\r?\n/).map(line => line.split("#")[0].trim()).filter(Boolean);
  const agents = lines.filter(line => /^user-agent:/i.test(line));
  if (agents.length !== 1 || !/^user-agent:\s*\*$/i.test(agents[0])) throw new Error("reviewRobots");
  const rules = [];
  for (const line of lines) {
    const match = /^(allow|disallow):\s*(.+)$/i.exec(line);
    if (!match) continue;
    if (match[2].includes("*") || match[2].includes("$")) throw new Error("reviewRobots");
    rules.push({ prefix: match[2], allow: match[1].toLowerCase() === "allow" });
  }
  rules.sort((a, b) => b.prefix.length - a.prefix.length || Number(b.allow) - Number(a.allow));
  return {
    sitemap: lines.some(line => /^sitemap:/i.test(line) && line.replace(/^sitemap:\s*/i, "") === origin + "/sitemap.xml"),
    allows: path => rules.find(rule => path.startsWith(rule.prefix))?.allow ?? true,
  };
}

export function inspectPage(path, body, headers) {
  const doc = html.parse(body);
  const problems = [];
  const canonicals = doc.querySelectorAll('link[rel="canonical"]');
  if (canonicals.length !== 1 || localPath(canonicals[0].getAttribute("href"), origin + path) !== path) {
    problems.push("canonical");
  }
  const excluded = doc.querySelectorAll("meta[name]").some(tag =>
    /^(robots|googlebot)$/i.test(tag.getAttribute("name")) && blocked.test(tag.getAttribute("content"))
  );
  if (excluded || blocked.test(headers.get("x-robots-tag") ?? "")) problems.push("noindex");
  if (!doc.querySelector("title")?.text.trim() || !doc.querySelector("h1")?.text.trim() ||
      /data-dgst=|NEXT_HTTP_ERROR_FALLBACK/.test(body)) problems.push("render");
  const links = new Set();
  for (const anchor of doc.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href");
    if (href?.startsWith("/") || href?.startsWith(origin + "/")) {
      const to = localPath(href.split("#")[0]);
      if (to && to !== path) links.add(to);
    }
  }
  const icons = doc.querySelectorAll('head link[rel="icon"]').map(tag => tag.getAttribute("href"));
  return { problems, links, icons };
}

export function validIcon(bytes, mime) {
  if (/^image\/png\b/i.test(mime)) {
    return bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47 &&
      bytes.readUInt32BE(16) >= 48 && bytes.readUInt32BE(16) === bytes.readUInt32BE(20);
  }
  if (!/^image\/(?:x-icon|vnd.microsoft.icon)\b/i.test(mime) || bytes.length < 22 ||
      bytes.readUInt32LE(0) !== 65536) return false;
  const count = bytes.readUInt16LE(4);
  if (6 + count * 16 > bytes.length) return false;
  for (let i = 0; i < count; i++) {
    const at = 6 + 16 * i;
    const size = bytes.readUInt32LE(at + 8);
    const offset = bytes.readUInt32LE(at + 12);
    if (bytes[at] === bytes[at + 1] && (bytes[at] || 256) >= 48 && size > 16 &&
        offset >= 6 + count * 16 && offset + size <= bytes.length) return true;
  }
  return false;
}

async function get(path) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(origin + path, {
        redirect: "manual",
        headers: { "User-Agent": "BelaClub-SEO-Monitor/1.0" },
        signal: AbortSignal.timeout(15000),
      });
      if (response.status >= 500 && !attempt) {
        await response.body?.cancel();
      } else {
        return { status: response.status, headers: response.headers, bytes: Buffer.from(await response.arrayBuffer()) };
      }
    } catch {
      if (attempt) throw new Error("unreachable");
    }
    await delay(1200);
  }
}

export async function audit(request = get, pause = 200) {
  const report = {
    checkedAt: new Date().toISOString(), total: 0, checked: 0, http200: 0,
    directories: 0, profiles: 0, phones: 0, homeBytes: 0, iconOk: false,
    complete: false, issues: [], pages: [],
  };
  const issue = (path, code) => report.issues.push({ path, code });
  let robots, paths;
  try {
    const res = await request("/robots.txt");
    if (res.status !== 200) throw new Error("robotsHttp");
    robots = robotsRules(res.bytes.toString());
    if (!robots.sitemap) issue("/robots.txt", "missingSitemap");
  } catch (error) {
    issue("/robots.txt", error.message);
    return report;
  }
  try {
    const res = await request("/sitemap.xml");
    if (res.status !== 200) throw new Error("sitemapHttp");
    const entries = sitemapPaths(res.bytes.toString());
    paths = new Set(entries);
    if (entries.length !== paths.size) issue("/sitemap.xml", "duplicate");
  } catch (error) {
    issue("/sitemap.xml", error.message);
    return report;
  }
  report.total = paths.size;
  for (const path of ["/", "/escorts", "/prepagos", "/escorts/rionegro", "/soporte"]) {
    if (!paths.has(path)) issue(path, "missing");
  }
  report.directories = [...paths].filter(path => types.test(path)).length;
  report.profiles = [...paths].filter(path => path.includes("--")).length;
  report.phones = [...paths].filter(path => path.startsWith("/telefono/")).length;
  const incoming = new Map();
  let errors = 0;
  for (const path of paths) {
    if (!robots.allows(path)) {
      issue(path, "robots");
      continue;
    }
    if (pause) await delay(pause);
    let response;
    try {
      response = await request(path);
    } catch {
      issue(path, "unreachable");
      if (++errors >= 3) break;
      continue;
    }
    const { status, headers, bytes } = response;
    report.checked++;
    const page = { path, status, bytes: bytes.length };
    report.pages.push(page);
    if (status !== 200) {
      issue(path, "http" + status);
      if (status === 429 || (status >= 500 && ++errors >= 3)) break;
      continue;
    }
    errors = 0;
    report.http200++;
    const result = inspectPage(path, bytes.toString(), headers);
    for (const code of result.problems) issue(path, code);
    for (const link of result.links) incoming.set(link, (incoming.get(link) || 0) + 1);
    if (bytes.length >= 2_000_000) issue(path, "largeHtml");
    if (path === "/") {
      report.homeBytes = bytes.length;
      let verified = 0;
      for (const href of result.icons) {
        const icon = href && URL.parse(href, origin);
        if (icon?.origin !== origin || !/^\/[\w-]+\.(ico|png)$/.test(icon.pathname) ||
            !robots.allows(icon.pathname)) continue;
        try {
          const file = await request(icon.pathname + icon.search);
          if (file.status !== 200 || !validIcon(file.bytes, file.headers.get("content-type") ?? "")) continue;
          verified++;
          if (file.headers.get("cross-origin-resource-policy") === "same-origin") issue(icon.pathname, "iconEmbedding");
        } catch { /* Try the next declared icon, if any. */ }
      }
      report.iconOk = verified > 0 && verified === result.icons.length;
      if (!report.iconOk) issue("/", "favicon");
    }
  }
  report.complete = report.checked === report.total;
  for (const page of report.pages) {
    page.incoming = incoming.get(page.path) ?? 0;
    if (report.http200 === report.total && !page.incoming) issue(page.path, "orphan");
  }
  return report;
}

export function compareReports(before, after) {
  if (!before?.complete || !after.complete) return null;
  const oldPaths = new Set(before.pages.map(page => page.path));
  const newPaths = new Set(after.pages.map(page => page.path));
  const newIssues = (a, b) => {
    const previous = new Set(a.issues.map(item => item.code + ":" + item.path));
    return b.issues.filter(item => !previous.has(item.code + ":" + item.path));
  };
  return {
    since: before.checkedAt,
    added: [...newPaths].filter(path => !oldPaths.has(path)),
    removed: [...oldPaths].filter(path => !newPaths.has(path)),
    appeared: newIssues(before, after),
    resolved: newIssues(after, before).filter(item => newPaths.has(item.path)),
  };
}

async function save(report) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const date = report.checkedAt.slice(0, 10);
  const previous = (await readdir(directory)).filter(name => /^\d{4}-\d{2}-\d{2}\.json$/.test(name)
    && name < date + ".json").sort().at(-1);
  if (previous) {
    const before = JSON.parse(await readFile(resolve(directory, previous), "utf8"));
    report.changes = compareReports(before, report);
  }
  const data = JSON.stringify(report, null, 2) + "\n";
  for (const name of [date, "latest"]) {
    const file = resolve(directory, name + ".json");
    await writeFile(file + ".tmp", data, { mode: 0o600 });
    await rename(file + ".tmp", file);
  }
  const files = (await readdir(directory)).filter(name => /^\d{4}-\d{2}-\d{2}\.json$/.test(name)).sort();
  for (const name of files.slice(0, -35)) await unlink(resolve(directory, name));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await audit();
  await save(report);
  const { issues, ...summary } = report;
  delete summary.pages;
  delete summary.changes;
  const counts = {};
  for (const { code } of issues) counts[code] = (counts[code] ?? 0) + 1;
  console.log(JSON.stringify({ ...summary, issues: counts }));
  if (!report.complete) process.exitCode = 1;
}
