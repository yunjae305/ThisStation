import type { TrainPosition } from '../api/types';
import { findPath, getSequences } from './stations';
import { resolveSign } from './board';

/** 사용자가 등록한 승차 계획 (출발역 → 도착역). */
export interface TripPlan {
  id: string;
  lineId: string;
  origin: string;
  destination: string;
  /** 출발역에서 도착역까지의 정차역 배열 (출발역 포함, 도착역 포함) */
  path: string[];
  /** 도착 몇 정거장 전에 미리 알릴지 */
  alertBeforeStops: number;
  createdAt: number;
}

export interface CreateTripInput {
  lineId: string;
  origin: string;
  destination: string;
  alertBeforeStops?: number;
  now?: number;
  id?: string;
}

export class TripRouteError extends Error {}

/** 출발/도착역으로 승차 계획을 만든다. 같은 노선에서 경로를 찾지 못하면 예외. */
export function createTrip(input: CreateTripInput): TripPlan {
  if (input.origin === input.destination) {
    throw new TripRouteError('출발역과 도착역이 같습니다.');
  }
  const path = findPath(input.lineId, input.origin, input.destination);
  if (!path) {
    throw new TripRouteError('같은 노선에서 두 역을 잇는 경로를 찾을 수 없습니다.');
  }
  const now = input.now ?? Date.now();
  return {
    id: input.id ?? `trip-${now}`,
    lineId: input.lineId,
    origin: input.origin,
    destination: input.destination,
    path,
    alertBeforeStops: input.alertBeforeStops ?? 2,
    createdAt: now,
  };
}

export interface TripProgress {
  /** 경로 위에서 파악된 현재 역 */
  currentStation: string | null;
  /** 다음 정차역 */
  nextStation: string | null;
  /** 도착역까지 남은 정거장 수 */
  remainingStops: number | null;
  /** 경로에서 현재 역의 인덱스 */
  pathIndex: number;
  /** 도착역에 닿았는지 */
  arrived: boolean;
  /** 경로를 벗어난 위치(반대 방향 승차 등) */
  offRoute: boolean;
}

export const UNKNOWN_PROGRESS: TripProgress = {
  currentStation: null,
  nextStation: null,
  remainingStops: null,
  pathIndex: -1,
  arrived: false,
  offRoute: false,
};

/** 현재 역 이름으로부터 남은 정거장 수 등을 계산한다. */
export function resolveProgress(plan: TripPlan, currentStation: string | null): TripProgress {
  if (!currentStation) return UNKNOWN_PROGRESS;
  const index = plan.path.indexOf(currentStation);
  if (index < 0) {
    return { ...UNKNOWN_PROGRESS, currentStation, offRoute: true };
  }
  const remaining = plan.path.length - 1 - index;
  return {
    currentStation,
    nextStation: index + 1 < plan.path.length ? plan.path[index + 1] : null,
    remainingStops: remaining,
    pathIndex: index,
    arrived: remaining === 0,
    offRoute: false,
  };
}

/**
 * 사용자가 탔을 법한 열차를 고른다.
 *
 * 앱은 사용자가 실제로 어느 열차에 탔는지 알 수 없으므로,
 * 진행 방향이 맞는 열차 중 (1) 아직 출발역에 닿지 않은 가장 가까운 열차를 우선 고르고,
 * (2) 그런 열차가 없으면 이미 승차한 뒤 추적을 시작한 경우로 보고
 * 출발역과 도착역 사이를 달리는 열차 중 가장 덜 진행한 것을 고른다.
 */
export function pickBoardingTrain(plan: TripPlan, trains: TrainPosition[]): TrainPosition | null {
  const seq = getSequences(plan.lineId).find(
    (s) => s.stations.includes(plan.origin) && s.stations.includes(plan.destination),
  );
  if (!seq) return null;
  const originIdx = seq.stations.indexOf(plan.origin);
  const destIdx = seq.stations.indexOf(plan.destination);
  const wanted: 1 | -1 = destIdx > originIdx ? 1 : -1;
  const tripLength = Math.abs(destIdx - originIdx);

  let incoming: TrainPosition | null = null;
  let incomingDistance = Number.POSITIVE_INFINITY;
  let onboard: TrainPosition | null = null;
  let onboardProgress = Number.POSITIVE_INFINITY;

  for (const train of trains) {
    if (train.lineId !== plan.lineId) continue;
    const here = seq.stations.indexOf(train.stationName);
    if (here < 0) continue;
    if (resolveSign(seq, train) !== wanted) continue;

    // 출발역 기준 남은 거리. 양수면 아직 출발역 전, 음수면 이미 지나갔다.
    const distance = (originIdx - here) * wanted;
    if (distance >= 0) {
      if (distance < incomingDistance) {
        incomingDistance = distance;
        incoming = train;
      }
    } else if (-distance < tripLength) {
      if (-distance < onboardProgress) {
        onboardProgress = -distance;
        onboard = train;
      }
    }
  }
  return incoming ?? onboard;
}

export function locateTrain(trains: TrainPosition[], trainNo: string): TrainPosition | null {
  return trains.find((t) => t.trainNo === trainNo) ?? null;
}

export type AlertStage = 'boarded' | 'headsUp' | 'nextStop' | 'arrived';

