#!/usr/bin/env node
/**
 * 번들된 역 데이터셋(src/data/stations.json)을 실시간 API 응답과 대조한다.
 *
 *   node scripts/validate-stations.mjs [API_KEY]
 *
 * API가 돌려주는 statnNm 중 데이터셋에 없는 역명을 찾아내며,
 * 노선 개편/역명 변경을 조기에 발견하는 것이 목적이다.
 * 키를 넘기지 않으면 'sample' 키로 동작하며, 호출 제한 때문에 일부 노선은 건너뛸 수 있다.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const lines = JSON.parse(readFileSync(join(root, 'src/data/lines.json'), 'utf8'));
const stations = JSON.parse(readFileSync(join(root, 'src/data/stations.json'), 'utf8'));

const apiKey = process.argv[2] || process.env.SUBWAY_API_KEY || 'sample';
const BASE = 'http://swopenapi.seoul.go.kr/api/subway';

const byLineId = new Map(stations.lines.map((l) => [l.lineId, l]));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// src/domain/stations.ts 의 resolveStationName 과 같은 규칙.
const stripSpaces = (s) => s.replace(/\s+/g, '');
const stripParen = (s) => s.replace(/\([^()]*\)\s*$/, '').trim();

async function requestPositions(lineName, rows) {
  const url = `${BASE}/${encodeURIComponent(apiKey)}/json/realtimePosition/0/${rows}/${encodeURIComponent(lineName)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  const code = body.errorMessage?.code ?? body.code;
  if (code && code !== 'INFO-000' && code !== 'INFO-200') {
    const error = new Error(`${code}: ${body.errorMessage?.message ?? body.message}`);
    error.code = code;
    throw error;
  }
  return body.realtimePositionList ?? [];
}

async function fetchPositions(lineName) {
  try {
    return await requestPositions(lineName, 300);
  } catch (err) {
    // 'sample' 키는 한 번에 5행까지만 돌려주고 ERROR-336 을 낸다.
    if (err.code === 'ERROR-336') return requestPositions(lineName, 5);
    throw err;
  }
}

let problems = 0;
let checked = 0;

for (const line of lines) {
  const data = byLineId.get(line.id);
  if (!data) {
    console.log(`✗ ${line.name}: 데이터셋에 정의되어 있지 않음`);
    problems += 1;
    continue;
  }
  const aliases = stations.aliases?.[line.id] ?? {};
  const known = new Set(data.sequences.flatMap((s) => s.stations));
  const keys = new Set([...known].map(stripSpaces));
  const resolves = (name) => {
    if (keys.has(stripSpaces(name))) return true;
    const alias = aliases[name] ?? aliases[stripParen(name)];
    if (alias && keys.has(stripSpaces(alias))) return true;
    const stripped = stripParen(name);
    return stripped !== name && keys.has(stripSpaces(stripped));
  };
  let trains;
  try {
    trains = await fetchPositions(line.name);
  } catch (err) {
    console.log(`- ${line.name}: 조회 실패 (${err.message})`);
    await sleep(400);
    continue;
  }
  checked += 1;
  if (trains.length === 0) {
    console.log(`- ${line.name}: 운행 중인 열차 없음 (검증 생략)`);
    await sleep(400);
    continue;
  }

  const unknownStations = new Set();
  const unknownTerminals = new Set();
  const wrongLineId = new Set();
  for (const t of trains) {
    if (t.subwayId !== line.id) wrongLineId.add(t.subwayId);
    if (!resolves(t.statnNm)) unknownStations.add(t.statnNm);
    if (t.statnTnm && !resolves(t.statnTnm)) unknownTerminals.add(t.statnTnm);
  }

  const issues = [];
  if (wrongLineId.size) issues.push(`subwayId 불일치: ${[...wrongLineId].join(', ')}`);
  if (unknownStations.size) issues.push(`미등록 정차역: ${[...unknownStations].join(', ')}`);
  if (unknownTerminals.size) issues.push(`미등록 종착역: ${[...unknownTerminals].join(', ')}`);

  if (issues.length) {
    problems += 1;
    console.log(`✗ ${line.name} (열차 ${trains.length}대)`);
    for (const issue of issues) console.log(`    ${issue}`);
  } else {
    console.log(`✓ ${line.name} (열차 ${trains.length}대) 전부 일치`);
  }
  await sleep(400);
}

console.log(`\n검증한 노선 ${checked}개, 문제 ${problems}건`);
process.exit(problems === 0 ? 0 : 1);
