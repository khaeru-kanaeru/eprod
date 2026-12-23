export type AppTheme = 'light' | 'dark' | 'strawberry-matcha';

export const THEME_STORAGE_KEY = 'endoc_theme_v1';

export interface ThemeMeta {
  id: AppTheme;
  label: string;
  shortLabel: string;
  description: string;
  swatches: [string, string, string];
}

export const APP_THEMES: readonly ThemeMeta[] = [
  {
    id: 'light',
    label: 'Terang (Default)',
    shortLabel: 'Terang',
    description: 'Tema presisi ENDOC terang',
    swatches: ['#F4F7FC', '#1D6BFF', '#0B162C'],
  },
  {
    id: 'dark',
    label: 'Gelap',
    shortLabel: 'Gelap',
    description: 'Tema gelap kontras tinggi',
    swatches: ['#0B1120', '#3B82F6', '#F1F5F9'],
  },
  {
    id: 'strawberry-matcha',
    label: 'Strawberry Matcha',
    shortLabel: 'Matcha',
    description: 'Tema matcha lembut & aksen stroberi',
    swatches: ['#F4F6EC', '#3F6E3A', '#C93B5E'],
  },
] as const;

export function isValidAppTheme(value: unknown): value is AppTheme {
  return value === 'light' || value === 'dark' || value === 'strawberry-matcha';
}

export function loadStoredTheme(): AppTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidAppTheme(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function saveStoredTheme(theme: AppTheme): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

export function applyAppTheme(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('theme-strawberry-matcha', theme === 'strawberry-matcha');
  root.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
}
