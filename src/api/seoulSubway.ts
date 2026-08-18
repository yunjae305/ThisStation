import type {
  ArrivalResponse,
  Direction,
  PositionResponse,
  RawArrival,
  RawPosition,
  StationArrival,
  TrainPosition,
  TrainStatus,
} from './types';
import { resolveStationName } from '../domain/stations';

const BASE_URL = 'http://swopenapi.seoul.go.kr/api/subway';

/**
 * 서울열린데이터광장에서 발급받은 지하철 실시간 API 키.
 * 키가 없으면 포털에서 제공하는 'sample' 키로 동작하지만
 * 호출 수와 반환 행 수가 크게 제한된다.
 */
export const SAMPLE_KEY = 'sample';

export class SubwayApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = 'SubwayApiError';
  }
}

/** 결과가 0건일 때 API가 반환하는 코드 (운행 종료 시각 등). */
const EMPTY_CODES = new Set(['INFO-200']);

export function parseDirection(updnLine: string): Direction {
  // "0" 상행/내선, "1" 하행/외선. 문자열로 "상행"/"하행"이 오는 경우도 있다.
  if (updnLine === '1' || updnLine === '하행' || updnLine === '외선') return 'down';
  return 'up';
}

export function parseTrainStatus(trainSttus: string): TrainStatus {
  switch (trainSttus) {
    case '0':
      return 'approaching';
    case '1':
      return 'arrived';
    case '2':
      return 'departed';
    case '3':
      return 'leftPrevious';
    default:
      return 'running';
  }
}

/** "2026-08-19 08:15:14" 형태의 수신 시각을 epoch ms 로 변환한다. */
export function parseReceivedAt(recptnDt: string | undefined, now = Date.now()): number {
  if (!recptnDt) return now;
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(recptnDt.trim());
  if (!m) return now;
  const [, y, mo, d, h, mi, s] = m;
  // API 시각은 KST(UTC+9) 기준이다.
  return Date.UTC(+y, +mo - 1, +d, +h - 9, +mi, +s);
}

export function normalizePosition(raw: RawPosition, now = Date.now()): TrainPosition {
  return {
    lineId: raw.subwayId,
    trainNo: raw.trainNo,
    stationName: resolveStationName(raw.subwayId, raw.statnNm),
    stationId: raw.statnId,
    direction: parseDirection(raw.updnLine),
    terminalName: resolveStationName(raw.subwayId, raw.statnTnm ?? ''),
    status: parseTrainStatus(raw.trainSttus),
    express: raw.directAt === '1' || raw.directAt === '7',
    lastTrain: raw.lstcarAt === '1',
    receivedAt: parseReceivedAt(raw.recptnDt, now),
  };
}

export function normalizeArrival(raw: RawArrival, now = Date.now()): StationArrival {
  const eta = Number.parseInt(raw.barvlDt ?? '', 10);
  return {
    lineId: raw.subwayId,
    stationName: resolveStationName(raw.subwayId, raw.statnNm),
    direction: parseDirection(raw.updnLine),
    lineLabel: raw.trainLineNm ?? '',
    terminalName: resolveStationName(raw.subwayId, raw.bstatnNm ?? ''),
    trainNo: raw.btrainNo ?? '',
    etaSeconds: Number.isFinite(eta) && eta > 0 ? eta : null,
    message: raw.arvlMsg2 ?? '',
    positionMessage: raw.arvlMsg3 ?? '',
    express: raw.btrainSttus === '급행',
    lastTrain: raw.lstcarAt === '1',
    receivedAt: parseReceivedAt(raw.recptnDt, now),
  };
}

interface FetchOptions {
  apiKey?: string;
  signal?: AbortSignal;
  /** 테스트/위젯에서 주입 가능한 fetch 구현 */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function requestJson<T>(url: string, options: FetchOptions): Promise<T> {
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    const res = await doFetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new SubwayApiError(`HTTP ${res.status}`, `HTTP-${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function assertOk(body: { errorMessage?: { code: string; message: string }; code?: string; message?: string }) {
  const code = body.errorMessage?.code ?? body.code;
  const message = body.errorMessage?.message ?? body.message ?? '알 수 없는 오류';
  if (!code) return;
  if (code === 'INFO-000') return;
  if (EMPTY_CODES.has(code)) return;
  throw new SubwayApiError(message, code);
}

/** 'sample' 키는 한 번에 5행까지만 돌려주고 ERROR-336 을 낸다. */
const ROW_LIMIT_CODE = 'ERROR-336';
const SAMPLE_ROWS = 5;

async function withRowFallback<T>(
  request: (rows: number) => Promise<T>,
  rows: number,
): Promise<T> {
  try {
    return await request(rows);
  } catch (err) {
    if (err instanceof SubwayApiError && err.code === ROW_LIMIT_CODE) {
      return request(SAMPLE_ROWS);
    }
    throw err;
  }
}

/** 노선 전체의 실시간 열차 위치를 조회한다. */
export async function fetchLinePositions(
  lineName: string,
  options: FetchOptions = {},
): Promise<TrainPosition[]> {
  const key = options.apiKey || SAMPLE_KEY;
  const body = await withRowFallback(async (rows) => {
    const url = `${BASE_URL}/${encodeURIComponent(key)}/json/realtimePosition/0/${rows}/${encodeURIComponent(lineName)}`;
    const res = await requestJson<PositionResponse>(url, options);
    assertOk(res);
    return res;
  }, 300);
  const now = Date.now();
  return (body.realtimePositionList ?? []).map((raw) => normalizePosition(raw, now));
}

/** 특정 역의 실시간 도착 정보를 조회한다. 환승역이면 여러 노선이 함께 반환된다. */
export async function fetchStationArrivals(
  stationName: string,
  options: FetchOptions = {},
): Promise<StationArrival[]> {
  const key = options.apiKey || SAMPLE_KEY;
  const body = await withRowFallback(async (rows) => {
    const url = `${BASE_URL}/${encodeURIComponent(key)}/json/realtimeStationArrival/0/${rows}/${encodeURIComponent(stationName)}`;
    const res = await requestJson<ArrivalResponse>(url, options);
    assertOk(res);
    return res;
  }, 20);
  const now = Date.now();
  return (body.realtimeArrivalList ?? []).map((raw) => normalizeArrival(raw, now));
}
