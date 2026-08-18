import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { TripAlert } from '../domain/trip';

export const ONGOING_CHANNEL = 'trip-ongoing';
export const ALERT_CHANNEL = 'trip-alert';
/** 진행 상황 알림은 하나만 유지하고 계속 갱신한다. */
export const ONGOING_NOTIFICATION_ID = 'thisstation-ongoing';

let handlerInstalled = false;

/** 앱이 떠 있어도 알림이 보이도록 핸들러와 안드로이드 채널을 준비한다. */
export async function prepareNotifications(): Promise<void> {
  if (!handlerInstalled) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    handlerInstalled = true;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ONGOING_CHANNEL, {
      name: '승차 중 안내',
      importance: Notifications.AndroidImportance.LOW,
      sound: null,
      vibrationPattern: [0],
      enableVibrate: false,
      showBadge: false,
    });
    await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
      name: '하차 알림',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 300, 150, 300],
      enableVibrate: true,
      showBadge: false,
    });
  }
}

/** 알림 권한을 확인하고 필요하면 요청한다. */
export async function ensureNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return requested.granted;
}

/** 승차 중 상시 표시되는 안내를 갱신한다(소리 없음). */
export async function showOngoing(title: string, body: string): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: ONGOING_NOTIFICATION_ID,
    content: {
      title,
      body,
      sound: false,
      sticky: true,
      autoDismiss: false,
      priority: Notifications.AndroidNotificationPriority.LOW,
      ...(Platform.OS === 'android' ? { channelId: ONGOING_CHANNEL } : {}),
    },
    trigger: null,
  });
}

export async function clearOngoing(): Promise<void> {
  await Notifications.dismissNotificationAsync(ONGOING_NOTIFICATION_ID).catch(() => undefined);
  await Notifications.cancelScheduledNotificationAsync(ONGOING_NOTIFICATION_ID).catch(() => undefined);
}

/** 하차 준비/하차 같은 중요한 단계 알림을 보낸다. */
export async function sendAlert(alert: TripAlert): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: alert.title,
      body: alert.body,
      sound: alert.critical,
      interruptionLevel: alert.critical ? 'timeSensitive' : 'active',
      priority: alert.critical
        ? Notifications.AndroidNotificationPriority.MAX
        : Notifications.AndroidNotificationPriority.DEFAULT,
      ...(Platform.OS === 'android' ? { channelId: alert.critical ? ALERT_CHANNEL : ONGOING_CHANNEL } : {}),
    },
    trigger: null,
  });
}
