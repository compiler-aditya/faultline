export type StudioMood = "light" | "midnight" | "botanical" | "blueprint";
export type AccentId = "violet" | "coral" | "cobalt" | "emerald" | "rose";
export type CardStyle = "elevated" | "glass";

export interface StudioConfig {
  mood: StudioMood;
  accent: AccentId;
  cardStyle: CardStyle;
  compactCards: boolean;
  showEdgePills: boolean;
  animateTraffic: boolean;
}

export const DEFAULT_STUDIO_CONFIG: StudioConfig = {
  mood: "light",
  accent: "violet",
  cardStyle: "elevated",
  compactCards: false,
  showEdgePills: true,
  animateTraffic: true,
};

export interface NodeColorSwatch {
  id: string;
  name: string;
  barHex: string;
  softLight: string;
  softDark: string;
}

export const NODE_COLOR_SWATCHES: NodeColorSwatch[] = [
  { id: "auto", name: "Auto Role", barHex: "", softLight: "", softDark: "" },
  {
    id: "sky",
    name: "Sky",
    barHex: "#0EA5E9",
    softLight: "bg-sky-50 text-sky-600",
    softDark: "bg-sky-500/18 text-sky-300",
  },
  {
    id: "violet",
    name: "Violet",
    barHex: "#8B5CF6",
    softLight: "bg-violet-50 text-violet-600",
    softDark: "bg-violet-500/18 text-violet-300",
  },
  {
    id: "emerald",
    name: "Emerald",
    barHex: "#10B981",
    softLight: "bg-emerald-50 text-emerald-600",
    softDark: "bg-emerald-500/18 text-emerald-300",
  },
  {
    id: "amber",
    name: "Amber",
    barHex: "#F59E0B",
    softLight: "bg-amber-50 text-amber-600",
    softDark: "bg-amber-500/18 text-amber-300",
  },
  {
    id: "coral",
    name: "Coral",
    barHex: "#EA431F",
    softLight: "bg-orange-50 text-orange-600",
    softDark: "bg-orange-500/18 text-orange-300",
  },
  {
    id: "rose",
    name: "Rose",
    barHex: "#F43F5E",
    softLight: "bg-rose-50 text-rose-600",
    softDark: "bg-rose-500/18 text-rose-300",
  },
];

export interface MoodTokens {
  id: StudioMood;
  name: string;
  tagline: string;
  swatchHex: string;
  swatchRingHex: string;
  isDark: boolean;
  canvasClass: string;
  rootBgClass: string;
  rootTextClass: string;
  islandCls: string;
  popoverCls: string;
  cardElevatedCls: string;
  cardGlassCls: string;
  innerSurfaceCls: string;
  subtleBorderCls: string;
  mutedTextCls: string;
  pillHoverCls: string;
  edgeBaseStroke: string;
  edgePillCls: string;
}

