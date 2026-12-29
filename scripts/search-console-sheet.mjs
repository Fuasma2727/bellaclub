import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

// Only anonymous totals and directory metrics may leave the private report.
const isDirectory = path => /^\/(escorts|prepagos|putas)(\/[a-z]+(?:-[a-z]+)*)?$/.test(path);
const states = { PASS: "Indexada", FAIL: "Con error", NEUTRAL: "Excluida" };

function bogota(iso) {
  return new Date(Date.parse(iso) - 5 * 3600000).toISOString();
}

function serial(date) {
  return Date.parse(date) / 86400000 + 25569;
}

function periodLabel(period) {
  const short = date => date.slice(5).split("-").reverse().join("/");
  return short(period.startDate) + " – " + short(period.endDate);
}

function numbers(row) {
  return [row?.clicks, row?.impressions, row?.ctr, row?.position].map(n => Number.isFinite(n) ? n : "");
}

const indexCounts = c => [c.total, c.indexed, c.excluded, c.invalid, c.unknown + c.unchecked];
const block = (range, values) => ({ range, values });
function pad(rows, length, width) {
  return Array.from({ length }, (_, i) => rows[i] ?? Array(width).fill(""));
}

export function sheetData(report, history) {
  const { current, previous } = report.performance;
  const directories = report.pages.filter(p => isDirectory(p.path)).map(p => {
    const [clicks, impressions, , position] = numbers(previous.pages[p.path]);
    return [p.path, states[p.verdict] || "Sin confirmar",
      p.lastCrawlTime ? serial(bogota(p.lastCrawlTime).slice(0, 10)) : "",
      ...numbers(current.pages[p.path]), clicks, impressions, position];
  });
  const rows = history.map(r => [serial(bogota(r.checkedAt).slice(0, 10)),
    serial(r.performance.current.endDate), ...numbers(r.performance.current.totals),
    ...indexCounts(r.counts)]);
  const status = directories.length > 100
    ? "Actualizado. Se muestran los primeros 100 directorios."
    : "Actualizado con datos de Google Search Console.";
  return [
    block("Resumen!B2", [[serial(bogota(report.checkedAt))]]),
    block("Resumen!A3", [[status]]),
    block("Resumen!B6:F7", [current, previous].map(p => [periodLabel(p), ...numbers(p.totals)])),
    block("Resumen!A12:F12", [[...indexCounts(report.counts), report.counts.otherCanonical]]),
    block("Resumen!B16:F19", report.byGroup.map(indexCounts)),
    block("Historial!A5:K39", pad(rows, 35, 11)),
    block("Directorios!A5:J104", pad(directories, 100, 10)),
  ];
}

async function write(client, id, data) {
  if (!/^[\w-]{20,120}$/.test(id)) throw new Error("Invalid spreadsheet ID");
  const base = "https://sheets.googleapis.com/v4/spreadsheets/" + id;
  // Avoid writing into a different document or a rearranged template.
  const ranges = ["Resumen!A5:F5", "Historial!A4:K4", "Directorios!A4:J4"]
    .map(range => "ranges=" + encodeURIComponent(range)).join("&");
  const result = await client.request({ url: base + "/values:batchGet?" + ranges, timeout: 15000 });
  const titles = result.data.valueRanges.map(r => r.values?.[0]?.[0]);
  if (titles.join("|") !== "Periodo|Control|Ruta pública") throw new Error("Wrong spreadsheet layout");
  await client.request({
    url: base + "/values:batchUpdate", method: "POST", timeout: 20000,
    data: { valueInputOption: "RAW", data },
  });
}

export async function publish(client, id, report, dir) {
  const files = (await readdir(dir)).filter(name => /^\d{4}-\d\d-\d\d\.json$/.test(name)).sort().reverse().slice(0, 35);
  const history = await Promise.all(files.map(async file => JSON.parse(await readFile(join(dir, file), "utf8"))));
  await write(client, id, sheetData(report, history));
}

export async function publishFailure(client, id, error) {
  const message = {
    API_DISABLED: "La API de Search Console aún no está activada.",
    PROPERTY_NOT_SHARED: "La cuenta del servidor necesita acceso a belaclub.co en Search Console.",
    ACCESS_DENIED: "Google denegó el acceso. Revisa los permisos de Search Console.",
    NO_FINAL_DATA: "Google no devolvió datos finales para esta propiedad.",
    QUOTA: "Se alcanzó el límite de consultas de Google.",
  }[error] ?? "No se pudo completar la lectura de Google.";
  await write(client, id, [block("Resumen!A3", [["Sin actualizar. " + message]])]);
}
