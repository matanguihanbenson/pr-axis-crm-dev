import { colorDefaults } from "@astryxdesign/core/theme/tokens.stylex";

export const themeIds = ["charcoal", "midnight", "sand", "forest"] as const;
export type ThemeId = (typeof themeIds)[number];

export const modeIds = ["light", "dark"] as const;
export type ModeId = (typeof modeIds)[number];

export type ThemeVariant = {
  bg: string;
  surface: string;
  raised: string;
  hairline: string;
  text: string;
  muted: string;
  accent: string;
};

// One neutral graphite structure for every family. A theme changes the accent
// only, so the surface hierarchy, hairlines and text tones never move between
// themes, and a color is the one thing that identifies a family.
const NEUTRAL_BASE: Record<ModeId, Omit<ThemeVariant, "accent">> = {
  dark: {
    bg: "#08090B",
    surface: "#0E0F12",
    raised: "#15171B",
    hairline: "rgba(255,255,255,0.09)",
    text: "#E4E6E9",
    muted: "#9CA0A7",
  },
  light: {
    bg: "#F4F5F6",
    surface: "#FFFFFF",
    raised: "#FFFFFF",
    hairline: "rgba(15,17,21,0.12)",
    text: "#17191D",
    muted: "#5B5F66",
  },
};

// Each value is the accent itself, painted as text, icon, focus ring, selected
// state and primary control fill. The dark accents are light enough to read on
// the graphite, the light accents dark enough to read on white.
const ACCENTS: Record<ThemeId, Record<ModeId, string>> = {
  charcoal: { dark: "#7FA5EA", light: "#2E62C4" },
  midnight: { dark: "#A78BFA", light: "#6D42D9" },
  sand: { dark: "#D2A46E", light: "#8A5B2E" },
  forest: { dark: "#74B894", light: "#2C6B4F" },
};

function variant(theme: ThemeId, mode: ModeId): ThemeVariant {
  return { ...NEUTRAL_BASE[mode], accent: ACCENTS[theme][mode] };
}

export const themes: Record<ThemeId, Record<ModeId, ThemeVariant>> = {
  charcoal: { light: variant("charcoal", "light"), dark: variant("charcoal", "dark") },
  midnight: { light: variant("midnight", "light"), dark: variant("midnight", "dark") },
  sand: { light: variant("sand", "light"), dark: variant("sand", "dark") },
  forest: { light: variant("forest", "light"), dark: variant("forest", "dark") },
};

export const defaultTheme: ThemeId = "charcoal";
export const defaultMode: ModeId = "dark";
export const defaultBrandColor = "#60a5fa";

export const themeLabels: Record<ThemeId, string> = {
  charcoal: "Charcoal",
  midnight: "Midnight",
  sand: "Sand",
  forest: "Forest",
};

export const modeLabels: Record<ModeId, string> = {
  light: "Light",
  dark: "Dark",
};

// Toast spec section 5 fixes these four in every family and every mode, so a
// status reads the same everywhere. --status-ok, --status-warn and
// --status-danger are the same three tones under the names app/globals.css maps.
const SEMANTIC_COLORS: Record<
  ModeId,
  { success: string; warning: string; error: string; info: string }
> = {
  dark: { success: "#22c55e", warning: "#f59e0b", error: "#ef4444", info: "#60a5fa" },
  light: { success: "#16a34a", warning: "#d97706", error: "#dc2626", info: "#2563EB" },
};

// Tailwind resolves its color tokens where they are declared, at :root, so a
// theme root lower in the tree has to carry the token aliases as well as the
// seven palette variables or its subtree keeps the document's colors.
const TOKEN_ALIASES: Record<keyof ThemeVariant, string> = {
  bg: "--color-bg",
  surface: "--color-surface",
  raised: "--color-raised",
  hairline: "--color-hairline",
  text: "--color-ink",
  muted: "--color-muted",
  accent: "--color-accent",
};

// Astryx paints from its own token names. They are set from this registry on
// the same server-rendered element, so an Astryx component never waits for a
// client theme injection and never falls back to the neutral palette.
const ASTRYX_ALIASES: Record<keyof ThemeVariant, string> = {
  bg: "--color-background-body",
  surface: "--color-background-surface",
  raised: "--color-background-card",
  hairline: "--color-border",
  text: "--color-text-primary",
  muted: "--color-text-secondary",
  accent: "--color-text-accent",
};

