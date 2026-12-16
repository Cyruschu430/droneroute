import { useState, useRef, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  Download,
  Upload,
  Save,
  Settings,
  MapPin,
  ChevronDown,
  ChevronRight,
  Crosshair,
  FolderOpen,
  Route,
  Clock,
  User,
  LogOut,
  Camera,
  Video,
  TrendingUp,
  UserCog,
  CircleHelp,
  Triangle,
  Shield,
  CloudSun,
  FileText,
  Ruler,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MapView } from "@/components/map/MapView";
import { WaypointList } from "@/components/waypoint/WaypointList";
import { BulkActionToolbar } from "@/components/waypoint/BulkActionToolbar";
import { MissionConfig } from "@/components/mission/MissionConfig";
import { PoiList } from "@/components/mission/PoiList";
import { ObstacleList } from "@/components/mission/ObstacleList";
import { RoutesPage } from "@/components/routes/RoutesPage";
import { SharedMissionPage } from "@/components/routes/SharedMissionPage";
import { AdminPage } from "@/pages/AdminPage";
import { ElevationGraph } from "@/components/mission/ElevationGraph";
import { WarningsPanel } from "@/components/mission/WarningsPanel";
import type { Warning } from "@/components/mission/WarningsPanel";
import { AuthModal } from "@/components/auth/AuthModal";
import { AccountModal } from "@/components/auth/AccountModal";
import { AboutDialog } from "@/components/AboutDialog";
import { Walkthrough } from "@/components/Walkthrough";
import { ResetPasswordPage } from "@/components/auth/ResetPasswordPage";
import { WelcomeDialog } from "@/components/WelcomeDialog";
import { useMissionStore } from "@/store/missionStore";
import { useAuthStore } from "@/store/authStore";
import { useConfigStore } from "@/store/configStore";
import { usePreferencesStore } from "@/store/preferencesStore";
import { formatDistance } from "@/lib/units";
import { useAirspaceStore } from "@/store/airspaceStore";
import { api } from "@/lib/api";
import { DRONE_MODELS } from "@droneroute/shared";
import { getObstacleWarnings, getAirspaceWarnings } from "@/lib/geo";
import { EnvironmentPanel } from "@/components/mission/EnvironmentPanel";
import { OverlapPanel } from "@/components/mission/OverlapPanel";
import { useBuildingClearance } from "@/hooks/useBuildingClearance";
import { textToPdf } from "@/lib/pdf";
import {
  buildKml,
  buildMissionGeoJson,
  buildMissionJson,
  buildWaypointsCsv,
  buildGenericKmz,
} from "@/lib/exportFormats";
import { importMissionText } from "@/lib/importFormats";
import {
  hkComplianceFindings,
  buildLitchiCsv,
  buildMissionBrief,
} from "@/lib/hkPlanner";

type SidebarSection = "waypoints" | "pois" | "obstacles" | "config" | "environment" | "overlap";