export const STUDIO_MOODS: Record<StudioMood, MoodTokens> = {
  light: {
    id: "light",
    name: "Atelier Light",
    tagline: "Crisp gallery white",
    swatchHex: "#F8FAFC",
    swatchRingHex: "#CBD5E1",
    isDark: false,
    canvasClass: "bg-studio-light",
    rootBgClass: "bg-[#F8FAFC] text-[#0F172A]",
    rootTextClass: "text-[#0F172A]",
    islandCls:
      "border-slate-200/90 bg-white/88 text-slate-900 shadow-[0_10px_30px_rgba(15,23,42,0.08)] backdrop-blur-xl",
    popoverCls:
      "border-slate-200 bg-white/95 text-slate-900 shadow-[0_24px_60px_rgba(15,23,42,0.16)] backdrop-blur-2xl",
    cardElevatedCls:
      "border-slate-200/90 bg-white text-slate-900 shadow-[0_12px_32px_rgba(15,23,42,0.07)]",
    cardGlassCls:
      "border-slate-200/75 bg-white/74 text-slate-900 shadow-[0_12px_34px_rgba(15,23,42,0.08)] backdrop-blur-xl",
    innerSurfaceCls: "border-slate-200/80 bg-slate-50/90",
    subtleBorderCls: "border-slate-200",
    mutedTextCls: "text-slate-500",
    pillHoverCls: "hover:bg-slate-100/90",
    edgeBaseStroke: "#E2E8F0",
    edgePillCls: "border-slate-200 bg-white/95 text-slate-700",
  },
  midnight: {
    id: "midnight",
    name: "Midnight Velvet",
    tagline: "Deep linear studio",
    swatchHex: "#11131C",
    swatchRingHex: "#31364F",
    isDark: true,
    canvasClass: "bg-studio-midnight",
    rootBgClass: "bg-[#0B0D14] text-slate-100",
    rootTextClass: "text-slate-100",
    islandCls:
      "border-white/12 bg-[#141724]/86 text-slate-100 shadow-[0_14px_36px_rgba(0,0,0,0.5)] backdrop-blur-xl",
    popoverCls:
      "border-white/14 bg-[#151826]/95 text-slate-100 shadow-[0_24px_64px_rgba(0,0,0,0.65)] backdrop-blur-2xl",
    cardElevatedCls:
      "border-[#272C40] bg-[#151824] text-slate-100 shadow-[0_16px_38px_rgba(0,0,0,0.5)]",
    cardGlassCls:
      "border-white/14 bg-[#171B2A]/72 text-slate-100 shadow-[0_16px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl",
    innerSurfaceCls: "border-white/10 bg-[#1D2133]/85",
    subtleBorderCls: "border-white/12",
    mutedTextCls: "text-slate-400",
    pillHoverCls: "hover:bg-white/10",
    edgeBaseStroke: "#23283B",
    edgePillCls: "border-white/15 bg-[#161926]/95 text-slate-200",
  },
  botanical: {
    id: "botanical",
    name: "Botanical Mist",
    tagline: "Warm sage paper",
    swatchHex: "#EEF4EE",
    swatchRingHex: "#B8CEBC",
    isDark: false,
    canvasClass: "bg-studio-botanical",
    rootBgClass: "bg-[#F2F6F1] text-[#142219]",
    rootTextClass: "text-[#142219]",
    islandCls:
      "border-[#CFDDD0] bg-[#FAFDF9]/88 text-[#142219] shadow-[0_10px_30px_rgba(20,34,25,0.08)] backdrop-blur-xl",
    popoverCls:
      "border-[#C8D8C9] bg-[#FAFDF9]/96 text-[#142219] shadow-[0_24px_60px_rgba(20,34,25,0.16)] backdrop-blur-2xl",
    cardElevatedCls:
      "border-[#D4E1D5] bg-[#FCFEFC] text-[#142219] shadow-[0_12px_32px_rgba(20,34,25,0.07)]",
    cardGlassCls:
      "border-[#C9DBC9]/80 bg-[#F9FCF9]/76 text-[#142219] shadow-[0_12px_34px_rgba(20,34,25,0.08)] backdrop-blur-xl",
    innerSurfaceCls: "border-[#DCE8DD] bg-[#F1F6F1]",
    subtleBorderCls: "border-[#D4E1D5]",
    mutedTextCls: "text-[#4D6555]",
    pillHoverCls: "hover:bg-[#E7F0E8]",
    edgeBaseStroke: "#D2E0D4",
    edgePillCls: "border-[#CBDCCB] bg-white/95 text-[#233B2C]",
  },
  blueprint: {
    id: "blueprint",
    name: "Blueprint Pro",
    tagline: "Cobalt CAD surface",
    swatchHex: "#0B1B3B",
    swatchRingHex: "#284B8C",
    isDark: true,
    canvasClass: "bg-studio-blueprint",
    rootBgClass: "bg-[#08142C] text-slate-100",
    rootTextClass: "text-slate-100",
    islandCls:
      "border-sky-300/20 bg-[#0D1E42]/86 text-slate-100 shadow-[0_14px_36px_rgba(2,8,24,0.55)] backdrop-blur-xl",
    popoverCls:
      "border-sky-300/25 bg-[#0E224A]/95 text-slate-100 shadow-[0_24px_64px_rgba(2,8,24,0.7)] backdrop-blur-2xl",
    cardElevatedCls:
      "border-sky-400/25 bg-[#0E2044] text-slate-100 shadow-[0_16px_38px_rgba(2,8,24,0.55)]",
    cardGlassCls:
      "border-sky-300/25 bg-[#10254F]/72 text-slate-100 shadow-[0_16px_40px_rgba(2,8,24,0.5)] backdrop-blur-xl",
    innerSurfaceCls: "border-sky-300/15 bg-[#132B59]/80",
    subtleBorderCls: "border-sky-300/20",
    mutedTextCls: "text-sky-200/70",
    pillHoverCls: "hover:bg-sky-300/12",
    edgeBaseStroke: "#1D376B",
    edgePillCls: "border-sky-300/25 bg-[#0F234B]/95 text-sky-100",
  },
};

export interface AccentTokens {
  id: AccentId;
  name: string;
  hex: string;
  hoverHex: string;
  glowRgba: string;
  pillText: string;
}

export const STUDIO_ACCENTS: Record<AccentId, AccentTokens> = {
  violet: {
    id: "violet",
    name: "Electric Violet",
    hex: "#7C3AED",
    hoverHex: "#6D28D9",
    glowRgba: "rgba(124, 58, 237, 0.14)",
    pillText: "#FFFFFF",
  },
  coral: {
    id: "coral",
    name: "Coral Ember",
    hex: "#EA431F",
    hoverHex: "#D63A17",
    glowRgba: "rgba(234, 67, 31, 0.14)",
    pillText: "#FFFFFF",
  },
  cobalt: {
    id: "cobalt",
    name: "Sky Cobalt",
    hex: "#0284C7",
    hoverHex: "#0369A1",
    glowRgba: "rgba(2, 132, 199, 0.14)",
    pillText: "#FFFFFF",
  },
  emerald: {
    id: "emerald",
    name: "Emerald Mint",
    hex: "#059669",
    hoverHex: "#047857",
    glowRgba: "rgba(5, 150, 105, 0.14)",
    pillText: "#FFFFFF",
  },
  rose: {
    id: "rose",
    name: "Magenta Rose",
    hex: "#E11D48",
    hoverHex: "#BE123C",
    glowRgba: "rgba(225, 29, 72, 0.14)",
    pillText: "#FFFFFF",
  },
};

export function getMoodTokens(mood: StudioMood): MoodTokens {
  return STUDIO_MOODS[mood] ?? STUDIO_MOODS.light;
}

export function getAccentTokens(accent: AccentId): AccentTokens {
  return STUDIO_ACCENTS[accent] ?? STUDIO_ACCENTS.violet;
}
