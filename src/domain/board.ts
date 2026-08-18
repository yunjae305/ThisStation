import type { StationArrival, TrainPosition } from '../api/types';
import { getMainSequence, getSequences, type LineSequence } from './stations';

/** 전광판 한 칸 (역 하나). */
export interface BoardSlot {
  station: string;
  /** 계통 배열에서의 원본 인덱스 */
  sequenceIndex: number;
  /** 사용자가 서 있는 역인지 */
  isCenter: boolean;
}

/** 전광판 위에 표시되는 열차 아이콘. */
export interface BoardMarker {
  trainNo: string;
  /**
   * 트랙 칸 기준 위치. 0 = 가장 왼쪽 칸, slots.length - 1 = 가장 오른쪽 칸.
   * x.5 는 두 역 사이를 주행 중이라는 뜻이다.
   */
  position: number;
  terminalName: string;
  express: boolean;
  lastTrain: boolean;
  status: TrainPosition['status'];
  /** 중심역까지 남은 정거장 수 */
  stopsAway: number;
  /** 도착정보 API와 매칭되면 채워지는 도착 예정 초 */
  etaSeconds: number | null;
}

/**
 * 한쪽 진행 방향의 트랙.
 *
 * 실제 역 전광판처럼 "이 방향으로 가는 열차가 어디까지 왔는지"를 보여주므로,
 * 칸 구성은 중심역과 그 열차가 지나온 뒤쪽 역들로 이루어진다.
 */
export interface BoardTrack {
  /** 진행 방향. +1 이면 계통 배열 인덱스가 커지는 쪽으로 간다. */
  sign: 1 | -1;
  /** 이 방향의 종착역 이름 (예: "중앙보훈병원") */
  destination: string;
  /** "중앙보훈병원 방면" */
  label: string;
  /** 화면 왼쪽 → 오른쪽 순서. sign이 +1이면 마지막 칸, -1이면 첫 칸이 중심역이다. */
  slots: BoardSlot[];
  /** 열차가 화면에서 오른쪽으로 움직이는 방향인지 */
  movesRight: boolean;
  markers: BoardMarker[];
  /** 이 방향 첫 열차의 도착 예정 초 */
  nextEtaSeconds: number | null;
  /** 이 방향 첫 열차의 도착 안내 문구 (예: "전역 진입") */
  nextMessage: string | null;
}

export interface BoardModel {
  lineId: string;
  sequenceId: string;
  center: string;
  /** 계통 배열 인덱스가 커지는 방향 */
  forward: BoardTrack;
  /** 계통 배열 인덱스가 작아지는 방향 */
  backward: BoardTrack;
  updatedAt: number;
}

export const DEFAULT_RADIUS = 2;

/** 중심역이 여러 번 등장(순환선)하면 가장 앞선 위치를 쓴다. */
export function findCenterIndex(seq: LineSequence, center: string): number {
  return seq.stations.indexOf(center);
}

/**
 * 진행 방향 sign 인 트랙의 칸 구성을 만든다.
 * 열차가 지나온 뒤쪽 radius 개 역 + 중심역으로 이루어지며,
 * 반환 배열은 항상 계통 인덱스가 커지는 순서(= 화면 왼쪽 → 오른쪽)다.
 */
export function trackSlots(
  seq: LineSequence,
  center: string,
  sign: 1 | -1,
  radius = DEFAULT_RADIUS,
): BoardSlot[] {
  const centerIdx = findCenterIndex(seq, center);
  if (centerIdx < 0) return [];
  const indices: number[] = [];
  for (let k = radius; k >= 0; k -= 1) {
    const idx = centerIdx - k * sign;
    if (idx < 0 || idx >= seq.stations.length) continue;
    indices.push(idx);
  }
  indices.sort((a, b) => a - b);
  return indices.map((sequenceIndex) => ({
    station: seq.stations[sequenceIndex],
    sequenceIndex,
    isCenter: sequenceIndex === centerIdx,
  }));
}

/**
 * 열차의 진행 방향(계통 배열 기준 부호)을 종착역 위치로 추정한다.
 * 종착역이 계통에 없거나 현재역과 같으면 null.
 */
export function resolveSign(seq: LineSequence, train: TrainPosition): 1 | -1 | null {
  const here = seq.stations.indexOf(train.stationName);
  if (here < 0) return null;
  return signTowards(seq, here, train.terminalName);
}

/** 현재 인덱스에서 목표 역으로 가는 방향 부호. */
export function signTowards(seq: LineSequence, fromIndex: number, target: string): 1 | -1 | null {
  const idx = seq.stations.lastIndexOf(target);
  if (idx < 0 || idx === fromIndex) return null;
  return idx > fromIndex ? 1 : -1;
}

/**
 * 방향 부호를 알 수 없는 열차를 위해 updnLine → 부호 매핑을 다수결로 학습한다.
 * (1호선은 상행이 인덱스 감소, 2호선 내선은 증가하는 등 노선마다 다르다.)
 */
