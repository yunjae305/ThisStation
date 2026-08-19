import { Platform } from 'react-native';
import { ExtensionStorage } from '@bacons/apple-targets';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { fetchStationArrivals } from '../api/seoulSubway';
import type { StationRef } from '../storage/prefs';
import { BoardWidget } from './BoardWidget';
import { WIDGET_NAME } from './androidHandler';
import { WIDGET_CONFIG_KEY, buildWidgetConfig, buildWidgetSnapshot } from './snapshot';

/**
 * iOS 위젯과 앱이 공유하는 App Group.
 * app.json 의 ios.entitlements 및 위젯 타깃 설정과 값이 같아야 한다.
 */
export const APP_GROUP = 'group.com.yunjae305.thisstation.widget';

const iosStorage = Platform.OS === 'ios' ? new ExtensionStorage(APP_GROUP) : null;

/**
 * 위젯이 볼 역 정보를 갱신하고 즉시 다시 그리도록 요청한다.
 * 기본 역이나 API 키가 바뀔 때마다 호출한다.
 */
export async function syncWidget(home: StationRef | null, apiKey: string): Promise<void> {
  const config = home ? buildWidgetConfig(home, apiKey) : null;

  if (Platform.OS === 'ios') {
    if (config) iosStorage?.set(WIDGET_CONFIG_KEY, JSON.stringify(config));
    else iosStorage?.remove(WIDGET_CONFIG_KEY);
    ExtensionStorage.reloadWidget();
    return;
  }

  if (Platform.OS !== 'android') return;

  await requestWidgetUpdate({
    widgetName: WIDGET_NAME,
    renderWidget: async () => {
      if (!config) return <BoardWidget snapshot={null} message="앱에서 역을 선택해주세요" />;
      try {
        const arrivals = await fetchStationArrivals(config.station, { apiKey: config.apiKey });
        return <BoardWidget snapshot={buildWidgetSnapshot(config, arrivals)} />;
      } catch {
        return <BoardWidget snapshot={null} message="실시간 정보를 불러오지 못했어요" />;
      }
    },
    // 홈 화면에 위젯이 없으면 아무 것도 하지 않는다.
    widgetNotFound: () => undefined,
  });
}
