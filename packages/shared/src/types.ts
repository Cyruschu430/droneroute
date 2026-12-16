// ── Heading & Turn Modes ─────────────────────────────────

export type HeadingMode =
  | "followWayline"
  | "manually"
  | "fixed"
  | "smoothTransition"
  | "towardPOI";

export type TurnMode =
  | "coordinateTurn"
  | "toPointAndStopWithDiscontinuityCurvature"
  | "toPointAndStopWithContinuityCurvature"
  | "toPointAndPassWithContinuityCurvature";

export type HeightMode = "EGM96" | "relativeToStartPoint" | "aboveGroundLevel";

export type FlyToWaylineMode = "safely" | "pointToPoint";

export type FinishAction =
  | "goHome"
  | "noAction"
  | "autoLand"
  | "gotoFirstWaypoint";

export type RCLostAction = "goBack" | "landing" | "hover";

export type GimbalPitchMode = "manual" | "usePointSetting";

// ── Action Types ─────────────────────────────────────────

export type ActionType =
  | "takePhoto"
  | "startRecord"
  | "stopRecord"
  | "gimbalRotate"
  | "gimbalEvenlyRotate"
  | "rotateYaw"
  | "hover"
  | "zoom"
  | "focus";

export interface TakePhotoParams {
  payloadPositionIndex: number;
  fileSuffix?: string;
}

export interface StartRecordParams {
  payloadPositionIndex: number;
  fileSuffix?: string;
}

export interface StopRecordParams {
  payloadPositionIndex: number;
}

export interface GimbalRotateParams {
  gimbalPitchRotateAngle: number; // -120 to 45
  gimbalYawRotateAngle: number; // -180 to 180
  gimbalRollRotateAngle: number; // typically 0
  gimbalRotateMode: "absoluteAngle";
  payloadPositionIndex: number;
}

export interface GimbalEvenlyRotateParams {
  gimbalPitchRotateAngle: number; // -120 to 45 — target pitch at this waypoint
  payloadPositionIndex: number;
}

export interface RotateYawParams {
  aircraftHeading: number; // -180 to 180
  aircraftPathMode: "clockwise" | "counterClockwise";
}

export interface HoverParams {
  hoverTime: number; // seconds
}

export interface ZoomParams {
  focalLength: number; // mm
}

export interface FocusParams {
  isPointFocus: boolean;
  focusX?: number;
  focusY?: number;
  isInfiniteFocus?: boolean;
}

export type ActionParams =
  | TakePhotoParams
  | StartRecordParams
  | StopRecordParams
  | GimbalRotateParams
  | GimbalEvenlyRotateParams
  | RotateYawParams
  | HoverParams
  | ZoomParams
  | FocusParams;

export interface WaypointAction {
  actionId: number;
  actionType: ActionType;
  params: ActionParams;
}

// ── Drone & Payload ──────────────────────────────────────

export interface DroneModel {
  label: string;
  droneEnumValue: number;
  droneSubEnumValue: number;
  payloads: PayloadModel[];
  /** Sensor table id used by the HK planner (see frontend lib/hkPlanner). */
  sensorId?: string;
  /** false = consumer model; WPML KMZ is not importable, use Litchi CSV. */
  wpmlSupported?: boolean;
  /** 360° dual fixed lens drone (e.g. Avata 360): gimbal pitch defaults to ±90°. */
  is360?: boolean;
}

export interface PayloadModel {
  label: string;
  payloadEnumValue: number;
}

