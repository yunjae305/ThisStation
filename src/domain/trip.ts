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
  /** 마지막으로 역이 바뀐 시각. 역간 소요시간 추정에 쓴다. */
  lastStationChangedAt: number | null;
  /** 관측으로 보정한 역간 평균 소요시간(초) */
  stopSeconds: number;
  /**
   * 미리 예약해 둔 알림의 예정 시각. 앱이 잠든 사이 예약 알림이 울리면
   * firedStages 에는 남지 않으므로, 예정 시각이 지난 단계는 발송된 것으로 본다.
   */
  predictedAt: Partial<Record<AlertStage, number>>;
  finished: boolean;
}

/** 수도권 전철의 대략적인 역간 소요시간(주행 + 정차). */
export const DEFAULT_STOP_SECONDS = 110;

/** 실제 관측값을 지수이동평균으로 반영해 역간 소요시간을 보정한다. */
export function updateStopSeconds(current: number, elapsedSeconds: number, stops: number): number {
  if (stops <= 0) return current;
  const observed = elapsedSeconds / stops;
  // 정차 지연이나 관측 누락으로 생기는 극단값은 버린다.
  if (observed < 40 || observed > 400) return current;
  return Math.round(current * 0.7 + observed * 0.3);
}

export function initialRuntime(plan: TripPlan): TripRuntimeState {
  return {
    planId: plan.id,
    trainNo: null,
    lastStation: null,
    firedStages: [],
    lastSeenAt: null,
    lastStationChangedAt: null,
    stopSeconds: DEFAULT_STOP_SECONDS,
    predictedAt: {},
    finished: false,
  };
}

/** 예약해 둔 알림의 예정 시각을 상태에 기록한다. */
export function withPredictedSchedule(
  state: TripRuntimeState,
  predicted: readonly PredictedAlert[],
): TripRuntimeState {
  const predictedAt: Partial<Record<AlertStage, number>> = {};
  for (const item of predicted) predictedAt[item.stage] = item.at;
  return { ...state, predictedAt };
}

/**
 * 예정 시각이 이미 지난 예약 알림을 발송된 단계로 합친다.
 * 같은 알림이 두 번 울리는 것을 막는다.
 */
export function stagesFiredBySchedule(
  state: TripRuntimeState,
  now: number,
): AlertStage[] {
  const fired = new Set<AlertStage>(state.firedStages);
  for (const [stage, at] of Object.entries(state.predictedAt) as [AlertStage, number][]) {
    if (at <= now) fired.add(stage);
  }
  return [...fired];
}

/** 각 알림 단계가 발생하는 지점까지 남은 정거장 수. */
export function stopsUntilStage(plan: TripPlan, stage: AlertStage): number | null {
  switch (stage) {
    case 'headsUp':
      return plan.alertBeforeStops;
    case 'nextStop':
      return 1;
    case 'arrived':
      return 0;
    default:
      return null;
  }
}

export interface PredictedAlert {
  stage: AlertStage;
  /** 알림이 울려야 하는 시각 (epoch ms) */
  at: number;
  secondsFromNow: number;
}

/**
 * 앞으로 울릴 알림 시각을 예측한다.
 *
 * 백그라운드 폴링만으로는 정거장 단위의 알림을 제때 낼 수 없으므로,
 * 예측 시각에 로컬 알림을 미리 예약해 두고 앱이 다시 깨어날 때마다 보정한다.
 */
export function predictAlerts(
  plan: TripPlan,
  progress: TripProgress,
  state: TripRuntimeState,
  now = Date.now(),
): PredictedAlert[] {
  if (progress.remainingStops === null || progress.offRoute) return [];
  const fired = new Set(state.firedStages);
  const stopSeconds = state.stopSeconds || DEFAULT_STOP_SECONDS;
  const out: PredictedAlert[] = [];

  for (const stage of ['headsUp', 'nextStop', 'arrived'] as const) {
    if (fired.has(stage)) continue;
    const target = stopsUntilStage(plan, stage);
    if (target === null) continue;
    const stopsAway = progress.remainingStops - target;
    if (stopsAway <= 0) continue;
    // 알림 단계가 겹치면(도착 1정거장 전 설정 등) 중복 예약하지 않는다.
    if (stage === 'headsUp' && plan.alertBeforeStops <= 1) continue;
    const secondsFromNow = Math.round(stopsAway * stopSeconds);
    out.push({ stage, at: now + secondsFromNow * 1000, secondsFromNow });
  }
  return out;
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

  const alreadyFired = stagesFiredBySchedule(state, now);
  const alerts = decideAlerts(plan, effective, alreadyFired);
  const nextStation = effective.currentStation ?? state.lastStation;
  const movedStops =
    state.lastStation && nextStation && state.lastStation !== nextStation
      ? Math.abs(plan.path.indexOf(nextStation) - plan.path.indexOf(state.lastStation))
      : 0;
  const changed = movedStops > 0;

  const nextState: TripRuntimeState = {
    planId: plan.id,
    trainNo: train ? train.trainNo : state.trainNo,
    lastStation: nextStation,
    firedStages: mergeFiredStages(alreadyFired, alerts),
    lastSeenAt: train ? now : state.lastSeenAt,
    lastStationChangedAt: changed || state.lastStationChangedAt === null ? now : state.lastStationChangedAt,
    stopSeconds:
      changed && state.lastStationChangedAt !== null
        ? updateStopSeconds(state.stopSeconds, (now - state.lastStationChangedAt) / 1000, movedStops)
        : state.stopSeconds,
    predictedAt: state.predictedAt,
    finished: effective.arrived,
  };

  return { state: nextState, progress: effective, alerts, stale };
}
