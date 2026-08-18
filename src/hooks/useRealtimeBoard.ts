import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { fetchLinePositions, fetchStationArrivals } from '../api/seoulSubway';
import type { StationArrival, TrainPosition } from '../api/types';
import { buildBoard, type BoardModel } from '../domain/board';
import { getLine } from '../domain/stations';
import type { StationRef } from '../storage/prefs';

interface UseRealtimeBoardOptions {
  apiKey: string;
  refreshSeconds: number;
  /** 화면이 보이지 않을 때는 폴링을 멈춘다. */
  enabled?: boolean;
}

export interface RealtimeBoardState {
  board: BoardModel | null;
  trains: TrainPosition[];
  arrivals: StationArrival[];
  loading: boolean;
  error: string | null;
  updatedAt: number | null;
  refresh: () => void;
}

/** 선택한 역의 전광판을 주기적으로 새로고침한다. */
export function useRealtimeBoard(
  target: StationRef | null,
  { apiKey, refreshSeconds, enabled = true }: UseRealtimeBoardOptions,
): RealtimeBoardState {
  const [trains, setTrains] = useState<TrainPosition[]>([]);
  const [arrivals, setArrivals] = useState<StationArrival[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);
  const inFlight = useRef<AbortController | null>(null);

  const line = target ? getLine(target.lineId) : undefined;

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!target || !line || !enabled) return;
    let cancelled = false;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;

    async function load() {
      setLoading(true);
      try {
        const [positions, stationArrivals] = await Promise.all([
          fetchLinePositions(line!.name, { apiKey, signal: controller.signal }),
          // 도착정보는 실패해도 전광판은 그릴 수 있으므로 개별적으로 흡수한다.
          fetchStationArrivals(target!.station, { apiKey, signal: controller.signal }).catch(() => []),
        ]);
        if (cancelled) return;
        setTrains(positions);
        setArrivals(stationArrivals.filter((a) => a.lineId === target!.lineId));
        setUpdatedAt(Date.now());
        setError(null);
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : '실시간 정보를 불러오지 못했습니다.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    const timer = setInterval(load, Math.max(5, refreshSeconds) * 1000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
      subscription.remove();
    };
  }, [target?.lineId, target?.station, line?.name, apiKey, refreshSeconds, enabled, nonce]);

  const board = useMemo(() => {
    if (!target) return null;
    return buildBoard({
      lineId: target.lineId,
      center: target.station,
      trains,
      arrivals,
      now: updatedAt ?? undefined,
    });
  }, [target?.lineId, target?.station, trains, arrivals, updatedAt]);

  return { board, trains, arrivals, loading, error, updatedAt, refresh };
}