export interface TripAlert {
  stage: AlertStage;
  title: string;
  body: string;
  /** 소리/진동을 동반하는 중요한 알림인지 */
  critical: boolean;
}

/** 진행 중 상시 표시되는 알림(무음 갱신)의 문구. */
export function formatOngoing(plan: TripPlan, progress: TripProgress): { title: string; body: string } {
  if (progress.offRoute || progress.currentStation === null) {
    return {
      title: `${plan.destination} 하차 알림`,
      body: '열차 위치를 확인하는 중이에요.',
    };
  }
  if (progress.arrived) {
    return {
      title: `${plan.destination} 도착`,
      body: '이번 역에서 내리세요.',
    };
  }
  return {
    title: `이번 역은 ${progress.currentStation}`,
    body: `${plan.destination}까지 ${progress.remainingStops}정거장 · 다음 역 ${progress.nextStation}`,
  };
}

/**
 * 직전에 발송한 단계들(firedStages)을 참고해 이번에 새로 보낼 알림을 고른다.
 * 같은 단계는 다시 보내지 않는다.
 */
export function decideAlerts(
  plan: TripPlan,
  progress: TripProgress,
  firedStages: readonly AlertStage[] = [],
): TripAlert[] {
  if (progress.remainingStops === null || progress.offRoute) return [];
  const fired = new Set(firedStages);
  const alerts: TripAlert[] = [];
  const remaining = progress.remainingStops;

  const add = (alert: TripAlert) => {
    if (fired.has(alert.stage)) return;
    alerts.push(alert);
    fired.add(alert.stage);
  };

  if (remaining === 0) {
    add({
      stage: 'arrived',
      title: `${plan.destination} 도착`,
      body: '이번 역에서 내리세요!',
      critical: true,
    });
    return alerts;
  }
  if (remaining === 1) {
    add({
      stage: 'nextStop',
      title: '다음 역에서 내리세요',
      body: `이번 역은 ${progress.currentStation}. 다음 역이 ${plan.destination}입니다.`,
      critical: true,
    });
    return alerts;
  }
  if (remaining <= plan.alertBeforeStops) {
    add({
      stage: 'headsUp',
      title: `${plan.destination}까지 ${remaining}정거장`,
      body: `이번 역은 ${progress.currentStation}. 내릴 준비를 해주세요.`,
      critical: true,
    });
    return alerts;
  }
  if (progress.pathIndex === 0) {
    add({
      stage: 'boarded',
      title: `${plan.destination}까지 ${remaining}정거장`,
      body: `${plan.origin}에서 출발합니다. 도착 ${plan.alertBeforeStops}정거장 전에 알려드릴게요.`,
      critical: false,
    });
  }
  return alerts;
}

/** 알림 단계는 되돌아가지 않도록 누적한다. */
export function mergeFiredStages(
  previous: readonly AlertStage[],
  alerts: readonly TripAlert[],
): AlertStage[] {
  const set = new Set<AlertStage>(previous);
  for (const alert of alerts) set.add(alert.stage);
  return [...set];
}

export interface TripRuntimeState {
  planId: string;
  trainNo: string | null;
  lastStation: string | null;
  firedStages: AlertStage[];
  /** 열차를 마지막으로 실제 관측한 시각 */
  lastSeenAt: number | null;
  finished: boolean;
}

export function initialRuntime(plan: TripPlan): TripRuntimeState {
  return {
    planId: plan.id,
    trainNo: null,
    lastStation: null,
    firedStages: [],
    lastSeenAt: null,
    finished: false,
  };
}

export interface TripTickResult {
  state: TripRuntimeState;
  progress: TripProgress;
  alerts: TripAlert[];
  /** 열차를 찾지 못해 직전 위치를 유지 중인지 */
  stale: boolean;
}

/**
 * 폴링 1회분을 처리한다. 순수 함수라 백그라운드 태스크/위젯/테스트에서 동일하게 쓸 수 있다.
 */
export function tickTrip(
  plan: TripPlan,
  state: TripRuntimeState,
  trains: TrainPosition[],
  now = Date.now(),
): TripTickResult {
  if (state.finished) {
    return { state, progress: resolveProgress(plan, state.lastStation), alerts: [], stale: false };
  }

  let train = state.trainNo ? locateTrain(trains, state.trainNo) : null;
  if (!train) {
    const candidate = pickBoardingTrain(plan, trains);
    // 이미 추적 중인 열차가 잠깐 사라진 경우에는 다른 열차로 갈아타지 않는다.
    if (!state.trainNo && candidate) train = candidate;
  }

  const stale = train === null;
  const station = train ? train.stationName : state.lastStation;
  const progress = resolveProgress(plan, station);
  // 경로를 벗어난 위치는 추적 상태를 흔들지 않도록 무시한다.
  const effective = progress.offRoute ? resolveProgress(plan, state.lastStation) : progress;

  const alerts = decideAlerts(plan, effective, state.firedStages);
  const nextState: TripRuntimeState = {
    planId: plan.id,
    trainNo: train ? train.trainNo : state.trainNo,
    lastStation: effective.currentStation ?? state.lastStation,
    firedStages: mergeFiredStages(state.firedStages, alerts),
    lastSeenAt: train ? now : state.lastSeenAt,
    finished: effective.arrived,
  };

  return { state: nextState, progress: effective, alerts, stale };
}
