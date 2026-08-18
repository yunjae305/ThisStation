import {
  SubwayApiError,
  fetchLinePositions,
  fetchStationArrivals,
  normalizeArrival,
  normalizePosition,
  parseDirection,
  parseReceivedAt,
  parseTrainStatus,
} from '../src/api/seoulSubway';
import type { RawArrival, RawPosition } from '../src/api/types';

const rawPosition: RawPosition = {
  subwayId: '1001',
  subwayNm: '1호선',
  statnId: '1001000131',
  statnNm: '종각',
  trainNo: '1601',
  lastRecptnDt: '20260819',
  recptnDt: '2026-08-19 08:15:13',
  updnLine: '1',
  statnTid: '1001000152',
  statnTnm: '부평',
  trainSttus: '2',
  directAt: '0',
  lstcarAt: '0',
};

const rawArrival: RawArrival = {
  subwayId: '1001',
  updnLine: '상행',
  trainLineNm: '동두천행 - 시청방면',
  statnFid: '1001000134',
  statnTid: '1001000132',
  statnId: '1001000133',
  statnNm: '서울',
  barvlDt: '180',
  btrainNo: '0028',
  bstatnNm: '동두천',
  btrainSttus: '급행',
  arvlMsg2: '서울 도착',
  arvlMsg3: '서울',
  arvlCd: '1',
  lstcarAt: '0',
  recptnDt: '2026-08-19 08:13:15',
  ordkey: '01000동두천0',
};

function mockFetch(body: unknown, ok = true) {
  return jest.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body })) as unknown as typeof fetch;
}

describe('필드 해석', () => {
  it('상/하행 코드를 방향으로 바꾼다', () => {
    expect(parseDirection('0')).toBe('up');
    expect(parseDirection('1')).toBe('down');
    expect(parseDirection('상행')).toBe('up');
    expect(parseDirection('외선')).toBe('down');
  });

  it('열차 상태 코드를 해석한다', () => {
    expect(parseTrainStatus('0')).toBe('approaching');
    expect(parseTrainStatus('1')).toBe('arrived');
    expect(parseTrainStatus('2')).toBe('departed');
    expect(parseTrainStatus('3')).toBe('leftPrevious');
    expect(parseTrainStatus('9')).toBe('running');
  });

  it('KST 수신 시각을 epoch로 바꾼다', () => {
    expect(parseReceivedAt('2026-08-19 08:15:13')).toBe(Date.UTC(2026, 7, 18, 23, 15, 13));
  });

  it('형식이 어긋나면 현재 시각으로 둔다', () => {
    expect(parseReceivedAt('이상한 값', 1234)).toBe(1234);
    expect(parseReceivedAt(undefined, 1234)).toBe(1234);
  });
});

describe('응답 정규화', () => {
  it('열차 위치를 앱 모델로 바꾼다', () => {
    const position = normalizePosition(rawPosition);
    expect(position).toMatchObject({
      lineId: '1001',
      trainNo: '1601',
      stationName: '종각',
      terminalName: '부평',
      direction: 'down',
      status: 'departed',
      express: false,
      lastTrain: false,
    });
  });

  it('도착정보를 앱 모델로 바꾼다', () => {
    const arrival = normalizeArrival(rawArrival);
    expect(arrival).toMatchObject({
      stationName: '서울',
      direction: 'up',
      terminalName: '동두천',
      trainNo: '0028',
      etaSeconds: 180,
      express: true,
    });
  });

  it('도착 예정 0초는 미상으로 둔다', () => {
    expect(normalizeArrival({ ...rawArrival, barvlDt: '0' }).etaSeconds).toBeNull();
  });
});

describe('조회', () => {
  it('정상 응답을 정규화해서 돌려준다', async () => {
    const fetchImpl = mockFetch({
      errorMessage: { status: 200, code: 'INFO-000', message: '정상 처리되었습니다.', total: 1 },
      realtimePositionList: [rawPosition],
    });
    const positions = await fetchLinePositions('1호선', { fetchImpl });
    expect(positions).toHaveLength(1);
    expect(positions[0].stationName).toBe('종각');
  });

  it('결과가 없는 코드는 빈 배열로 다룬다', async () => {
    const fetchImpl = mockFetch({
      errorMessage: { status: 200, code: 'INFO-200', message: '해당하는 데이터가 없습니다.', total: 0 },
    });
    await expect(fetchStationArrivals('서울', { fetchImpl })).resolves.toEqual([]);
  });

  it('오류 코드는 예외로 던진다', async () => {
    const fetchImpl = mockFetch({
      errorMessage: { status: 500, code: 'ERROR-337', message: '요청인증키가 유효하지 않습니다.', total: 0 },
    });
    await expect(fetchLinePositions('1호선', { fetchImpl })).rejects.toBeInstanceOf(SubwayApiError);
  });

  it('행 수 제한(ERROR-336)이면 sample 키 한도로 다시 부른다', async () => {
    const calls: string[] = [];
    const fetchImpl = jest.fn(async (url: string) => {
      calls.push(url);
      if (calls.length === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ errorMessage: { code: 'ERROR-336', message: '행 수 초과', status: 500, total: 0 } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          errorMessage: { code: 'INFO-000', message: 'ok', status: 200, total: 1 },
          realtimePositionList: [rawPosition],
        }),
      };
    }) as unknown as typeof fetch;

    const positions = await fetchLinePositions('1호선', { fetchImpl });
    expect(positions).toHaveLength(1);
    expect(calls[0]).toContain('/0/300/');
    expect(calls[1]).toContain('/0/5/');
  });

  it('HTTP 오류도 예외로 던진다', async () => {
    const fetchImpl = mockFetch({}, false);
    await expect(fetchLinePositions('1호선', { fetchImpl })).rejects.toBeInstanceOf(SubwayApiError);
  });
});
