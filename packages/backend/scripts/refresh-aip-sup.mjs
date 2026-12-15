#!/usr/bin/env node
/**
 * Refresh the HKAIP AIP SUP notice list (ais.gov.hk/ais.json) and keep only
 * notices that mention drone / UAS / restricted-flying-zone activity. Writes
 * atomically to data/aip-sup.json (:tmp + rename). The PDFs themselves are
 * referenced by link — no parsing, no geometry (use the eSUA snapshot for
 * the designated RFZ polygons).
 *
 * Usage: node scripts/refresh-aip-sup.mjs [--out data/aip-sup.json]
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const i = args.indexOf("--out");
const outFile =
  i >= 0 && args[i + 1]
    ? args[i + 1]
    : process.env.AIP_SUP_PATH || path.resolve("data/aip-sup.json");

const res = await fetch("https://www.ais.gov.hk/ais.json", {
  headers: { "User-Agent": "Mozilla/5.0 (droneroute-hk aip-sup refresh)" },
  signal: AbortSignal.timeout(60000),
});
if (!res.ok) {
  console.error(`ais.gov.hk HTTP ${res.status}`);
  process.exit(1);
}
const body = await res.json();
const list = Array.isArray(body?.supDetail) ? body.supDetail : [];
const KEYWORDS = /restricted flying|unmanned aircraft|\bUAS\b|\bUA\b|drone|RPAS|\bRFZ\b/i;
const notices = list
  .map((s) => ({
    docRef: s.docRef,
    title: s.sTitle,
    lastUpdate: s.lastUpdate,
    url: s.fName ? `https://www.ais.gov.hk/${s.fName}` : null,
  }))
  .filter((n) => KEYWORDS.test(n.title ?? ""));

const out = {
  fetchedAt: new Date().toISOString(),
  source: "https://www.ais.gov.hk/ais.json",
  totalSups: list.length,
  notices,
};
fs.mkdirSync(path.dirname(outFile), { recursive: true });
const tmp = `${outFile}.tmp-${process.pid}`;
fs.writeFileSync(tmp, JSON.stringify(out));
fs.renameSync(tmp, outFile);
console.log(
  `aip-sup: ${notices.length} drone/RFZ notices out of ${list.length} SUPs → ${outFile}`,
);
