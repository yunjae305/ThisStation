import type { StationArrival } from '../src/api/types';
import {
  buildWidgetConfig,
  buildWidgetSnapshot,
  summarizeTrack,
} from '../src/widget/snapshot';

const config = buildWidgetConfig({ lineId: '1009', station: '신논현' }, 'test-key')!;

function arrival(partial: Partial<StationArrival>): StationArrival {
  return {
    lineId: '1009',
    stationName: '신논현',
    direction: 'down',
    lineLabel: '',
    terminalName: '중앙보훈병원',
    trainNo: '9001',
    etaSeconds: 120,
    message: '전역 진입',
    positionMessage: '사평',
    express: false,
    lastTrain: false,
    receivedAt: 0,
    ...partial,
  };
}

describe('위젯 설정', () => {
  it('중심역과 계통 전체를 담는다', () => {
    expect(config.lineName).toBe('9호선');
    expect(config.station).toBe('신논현');
    expect(config.sequence[config.centerIndex]).toBe('신논현');
    expect(config.apiKey).toBe('test-key');
  });

  it('노선에 없는 역이면 만들 수 없다', () => {
    expect(buildWidgetConfig({ lineId: '1009', station: '수원' }, '')).toBeNull();
    expect(buildWidgetConfig({ lineId: '9999', station: '신논현' }, '')).toBeNull();
  });
});

describe('위젯 스냅샷', () => {
  it('앱 전광판과 같은 칸 구성을 만든다', () => {
    const snapshot = buildWidgetSnapshot(config, []);
    expect(snapshot.forward.stations).toEqual(['고속터미널', '사평', '신논현']);
    expect(snapshot.forward.centerSlot).toBe(2);
    expect(snapshot.backward.stations).toEqual(['신논현', '언주', '선정릉']);
    expect(snapshot.backward.centerSlot).toBe(0);
  });

  it('종착역으로 방향을 갈라 담는다', () => {
    const snapshot = buildWidgetSnapshot(config, [
      arrival({ terminalName: '중앙보훈병원', positionMessage: '사평' }),
      arrival({ terminalName: '개화', positionMessage: '언주' }),
    ]);
    expect(snapshot.forward.trains).toHaveLength(1);
    expect(snapshot.backward.trains).toHaveLength(1);
  });

  it('열차가 있는 역을 칸 인덱스로 바꾼다', () => {
    const snapshot = buildWidgetSnapshot(config, [
      arrival({ positionMessage: '사평' }),
      arrival({ positionMessage: '고속터미널' }),
    ]);
    expect(snapshot.forward.trains.map((t) => t.slotIndex)).toEqual([1, 0]);
  });

  it('칸 밖의 열차는 위치를 비운다', () => {
    const snapshot = buildWidgetSnapshot(config, [arrival({ positionMessage: '동작' })]);
    expect(snapshot.forward.trains[0].slotIndex).toBeNull();
  });

  it('도착이 빠른 열차부터 정렬한다', () => {
    const snapshot = buildWidgetSnapshot(config, [
      arrival({ etaSeconds: 300, positionMessage: '고속터미널' }),
      arrival({ etaSeconds: 60, positionMessage: '사평' }),
    ]);
    expect(snapshot.forward.trains.map((t) => t.etaSeconds)).toEqual([60, 300]);
  });

  it('다른 노선의 도착정보는 걸러낸다', () => {
    const snapshot = buildWidgetSnapshot(config, [arrival({ lineId: '1077' })]);
    expect(snapshot.forward.trains).toHaveLength(0);
  });

  it('한 줄 요약 문구를 만든다', () => {
    const snapshot = buildWidgetSnapshot(config, [arrival({ etaSeconds: 180 })]);
    expect(summarizeTrack(snapshot.forward)).toBe('3분 · 중앙보훈병원행');
    expect(summarizeTrack(snapshot.backward)).toBe('열차 정보 없음');
  });
});
