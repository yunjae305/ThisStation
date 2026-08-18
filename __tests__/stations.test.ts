import {
  LINES,
  countStops,
  findPath,
  getLinesForStation,
  getStationNames,
  hasStation,
  resolveStationName,
  searchStations,
} from '../src/domain/stations';

describe('노선/역 데이터셋', () => {
  it('모든 노선에 역 목록이 있다', () => {
    for (const line of LINES) {
      expect(getStationNames(line.id).length).toBeGreaterThan(5);
    }
  });

  it('환승역은 여러 노선에 속한다', () => {
    expect(getLinesForStation('왕십리').map((l) => l.name).sort()).toEqual(
      ['2호선', '5호선', '경의중앙선', '수인분당선'].sort(),
    );
  });

  it('역 검색은 앞부분 일치를 먼저 돌려준다', () => {
    const results = searchStations('신논');
    expect(results[0].station).toBe('신논현');
  });
});

describe('경로 탐색', () => {
  it('같은 계통에서 정거장 수를 센다', () => {
    // 9호선 신논현 → 고속터미널: 신논현-사평-고속터미널
    expect(countStops('1009', '신논현', '고속터미널')).toBe(2);
  });

  it('지선으로 갈라지는 경로도 찾는다', () => {
    // 5호선 강동에서 마천 지선으로 분기
    const path = findPath('1005', '강동', '마천');
    expect(path).toEqual(['강동', '둔촌동', '올림픽공원', '방이', '오금', '개롱', '거여', '마천']);
  });

  it('본선과 지선을 넘나드는 경로를 잇는다', () => {
    // 2호선 본선 → 성수지선
    const path = findPath('1002', '건대입구', '용답');
    expect(path).toEqual(['건대입구', '성수', '용답']);
  });

  it('순환선에서는 짧은 쪽으로 돈다', () => {
    // 2호선 시청 → 충정로는 반시계 방향이 한 정거장
    expect(countStops('1002', '시청', '충정로')).toBe(1);
  });

  it('노선에 없는 역이면 경로가 없다', () => {
    expect(findPath('1009', '신논현', '수원')).toBeNull();
  });

  it('1호선 급행 분기(구로 이후 경부선)를 잇는다', () => {
    expect(countStops('1001', '구로', '가산디지털단지')).toBe(1);
    expect(countStops('1001', '서울', '인천')).toBe(28);
  });
});

describe('역명 정규화', () => {
  it('병기역명 괄호를 떼어 표준 역명으로 맞춘다', () => {
    expect(resolveStationName('1008', '천호(풍납토성)')).toBe('천호');
    expect(resolveStationName('1006', '월드컵경기장(성산)')).toBe('월드컵경기장');
    expect(resolveStationName('1005', '올림픽공원(한국체대)')).toBe('올림픽공원');
  });

  it('운행 정보가 붙은 종착역명을 처리한다', () => {
    expect(resolveStationName('1002', '성수종착')).toBe('성수');
    expect(resolveStationName('1006', '응암순환(상선)')).toBe('응암');
    expect(resolveStationName('1006', '응암(하선-종착)')).toBe('응암');
  });

  it('공백 표기 차이를 흡수한다', () => {
    expect(resolveStationName('1092', '4.19 민주묘지')).toBe('4.19민주묘지');
  });

  it('괄호가 역명의 일부인 역은 그대로 둔다', () => {
    expect(resolveStationName('1004', '총신대입구(이수)')).toBe('총신대입구(이수)');
    expect(resolveStationName('1063', '신촌(경의중앙선)')).toBe('신촌(경의중앙선)');
  });

  it('다른 노선의 실제 역명을 별칭이 덮어쓰지 않는다', () => {
    // 서해선에는 '신천'역이 실제로 있고, 2호선 '신천'은 잠실새내로 개명되었다.
    expect(resolveStationName('1093', '신천')).toBe('신천');
    expect(resolveStationName('1002', '신천')).toBe('잠실새내');
    expect(hasStation('1093', '신천')).toBe(true);
  });

  it('알 수 없는 역명은 그대로 돌려준다', () => {
    expect(resolveStationName('1009', '없는역')).toBe('없는역');
  });
});
