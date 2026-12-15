#!/usr/bin/env node
/**
 * Refresh the Hong Kong CAD Restricted Flying Zones snapshot from the eSUA
 * Drone Map. Writes atomically (tmp + rename) so the backend never reads a
 * half-written file, and the old snapshot is replaced (no history kept).
 *
 * Usage: node scripts/refresh-cad-rfz.mjs [--out data/cad-rfz.geojson]
 * Exit 0 on success, 1 on failure (existing file untouched).
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const outFile =
  outIdx >= 0 && args[outIdx + 1]
    ? args[outIdx + 1]
    : process.env.CAD_RFZ_PATH || path.resolve("data/cad-rfz.geojson");

// eSUA expects a Hong Kong date (UTC+8).
const hkDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Hong_Kong",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());

const res = await fetch("https://esua.cad.gov.hk/web/droneMap/getData", {
  method: "POST",
  headers: {
    Accept: "application/json",
    "Content-Type": "application/x-www-form-urlencoded",
    "User-Agent": "Mozilla/5.0 (droneroute-hk cad-rfz refresh)",
  },
  body: `date=${hkDate}`,
  signal: AbortSignal.timeout(120000),
});
if (!res.ok) {
  console.error(`eSUA returned HTTP ${res.status}`);
  process.exit(1);
}
const body = await res.json();
if (body?.resultCode !== 0 || !body?.data) {
  console.error("eSUA returned an unexpected payload");
  process.exit(1);
}

const features = [];
const seen = new Set();
let dropped = 0;
for (const raw of body.data.rfzFeatures ?? []) {
  let parsed;
  try {
    parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    dropped++;
    continue;
  }
  const list =
    parsed?.type === "FeatureCollection"
      ? parsed.features ?? []
      : parsed?.type === "Feature"
        ? [parsed]
        : [];
  for (const f of list) {
    if (!f?.geometry || !f?.properties) {
      dropped++;
      continue;
    }
    const key = JSON.stringify([f.properties.name, f.geometry]);
    if (seen.has(key)) {
      dropped++;
      continue;
    }
    seen.add(key);
    features.push(f);
  }
}

if (features.length < 50) {
  console.error(`Only ${features.length} zones parsed — refusing to replace the snapshot`);
  process.exit(1);
}

const snapshot = {
  type: "FeatureCollection",
  fetchedAt: new Date().toISOString(),
  source: "esua.cad.gov.hk/web/droneMap/getData",
  date: hkDate,
  features,
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
const tmp = `${outFile}.tmp-${process.pid}`;
fs.writeFileSync(tmp, JSON.stringify(snapshot));
fs.renameSync(tmp, outFile);
console.log(
  `cad-rfz: wrote ${features.length} zones (dropped ${dropped} dupes/bad) → ${outFile}`,
);
