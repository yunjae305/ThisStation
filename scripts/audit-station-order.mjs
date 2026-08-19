#!/usr/bin/env node
/**
 * 역 순서 감사(audit) 도구.
 *
 *   node scripts/audit-station-order.mjs [--rounds N] [--key API_KEY]
 *
 * 실시간 위치 API의 statnId 는 노선 위 순서대로 증가하는 일련번호다.
 * 관측한 (statnId, statnNm) 쌍을 모아, 데이터셋의 역 순서가 statnId 순서와
 * 어긋나는 지점을 찾아낸다. 관측 결과는 .station-audit.json 에 누적된다.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const CACHE = join(root, '.station-audit.json');

const args = process.argv.slice(2);
const rounds = Number(args[args.indexOf('--rounds') + 1]) || 0;
const apiKey =
  (args.includes('--key') ? args[args.indexOf('--key') + 1] : null) ||
  process.env.SUBWAY_API_KEY ||
  'sample';

const lines = JSON.parse(readFileSync(join(root, 'src/data/lines.json'), 'utf8'));
const stations = JSON.parse(readFileSync(join(root, 'src/data/stations.json'), 'utf8'));
const byLineId = new Map(stations.lines.map((l) => [l.lineId, l]));

const stripSpaces = (s) => s.replace(/\s+/g, '');
const stripParen = (s) => s.replace(/\([^()]*\)\s*$/, '').trim();

function canonical(lineId, name) {
  const data = byLineId.get(lineId);
  if (!data) return name;
  const known = new Set(data.sequences.flatMap((s) => s.stations));
  const keys = new Map([...known].map((n) => [stripSpaces(n), n]));
  const aliases = stations.aliases?.[lineId] ?? {};
  return (
    keys.get(stripSpaces(name)) ??
    keys.get(stripSpaces(aliases[name] ?? aliases[stripParen(name)] ?? '')) ??
    keys.get(stripSpaces(stripParen(name))) ??
    name
  );
}

const observed = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function poll(line, rows) {
  const url = `http://swopenapi.seoul.go.kr/api/subway/${encodeURIComponent(apiKey)}/json/realtimePosition/0/${rows}/${encodeURIComponent(line.name)}`;
  // 응답이 오지 않는 경우가 있어 반드시 시간 제한을 둔다.
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  const body = await res.json();
  const code = body.errorMessage?.code ?? body.code;
  if (code === 'ERROR-336' && rows > 5) return poll(line, 5);
  for (const t of body.realtimePositionList ?? []) {
    observed[line.id] ??= {};
    observed[line.id][t.statnId] = canonical(line.id, t.statnNm);
  }
}

for (let r = 0; r < rounds; r += 1) {
  for (const line of lines) {
    try {
      await poll(line, 300);
    } catch {
      /* 일시적인 조회 실패는 무시하고 다음 라운드에 다시 시도한다 */
    }
    await sleep(250);
  }
  writeFileSync(CACHE, JSON.stringify(observed, null, 1));
  process.stderr.write(`round ${r + 1}/${rounds}\n`);
}

let issues = 0;
for (const line of lines) {
  const data = byLineId.get(line.id);
  const seen = observed[line.id] ?? {};
  // 역명 → 관측된 statnId 목록
  const idsByName = new Map();
  for (const [id, name] of Object.entries(seen)) {
    if (!idsByName.has(name)) idsByName.set(name, []);
    idsByName.get(name).push(id);
  }

  for (const seq of data.sequences) {
    // 순환 계통은 statnId 가 한 바퀴 돌면서 되돌아오므로 감사 대상에서 제외한다.
    if (seq.loop) continue;
    const points = [];
    for (let i = 0; i < seq.stations.length; i += 1) {
      const ids = idsByName.get(seq.stations[i]);
      // 지선과 본선에 같은 역이 있으면 어느 ID인지 확정할 수 없으므로 건너뛴다.
      if (!ids || ids.length !== 1) continue;
      points.push({ index: i, station: seq.stations[i], id: ids[0] });
    }
    if (points.length < 3) continue;

    // statnId 는 노선 위 순번이지만 한 노선이 여러 번호대로 나뉘기도 한다.
    // (경의중앙선은 경의선/중앙선이 합쳐져 번호대가 둘, 나중에 개통한 역은
    //  번호대 밖의 ID 를 받는다.) 그래서 번호대별 구간으로 쪼개 각각 검사한다.
    const runs = [];
    let run = [points[0]];
    for (let i = 1; i < points.length; i += 1) {
      const prev = points[i - 1];
      const cur = points[i];
      const sequenceGap = cur.index - prev.index;
      const idGap = Math.abs(Number(cur.id) - Number(prev.id));
      // 사이에 낀 역 수에 비해 ID 가 지나치게 튀면 다른 번호대로 본다.
      if (idGap > sequenceGap * 5 + 20) {
        runs.push(run);
        run = [cur];
      } else {
        run.push(cur);
      }
    }
    runs.push(run);

    const label = `${line.name}/${seq.id}`;
    const violations = [];
    let checkedPoints = 0;
    for (const segment of runs) {
      // 두 점만으로는 순서를 판단할 수 없다.
      if (segment.length < 3) continue;
      checkedPoints += segment.length;
      const ascending = segment[segment.length - 1].id > segment[0].id;
      for (let i = 1; i < segment.length; i += 1) {
        const prev = segment[i - 1];
        const cur = segment[i];
        const ordered = ascending ? cur.id > prev.id : cur.id < prev.id;
        if (!ordered) violations.push([prev, cur]);
      }
    }

    const coverage = `관측 ${checkedPoints}/${seq.stations.length}역`;
    const blocks = runs.filter((r) => r.length >= 3).length;
    const suffix = blocks > 1 ? ` (번호대 ${blocks}구간)` : '';
    if (violations.length) {
      issues += violations.length;
      console.log(`✗ ${label}: ${coverage}, 순서 불일치 ${violations.length}건${suffix}`);
      for (const [prev, cur] of violations) {
        console.log(`    ${prev.station}(${prev.id}) → ${cur.station}(${cur.id})`);
      }
    } else if (checkedPoints === 0) {
      console.log(`- ${label}: 관측이 부족해 검사 생략`);
    } else {
      console.log(`✓ ${label}: ${coverage} 순서 일치${suffix}`);
    }
  }
}
console.log(`\n순서 불일치 ${issues}건`);
process.exit(issues === 0 ? 0 : 1);
