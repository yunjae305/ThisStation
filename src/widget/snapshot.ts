import type { StationArrival } from '../api/types';
import { signTowards } from '../domain/board';
import { getLine, getMainSequence, getSequences } from '../domain/stations';
import type { StationRef } from '../storage/prefs';

/**
 * 위젯이 스스로 새로고침할 수 있도록 앱이 공유 저장소에 써 두는 설정.
 *
 * iOS 위젯(Swift)과 안드로이드 위젯(JS)이 같은 구조를 읽고,
 * 각자 도착정보 API를 호출해 화면을 그린다.
 */
export interface WidgetConfig {
  lineId: string;
  lineName: string;
  color: string;
  station: string;
  /** 이 역이 속한 운행 계통의 전체 정차역 (방향 판별과 칸 구성에 쓴다) */
  sequence: string[];
  centerIndex: number;
  /** 중심역 앞뒤로 몇 칸을 보여줄지 */
  radius: number;
  apiKey: string;
  updatedAt: number;
}

export const WIDGET_CONFIG_KEY = 'widgetConfig';
const DEFAULT_RADIUS = 2;

/** 위젯에 고정할 역 정보를 공유 가능한 형태로 만든다. */
export function buildWidgetConfig(
  ref: StationRef,
  apiKey: string,
  radius = DEFAULT_RADIUS,
  now = Date.now(),
): WidgetConfig | null {
  const line = getLine(ref.lineId);
  if (!line) return null;
  const seq =
    getSequences(ref.lineId).find((s) => s.stations.includes(ref.station)) ??
    getMainSequence(ref.lineId);
  if (!seq) return null;
  const centerIndex = seq.stations.indexOf(ref.station);
  if (centerIndex < 0) return null;

  return {
    lineId: ref.lineId,
    lineName: line.name,
    color: line.color,
    station: ref.station,
    sequence: seq.stations,
    centerIndex,
    radius,
    apiKey,
    updatedAt: now,
  };
}

export interface WidgetTrain {
  /** 트랙 칸 인덱스. 칸 밖이면 null */
  slotIndex: number | null;
  etaSeconds: number | null;
  express: boolean;
  lastTrain: boolean;
  terminalName: string;
  /** "전역 진입" 같은 도착 안내 문구 */
  message: string;
}

export interface WidgetTrack {
  label: string;
  /** 화면 왼쪽 → 오른쪽 순서의 칸 이름 */
  stations: string[];
  /** 중심역이 놓인 칸 인덱스 */
  centerSlot: number;
  movesRight: boolean;
  trains: WidgetTrain[];
}

export interface WidgetSnapshot {
  station: string;
  lineName: string;
  color: string;
  forward: WidgetTrack;
  backward: WidgetTrack;
  updatedAt: number;
  /** 데이터를 받아오지 못했을 때 위젯에 띄울 문구 */
  error?: string;
}

function slotStations(config: WidgetConfig, sign: 1 | -1): { stations: string[]; indices: number[] } {
  const indices: number[] = [];
  for (let k = config.radius; k >= 0; k -= 1) {
    const idx = config.centerIndex - k * sign;
    if (idx < 0 || idx >= config.sequence.length) continue;
    indices.push(idx);
  }
  indices.sort((a, b) => a - b);
  return { stations: indices.map((i) => config.sequence[i]), indices };
}

/** 도착정보를 위젯이 그릴 수 있는 형태로 바꾼다. */
export function buildWidgetSnapshot(
  config: WidgetConfig,
  arrivals: StationArrival[],
  now = Date.now(),
): WidgetSnapshot {
  const seq = { id: 'widget', label: '', stations: config.sequence };

  const build = (sign: 1 | -1): WidgetTrack => {
    const { stations, indices } = slotStations(config, sign);
    const trains: WidgetTrain[] = [];

    for (const arrival of arrivals) {
      if (arrival.lineId !== config.lineId) continue;
      if (signTowards(seq, config.centerIndex, arrival.terminalName) !== sign) continue;
      // arvlMsg3 은 그 열차가 지금 있는 역 이름이다.
      const at = config.sequence.indexOf(arrival.positionMessage);
      const slotIndex = at < 0 ? null : indices.indexOf(at);
      trains.push({
        slotIndex: slotIndex === -1 ? null : slotIndex,
        etaSeconds: arrival.etaSeconds,
        express: arrival.express,
        lastTrain: arrival.lastTrain,
        terminalName: arrival.terminalName,
        message: arrival.message,
      });
    }
    trains.sort(
      (a, b) => (a.etaSeconds ?? Number.MAX_SAFE_INTEGER) - (b.etaSeconds ?? Number.MAX_SAFE_INTEGER),
    );

    const destinationIndex = sign === 1 ? config.sequence.length - 1 : 0;
    return {
      label: `${config.sequence[destinationIndex]} 방면`,
      stations,
      centerSlot: sign === 1 ? stations.length - 1 : 0,
      movesRight: sign === 1,
      trains: trains.slice(0, 3),
    };
  };

  return {
    station: config.station,
    lineName: config.lineName,
    color: config.color,
    forward: build(1),
    backward: build(-1),
    updatedAt: now,
  };
}

/** 위젯 한 줄에 들어갈 짧은 안내 문구. */
export function summarizeTrack(track: WidgetTrack): string {
  const next = track.trains[0];
  if (!next) return '열차 정보 없음';
  const eta =
    next.etaSeconds === null || next.etaSeconds <= 30
      ? '곧 도착'
      : `${Math.round(next.etaSeconds / 60)}분`;
  return `${eta} · ${next.terminalName}행`;
}
