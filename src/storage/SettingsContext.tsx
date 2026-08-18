import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_SETTINGS,
  loadFavorites,
  loadSettings,
  saveFavorites,
  saveSettings,
  toggleFavorite,
  type Settings,
  type StationRef,
} from './prefs';

interface SettingsContextValue {
  settings: Settings;
  favorites: StationRef[];
  ready: boolean;
  update: (patch: Partial<Settings>) => void;
  toggleFavoriteStation: (station: StationRef) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [favorites, setFavorites] = useState<StationRef[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [loadedSettings, loadedFavorites] = await Promise.all([loadSettings(), loadFavorites()]);
      if (cancelled) return;
      setSettings(loadedSettings);
      setFavorites(loadedFavorites);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  const toggleFavoriteStation = useCallback((station: StationRef) => {
    setFavorites((prev) => {
      const next = toggleFavorite(prev, station);
      void saveFavorites(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ settings, favorites, ready, update, toggleFavoriteStation }),
    [settings, favorites, ready, update, toggleFavoriteStation],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('SettingsProvider 안에서만 사용할 수 있습니다.');
  return value;
}