export const DRONE_MODELS: DroneModel[] = [
  {
    label: "DJI M300 RTK",
    droneEnumValue: 60,
    droneSubEnumValue: 0,
    payloads: [
      { label: "H20", payloadEnumValue: 42 },
      { label: "H20T", payloadEnumValue: 43 },
      { label: "H20N", payloadEnumValue: 61 },
      { label: "PSDK", payloadEnumValue: 65534 },
    ],
  },
  {
    label: "DJI M30",
    droneEnumValue: 67,
    droneSubEnumValue: 0,
    payloads: [{ label: "M30 Camera", payloadEnumValue: 52 }],
  },
  {
    label: "DJI M30T",
    droneEnumValue: 67,
    droneSubEnumValue: 1,
    payloads: [{ label: "M30T Camera", payloadEnumValue: 53 }],
  },
  {
    // droneEnumValue 68 appears in real DJI KMZ files (likely Dock-paired M30 variant)
    label: "DJI M30 (Dock)",
    droneEnumValue: 68,
    droneSubEnumValue: 0,
    payloads: [
      { label: "M30 Camera", payloadEnumValue: 52 },
      { label: "M30T Camera", payloadEnumValue: 53 },
    ],
  },
  {
    label: "DJI Mavic 3E",
    droneEnumValue: 77,
    droneSubEnumValue: 0,
    sensorId: "m3-4-3-20",
    payloads: [{ label: "M3E Camera", payloadEnumValue: 66 }],
  },
  {
    label: "DJI Mavic 3T",
    droneEnumValue: 77,
    droneSubEnumValue: 1,
    sensorId: "m3-4-3-20",
    payloads: [{ label: "M3T Camera", payloadEnumValue: 67 }],
  },
  {
    label: "DJI Mavic 3M",
    droneEnumValue: 77,
    droneSubEnumValue: 2,
    sensorId: "m3-4-3-20",
    payloads: [{ label: "M3M Camera", payloadEnumValue: 68 }],
  },
  {
    label: "DJI M350 RTK",
    droneEnumValue: 89,
    droneSubEnumValue: 0,
    payloads: [
      { label: "H20", payloadEnumValue: 42 },
      { label: "H20T", payloadEnumValue: 43 },
      { label: "H20N", payloadEnumValue: 61 },
      { label: "H30", payloadEnumValue: 82 },
      { label: "H30T", payloadEnumValue: 83 },
      { label: "PSDK", payloadEnumValue: 65534 },
    ],
  },
  {
    label: "DJI Mavic 3D",
    droneEnumValue: 91,
    droneSubEnumValue: 0,
    payloads: [{ label: "M3D Camera", payloadEnumValue: 80 }],
  },
  {
    label: "DJI Mavic 3TD",
    droneEnumValue: 91,
    droneSubEnumValue: 1,
    payloads: [{ label: "M3TD Camera", payloadEnumValue: 81 }],
  },
  {
    label: "DJI Mini 4 Pro",
    droneEnumValue: 100,
    droneSubEnumValue: 0,
    sensorId: "mini-1-1.3-48",
    payloads: [{ label: "Mini 4 Pro Camera", payloadEnumValue: 100 }],
  },
  // ── Consumer models (Litchi CSV only — DJI Fly ignores WPML KMZ) ──────────
  // Sub-enum values are this app's own ids for consumer models.
  {
    label: "DJI Mini 2 SE",
    droneEnumValue: 100,
    droneSubEnumValue: 1,
    sensorId: "small-1-2.3-12",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Mini 3",
    droneEnumValue: 100,
    droneSubEnumValue: 2,
    sensorId: "mini-1-1.3-48",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Mini 2",
    droneEnumValue: 100,
    droneSubEnumValue: 3,
    sensorId: "small-1-2.3-12",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Mini 4K",
    droneEnumValue: 100,
    droneSubEnumValue: 4,
    sensorId: "small-1-2.3-12",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Mini 5 Pro",
    droneEnumValue: 100,
    droneSubEnumValue: 5,
    sensorId: "mini5-1-50",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Lito X1",
    droneEnumValue: 100,
    droneSubEnumValue: 6,
    sensorId: "mini-1-1.3-48",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Lito 1",
    droneEnumValue: 100,
    droneSubEnumValue: 7,
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Neo",
    droneEnumValue: 100,
    droneSubEnumValue: 8,
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Avata",
    droneEnumValue: 100,
    droneSubEnumValue: 9,
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Avata 2",
    droneEnumValue: 100,
    droneSubEnumValue: 10,
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Avata 360",
    droneEnumValue: 100,
    droneSubEnumValue: 11,
    sensorId: "avata360-dual",
    wpmlSupported: false,
    is360: true,
    payloads: [
      { label: "Dual 360° camera (fixed −90° / +90°)", payloadEnumValue: 0 },
    ],
  },
  {
    label: "Insta360 Antigravity A1",
    droneEnumValue: 100,
    droneSubEnumValue: 12,
    sensorId: "antigravity1-dual",
    wpmlSupported: false,
    is360: true,
    payloads: [
      { label: "Dual 360° camera (fixed −90° / +90°, ~200° per lens)", payloadEnumValue: 0 },
    ],
  },
  {
    label: "DJI Mavic 3 (consumer)",
    droneEnumValue: 77,
    droneSubEnumValue: 3,
    sensorId: "m3-4-3-20",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Mavic 3 Pro",
    droneEnumValue: 77,
    droneSubEnumValue: 4,
    sensorId: "m3-4-3-20",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Mavic 4 Pro",
    droneEnumValue: 77,
    droneSubEnumValue: 5,
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Air 3",
    droneEnumValue: 77,
    droneSubEnumValue: 6,
    sensorId: "mini-1-1.3-48",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Air 3S",
    droneEnumValue: 77,
    droneSubEnumValue: 7,
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Air 2S",
    droneEnumValue: 77,
    droneSubEnumValue: 8,
    sensorId: "air2s-1-20",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Mavic 2 Pro",
    droneEnumValue: 77,
    droneSubEnumValue: 9,
    sensorId: "m2pro-1-20",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Mavic 2 Zoom",
    droneEnumValue: 77,
    droneSubEnumValue: 10,
    sensorId: "small-1-2.3-12",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
  {
    label: "DJI Phantom 4 Pro",
    droneEnumValue: 77,
    droneSubEnumValue: 11,
    sensorId: "p4-1-20",
    wpmlSupported: false,
    payloads: [{ label: "Built-in camera", payloadEnumValue: 0 }],
  },
];

// ── Point of Interest ────────────────────────────────────

export interface PointOfInterest {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  height: number;
  /** Built-in icon key (see frontend lib/poiIcons) or a data: URL upload. */
  icon?: string;
}

// ── Obstacle ─────────────────────────────────────────────

export interface Obstacle {
  id: string;
  name: string;
  description: string;
  vertices: [number, number][]; // Array of [latitude, longitude] pairs
}

// ── Waypoint ─────────────────────────────────────────────

export interface Waypoint {
  index: number;
  name: string;
  latitude: number;
  longitude: number;
  height: number;
  speed: number;
  useGlobalSpeed: boolean;
  useGlobalHeight: boolean;
  useGlobalHeadingParam: boolean;
  useGlobalTurnParam: boolean;
  headingMode?: HeadingMode;
  headingAngle?: number;
  poiId?: string; // Reference to PointOfInterest when headingMode = "towardPOI"
  turnMode?: TurnMode;
  turnDampingDist?: number;
  gimbalPitchAngle: number;
  actions: WaypointAction[];
}

// ── Mission Config ───────────────────────────────────────

export interface MissionConfig {
  droneEnumValue: number;
  droneSubEnumValue: number;
  payloadEnumValue: number;
  flyToWaylineMode: FlyToWaylineMode;
  finishAction: FinishAction;
  exitOnRCLost: "goContinue" | "executeLostAction";
  executeRCLostAction: RCLostAction;
  takeOffSecurityHeight: number;
  globalTransitionalSpeed: number;
  autoFlightSpeed: number;
  maxBatteryMinutes: number;
  heightMode: HeightMode;
  globalHeadingMode: HeadingMode;
  globalTurnMode: TurnMode;
  gimbalPitchMode: GimbalPitchMode;
  /** false/undefined = every waypoint uses the global flight speed; true = per-waypoint speed overrides allowed. */
  advancedSpeedMode?: boolean;
}

// ── Mission ──────────────────────────────────────────────

export interface Mission {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  userId?: string;
  config: MissionConfig;
  waypoints: Waypoint[];
  pois: PointOfInterest[];
  obstacles: Obstacle[];
}

// ── Shared Mission ──────────────────────────────────────

export interface SharedMission {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  shareToken: string;
  ownerEmail?: string;
  config: MissionConfig;
  waypoints: Waypoint[];
  pois: PointOfInterest[];
  obstacles: Obstacle[];
}

// ── Admin ────────────────────────────────────────────────

export interface AdminUser {
  id: string;
  email: string;
  createdAt: string;
  lastLoginAt: string | null;
  isAdmin: boolean;
  isBanned: boolean;
  missionCount: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  page: number;
  perPage: number;
  total: number;
}

// ── User Preferences ────────────────────────────────────

export interface VisualizationPreferences {
  viewMode: "2d" | "3d";
  mapStyle: "satellite" | "street";
}

export type UnitSystem = "metric" | "imperial";

export interface UserPreferences {
  unitSystem: UnitSystem;
  visualization: VisualizationPreferences;
  missionDefaults: MissionConfig;
}

// ── Map ──────────────────────────────────────────────────

/** Map center (latitude/longitude) and zoom shown when the app first loads. */
export interface MapViewState {
  latitude: number;
  longitude: number;
  zoom: number;
}

// ── Default Config ───────────────────────────────────────

export const DEFAULT_MISSION_CONFIG: MissionConfig = {
  droneEnumValue: 77,
  droneSubEnumValue: 0,
  payloadEnumValue: 66,
  flyToWaylineMode: "safely",
  finishAction: "goHome",
  exitOnRCLost: "executeLostAction",
  executeRCLostAction: "goBack",
  takeOffSecurityHeight: 20,
  globalTransitionalSpeed: 10,
  autoFlightSpeed: 7,
  maxBatteryMinutes: 25,
  heightMode: "aboveGroundLevel",
  globalHeadingMode: "followWayline",
  globalTurnMode: "toPointAndStopWithDiscontinuityCurvature",
  gimbalPitchMode: "usePointSetting",
};

export const DEFAULT_WAYPOINT: Omit<
  Waypoint,
  "index" | "name" | "latitude" | "longitude"
> = {
  height: 30,
  speed: 7,
  useGlobalSpeed: true,
  useGlobalHeight: false,
  useGlobalHeadingParam: true,
  useGlobalTurnParam: true,
  gimbalPitchAngle: -45,
  actions: [],
};

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  unitSystem: "metric",
  visualization: {
    viewMode: "2d",
    mapStyle: "satellite",
  },
  missionDefaults: { ...DEFAULT_MISSION_CONFIG },
};

/**
 * Built-in default map view (Barcelona). Used when no DEFAULT_MAP_* env vars are
 * configured, and as the client-side fallback before the config endpoint loads.
 */
export const DEFAULT_MAP_VIEW: MapViewState = {
  latitude: 41.3874,
  longitude: 2.1686,
  zoom: 13,
};
