import { Router } from "express";

/**
 * POST /api/assistant/plan
 *
 * Small "agentic" planning helper: the pilot describes the job in plain
 * language, the assistant proposes deliverable / altitude / overlaps /
 * terrain-follow, and the UI applies it for the pilot to confirm or tweak
 * (human in the loop — nothing is executed server-side).
 *
 * Uses DeepSeek when DEEPSEEK_API_KEY is set; otherwise (or on failure) falls
 * back to a deterministic keyword planner.
 */
export const assistantRoutes = Router();

export interface AssistantProposal {
  reply: string;
  deliverable: "ortho" | "mesh" | "3dgs" | "video";
  altitudeM: number;
  forwardOverlapPct: number;
  sideOverlapPct: number;
  terrainFollow: boolean;
}

const GRID_DELIVERABLES = ["ortho", "mesh"] as const;
const ORBIT_DELIVERABLES = ["3dgs", "video"] as const;

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Deterministic fallback: keyword + number extraction. */
export function ruleBasedPlan(
  text: string,
  kind: string,
): AssistantProposal {
  const t = text.toLowerCase();
  const altMatch = text.match(/(\d{2,3})\s*(?:m|米|公尺|高度)/);
  const alt = altMatch ? clamp(Number(altMatch[1]), 10, 120) : kind === "orbit" ? 30 : 80;

  let deliverable: AssistantProposal["deliverable"];
  if (/3dgs|gaussian|splat|高斯|潑濺/.test(t)) deliverable = "3dgs";
  else if (/mesh|3d model|三維模型|立體模型|建模/.test(t)) deliverable = "mesh";
  else if (/video|片|影片|環繞|航拍片|reel|cinematic/.test(t)) deliverable = "video";
  else deliverable = "ortho";

  const orbitOnly = ORBIT_DELIVERABLES.includes(deliverable as never);
  if ((kind === "grid" && orbitOnly) || (kind === "orbit" && !orbitOnly)) {
    deliverable = kind === "grid" ? (deliverable === "video" ? "ortho" : "mesh") : deliverable === "mesh" ? "3dgs" : "video";
  }

  const presets: Record<string, [number, number, number]> = {
    ortho: [80, 75, 65],
    mesh: [60, 80, 70],
    "3dgs": [30, 80, 70],
    video: [25, 80, 70],
  };
  const [pAlt, fwd, side] = presets[deliverable];
  return {
    reply:
      text.trim().length > 0
        ? "Rule-based suggestion from your description. Adjust anything, then use the values."
        : "No description — using the default HK settings.",
    deliverable,
    altitudeM: altMatch ? alt : pAlt,
    forwardOverlapPct: fwd,
    sideOverlapPct: side,
    terrainFollow: kind === "grid",
  };
}

function coerce(
  raw: Partial<AssistantProposal>,
  fallback: AssistantProposal,
  kind: string,
): AssistantProposal {
  let deliverable = String(raw.deliverable ?? fallback.deliverable).toLowerCase() as AssistantProposal["deliverable"];
  const allowed = kind === "orbit" ? ORBIT_DELIVERABLES : GRID_DELIVERABLES;
  if (!allowed.includes(deliverable as never)) deliverable = fallback.deliverable;
  return {
    reply: typeof raw.reply === "string" && raw.reply.trim() ? raw.reply.trim() : fallback.reply,
    deliverable,
    altitudeM: clamp(Number(raw.altitudeM) || fallback.altitudeM, 10, 120),
    forwardOverlapPct: clamp(Number(raw.forwardOverlapPct) || fallback.forwardOverlapPct, 50, 92),
    sideOverlapPct: clamp(Number(raw.sideOverlapPct) || fallback.sideOverlapPct, 40, 92),
    terrainFollow: typeof raw.terrainFollow === "boolean" ? raw.terrainFollow : fallback.terrainFollow,
  };
}

interface LlmConfig {
  label: string;
  url: string;
  key: string;
  model: string;
  extraHeaders?: Record<string, string>;
}

function llmConfigs(): LlmConfig[] {
  const out: LlmConfig[] = [];
  const goKey = process.env.OPENCODE_GO_API_KEY;
  if (goKey) {
    out.push({
      label: "opencode-go",
      url: "https://opencode.ai/zen/go/v1/chat/completions",
      key: goKey,
      model: process.env.OPENCODE_GO_MODEL || "deepseek-v4.1-flash",
      extraHeaders: {
        "x-opencode-session": `droneroute-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      },
    });
  }
  const dsKey = process.env.DEEPSEEK_API_KEY;
  if (dsKey) {
    out.push({
      label: "deepseek",
      url: "https://api.deepseek.com/chat/completions",
      key: dsKey,
      model: "deepseek-chat",
    });
  }
  return out;
}

async function askLlm(
  cfg: LlmConfig,
  systemPrompt: string,
  userPayload: object,
): Promise<Partial<AssistantProposal>> {
  const resp = await fetch(cfg.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.key}`,
      ...cfg.extraHeaders,
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: JSON.stringify(userPayload) },
      ],
    }),
  });
  if (!resp.ok) throw new Error(`${cfg.label} HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content ?? "{}";
  return JSON.parse(content) as Partial<AssistantProposal>;
}

assistantRoutes.post("/plan", async (req, res) => {
  const body = (req.body ?? {}) as {
    text?: string;
    kind?: string;
    sensorLabel?: string;
    altitudeM?: number;
    droneLabel?: string;
  };
  const text = String(body.text ?? "").slice(0, 1000);
  const kind = body.kind === "orbit" ? "orbit" : "grid";
  const fallback = ruleBasedPlan(text, kind);
  const allowed =
    kind === "orbit" ? ["3dgs", "video"].join(", ") : ["ortho", "mesh"].join(", ");
  const systemPrompt =
    "You plan drone survey missions in Hong Kong (Cap. 448G: max 91 m AGL, 50 km/h). " +
    "Return ONLY JSON with keys: reply (one or two short sentences in the pilot's language, Cantonese if they wrote Chinese), " +
    `deliverable (one of: ${allowed}), altitudeM (number 10-120; 10-30 for 3DGS/video, 40-100 for ortho/mesh), ` +
    "forwardOverlapPct (50-92), sideOverlapPct (40-92), terrainFollow (boolean, true for hillside grids).";
  const userPayload = {
    request: text || "(no description — propose sensible HK defaults)",
    template: kind,
    sensor: body.sensorLabel ?? null,
    currentAltitudeM: body.altitudeM ?? null,
    droneModel: body.droneLabel ?? null,
  };
  for (const cfg of llmConfigs()) {
    try {
      const parsed = await askLlm(cfg, systemPrompt, userPayload);
      res.json({ ...coerce(parsed, fallback, kind), engine: cfg.label });
      return;
    } catch (err) {
      console.error(`assistant ${cfg.label} failed:`, err);
    }
  }
  res.json({ ...fallback, engine: "rules" });
});
