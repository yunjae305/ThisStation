import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { fetchStationArrivals } from '../api/seoulSubway';
import { loadSettings } from '../storage/prefs';
import { BoardWidget } from './BoardWidget';
import { buildWidgetConfig, buildWidgetSnapshot, type WidgetSnapshot } from './snapshot';

export const WIDGET_NAME = 'SubwayBoard';

/**
 * 안드로이드 위젯이 갱신될 때 실행되는 핸들러.
 * 앱을 열지 않아도 이 코드가 돌면서 도착정보를 직접 받아온다.
 */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction, renderWidget } = props;
  if (widgetInfo.widgetName !== WIDGET_NAME) return;

  if (widgetAction === 'WIDGET_DELETED') return;

  const settings = await loadSettings();
  if (!settings.home) {
    renderWidget(<BoardWidget snapshot={null} message="앱에서 역을 선택해주세요" />);
    return;
  }

  const config = buildWidgetConfig(settings.home, settings.apiKey);
  if (!config) {
    renderWidget(<BoardWidget snapshot={null} message="역 정보를 찾을 수 없습니다" />);
    return;
  }

  let snapshot: WidgetSnapshot;
  try {
    const arrivals = await fetchStationArrivals(config.station, { apiKey: config.apiKey });
    snapshot = buildWidgetSnapshot(config, arrivals);
  } catch {
    renderWidget(<BoardWidget snapshot={null} message="실시간 정보를 불러오지 못했어요" />);
    return;
  }

  renderWidget(<BoardWidget snapshot={snapshot} />);
}
