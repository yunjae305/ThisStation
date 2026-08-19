import * as Notifications from 'expo-notifications';
import { fetchLinePositions } from '../api/seoulSubway';
import { getLine } from '../domain/stations';
import {
  formatOngoing,
  initialRuntime,
  predictAlerts,
  resolveProgress,
  tickTrip,
  UNKNOWN_PROGRESS,
  withPredictedSchedule,
  type TripRuntimeState,
  type TripAlert,
  type TripPlan,
  type TripProgress,
} from '../domain/trip';
import { loadSettings, loadTrip, saveTrip, type StoredTrip } from '../storage/prefs';
import {
  clearOngoing,
  ensureNotificationPermission,
  prepareNotifications,
  sendAlert,
  showOngoing,
} from './notifier';

/** 예측 기반으로 미리 잡아둔 알림에 붙이는 표시. */
const PREDICTED_MARKER = 'thisstation:predicted';

export interface TickOutcome {
  trip: StoredTrip | null;
  progress: TripProgress;
  alerts: TripAlert[];
  stale: boolean;
}

/** 하차 알림을 시작한다. 이미 진행 중이던 알림은 대체된다. */
export async function startTrip(plan: TripPlan): Promise<StoredTrip> {
  await prepareNotifications();
  await ensureNotificationPermission();
  await cancelPredictedAlerts();
  const trip: StoredTrip = { plan, state: initialRuntime(plan) };
  await saveTrip(trip);
  const ongoing = formatOngoing(plan, resolveProgress(plan, null));
  await showOngoing(ongoing.title, ongoing.body);
  return trip;
}

/** 진행 중인 하차 알림을 정리한다. */
export async function stopTrip(): Promise<void> {
  await saveTrip(null);
  await cancelPredictedAlerts();
  await clearOngoing();
}

/**
 * 폴링 1회를 수행한다.
 *
 * 화면이 열려 있을 때(짧은 주기)와 백그라운드 태스크에서 모두 같은 경로를 탄다.
 * 실행될 때마다 예측 알림을 다시 계산해 두므로, 앱이 잠들어 있어도
 * 정거장 단위 알림이 예정된 시각에 울린다.
 */
export async function runTripTick(now = Date.now()): Promise<TickOutcome> {
  const trip = await loadTrip();
  if (!trip) {
    return { trip: null, progress: UNKNOWN_PROGRESS, alerts: [], stale: false };
  }
  const { plan } = trip;
  const line = getLine(plan.lineId);
  if (!line) return { trip, progress: resolveProgress(plan, trip.state.lastStation), alerts: [], stale: true };

  const settings = await loadSettings();
  let trains;
  try {
    trains = await fetchLinePositions(line.name, { apiKey: settings.apiKey });
  } catch {
    // 조회에 실패해도 이미 예약해 둔 예측 알림은 그대로 살아 있다.
    return { trip, progress: resolveProgress(plan, trip.state.lastStation), alerts: [], stale: true };
  }

  const result = tickTrip(plan, trip.state, trains, now);

  for (const alert of result.alerts) {
    await sendAlert(alert);
  }

  if (result.state.finished) {
    await cancelPredictedAlerts();
    await clearOngoing();
    await saveTrip(null);
    return { trip: null, progress: result.progress, alerts: result.alerts, stale: result.stale };
  }

  const ongoing = formatOngoing(plan, result.progress);
  await showOngoing(ongoing.title, ongoing.body);
  // 예약 시각을 상태에 남겨야, 앱이 잠든 사이 울린 알림을 다시 보내지 않는다.
  const state = await schedulePredictedAlerts(plan, result.progress, result.state, now);
  const nextTrip: StoredTrip = { plan, state };
  await saveTrip(nextTrip);

  return { trip: nextTrip, progress: result.progress, alerts: result.alerts, stale: result.stale };
}

/**
 * 앞으로 울릴 알림을 예측 시각에 예약한다.
 * 매번 기존 예약을 지우고 새로 잡아 최신 위치로 시각을 보정한다.
 */
export async function schedulePredictedAlerts(
  plan: TripPlan,
  progress: TripProgress,
  state: TripRuntimeState,
  now = Date.now(),
): Promise<TripRuntimeState> {
  await cancelPredictedAlerts();
  const predicted = predictAlerts(plan, progress, state, now).filter(
    (item) => item.secondsFromNow >= 5,
  );
  for (const item of predicted) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title:
          item.stage === 'arrived'
            ? `${plan.destination} 도착`
            : item.stage === 'nextStop'
              ? '다음 역에서 내리세요'
              : `${plan.destination}까지 ${plan.alertBeforeStops}정거장`,
        body:
          item.stage === 'arrived'
            ? '이번 역에서 내리세요!'
            : item.stage === 'nextStop'
              ? `다음 역이 ${plan.destination}입니다.`
              : '내릴 준비를 해주세요.',
        sound: true,
        interruptionLevel: 'timeSensitive',
        data: { [PREDICTED_MARKER]: true, stage: item.stage, planId: plan.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: item.secondsFromNow,
      },
    });
  }
  return withPredictedSchedule(state, predicted);
}

/** 예측으로 잡아둔 알림만 골라 취소한다. */
export async function cancelPredictedAlerts(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  for (const item of scheduled) {
    if (item.content.data?.[PREDICTED_MARKER]) {
      await Notifications.cancelScheduledNotificationAsync(item.identifier).catch(() => undefined);
    }
  }
}
