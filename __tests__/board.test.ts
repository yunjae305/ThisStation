import type { TrainPosition } from '../src/api/types';
import {
  buildBoard,
  formatEta,
  learnDirectionSigns,
  statusOffset,
  trackSlots,
} from '../src/domain/board';
import { getSequences } from '../src/domain/stations';

const line9 = getSequences('1009')[0];

function train(partial: Partial<TrainPosition> & { stationName: string; terminalName: string }): TrainPosition {
  return {
    lineId: '1009',
    trainNo: partial.trainNo ?? '9001',
    stationId: '',
    direction: partial.direction ?? 'down',
    status: partial.status ?? 'arrived',
    express: partial.express ?? false,
    lastTrain: partial.lastTrain ?? false,
    receivedAt: 0,
    ...partial,
  };
}

describe('트랙 칸 구성', () => {
  it('열차가 지나온 뒤쪽 역들과 중심역으로 이루어진다', () => {
    // 중앙보훈병원 방면(인덱스 증가)은 고속터미널 쪽에서 신논현으로 접근한다.
    expect(trackSlots(line9, '신논현', 1, 2).map((s) => s.station)).toEqual([
      '고속터미널',
      '사평',
      '신논현',
    ]);
    // 개화 방면(인덱스 감소)은 선정릉 쪽에서 신논현으로 접근한다.
    expect(trackSlots(line9, '신논현', -1, 2).map((s) => s.station)).toEqual([
      '신논현',
      '언주',
      '선정릉',
    ]);
  });

  it('중심역은 진행 방향의 끝 칸에 놓인다', () => {
    expect(trackSlots(line9, '신논현', 1, 2).at(-1)?.isCenter).toBe(true);
    expect(trackSlots(line9, '신논현', -1, 2)[0].isCenter).toBe(true);
  });

  it('노선 끝단에서는 칸 수가 줄어든다', () => {
    expect(trackSlots(line9, '개화', 1, 2).map((s) => s.station)).toEqual(['개화']);
    expect(trackSlots(line9, '김포공항', 1, 2).map((s) => s.station)).toEqual(['개화', '김포공항']);
  });
});

describe('열차 위치 보정', () => {
  it('출발한 열차는 다음 역 쪽으로 반 칸 이동한다', () => {
    expect(statusOffset('departed', 1)).toBe(0.5);
    expect(statusOffset('departed', -1)).toBe(-0.5);
  });

  it('전역출발 열차는 표시역 직전에 놓인다', () => {
    expect(statusOffset('leftPrevious', 1)).toBe(-0.5);
    expect(statusOffset('leftPrevious', -1)).toBe(0.5);
  });

  it('도착/진입 열차는 역 위에 놓인다', () => {
    expect(statusOffset('arrived', 1)).toBe(0);
    expect(statusOffset('approaching', -1)).toBe(0);
  });
});

describe('방향 학습', () => {
  it('종착역 위치로부터 상/하행 부호를 배운다', () => {
    const signs = learnDirectionSigns(line9, [
      train({ stationName: '사평', terminalName: '중앙보훈병원', direction: 'down' }),
      train({ stationName: '언주', terminalName: '개화', direction: 'up' }),
    ]);
    expect(signs.down).toBe(1);
    expect(signs.up).toBe(-1);
  });

  it('표본이 없으면 서울 지하철 관례를 따른다', () => {
    expect(learnDirectionSigns(line9, [])).toEqual({ up: -1, down: 1 });
  });
});

describe('전광판 모델', () => {
  const trains = [
    train({ trainNo: 'A', stationName: '사평', terminalName: '중앙보훈병원', status: 'departed' }),
    train({ trainNo: 'B', stationName: '언주', terminalName: '개화', status: 'arrived' }),
    train({ trainNo: 'C', stationName: 'olympic' as string, terminalName: '개화' }),
  ];

  it('방향별로 열차를 나눠 담는다', () => {
    const board = buildBoard({ lineId: '1009', center: '신논현', trains, radius: 2 })!;
    expect(board.forward.markers.map((m) => m.trainNo)).toEqual(['A']);
    expect(board.backward.markers.map((m) => m.trainNo)).toEqual(['B']);
  });

  it('방면 안내 문구를 만든다', () => {
    const board = buildBoard({ lineId: '1009', center: '신논현', trains, radius: 2 })!;
    expect(board.forward.label).toBe('중앙보훈병원 방면');
    expect(board.backward.label).toBe('개화 방면');
    expect(board.forward.movesRight).toBe(true);
    expect(board.backward.movesRight).toBe(false);
  });

  it('남은 정거장 수를 센다', () => {
    const board = buildBoard({ lineId: '1009', center: '신논현', trains, radius: 2 })!;
    // 사평 출발 → 신논현까지 반 칸 남음(반올림하여 1정거장 이내)
    expect(board.forward.markers[0].stopsAway).toBe(1);
    expect(board.backward.markers[0].stopsAway).toBe(1);
  });

  it('트랙 범위를 벗어난 열차는 표시하지 않는다', () => {
    const board = buildBoard({
      lineId: '1009',
      center: '신논현',
      trains: [train({ trainNo: 'Z', stationName: '가양', terminalName: '중앙보훈병원' })],
      radius: 2,
    })!;
    expect(board.forward.markers).toHaveLength(0);
  });

  it('다른 노선 열차는 무시한다', () => {
    const board = buildBoard({
      lineId: '1009',
      center: '신논현',
      trains: [train({ trainNo: 'X', lineId: '1002', stationName: '사평', terminalName: '중앙보훈병원' })],
      radius: 2,
    })!;
    expect(board.forward.markers).toHaveLength(0);
  });

  it('노선에 없는 역이면 만들 수 없다', () => {
    expect(buildBoard({ lineId: '1009', center: '수원', trains: [] })).toBeNull();
  });
});

describe('도착 문구', () => {
  it.each([
    [null, ''],
    [0, '곧 도착'],
    [25, '곧 도착'],
    [60, '1분'],
    [200, '3분'],
  ])('%s초 → "%s"', (seconds, expected) => {
    expect(formatEta(seconds as number | null)).toBe(expected);
  });
});
