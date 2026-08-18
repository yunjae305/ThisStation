import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { runTripTick } from './tripTracker';

export const TRIP_TASK = 'thisstation-trip-tracking';

// 모듈이 로드되는 시점에 태스크 정의가 등록되어 있어야 한다.
TaskManager.defineTask(TRIP_TASK, async () => {
  try {
    await runTripTick();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/**
 * 백그라운드 추적을 등록한다.
 *
 * OS가 실행 시점을 정하므로(iOS는 보통 15분 이상 간격) 정거장 단위 알림은
 * tripTracker 가 미리 예약해 두는 예측 알림이 책임지고,
 * 이 태스크는 그 예측을 실제 위치로 보정하는 역할을 한다.
 */
export async function registerTripTask(): Promise<void> {
  const registered = await TaskManager.isTaskRegisteredAsync(TRIP_TASK);
  if (registered) return;
  await BackgroundTask.registerTaskAsync(TRIP_TASK, { minimumInterval: 15 });
}

export async function unregisterTripTask(): Promise<void> {
  const registered = await TaskManager.isTaskRegisteredAsync(TRIP_TASK);
  if (registered) await BackgroundTask.unregisterTaskAsync(TRIP_TASK);
}
