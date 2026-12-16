import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import path from "path";
import { fileURLToPath } from "url";
import { initDb } from "./models/db.js";
import { missionRoutes } from "./routes/missions.js";
import { kmzRoutes } from "./routes/kmz.js";
import { authRoutes } from "./routes/auth.js";
import { sharedRoutes } from "./routes/shared.js";
import { airspaceRoutes } from "./routes/airspace.js";
import { adminRoutes } from "./routes/admin.js";
import { preferencesRoutes } from "./routes/preferences.js";
import { terrainRoutes } from "./routes/terrain.js";
import { weatherRoutes } from "./routes/weather.js";
import { assistantRoutes } from "./routes/assistant.js";
import { clearanceRoutes } from "./routes/clearance.js";
import { geocodeRoutes } from "./routes/geocode.js";
import { globalLimiter } from "./middleware/rateLimit.js";
import { resolveDefaultMapView } from "./lib/config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const PORT = process.env.PORT || 3001;

// Trust reverse proxy (e.g. nginx, Docker) so rate limiting uses real client IP
app.set("trust proxy", 1);

// Security headers. CSP and COEP are disabled because the SPA embeds Mapbox GL
// (web workers loaded from blob: URLs) and, in cloud mode, Google OAuth — a strict
// CSP/COEP breaks both. All other baseline headers (nosniff, frameguard, HSTS,
// referrer-policy, …) are applied. Tightening CSP is tracked as a follow-up.
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    // Allow Google OAuth popups (cloud mode) to message back to the opener.
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  }),
);

// CORS configuration. The SPA is served same-origin (and dev uses the Vite /api
// proxy), so cross-origin access is only needed for split deployments. When
// CORS_ORIGIN is unset we disable cross-origin requests entirely rather than
// reflecting every origin.
const corsOrigin = process.env.CORS_ORIGIN;
app.use(
  cors(
    corsOrigin
      ? {
          origin: corsOrigin.split(",").map((o) => o.trim()),
          credentials: true,
        }
      : { origin: false },
  ),
);
app.use(express.json({ limit: "50mb" }));
app.use(globalLimiter);

// Serve frontend static files in production
const frontendDist = path.join(__dirname, "../../frontend/dist");
app.use(express.static(frontendDist));

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/missions", missionRoutes);
app.use("/api/kmz", kmzRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/preferences", preferencesRoutes);
app.use("/api/airspace", airspaceRoutes);
app.use("/api", terrainRoutes);
app.use("/api", weatherRoutes);
app.use("/api/assistant", assistantRoutes);
app.use("/api/clearance", clearanceRoutes);
app.use("/api/geocode", geocodeRoutes);
app.use("/api", sharedRoutes);

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Public config (exposes non-secret settings to the frontend)
app.get("/api/config", (_req, res) => {
  const selfHosted = (process.env.SELF_HOSTED ?? "true") === "true";
  res.json({
    selfHosted,
    googleClientId: selfHosted ? undefined : process.env.GOOGLE_CLIENT_ID,
    defaultMapView: resolveDefaultMapView(),
    open3dTilesetUrl:
      process.env.OPEN3D_TILESET ||
      (process.env.OPEN3DHK_KEY ? "/api/open3d/tileset.json" : ""),
    open3dTerrainUrl: "",
  });
});

// Open3Dhk 3D tiles proxy. Upstream requires ?key= on every request; the
// proxy keeps the key server-side and avoids CORS.
//  - /api/open3d/*    textured LandsD 3D Visualisation meshmodel (WGS84)
//  - /api/open3d-nt/* non-textured models (buildings t_bi_f1 / terrain t_t_f1)
function open3dProxy(base: string) {
  return async (req: import("express").Request, res: import("express").Response) => {
    const key = process.env.OPEN3DHK_KEY;
    if (!key) {
      res.status(404).json({ error: "Open3Dhk key not configured" });
      return;
    }
    const splat = (req.params as { splat?: string | string[] }).splat;
    const rel = Array.isArray(splat) ? splat.join("/") : String(splat ?? "");
    if (!rel || rel.includes("..") || !/^[A-Za-z0-9._/+-]+$/.test(rel)) {
      res.status(400).json({ error: "Bad tileset path" });
      return;
    }
    try {
      const upstream = await fetch(
        `${base}/${rel}?key=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(30000), headers: { "User-Agent": "MissionGrid/1.0" } },
      );
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.status(upstream.status);
      res.set(
        "Content-Type",
        upstream.headers.get("content-type") || "application/octet-stream",
      );
      res.set("Cache-Control", "public, max-age=3600");
      res.send(buf);
    } catch (err) {
      console.error("Open3Dhk proxy error:", err);
      res.status(502).json({ error: "Open3Dhk upstream unavailable" });
    }
  };
}
app.get("/api/open3d/{*splat}", open3dProxy("https://data.map.gov.hk/api/3d-data/meshmodel/WGS84"));
app.get("/api/open3d-nt/{*splat}", open3dProxy("https://data.map.gov.hk/api/3d-data/3dtiles"));

// Unknown API routes → JSON 404 (never the SPA HTML)
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// SPA fallback (Express 5 syntax)
app.get("/{*splat}", (_req, res) => {
  res.sendFile(path.join(frontendDist, "index.html"));
});

// Global error handler — log the full error server-side, never leak details
// (stack traces, SQL, internal paths) to the client.
const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  console.error("Unhandled error:", err);
  if (res.headersSent) {
    next(err);
    return;
  }
  // Preserve client-error status codes (e.g. malformed JSON, payload too large)
  // but never echo the underlying message, stack trace or internal details.
  const status =
    (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode ??
    500;
  const isClientError = status >= 400 && status < 500;
  res
    .status(isClientError ? status : 500)
    .json({ error: isClientError ? "Bad request" : "Internal server error" });
};
app.use(errorHandler);

// Initialize database and start server
initDb();
app.listen(PORT, () => {
  console.log(`DroneRoute server running on http://localhost:${PORT}`);
  const selfHosted = (process.env.SELF_HOSTED ?? "true") === "true";
  const adminEmail = process.env.ADMIN_EMAIL || "";
  console.log(
    `Mode: ${selfHosted ? "self-hosted" : "cloud"}${!selfHosted && adminEmail ? ` (admin: ${adminEmail})` : ""}`,
  );
});