export function learnDirectionSigns(
  seq: LineSequence,
  trains: TrainPosition[],
): Record<TrainPosition['direction'], 1 | -1> {
  const votes: Record<string, number> = { up: 0, down: 0 };
  for (const train of trains) {
    const sign = resolveSign(seq, train);
    if (sign === null) continue;
    votes[train.direction] += sign;
  }
  return {
    // 기본값은 서울 지하철 관례(상행 = 시종점 방향 = 인덱스 감소).
    up: votes.up === 0 ? -1 : votes.up > 0 ? 1 : -1,
    down: votes.down === 0 ? 1 : votes.down > 0 ? 1 : -1,
  };
}

/** 열차 상태에 따른 칸 내 미세 위치 보정값 (계통 인덱스 기준). */
export function statusOffset(status: TrainPosition['status'], sign: 1 | -1): number {
  switch (status) {
    case 'departed':
      // 해당 역을 출발해 다음 역으로 이동 중
      return 0.5 * sign;
    case 'leftPrevious':
      // 전역을 출발해 이 역으로 접근 중
      return -0.5 * sign;
    case 'approaching':
    case 'arrived':
    default:
      return 0;
  }
}

export interface BuildBoardInput {
  lineId: string;
  center: string;
  trains: TrainPosition[];
  arrivals?: StationArrival[];
  radius?: number;
  sequenceId?: string;
  now?: number;
}

function pickSequence(lineId: string, center: string, sequenceId?: string): LineSequence | undefined {
  const sequences = getSequences(lineId);
  if (sequenceId) return sequences.find((s) => s.id === sequenceId);
  return sequences.find((s) => s.stations.includes(center)) ?? getMainSequence(lineId);
}

/** 특정 역을 중심으로 한 전광판 모델을 만든다. */
export function buildBoard(input: BuildBoardInput): BoardModel | null {
  const seq = pickSequence(input.lineId, input.center, input.sequenceId);
  if (!seq) return null;
  const centerIdx = findCenterIndex(seq, input.center);
  if (centerIdx < 0) return null;

  const radius = input.radius ?? DEFAULT_RADIUS;
  const learned = learnDirectionSigns(seq, input.trains);
  const etaByTrain = new Map<string, number | null>();
  for (const arrival of input.arrivals ?? []) {
    if (arrival.trainNo) etaByTrain.set(arrival.trainNo, arrival.etaSeconds);
  }

  const build = (sign: 1 | -1): BoardTrack => {
    const slots = trackSlots(seq, input.center, sign, radius);
    const first = slots.length > 0 ? slots[0].sequenceIndex : centerIdx;
    const last = slots.length > 0 ? slots[slots.length - 1].sequenceIndex : centerIdx;
    const markers: BoardMarker[] = [];

    for (const train of input.trains) {
      if (train.lineId !== input.lineId) continue;
      const here = seq.stations.indexOf(train.stationName);
      if (here < 0) continue;
      const trainSign = resolveSign(seq, train) ?? learned[train.direction];
      if (trainSign !== sign) continue;
      const absolute = here + statusOffset(train.status, trainSign);
      // 트랙 밖의 열차는 표시하지 않는다. 경계에서는 반 칸 여유를 준다.
      if (absolute < first - 0.5 || absolute > last + 0.5) continue;
      markers.push({
        trainNo: train.trainNo,
        position: absolute - first,
        terminalName: train.terminalName,
        express: train.express,
        lastTrain: train.lastTrain,
        status: train.status,
        stopsAway: Math.max(0, Math.round((centerIdx - absolute) * sign)),
        etaSeconds: etaByTrain.get(train.trainNo) ?? null,
      });
    }
    // 중심역에 가까운 열차부터
    markers.sort((a, b) => a.stopsAway - b.stopsAway);

    const nextArrival = pickNextArrival(seq, centerIdx, sign, input.arrivals ?? []);
    const destinationIndex = sign === 1 ? seq.stations.length - 1 : 0;
    const destination = seq.stations[destinationIndex];

    return {
      sign,
      destination,
      label: `${destination} 방면`,
      slots,
      movesRight: sign === 1,
      markers,
      nextEtaSeconds: nextArrival?.etaSeconds ?? markers[0]?.etaSeconds ?? null,
      nextMessage: nextArrival?.message ?? null,
    };
  };

  return {
    lineId: input.lineId,
    sequenceId: seq.id,
    center: input.center,
    forward: build(1),
    backward: build(-1),
    updatedAt: input.now ?? Date.now(),
  };
}

/** 도착정보 목록에서 이 방향으로 가는 가장 빠른 열차를 고른다. */
export function pickNextArrival(
  seq: LineSequence,
  centerIndex: number,
  sign: 1 | -1,
  arrivals: StationArrival[],
): StationArrival | null {
  let best: StationArrival | null = null;
  for (const arrival of arrivals) {
    if (signTowards(seq, centerIndex, arrival.terminalName) !== sign) continue;
    if (best === null) {
      best = arrival;
      continue;
    }
    const a = arrival.etaSeconds ?? Number.POSITIVE_INFINITY;
    const b = best.etaSeconds ?? Number.POSITIVE_INFINITY;
    if (a < b) best = arrival;
  }
  return best;
}

/** "3분", "곧 도착" 처럼 사람이 읽는 도착 문구. */
export function formatEta(seconds: number | null): string {
  if (seconds === null) return '';
  if (seconds <= 30) return '곧 도착';
  const minutes = Math.round(seconds / 60);
  if (minutes <= 0) return '곧 도착';
  return `${minutes}분`;
}