/** The CSS variables for one variant, ready for a style attribute. */
export function themeVariables(theme: ThemeId, mode: ModeId): Record<string, string> {
  const variant = themes[theme][mode];
  const variables: Record<string, string> = {};

  // Astryx declares its color tokens on :root with light-dark(), so a theme
  // root that only repaints its own palette still inherits every other token
  // already resolved for the document's scheme. Re-declaring Astryx's
  // mode-aware tokens here makes the theme root the place they resolve, which
  // is what keeps select menus, hover fills and badges in the active mode.
  // The pr-axis palette below overrides the ones this app owns.
  for (const [name, value] of Object.entries(colorDefaults)) {
    if (value.includes("light-dark(")) variables[name] = value;
  }

  for (const key of Object.keys(variant) as Array<keyof ThemeVariant>) {
    variables[`--${key}`] = variant[key];
    variables[TOKEN_ALIASES[key]] = variant[key];
    variables[ASTRYX_ALIASES[key]] = variant[key];
  }

  variables["--color-background-muted"] = variant.surface;
  // The family accent paints primary controls, so a theme is visible on the
  // page instead of only on a link. Every accent clears 4.5:1 against its own
  // body, and --color-on-accent is the text color that clears it on the fill.
  variables["--color-accent"] = variant.accent;
  // The focus ring and selection fills follow the accent too, at a strength
  // that stays a tint over the surface it sits on.
  variables["--color-accent-muted"] = `color-mix(in srgb, ${variant.accent} 22%, transparent)`;
  variables["--color-icon-accent"] = variant.accent;
  variables["--color-on-accent"] = mode === "dark" ? variant.bg : variant.surface;
  // Astryx resolves these from its neutral scale, which leaves warm and cool
  // themes with gray hovers and menus inside them. They follow the palette.
  variables["--color-background-popover"] = variant.raised;
  // Astryx fills a selected nav row and other neutral chips with this, so it
  // carries the palette's tint instead of the stock gray.
  variables["--color-neutral"] = `color-mix(in srgb, ${variant.text} 8%, transparent)`;
  variables["--color-overlay-hover"] = `color-mix(in srgb, ${variant.text} 7%, transparent)`;
  variables["--color-overlay-pressed"] = `color-mix(in srgb, ${variant.text} 12%, transparent)`;
  variables["--color-border-emphasized"] = `color-mix(in srgb, ${variant.text} 22%, transparent)`;
  variables["--color-text-disabled"] = `color-mix(in srgb, ${variant.muted} 75%, transparent)`;
  const semantic = SEMANTIC_COLORS[mode];
  variables["--color-success"] = semantic.success;
  variables["--color-warning"] = semantic.warning;
  variables["--color-error"] = semantic.error;
  variables["--color-info"] = semantic.info;
  variables["--status-ok"] = semantic.success;
  variables["--status-warn"] = semantic.warning;
  variables["--status-danger"] = semantic.error;
  variables.colorScheme = mode;

  // Astryx components read their own family tokens, so the app's stack is
  // mapped here too instead of leaving them on Astryx's bundled default.
  variables["--font-family-body"] = "var(--font-sans)";
  variables["--font-family-heading"] = "var(--font-sans)";

  return variables;
}

/**
 * Apply a variant to the element that carries the app's theme, which is the
 * server-rendered wrapper around each app shell, and to the document root that
 * overlays mount under. The defaults on the document root stay in place for
 * screens outside an app shell, such as login.
 */
export function applyTheme(theme: ThemeId, mode: ModeId): void {
  if (typeof document === "undefined") return;

  const variables = themeVariables(theme, mode);

  // Astryx owns data-theme on <html>, so the app wrapper carries its own
  // marker and stays the element this function targets.
  const root =
    document.querySelector<HTMLElement>("[data-appearance-root]") ?? document.documentElement;

  root.setAttribute("data-theme", theme);
  root.setAttribute("data-mode", mode);
  // Astryx resolves its light-dark() tokens from the element's own color
  // scheme. The server sets it on the root at render, but a client-side switch
  // has to repaint it here or those tokens stay on the old mode's values.
  root.style.colorScheme = mode;
  applyVariables(root, variables);

  // Overlays such as select menus, menus and tooltips render at the document
  // root, outside the app's theme element. Without the same values there they
  // open in the default palette, which reads as a dark menu on a light page.
  if (root !== document.documentElement) {
    applyVariables(document.documentElement, variables);
    document.documentElement.style.colorScheme = mode;
  }
}

function applyVariables(element: HTMLElement, variables: Record<string, string>): void {
  for (const [name, value] of Object.entries(variables)) {
    // colorScheme is a style property, not a custom property; the theme root
    // gets it through React's style object instead.
    if (name === "colorScheme") continue;
    element.style.setProperty(name, value);
  }
}
