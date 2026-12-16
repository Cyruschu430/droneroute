import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

/** Landing page for /reset?token=… — sets a new password from the emailed link. */
export function ResetPasswordPage({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await api.post("/auth/reset-password", { token, password });
      setDone(true);
    } catch (err: any) {
      setError(err.message || "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh w-full flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm bg-card border border-border rounded-lg shadow-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <img src="/icon.png" alt="MissionGrid" className="h-6 w-6 rounded-md" />
          <span className="text-sm font-semibold">MissionGrid — reset password</span>
        </div>
        {done ? (
          <>
            <p className="text-xs text-muted-foreground">
              Password updated. You can sign in with your new password.
            </p>
            <Button
              className="w-full h-9 text-sm"
              onClick={() => {
                window.location.href = "/";
              }}
            >
              Go to MissionGrid
            </Button>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="new-password" className="text-xs">
                New password
              </Label>
              <Input
                id="new-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="h-9 text-sm"
                required
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password" className="text-xs">
                Confirm password
              </Label>
              <Input
                id="confirm-password"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="h-9 text-sm"
                required
              />
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
            <Button type="submit" className="w-full h-9 text-sm" disabled={busy}>
              {busy ? "…" : "Set new password"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
