export interface AppEnv {
  apiBaseUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  osmTileUrl: string;
  osmAttribution: string;
  osmMaxZoom: number;
  isDefaultPublicOsmTile: boolean;
  appMode: 'demo' | 'live';
  isBackendConfigured: boolean;
  isSupabaseConfigured: boolean;
}

const DEFAULT_PUBLIC_OSM_TILE = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/$/, '');
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
const configuredTileUrl = (import.meta.env.VITE_OSM_TILE_URL ?? '').trim();
const osmTileUrl = configuredTileUrl || DEFAULT_PUBLIC_OSM_TILE;
const parsedMaxZoom = Number(import.meta.env.VITE_OSM_TILE_MAX_ZOOM ?? 19);
const configuredAppMode = (import.meta.env.VITE_APP_MODE ?? '').trim().toLowerCase();

export const env: AppEnv = {
  apiBaseUrl,
  supabaseUrl,
  supabaseAnonKey,
  osmTileUrl,
  osmAttribution:
    (import.meta.env.VITE_OSM_ATTRIBUTION ?? '').trim() ||
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  osmMaxZoom: Number.isFinite(parsedMaxZoom) && parsedMaxZoom >= 12 && parsedMaxZoom <= 22 ? parsedMaxZoom : 19,
  isDefaultPublicOsmTile: osmTileUrl.includes('tile.openstreetmap.org'),
  appMode:
    configuredAppMode === 'live'
      ? 'live'
      : configuredAppMode === 'demo'
        ? 'demo'
        : apiBaseUrl || (supabaseUrl && supabaseAnonKey)
          ? 'live'
          : 'demo',
  isBackendConfigured: Boolean(apiBaseUrl),
  isSupabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
};