export default function App() {
  const {
    missionName,
    setMissionName,
    missionId,
    setMissionId,
    config,
    waypoints,
    pois,
    obstacles,
    loadMission,
    currentPage,
    setCurrentPage,
    shareToken,
    setShareToken,
    dirty,
    setDirty,
  } = useMissionStore();

  const [expandedSections, setExpandedSections] = useState<
    Record<SidebarSection, boolean>
  >({
    waypoints: true,
    pois: false,
    obstacles: false,
    config: true,
    environment: false,
    overlap: false,
  });

  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  useEffect(() => {
    const start = () => {
      setSidebarOpen(true);
      setShowAbout(false);
      setTourOpen(true);
    };
    window.addEventListener("mg:start-tour", start);
    return () => window.removeEventListener("mg:start-tour", start);
  }, []);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { token, email: userEmail, logout, restore, isAdmin } = useAuthStore();
  const { selfHosted } = useConfigStore();
  const [gravatarUrl, setGravatarUrl] = useState<string | null>(null);
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  // Restore auth session on mount
  useEffect(() => {
    restore();
  }, []);

  // Fetch user preferences after auth is restored
  const { fetchPreferences, preferences } = usePreferencesStore();
  const unitSystem = preferences.unitSystem;
  useEffect(() => {
    if (token) {
      fetchPreferences();
    }
  }, [token]);

  const [resetToken, setResetToken] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem("mg_sidebar_collapsed");
      if (stored === "1") return false;
      if (stored === "0") return true;
    } catch {
      /* ignore */
    }
    return typeof window === "undefined" ? true : window.innerWidth >= 1024;
  });
  useEffect(() => {
    try {
      localStorage.setItem("mg_sidebar_collapsed", sidebarOpen ? "0" : "1");
    } catch {
      /* ignore */
    }
  }, [sidebarOpen]);

  // Detect /shared/:token, /admin or /reset?token= URL on mount
  useEffect(() => {
    if (window.location.pathname === "/reset") {
      const t = new URLSearchParams(window.location.search).get("token");
      if (t) setResetToken(t);
      return;
    }
    const match = window.location.pathname.match(/^\/shared\/([^/]+)$/);
    if (match) {
      setShareToken(match[1]);
      setCurrentPage("shared");
    } else if (window.location.pathname === "/admin") {
      const token = localStorage.getItem("droneroute_token");
      const adminFlag = localStorage.getItem("droneroute_is_admin") === "true";
      if (token && adminFlag) {
        setCurrentPage("admin");
      } else {
        window.history.replaceState({}, "", "/");
      }
    }
  }, []);

  // Warn before closing/navigating away with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (
        dirty &&
        (waypoints.length > 1 || pois.length > 0 || obstacles.length > 0)
      ) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, waypoints.length, pois.length, obstacles.length]);

  // Obstacle warnings
  const obstacleWarnings = useMemo(
    () => getObstacleWarnings(waypoints, obstacles),
    [waypoints, obstacles],
  );

  // Airspace warnings
  const airspaceZones = useAirspaceStore((s) => s.zones);
  const airspaceEnabled = useAirspaceStore((s) => s.enabled);
  const airspaceWarnings = useMemo(
    () =>
      airspaceEnabled ? getAirspaceWarnings(waypoints, airspaceZones) : [],
    [waypoints, airspaceZones, airspaceEnabled],
  );

  // Compute flight stats for warnings
  const flightStats = useMemo(
    () =>
      waypoints.length >= 2
        ? estimateFlightStats(waypoints, config.autoFlightSpeed)
        : null,
    [waypoints, config.autoFlightSpeed],
  );

  // HK Cap. 448G findings (altitude / speed vs drone category)
  const hkFindings = useMemo(
    () => hkComplianceFindings(waypoints, config),
    [waypoints, config],
  );

  // LandsD building clearance warnings (CSDI footprints + TopHeight)
  const buildingWarnings = useBuildingClearance(waypoints, config);

  // Aggregated warnings for overlay
  const warnings = useMemo(() => {
    const result: Warning[] = [];
    if (obstacles.length > 0 && obstacleWarnings.length > 0) {
      result.push({
        id: "obstacle",
        type: "obstacle",
        message: `${obstacleWarnings.length} obstacle warning${obstacleWarnings.length > 1 ? "s" : ""} — waypoints conflict with restricted zones`,
      });
    }
    if (flightStats && flightStats.time > config.maxBatteryMinutes * 60) {
      result.push({
        id: "battery",
        type: "battery",
        message: `Flight time (${formatDuration(flightStats.time)}) exceeds max battery (${config.maxBatteryMinutes}min)`,
      });
    }
    // Airspace zone warnings
    const prohibitedCount = airspaceWarnings.filter(
      (w) => w.severity === "prohibited",
    ).length;
    const restrictedCount = airspaceWarnings.filter(
      (w) => w.severity === "restricted",
    ).length;
    if (prohibitedCount > 0) {
      result.push({
        id: "airspace-prohibited",
        type: "airspace",
        message: `Flight path enters ${prohibitedCount} prohibited airspace zone${prohibitedCount > 1 ? "s" : ""} — flight is not allowed`,
      });
    }
    if (restrictedCount > 0) {
      result.push({
        id: "airspace-restricted",
        type: "airspace",
        message: `Flight path enters ${restrictedCount} restricted airspace zone${restrictedCount > 1 ? "s" : ""} — authorization may be required`,
      });
    }
    for (const f of hkFindings) {
      result.push({
        id: f.id,
        type: "hk",
        message: `${f.label}: ${f.detail}`,
      });
    }
    for (const w of buildingWarnings) {
      result.push({ id: w.id, type: "hk", message: `Building clearance — ${w.message}` });
    }
    return result;
  }, [
    obstacleWarnings,
    obstacles.length,
    flightStats,
    config.maxBatteryMinutes,
    airspaceWarnings,
    hkFindings,
    buildingWarnings,
  ]);

  // Compute Gravatar URL when email changes
  useEffect(() => {
    if (!userEmail) {
      setGravatarUrl(null);
      return;
    }
    const trimmed = userEmail.trim().toLowerCase();
    crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(trimmed))
      .then((buf) => {
        const hex = Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        setGravatarUrl(`https://www.gravatar.com/avatar/${hex}?s=64&d=mp`);
      });
  }, [userEmail]);

  const toggleSection = (section: SidebarSection) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const handleExport = async () => {
    if (waypoints.length < 2) {
      toast.warning("Need at least 2 waypoints to export");
      return;
    }
    const drone = DRONE_MODELS.find(
      (d) =>
        d.droneEnumValue === config.droneEnumValue &&
        d.droneSubEnumValue === config.droneSubEnumValue,
    );
    if (drone && !drone.wpmlSupported) {
      toast.warning(
        `${drone.label} does not support DJI WPML KMZ — use Litchi CSV, generic KMZ or KML instead`,
      );
      setShowExportMenu(false);
      return;
    }

    setExporting(true);
    try {
      const blob = await api.post<Blob>("/kmz/generate", {
        name: missionName,
        config,
        waypoints,
        pois,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${exportBase()}.kmz`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(`Export failed: ${err.message}`);
    } finally {
      setExporting(false);
    }
  };

  const exportBase = () => (missionName || "mission").replace(/[^a-zA-Z0-9_-]/g, "_");

  const handleExportText = (fmt: "kml" | "geojson" | "json" | "csv") => {
    if (waypoints.length === 0) {
      toast.warning("Add at least 1 waypoint to export");
      return;
    }
    const base = exportBase();
    if (fmt === "kml") {
      downloadText(
        `${base}.kml`,
        buildKml(missionName, waypoints, pois, obstacles),
        "application/vnd.google-earth.kml+xml",
      );
    } else if (fmt === "geojson") {
      downloadText(
        `${base}.geojson`,
        JSON.stringify(buildMissionGeoJson(waypoints, pois, obstacles), null, 2),
        "application/geo+json",
      );
    } else if (fmt === "json") {
      downloadText(
        `${base}.json`,
        buildMissionJson({ name: missionName, config, waypoints, pois, obstacles }),
        "application/json",
      );
    } else {
      downloadText(`${base}.csv`, buildWaypointsCsv(waypoints), "text/csv");
    }
    toast.success(`Exported ${fmt.toUpperCase()}`);
    setShowExportMenu(false);
  };

  const downloadText = (filename: string, text: string, mime = "text/plain;charset=utf-8") => {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLitchi = (trigger: "distance" | "time") => {
    if (waypoints.length < 2) {
      toast.warning("Need at least 2 waypoints to export");
      return;
    }
    const stored = Number(localStorage.getItem("hk_photo_interval_m") || "0");
    const result = buildLitchiCsv(waypoints, config, { trigger, intervalM: stored });
    const base = (missionName || "mission").replace(/[^a-zA-Z0-9_-]/g, "_");
    for (const f of result.files) {
      downloadText(f.name === "litchi.csv" ? `${base}_litchi.csv` : `${base}_${f.name}`, f.csv, "text/csv");
    }
    for (const w of result.warnings) toast.warning(w);
    toast.success(
      `Litchi CSV (${trigger} trigger, photo every ${trigger === "time" ? `${result.timeIntervalS.toFixed(1)} s` : `${result.distanceIntervalM.toFixed(1)} m`})`,
    );
  };

  const handleBrief = () => {
    let planNotes: string[] = [];
    try {
      planNotes = JSON.parse(localStorage.getItem("hk_plan_notes") || "[]");
    } catch {
      planNotes = [];
    }
    const md = buildMissionBrief({
      missionName,
      waypoints,
      config,
      findings: hkFindings,
      planNotes,
    });
    const lines = md
      .split("\n")
      .map((l) => l.replace(/^#{1,6}\s*/, "").replace(/\*\*(.+?)\*\*/g, "$1"))
      .map((l) => l.replace(/^- /, "\u2022 "));
    const bytes = textToPdf(lines);
    const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(missionName || "mission").replace(/[^a-zA-Z0-9_-]/g, "_")}_brief.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    if (!token) {
      setShowAuthModal(true);
      return;
    }
    if (!missionName.trim()) {
      toast.warning("Please enter a mission name before saving");
      return;
    }
    setSaving(true);
    try {
      if (missionId) {
        await api.put(`/missions/${missionId}`, {
          name: missionName,
          config,
          waypoints,
          pois,
          obstacles,
        });
      } else {
        const result = await api.post<{ id: string }>("/missions", {
          name: missionName,
          config,
          waypoints,
          pois,
          obstacles,
        });
        setMissionId(result.id);
      }
      setDirty(false);
    } catch (err: any) {
      toast.error(`Save failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    try {
      if (ext === "kmz") {
        const formData = new FormData();
        formData.append("file", file);
        const result = await api.post<{
          config: any;
          waypoints: any[];
          pois?: any[];
        }>("/kmz/import", formData);
        loadMission({
          name: file.name.replace(/\.kmz$/i, ""),
          config: result.config,
          waypoints: result.waypoints,
          pois: result.pois,
        });
      } else {
        const text = await file.text();
        const parsed = importMissionText(
          text,
          file.name.replace(/\.(kml|geojson|json)$/i, ""),
        );
        if (!parsed) {
          toast.error("Unsupported or empty file — expected mission JSON, GeoJSON or KML");
        } else {
          loadMission({
            name: parsed.name,
            config: (parsed.config ? { ...config, ...parsed.config } : config) as typeof config,
            waypoints: parsed.waypoints as typeof waypoints,
            pois: parsed.pois as typeof pois,
            obstacles: parsed.obstacles as typeof obstacles,
          });
          toast.success(`Imported ${parsed.waypoints.length} waypoints (${ext.toUpperCase()})`);
        }
      }
    } catch (err: any) {
      toast.error(`Import failed: ${err.message}`);
    }

    // Reset file input
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Ignore when typing in inputs/selects (except Escape which should always work)
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        e.key !== "Escape" &&
        (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT")
      )
        return;

      const {
        setIsAddingWaypoint,
        setIsAddingPoi,
        setIsDrawingObstacle,
        setTemplateMode,
        clearWaypointSelection,
        removeSelectedWaypoints,
        selectAllWaypoints,
        selectedWaypointIndices,
        templateMode,
      } = useMissionStore.getState();

      switch (e.key.toLowerCase()) {
        case "w":
          e.preventDefault();
          setIsAddingWaypoint(true);
          break;
        case "p":
          if (e.metaKey || e.ctrlKey) return; // don't intercept Cmd+P
          e.preventDefault();
          setIsAddingPoi(true);
          break;
        case "o":
          if (e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          setTemplateMode(templateMode === "orbit" ? null : "orbit");
          break;
        case "g":
          if (e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          setTemplateMode(templateMode === "grid" ? null : "grid");
          break;
        case "f":
          if (e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          setTemplateMode(templateMode === "facade" ? null : "facade");
          break;
        case "z":
          if (e.metaKey || e.ctrlKey) return; // don't intercept Cmd+Z (undo)
          e.preventDefault();
          setTemplateMode(templateMode === "pencil" ? null : "pencil");
          break;
        case "c":
          if (e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          setTemplateMode(templateMode === "corridor" ? null : "corridor");
          break;
        case "b":
          if (e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          setIsDrawingObstacle(!useMissionStore.getState().isDrawingObstacle);
          break;
        case "a":
          if (e.metaKey || e.ctrlKey) {
            e.preventDefault();
            selectAllWaypoints();
          } else {
            e.preventDefault();
            const as = useAirspaceStore.getState();
            as.setEnabled(!as.enabled);
          }
          break;
        case "escape":
          e.preventDefault();
          clearWaypointSelection();
          setIsAddingWaypoint(false);
          setIsAddingPoi(false);
          setIsDrawingObstacle(false);
          setTemplateMode(null);
          break;
        case "delete":
        case "backspace":
          if (selectedWaypointIndices.size > 0) {
            e.preventDefault();
            if (selectedWaypointIndices.size > 1) {
              if (
                confirm(`Delete ${selectedWaypointIndices.size} waypoints?`)
              ) {
                removeSelectedWaypoints();
              }
            } else {
              removeSelectedWaypoints();
            }
          }
          break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Show admin page
  if (currentPage === "admin") {
    return <AdminPage />;
  }

  // Show routes page
  if (currentPage === "routes") {
    return (
      <>
        <RoutesPage onRequestAuth={() => setShowAuthModal(true)} />
        {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}
      </>
    );
  }

  // Show shared mission page
  if (currentPage === "shared" && shareToken) {
    return (
      <>
        <SharedMissionPage
          shareToken={shareToken}
          onRequestAuth={() => setShowAuthModal(true)}
        />
        {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}
      </>
    );
  }

  if (resetToken) {
    return <ResetPasswordPage token={resetToken} />;
  }

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-background">
      {/* Sidebar */}
      {sidebarOpen && (
      <div className="relative w-[26rem] mg-sidebar flex flex-col border-r border-border bg-card shrink-0 tabular-nums">
        {/* Collapse handle — middle of the sidebar's right edge */}
        <button
          onClick={() => setSidebarOpen(false)}
          title="Hide sidebar"
          className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-50 h-9 w-6 flex items-center justify-center rounded-md border border-white/10 bg-[#0b0c0e]/95 text-muted-foreground hover:text-foreground shadow-lg shadow-black/40 backdrop-blur"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
        {/* Header */}
        <div className="p-3 border-b border-border">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2.5">
              <img src="/icon.png" alt="MissionGrid" className="h-6 w-6 rounded-md" />
              <div className="leading-tight">
                <div className="font-semibold text-[13px] tracking-tight">MissionGrid</div>
                <div className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                  Hong Kong mission planner
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowAbout(true)}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                title="Help, how to use & HK features"
              >
                <CircleHelp className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setCurrentPage("routes")}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                title="My routes"
              >
                <FolderOpen className="h-4 w-4" />
              </Button>
              {!selfHosted && isAdmin && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    window.history.pushState({}, "", "/admin");
                    setCurrentPage("admin");
                  }}
                  className="h-7 w-7 text-primary hover:text-primary"
                  title="User management"
                >
                  <Shield className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
          <Input
            value={missionName}
            onChange={(e) => setMissionName(e.target.value)}
            className="h-8 text-xs font-medium bg-secondary/50 border-border focus-visible:ring-primary/30"
            placeholder="Mission name"
            title="Name your mission for easy identification"
          />
        </div>

        {/* Toolbar */}
        <div className="p-2 space-y-1.5 border-b border-border">
          <div data-tour="export" className="flex gap-1.5">
            <Button
              variant="default"
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="flex-1 text-xs h-8 gap-1.5"
              title="Save mission to your account"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving…" : "Save"}
            </Button>
            <div className="relative flex-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowExportMenu((v) => !v)}
                disabled={exporting || waypoints.length < 1}
                className="w-full text-xs h-8 gap-1.5 bg-secondary/40 border-border hover:bg-secondary/70"
                title="Export the mission (KMZ, KML, GeoJSON, JSON, CSV)"
              >
                <Download className="h-3.5 w-3.5" />
                {exporting ? "…" : "Export"}
                <ChevronDown className="h-3 w-3 opacity-60" />
              </Button>
              {showExportMenu && (
                <div className="absolute top-full left-0 mt-1 w-44 bg-popover/95 backdrop-blur border border-border rounded-md shadow-xl overflow-hidden z-50 text-xs py-1">
                  {[
                    ["KMZ (DJI WPML)", () => void handleExport()],
                    [
                      "KMZ (generic KML)",
                      () => {
                        const kml = buildKml(missionName, waypoints, pois, obstacles);
                        const bytes = buildGenericKmz(kml);
                        const blob = new Blob([bytes as unknown as BlobPart], {
                          type: "application/vnd.google-earth.kmz",
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = `${exportBase()}.kmz`;
                        a.click();
                        URL.revokeObjectURL(url);
                        toast.success("Exported generic KMZ");
                      },
                    ],
                    ["KML", () => handleExportText("kml")],
                    ["GeoJSON", () => handleExportText("geojson")],
                    ["JSON (mission)", () => handleExportText("json")],
                    ["CSV (waypoints)", () => handleExportText("csv")],
                  ].map(([label, fn]) => (
                    <button
                      key={label as string}
                      className="w-full text-left px-3 py-1.5 hover:bg-accent transition-colors"
                      onClick={() => {
                        setShowExportMenu(false);
                        (fn as () => void)();
                      }}
                    >
                      {label as string}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs h-8 w-8 px-0 bg-secondary/40 border-border hover:bg-secondary/70"
              title="Import KMZ / KML / GeoJSON / mission JSON"
            >
              <Upload className="h-3.5 w-3.5" />
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".kmz,.kml,.geojson,.json"
              className="hidden"
              onChange={handleImport}
            />
          </div>
          <div className="flex gap-1 text-[10px]">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleLitchi("distance")}
              disabled={waypoints.length < 2}
              className="flex-1 h-6 px-1 text-[10px] text-muted-foreground hover:text-foreground"
              title="Litchi CSV — distance-triggered photos (Litchi app)"
            >
              Litchi app CSV
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleLitchi("time")}
              disabled={waypoints.length < 2}
              className="flex-1 h-6 px-1 text-[10px] text-muted-foreground hover:text-foreground"
              title="Litchi CSV — time-triggered photos (DJI Fly via Litchi Hub)"
            >
              Litchi Fly CSV
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleBrief}
              disabled={waypoints.length === 0}
              className="flex-1 h-6 px-1 text-[10px] text-muted-foreground hover:text-foreground gap-1"
              title="Download the mission brief (PDF)"
            >
              <FileText className="h-3 w-3" />
              Brief PDF
            </Button>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto">
          {/* Mission Settings section — PURPLE accent */}
          <div data-tour="config" className="border-l-2 border-primary/50 bg-primary/[0.03]">
            <button
              className="flex items-center gap-2 w-full px-3 py-2 text-xs font-semibold uppercase tracking-wider bg-primary/10 hover:bg-primary/15 text-primary"
              onClick={() => toggleSection("config")}
              title="Drone model, speed, altitude and flight behavior"
            >
              {expandedSections.config ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
              <Settings className="h-3 w-3" />
              Mission settings
            </button>
            {expandedSections.config && (
              <div className="max-h-[40vh] overflow-y-auto section-expand">
                <MissionConfig />
              </div>
            )}
          </div>

          {/* Waypoints section — BLUE accent */}
          <div data-tour="waypoints" className="border-l-2 border-primary/60 bg-primary/[0.03]">
            <button
              className="flex items-center gap-2 w-full px-3 py-2 text-xs font-semibold uppercase tracking-wider bg-primary/10 hover:bg-primary/15 text-primary"
              onClick={() => toggleSection("waypoints")}
              title="Flight path coordinates — click on the map to add"
            >
              {expandedSections.waypoints ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
              <MapPin className="h-3 w-3" />
              Waypoints ({waypoints.length})
            </button>
            {expandedSections.waypoints && (
              <div className="max-h-[40vh] overflow-y-auto section-expand">
                <WaypointList />
              </div>
            )}
          </div>

          {/* POIs section — AMBER/ORANGE accent */}
          <div className="border-b border-border">
            <button
              className="flex items-center gap-2 w-full px-3 py-2 text-[10.5px] font-medium uppercase tracking-[0.13em] text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
              onClick={() => toggleSection("pois")}
              title="Targets the drone can point its camera at"
            >
              {expandedSections.pois ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
              <Crosshair className="h-3 w-3" />
              Points of interest ({pois.length})
            </button>
            {expandedSections.pois && (
              <div className="max-h-[30vh] overflow-y-auto section-expand">
                <PoiList />
              </div>
            )}
          </div>

          {/* Obstacles section — RED accent */}
          <div className="border-b border-border">
            <button
              className="flex items-center gap-2 w-full px-3 py-2 text-[10.5px] font-medium uppercase tracking-[0.13em] text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
              onClick={() => toggleSection("obstacles")}
              title="No-fly zones to avoid during the mission"
            >
              {expandedSections.obstacles ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
              <Triangle className="h-3 w-3" />
              Obstacles ({obstacles.length})
            </button>
            {expandedSections.obstacles && (
              <div className="max-h-[30vh] overflow-y-auto section-expand">
                <ObstacleList />
              </div>
            )}
          </div>

          {/* HK environment section — AMBER accent */}
          <div data-tour="environment" className="border-b border-border">
            <button
              className="flex items-center gap-2 w-full px-3 py-2 text-[10.5px] font-medium uppercase tracking-[0.13em] text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
              onClick={() => toggleSection("environment")}
              title="Sun, daylight window, HK weather and wind forecast"
            >
              {expandedSections.environment ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
              <CloudSun className="h-3 w-3" />
              Sun & weather (HK)
            </button>
            {expandedSections.environment && (
              <div className="max-h-[46vh] overflow-y-auto section-expand p-2">
                <EnvironmentPanel />
              </div>
            )}
          </div>

          {/* Overlap calculation section — TEAL accent */}
          <div data-tour="overlap" className="border-b border-border">
            <button
              className="flex items-center gap-2 w-full px-3 py-2 text-[10.5px] font-medium uppercase tracking-[0.13em] text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors"
              onClick={() => toggleSection("overlap")}
              title="Overlap calculation from the mission geometry"
            >
              {expandedSections.overlap ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
              <Ruler className="h-3 w-3" />
              Overlap check
            </button>
            {expandedSections.overlap && (
              <div className="max-h-[40vh] overflow-y-auto section-expand">
                <OverlapPanel />
              </div>
            )}
          </div>

        </div>


        {/* Footer stats with colored icons */}
        <div className="px-3 py-2 border-t border-border flex items-center justify-between">
          <div className="flex items-center gap-3">
            {(() => {
              const photoCount = waypoints.reduce(
                (sum, wp) =>
                  sum +
                  wp.actions.filter((a) => a.actionType === "takePhoto").length,
                0,
              );
              const videoCount = waypoints.reduce(
                (sum, wp) =>
                  sum +
                  wp.actions.filter((a) => a.actionType === "startRecord")
                    .length,
                0,
              );
              return (
                <>
                  {photoCount > 0 && (
                    <span
                      className="flex items-center gap-1 text-[11px]"
                      title="Photo actions"
                    >
                      <Camera className="h-3 w-3 text-sky-400" />
                      <span className="text-sky-300 font-medium">
                        {photoCount}
                      </span>
                    </span>
                  )}
                  {videoCount > 0 && (
                    <span
                      className="flex items-center gap-1 text-[11px]"
                      title="Video actions"
                    >
                      <Video className="h-3 w-3 text-red-400" />
                      <span className="text-red-300 font-medium">
                        {videoCount}
                      </span>
                    </span>
                  )}
                </>
              );
            })()}
          </div>
          <div className="flex items-center gap-3">
            {waypoints.length >= 2 && flightStats
              ? (() => {
                  const { distance, time } = flightStats;
                  const elevGain = waypoints.reduce((sum, wp, i) => {
                    if (i === 0) return 0;
                    const diff = wp.height - waypoints[i - 1].height;
                    return sum + (diff > 0 ? diff : 0);
                  }, 0);
                  const exceedsBattery = time > config.maxBatteryMinutes * 60;
                  return (
                    <>
                      {elevGain > 0 && (
                        <span
                          className="flex items-center gap-1 text-[11px]"
                          title="Elevation gain"
                        >
                          <TrendingUp className="h-3 w-3 text-orange-400" />
                          <span className="text-orange-300 font-medium">
                            {elevGain}m
                          </span>
                        </span>
                      )}
                      <span
                        className="flex items-center gap-1 text-[11px]"
                        title="Total distance"
                      >
                        <Route className="h-3 w-3 text-emerald-400" />
                        <span className="text-emerald-300 font-medium">
                          {formatDistance(distance, unitSystem)}
                        </span>
                      </span>
                      <span
                        className="flex items-center gap-1 text-[11px]"
                        title={
                          exceedsBattery
                            ? `Exceeds max battery (${config.maxBatteryMinutes}min)`
                            : "Estimated flight time"
                        }
                      >
                        <Clock
                          className={`h-3 w-3 ${exceedsBattery ? "text-orange-400" : "text-yellow-400"}`}
                        />
                        <span
                          className={`font-medium ${exceedsBattery ? "text-orange-300" : "text-yellow-300"}`}
                        >
                          {formatDuration(time)}
                        </span>
                      </span>
                    </>
                  );
                })()
              : null}
          </div>
        </div>

        {/* Auth row */}
        <div className="px-3 py-2 border-t border-border">
          {token ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                {gravatarUrl ? (
                  <img
                    src={gravatarUrl}
                    alt=""
                    className="h-6 w-6 rounded-full shrink-0"
                  />
                ) : (
                  <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center shrink-0">
                    <User className="h-3 w-3 text-muted-foreground" />
                  </div>
                )}
                <span
                  className="text-[11px] text-muted-foreground truncate"
                  title={userEmail || ""}
                >
                  {userEmail}
                </span>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowAccountMenu(true)}
                  className="h-6 w-6 text-muted-foreground hover:text-foreground"
                  title="Account settings"
                >
                  <UserCog className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={logout}
                  className="h-6 w-6 text-muted-foreground hover:text-foreground"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAuthModal(true)}
              className="w-full h-7 text-[11px] text-muted-foreground hover:text-foreground gap-1.5 justify-start px-1"
            >
              <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center shrink-0">
                <User className="h-3 w-3 text-muted-foreground" />
              </div>
              Guest mode. Sign in to save missions
            </Button>
          )}
        </div>
      </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <div data-tour="map" className="flex-1 relative min-h-0">
          <MapView />
          <BulkActionToolbar />
          <WarningsPanel warnings={warnings} />
        </div>
        <div data-tour="elevation" className="shrink-0 max-h-[45vh] overflow-y-auto">
          <ElevationGraph />
        </div>
      </div>

      {!sidebarOpen && (
        <button
          onClick={() => setSidebarOpen(true)}
          title="Show sidebar"
          className="fixed left-0 top-1/2 -translate-y-1/2 z-40 h-10 w-5 flex items-center justify-center rounded-r-md border border-l-0 border-white/10 bg-[#0b0c0e]/95 text-foreground shadow-lg shadow-black/40 backdrop-blur hover:bg-white/10"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
      )}
      {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}
      {showAccountMenu && (
        <AccountModal onClose={() => setShowAccountMenu(false)} />
      )}
      {showAbout && <AboutDialog onClose={() => setShowAbout(false)} />}
      <WelcomeDialog />
      {tourOpen && <Walkthrough onClose={() => setTourOpen(false)} />}
    </div>
  );
}

// Haversine distance between two points (meters)
function haversine(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Estimate total distance (m) and flight time (s) using per-segment speeds
function estimateFlightStats(
  waypoints: {
    latitude: number;
    longitude: number;
    speed: number;
    useGlobalSpeed: boolean;
  }[],
  globalSpeed: number,
): { distance: number; time: number } {
  let distance = 0;
  let time = 0;
  for (let i = 1; i < waypoints.length; i++) {
    const prev = waypoints[i - 1];
    const curr = waypoints[i];
    const segDist = haversine(
      prev.latitude,
      prev.longitude,
      curr.latitude,
      curr.longitude,
    );
    const speed = curr.useGlobalSpeed ? globalSpeed : curr.speed;
    distance += segDist;
    time += speed > 0 ? segDist / speed : 0;
  }
  return { distance, time };
}

// Format seconds into human-readable duration
function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins < 60) return `${mins}m${secs > 0 ? ` ${secs}s` : ""}`;
  const hrs = Math.floor(mins / 60);
  const remainMins = mins % 60;
  return `${hrs}h${remainMins > 0 ? ` ${remainMins}m` : ""}`;
}
