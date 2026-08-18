/** 서울열린데이터광장 지하철 실시간 API 응답 타입. */

/** 실시간 열차 위치 (realtimePosition) 원본 레코드. */
export interface RawPosition {
  subwayId: string;
  subwayNm: string | null;
  statnId: string;
  statnNm: string;
  trainNo: string;
  lastRecptnDt: string;
  recptnDt: string;
  /** "0" 상행/내선, "1" 하행/외선 */
  updnLine: string;
  statnTid: string;
  /** 종착역명 */
  statnTnm: string;
  /** "0" 진입, "1" 도착, "2" 출발, "3" 전역출발 */
  trainSttus: string;
  /** "1" 급행 */
  directAt: string;
  /** "1" 막차 */
  lstcarAt: string;
}

/** 실시간 도착정보 (realtimeStationArrival) 원본 레코드. */
export interface RawArrival {
  subwayId: string;
  updnLine: string;
  trainLineNm: string;
  /** 이전역 ID */
  statnFid: string;
  /** 다음역 ID */
  statnTid: string;
  statnId: string;
  statnNm: string;
  /** 도착 예정 시간(초). "0"이면 즉시/도착 */
  barvlDt: string;
  btrainNo: string;
  bstatnNm: string;
  btrainSttus: string;
  /** 첫번째 도착 메시지 (예: "전역 진입") */
  arvlMsg2: string;
  /** 두번째 도착 메시지 (도착역 기준 현재 위치) */
  arvlMsg3: string;
  /** 0 진입, 1 도착, 2 출발, 3 전역출발, 4 전역진입, 5 전역도착, 99 운행중 */
  arvlCd: string;
  lstcarAt: string;
  recptnDt: string;
  ordkey: string;
}

export interface ApiErrorMessage {
  status: number;
  code: string;
  message: string;
  total: number;
}

export interface PositionResponse {
  errorMessage?: ApiErrorMessage;
  realtimePositionList?: RawPosition[];
  status?: number;
  code?: string;
  message?: string;
}

export interface ArrivalResponse {
  errorMessage?: ApiErrorMessage;
  realtimeArrivalList?: RawArrival[];
  status?: number;
  code?: string;
  message?: string;
}

/** 앱 내부에서 사용하는 정규화된 열차 위치. */
export interface TrainPosition {
  lineId: string;
  trainNo: string;
  stationName: string;
  stationId: string;
  /** 상행/내선 = 'up', 하행/외선 = 'down' */
  direction: Direction;
  /** 종착역 */
  terminalName: string;
  status: TrainStatus;
  express: boolean;
  lastTrain: boolean;
  /** 수신 시각 (epoch ms) */
  receivedAt: number;
}

export type Direction = 'up' | 'down';

export type TrainStatus = 'approaching' | 'arrived' | 'departed' | 'leftPrevious' | 'running';

/** 앱 내부에서 사용하는 정규화된 도착 정보. */
export interface StationArrival {
  lineId: string;
  stationName: string;
  direction: Direction;
  /** "동두천행 - 시청방면" */
  lineLabel: string;
  terminalName: string;
  trainNo: string;
  /** 도착까지 남은 초. 알 수 없으면 null */
  etaSeconds: number | null;
  message: string;
  positionMessage: string;
  express: boolean;
  lastTrain: boolean;
  receivedAt: number;
}
