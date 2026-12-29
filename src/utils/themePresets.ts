export type ThemeAccentId = 'emerald' | 'ocean' | 'slate' | 'forest';

export interface ThemePreset {
  id: ThemeAccentId;
  label: string;
  swatch: string;
  sidebarBg: string;
  sidebarBorder: string;
  heroBg: string;
  heroBorder: string;
  accentText: string;
  accentBg: string;
  accentHover: string;
  accentSoft: string;
  accentRing: string;
}

export const THEME_PRESETS: Record<ThemeAccentId, ThemePreset> = {
  emerald: {
    id: 'emerald',
    label: 'Emerald Konter',
    swatch: 'bg-emerald-600',
    sidebarBg: 'bg-gradient-to-b from-[#0d9488] via-[#059669] to-[#047857]',
    sidebarBorder: 'border-teal-600/40',
    heroBg: 'bg-gradient-to-br from-[#0f766e] via-[#047857] to-[#065f46]',
    heroBorder: 'border-emerald-700/30',
    accentText: 'text-teal-700',
    accentBg: 'bg-teal-700',
    accentHover: 'hover:bg-teal-600',
    accentSoft: 'bg-teal-50',
    accentRing: 'ring-teal-500/30',
  },
  ocean: {
    id: 'ocean',
    label: 'Biru Samudra',
    swatch: 'bg-sky-600',
    sidebarBg: 'bg-gradient-to-b from-[#0369a1] via-[#0284c7] to-[#1e40af]',
    sidebarBorder: 'border-sky-600/40',
    heroBg: 'bg-gradient-to-br from-[#075985] via-[#0369a1] to-[#1e3a8a]',
    heroBorder: 'border-sky-700/30',
    accentText: 'text-sky-700',
    accentBg: 'bg-sky-700',
    accentHover: 'hover:bg-sky-600',
    accentSoft: 'bg-sky-50',
    accentRing: 'ring-sky-500/30',
  },
  slate: {
    id: 'slate',
    label: 'Arang Elegan',
    swatch: 'bg-slate-800',
    sidebarBg: 'bg-gradient-to-b from-[#0f172a] via-[#1e293b] to-[#0f172a]',
    sidebarBorder: 'border-slate-700/70',
    heroBg: 'bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#115e59]',
    heroBorder: 'border-slate-700/50',
    accentText: 'text-slate-800',
    accentBg: 'bg-slate-900',
    accentHover: 'hover:bg-slate-800',
    accentSoft: 'bg-slate-100',
    accentRing: 'ring-slate-500/30',
  },
  forest: {
    id: 'forest',
    label: 'Hijau Botani',
    swatch: 'bg-green-700',
    sidebarBg: 'bg-gradient-to-b from-[#166534] via-[#15803d] to-[#14532d]',
    sidebarBorder: 'border-green-700/40',
    heroBg: 'bg-gradient-to-br from-[#14532d] via-[#166534] to-[#0f766e]',
    heroBorder: 'border-green-800/30',
    accentText: 'text-green-800',
    accentBg: 'bg-green-700',
    accentHover: 'hover:bg-green-600',
    accentSoft: 'bg-green-50',
    accentRing: 'ring-green-500/30',
  },
};

export const THEME_PRESET_LIST: ThemePreset[] = [
  THEME_PRESETS.emerald,
  THEME_PRESETS.ocean,
  THEME_PRESETS.slate,
  THEME_PRESETS.forest,
];

export const isThemeAccentId = (val: unknown): val is ThemeAccentId =>
  val === 'emerald' || val === 'ocean' || val === 'slate' || val === 'forest';
