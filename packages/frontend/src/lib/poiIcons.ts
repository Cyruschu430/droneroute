/** Built-in POI icon glyphs (UI keys stored on PointOfInterest.icon). */
export interface PoiIconDef {
  key: string;
  glyph: string;
  label: string;
}

export const POI_ICONS: PoiIconDef[] = [
  { key: "target", glyph: "◎", label: "Target" },
  { key: "camera", glyph: "📷", label: "Camera" },
  { key: "flag", glyph: "🚩", label: "Flag" },
  { key: "building", glyph: "🏢", label: "Building" },
  { key: "tower", glyph: "🗼", label: "Tower" },
  { key: "tree", glyph: "🌳", label: "Tree" },
  { key: "water", glyph: "🌊", label: "Water" },
  { key: "person", glyph: "🧍", label: "Person" },
  { key: "warning", glyph: "⚠️", label: "Hazard" },
  { key: "star", glyph: "⭐", label: "Star" },
  { key: "home", glyph: "🏠", label: "Home" },
  { key: "helipad", glyph: "🚁", label: "Heli" },
];

export function poiGlyph(icon: string | undefined): string {
  if (!icon) return "◎";
  return POI_ICONS.find((i) => i.key === icon)?.glyph ?? "◎";
}
