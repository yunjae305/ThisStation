import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TripPlan, TripRuntimeState } from '../domain/trip';

const KEYS = {
  settings: 'thisstation:settings:v1',
  favorites: 'thisstation:favorites:v1',
  trip: 'thisstation:trip:v1',
} as const;

/** 전광판이 바라보는 역 하나. 위젯 설정과 즐겨찾기에 함께 쓰인다. */
export interface StationRef {
  lineId: string;
  station: string;
}

export interface Settings {
  /** 사용자가 발급받은 서울열린데이터광장 API 키 */
  apiKey: string;
  /** 앱을 열었을 때 보여줄 역 */
  home: StationRef | null;
  /** 도착 몇 정거장 전에 미리 알릴지 */
  alertBeforeStops: number;
  /** 전광판 자동 새로고침 주기(초) */
  refreshSeconds: number;
  /** 하차 알림에 진동을 함께 쓸지 */
  haptics: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  home: null,
  alertBeforeStops: 2,
  refreshSeconds: 20,
  haptics: true,
};

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as T) };
  } catch {
    return fallback;
  }
}

export async function loadSettings(): Promise<Settings> {
  return readJson(KEYS.settings, DEFAULT_SETTINGS);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await AsyncStorage.setItem(KEYS.settings, JSON.stringify(settings));
}

export async function loadFavorites(): Promise<StationRef[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.favorites);
    return raw ? (JSON.parse(raw) as StationRef[]) : [];
  } catch {
    return [];
  }
}

export async function saveFavorites(favorites: StationRef[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.favorites, JSON.stringify(favorites));
}

export function sameStation(a: StationRef | null, b: StationRef | null): boolean {
  return !!a && !!b && a.lineId === b.lineId && a.station === b.station;
}

export function toggleFavorite(favorites: StationRef[], target: StationRef): StationRef[] {
  const exists = favorites.some((f) => sameStation(f, target));
  return exists ? favorites.filter((f) => !sameStation(f, target)) : [...favorites, target];
}

/** 진행 중인 하차 알림. 백그라운드 태스크와 화면이 함께 읽는다. */
export interface StoredTrip {
  plan: TripPlan;
  state: TripRuntimeState;
}

export async function loadTrip(): Promise<StoredTrip | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.trip);
    return raw ? (JSON.parse(raw) as StoredTrip) : null;
  } catch {
    return null;
  }
}

export async function saveTrip(trip: StoredTrip | null): Promise<void> {
  if (!trip) {
    await AsyncStorage.removeItem(KEYS.trip);
    return;
  }
  await AsyncStorage.setItem(KEYS.trip, JSON.stringify(trip));
}
