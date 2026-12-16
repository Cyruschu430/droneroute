import { Router } from "express";
import crypto from "crypto";
import { v4 as uuidv4 } from "uuid";
import { getDb } from "../models/db.js";
import {
  hashPassword,
  comparePassword,
  generateToken,
  verifyGoogleToken,
} from "../services/authService.js";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rateLimit.js";

export const authRoutes = Router();

const isSelfHosted = () => (process.env.SELF_HOSTED ?? "true") === "true";

// ---------------------------------------------------------------------------
// Google OAuth sign-in (cloud mode only)
// ---------------------------------------------------------------------------
authRoutes.post("/google", authLimiter, async (req, res) => {
  if (isSelfHosted()) {
    res.status(404).json({
      error: "Google authentication is not available in self-hosted mode",
    });
    return;
  }

  const { credential } = req.body;
  if (!credential) {
    res.status(400).json({ error: "Missing Google credential" });
    return;
  }

  let verified;
  try {
    verified = await verifyGoogleToken(credential);
  } catch {
    res.status(500).json({ error: "Google authentication is not configured" });
    return;
  }

  if (!verified) {
    res.status(401).json({ error: "Invalid Google credential" });
    return;
  }

  const { email, googleId } = verified;
  const db = getDb();

  // Check if a user with this google_id already exists
  const existingByGoogle = db
    .prepare(
      "SELECT id, email, is_admin, is_banned FROM users WHERE google_id = ?",
    )
    .get(googleId) as any;

  if (existingByGoogle) {
    if (existingByGoogle.is_banned) {
      res
        .status(403)
        .json({ error: "Your account has been suspended", banned: true });
      return;
    }
    db.prepare(
      "UPDATE users SET last_login_at = datetime('now') WHERE id = ?",
    ).run(existingByGoogle.id);
    const token = generateToken(
      existingByGoogle.id,
      !!existingByGoogle.is_admin,
    );
    res.json({
      token,
      userId: existingByGoogle.id,
      email: existingByGoogle.email,
      isAdmin: !!existingByGoogle.is_admin,
    });
    return;
  }

  // Check if a user with this email exists (existing user linking Google account)
  const existingByEmail = db
    .prepare(
      "SELECT id, email, is_admin, is_banned FROM users WHERE LOWER(email) = LOWER(?)",
    )
    .get(email) as any;

  if (existingByEmail) {
    if (existingByEmail.is_banned) {
      res
        .status(403)
        .json({ error: "Your account has been suspended", banned: true });
      return;
    }
    // Link Google account and verify email
    db.prepare(
      "UPDATE users SET google_id = ?, email_verified = 1, last_login_at = datetime('now') WHERE id = ?",
    ).run(googleId, existingByEmail.id);

    const token = generateToken(existingByEmail.id, !!existingByEmail.is_admin);
    res.json({
      token,
      userId: existingByEmail.id,
      email: existingByEmail.email,
      isAdmin: !!existingByEmail.is_admin,
    });
    return;
  }

  // New user — create account with Google info (no password)
  const id = uuidv4();
  let isAdmin = false;
  const adminEmail = process.env.ADMIN_EMAIL || "";
  if (adminEmail && email.toLowerCase() === adminEmail.toLowerCase()) {
    isAdmin = true;
  }

  db.prepare(
    "INSERT INTO users (id, email, password_hash, google_id, email_verified, is_admin, last_login_at) VALUES (?, ?, '', ?, 1, ?, datetime('now'))",
  ).run(id, email, googleId, isAdmin ? 1 : 0);

  const token = generateToken(id, isAdmin);
  res.status(201).json({ token, userId: id, email, isAdmin });
});

// ---------------------------------------------------------------------------
// Password-based routes (self-hosted mode only)
// ---------------------------------------------------------------------------
authRoutes.post("/register", authLimiter, (req, res) => {
  if (!isSelfHosted()) {
    res.status(410).json({
      error: "Password registration is disabled. Use Google sign-in.",
    });
    return;
  }

  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters" });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(email);
  if (existing) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }

  const id = uuidv4();
  const passwordHash = hashPassword(password);
  db.prepare(
    "INSERT INTO users (id, email, password_hash, email_verified) VALUES (?, ?, ?, 1)",
  ).run(id, email, passwordHash);

  const token = generateToken(id, false);
  res.status(201).json({ token, userId: id, email, isAdmin: false });
});

