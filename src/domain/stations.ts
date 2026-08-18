import linesData from '../data/lines.json';
import stationsData from '../data/stations.json';

export interface LineMeta {
  id: string;
  name: string;
  short: string;
  color: string;
  textColor: string;
}

export interface LineSequence {
  id: string;
  label: string;
  loop?: boolean;
  stations: string[];
}

export interface LineStations {
  lineId: string;
  sequences: LineSequence[];
}

export const LINES: LineMeta[] = linesData as LineMeta[];

const LINE_STATIONS: LineStations[] = (stationsData as { lines: LineStations[] }).lines;

const lineById = new Map(LINES.map((l) => [l.id, l]));
const lineByName = new Map(LINES.map((l) => [l.name, l]));
const stationsByLine = new Map(LINE_STATIONS.map((l) => [l.lineId, l]));

export const DATA_VERSION: string = (stationsData as { version: string }).version;

const ALIASES: Record<string, Record<string, string>> =
  (stationsData as { aliases?: Record<string, Record<string, string>> }).aliases ?? {};

/** 비교용 키. API는 "4.19 민주묘지"처럼 공백이 섞인 표기를 돌려주기도 한다. */
function nameKey(name: string): string {
  return name.replace(/\s+/g, '');
}

/** "천호(풍납토성)" → "천호" 처럼 병기역명 괄호를 떼어낸다. */
function stripSuffix(name: string): string {
  return name.replace(/\([^()]*\)\s*$/, '').trim();
}

const keyIndexByLine = new Map<string, Map<string, string>>();

function getKeyIndex(lineId: string): Map<string, string> {
  const cached = keyIndexByLine.get(lineId);
  if (cached) return cached;
  const index = new Map<string, string>();
  for (const seq of getSequences(lineId)) {
    for (const name of seq.stations) index.set(nameKey(name), name);
  }
  keyIndexByLine.set(lineId, index);
  return index;
}

/**
 * 실시간 API가 돌려준 역명을 데이터셋의 표준 역명으로 맞춘다.
 *
 * API는 같은 역을 "월드컵경기장(성산)", "응암(하선-종착)", "성수종착" 처럼
 * 병기역명·운행정보가 붙은 형태로 돌려주는 경우가 있다.
 * 매칭 순서는 (1) 노선 내 정확 일치 → (2) 노선별 별칭 → (3) 괄호 제거 후 재시도 이다.
 */
export function resolveStationName(lineId: string, apiName: string): string {
  const index = getKeyIndex(lineId);
  const direct = index.get(nameKey(apiName));
  if (direct) return direct;

  const alias = ALIASES[lineId]?.[apiName] ?? ALIASES[lineId]?.[stripSuffix(apiName)];
  if (alias) {
    const resolved = index.get(nameKey(alias));
    if (resolved) return resolved;
  }

  const stripped = stripSuffix(apiName);
  if (stripped && stripped !== apiName) {
    const viaStrip = index.get(nameKey(stripped));
    if (viaStrip) return viaStrip;
  }
  return apiName;
}

export function getLine(lineId: string): LineMeta | undefined {
  return lineById.get(lineId);
}

export function getLineByName(name: string): LineMeta | undefined {
  return lineByName.get(name);
}

export function getSequences(lineId: string): LineSequence[] {
  return stationsByLine.get(lineId)?.sequences ?? [];
}

/** 해당 노선의 주 운행 계통(첫번째 sequence). 전광판 기본 표시에 사용한다. */
export function getMainSequence(lineId: string): LineSequence | undefined {
  return getSequences(lineId)[0];
}

/** 노선의 모든 역 이름을 중복 없이, 주계통 → 지선 순서로 반환한다. */
export function getStationNames(lineId: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const seq of getSequences(lineId)) {
    for (const name of seq.stations) {
      if (seen.has(name)) continue;
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

export function hasStation(lineId: string, station: string): boolean {
  return getSequences(lineId).some((seq) => seq.stations.includes(station));
}

/** 역이 속한 모든 노선 (환승 정보). */
export function getLinesForStation(station: string): LineMeta[] {
  return LINES.filter((line) => hasStation(line.id, station));
}

export interface StationSearchResult {
  station: string;
  lines: LineMeta[];
}

/** 역명 부분 일치 검색. 노선 순서 → 역 순서를 유지한다. */
export function searchStations(query: string, limit = 40): StationSearchResult[] {
  const q = query.trim();
  const results: StationSearchResult[] = [];
  const seen = new Set<string>();
  const push = (station: string) => {
    if (seen.has(station)) return;
    seen.add(station);
    results.push({ station, lines: getLinesForStation(station) });
  };
  if (!q) {
    for (const line of LINES) {
      for (const name of getStationNames(line.id)) {
        if (results.length >= limit) return results;
        push(name);
      }
    }
    return results;
  }
  // 앞부분 일치를 먼저, 그 다음 부분 일치를 채운다.
  for (const pass of [0, 1]) {
    for (const line of LINES) {
      for (const name of getStationNames(line.id)) {
        if (results.length >= limit) return results;
        const hit = pass === 0 ? name.startsWith(q) : name.includes(q);
        if (hit) push(name);
      }
    }
  }
  return results;
}

type Adjacency = Map<string, Set<string>>;

const adjacencyCache = new Map<string, Adjacency>();

/** 노선의 인접 역 그래프. 지선/순환선도 간선으로 함께 포함된다. */
export function getAdjacency(lineId: string): Adjacency {
  const cached = adjacencyCache.get(lineId);
  if (cached) return cached;
  const adj: Adjacency = new Map();
  const link = (a: string, b: string) => {
    if (a === b) return;
    if (!adj.has(a)) adj.set(a, new Set());
    adj.get(a)!.add(b);
  };
  for (const seq of getSequences(lineId)) {
    for (let i = 0; i < seq.stations.length - 1; i += 1) {
      link(seq.stations[i], seq.stations[i + 1]);
      link(seq.stations[i + 1], seq.stations[i]);
    }
  }
  adjacencyCache.set(lineId, adj);
  return adj;
}

/**
 * 같은 노선 안에서 from → to 최단 경로(정차역 배열)를 찾는다.
 * 지선 분기와 순환선을 모두 처리하며, 경로가 없으면 null.
 */
export function findPath(lineId: string, from: string, to: string): string[] | null {
  if (from === to) return [from];
  const adj = getAdjacency(lineId);
  if (!adj.has(from) || !adj.has(to)) return null;
  const prev = new Map<string, string | null>([[from, null]]);
  const queue: string[] = [from];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    for (const next of adj.get(cur) ?? []) {
      if (prev.has(next)) continue;
      prev.set(next, cur);
      if (next === to) {
        const path: string[] = [];
        let node: string | null = next;
        while (node !== null) {
          path.push(node);
          node = prev.get(node) ?? null;
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

/** 두 역 사이의 정차역 수 (경로가 없으면 null). */
export function countStops(lineId: string, from: string, to: string): number | null {
  const path = findPath(lineId, from, to);
  return path ? path.length - 1 : null;
}
