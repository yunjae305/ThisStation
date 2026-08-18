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
  const res = await fetch(url);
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

    const ascending = points[points.length - 1].id > points[0].id;
    const breaks = (list) => {
      const out = [];
      for (let i = 1; i < list.length; i += 1) {
        const prev = list[i - 1];
        const cur = list[i];
        const ordered = ascending ? cur.id > prev.id : cur.id < prev.id;
        if (!ordered) out.push([prev, cur]);
      }
      return out;
    };

    const violations = breaks(points);
    // 나중에 개통한 역(마곡나루, 성남 등)은 노선 번호대 밖의 statnId 를 받는다.
    // 한 역만 빼면 순서가 맞아떨어지면 순서 오류가 아니라 이런 예외로 본다.
    const outliers = new Set();
    for (const [prev, cur] of violations) {
      for (const suspect of [prev, cur]) {
        if (breaks(points.filter((p) => p !== suspect)).length === 0) outliers.add(suspect);
      }
    }
    const real = violations.filter(([prev, cur]) => !outliers.has(prev) && !outliers.has(cur));

    const label = `${line.name}/${seq.id}`;
    const coverage = `관측 ${points.length}/${seq.stations.length}역`;
    if (real.length) {
      issues += real.length;
      console.log(`✗ ${label}: ${coverage}, 순서 불일치 ${real.length}건`);
      for (const [prev, cur] of real) console.log(`    ${prev.station}(${prev.id}) → ${cur.station}(${cur.id})`);
    } else if (outliers.size) {
      console.log(`✓ ${label}: ${coverage} 순서 일치 (번호대 예외: ${[...outliers].map((o) => o.station).join(', ')})`);
    } else {
      console.log(`✓ ${label}: ${coverage} 순서 일치`);
    }
  }
}
console.log(`\n순서 불일치 ${issues}건`);
process.exit(issues === 0 ? 0 : 1);