authRoutes.post("/login", authLimiter, (req, res) => {
  if (!isSelfHosted()) {
    res
      .status(410)
      .json({ error: "Password login is disabled. Use Google sign-in." });
    return;
  }

  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }

  const db = getDb();
  const user = db
    .prepare(
      "SELECT id, email, password_hash, is_admin, is_banned FROM users WHERE email = ?",
    )
    .get(email) as any;

  if (
    !user ||
    !user.password_hash ||
    !comparePassword(password, user.password_hash)
  ) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  if (user.is_banned) {
    res
      .status(403)
      .json({ error: "Your account has been suspended", banned: true });
    return;
  }

  db.prepare(
    "UPDATE users SET last_login_at = datetime('now') WHERE id = ?",
  ).run(user.id);
  const token = generateToken(user.id, !!user.is_admin);
  res.json({
    token,
    userId: user.id,
    email: user.email,
    isAdmin: !!user.is_admin,
  });
});

authRoutes.post(
  "/change-password",
  authLimiter,
  authMiddleware,
  (req: AuthRequest, res) => {
    if (!isSelfHosted()) {
      res
        .status(410)
        .json({ error: "Password management is disabled in cloud mode." });
      return;
    }

    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      res
        .status(400)
        .json({ error: "Current password and new password are required" });
      return;
    }
    if (newPassword.length < 6) {
      res
        .status(400)
        .json({ error: "New password must be at least 6 characters" });
      return;
    }

    const db = getDb();
    const user = db
      .prepare("SELECT password_hash FROM users WHERE id = ?")
      .get(req.userId) as any;

    if (
      !user ||
      !user.password_hash ||
      !comparePassword(currentPassword, user.password_hash)
    ) {
      res.status(401).json({ error: "Current password is incorrect" });
      return;
    }

    const newHash = hashPassword(newPassword);
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      newHash,
      req.userId,
    );

    res.json({ message: "Password updated" });
  },
);

// ---------------------------------------------------------------------------
// Password reset (self-hosted email/password accounts)
// ---------------------------------------------------------------------------
function sha256(v: string): string {
  return crypto.createHash("sha256").update(v).digest("hex");
}

/** Send the reset link through Resend when configured, else log it. */
async function sendResetEmail(to: string, link: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[password-reset] no RESEND_API_KEY configured — reset link for ${to}: ${link}`);
    return;
  }
  const from = process.env.EMAIL_FROM || "MissionGrid <onboarding@resend.dev>";
  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: "Reset your MissionGrid password",
        text: `Reset your MissionGrid password within 30 minutes:\n${link}\n\nIf you did not request this, ignore this email.`,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) console.error("Resend email failed:", resp.status, await resp.text());
  } catch (err) {
    console.error("Reset email error:", err);
  }
}

authRoutes.post("/forgot-password", authLimiter, async (req, res) => {
  if (!isSelfHosted()) {
    res.status(410).json({ error: "Password reset is disabled. Use Google sign-in." });
    return;
  }
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  if (!email) {
    res.status(400).json({ error: "Email is required" });
    return;
  }
  const db = getDb();
  const user = db
    .prepare(
      "SELECT id FROM users WHERE LOWER(email) = ? AND password_hash IS NOT NULL AND password_hash != ''",
    )
    .get(email) as { id: string } | undefined;
  if (user) {
    const token = crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    db.prepare("DELETE FROM password_resets WHERE expires_at < ?").run(now);
    db.prepare(
      "INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
    ).run(sha256(token), user.id, now + 30 * 60 * 1000);
    const base = (process.env.APP_URL || "https://droneroute.cyruschu.com").replace(/\/$/, "");
    await sendResetEmail(email, `${base}/reset?token=${token}`);
  }
  // Always the same response — do not reveal whether the email exists
  res.json({ ok: true });
});

authRoutes.post("/reset-password", authLimiter, (req, res) => {
  if (!isSelfHosted()) {
    res.status(410).json({ error: "Password reset is disabled. Use Google sign-in." });
    return;
  }
  const token = String(req.body?.token ?? "");
  const password = String(req.body?.password ?? "");
  if (!token || !password) {
    res.status(400).json({ error: "Token and new password are required" });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters" });
    return;
  }
  const db = getDb();
  const row = db
    .prepare(
      "SELECT user_id FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > ?",
    )
    .get(sha256(token), Date.now()) as { user_id: string } | undefined;
  if (!row) {
    res.status(400).json({ error: "Reset link is invalid or expired" });
    return;
  }
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
    hashPassword(password),
    row.user_id,
  );
  db.prepare("UPDATE password_resets SET used = 1 WHERE token_hash = ?").run(sha256(token));
  db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(row.user_id);
  res.json({ ok: true });
});
