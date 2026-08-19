import type { TrainPosition } from '../src/api/types';
import {
  DEFAULT_STOP_SECONDS,
  TripRouteError,
  createTrip,
  decideAlerts,
  formatOngoing,
  initialRuntime,
  pickBoardingTrain,
  predictAlerts,
  resolveProgress,
  stagesFiredBySchedule,
  tickTrip,
  updateStopSeconds,
  withPredictedSchedule,
} from '../src/domain/trip';

function train(
  stationName: string,
  terminalName: string,
  extra: Partial<TrainPosition> = {},
): TrainPosition {
  return {
    lineId: '1009',
    trainNo: '9001',
    stationName,
    stationId: '',
    direction: 'down',
    terminalName,
    status: 'arrived',
    express: false,
    lastTrain: false,
    receivedAt: 0,
    ...extra,
  };
}

const plan = createTrip({
  lineId: '1009',
  origin: '여의도',
  destination: '신논현',
  alertBeforeStops: 2,
  now: 0,
  id: 'test',
});

describe('승차 계획', () => {
  it('출발역에서 도착역까지 경로를 담는다', () => {
    expect(plan.path).toEqual([
      '여의도',
      '샛강',
      '노량진',
      '노들',
      '흑석',
      '동작',
      '구반포',
      '신반포',
      '고속터미널',
      '사평',
      '신논현',
    ]);
  });

  it('출발역과 도착역이 같으면 거부한다', () => {
    expect(() => createTrip({ lineId: '1009', origin: '신논현', destination: '신논현' })).toThrow(
      TripRouteError,
    );
  });

  it('같은 노선이 아니면 거부한다', () => {
    expect(() => createTrip({ lineId: '1009', origin: '신논현', destination: '수원' })).toThrow(
      TripRouteError,
    );
  });
});

describe('진행 상황', () => {
  it('남은 정거장과 다음 역을 계산한다', () => {
    const progress = resolveProgress(plan, '고속터미널');
    expect(progress.remainingStops).toBe(2);
    expect(progress.nextStation).toBe('사평');
    expect(progress.arrived).toBe(false);
  });

  it('도착역에 닿으면 arrived', () => {
    expect(resolveProgress(plan, '신논현').arrived).toBe(true);
    expect(resolveProgress(plan, '신논현').remainingStops).toBe(0);
  });

  it('경로 밖의 역은 offRoute로 표시한다', () => {
    expect(resolveProgress(plan, '언주').offRoute).toBe(true);
  });

  it('위치를 모르면 빈 상태', () => {
    expect(resolveProgress(plan, null).remainingStops).toBeNull();
  });
});

describe('알림 단계', () => {
  it('설정한 정거장 수 전에 미리 알린다', () => {
    const alerts = decideAlerts(plan, resolveProgress(plan, '고속터미널'), []);
    expect(alerts.map((a) => a.stage)).toEqual(['headsUp']);
    expect(alerts[0].body).toContain('고속터미널');
  });

  it('한 정거장 전에는 하차 준비를 알린다', () => {
    const alerts = decideAlerts(plan, resolveProgress(plan, '사평'), ['headsUp']);
    expect(alerts.map((a) => a.stage)).toEqual(['nextStop']);
    expect(alerts[0].critical).toBe(true);
  });

  it('도착하면 하차를 알린다', () => {
    const alerts = decideAlerts(plan, resolveProgress(plan, '신논현'), ['headsUp', 'nextStop']);
    expect(alerts[0].stage).toBe('arrived');
    expect(alerts[0].body).toContain('내리세요');
  });

  it('같은 단계는 다시 보내지 않는다', () => {
    expect(decideAlerts(plan, resolveProgress(plan, '사평'), ['nextStop'])).toEqual([]);
  });

  it('경로를 벗어나면 알리지 않는다', () => {
    expect(decideAlerts(plan, resolveProgress(plan, '언주'), [])).toEqual([]);
  });

  it('상시 알림 문구에 현재 역과 남은 정거장이 들어간다', () => {
    const ongoing = formatOngoing(plan, resolveProgress(plan, '동작'));
    expect(ongoing.title).toBe('이번 역은 동작');
    expect(ongoing.body).toContain('5정거장');
    expect(ongoing.body).toContain('구반포');
  });
});

describe('탑승 열차 선택', () => {
  it('출발역으로 다가오는 같은 방향 열차를 고른다', () => {
    const chosen = pickBoardingTrain(plan, [
      train('노량진', '개화', { trainNo: '반대방향' }),
      train('당산', '중앙보훈병원', { trainNo: '멀리' }),
      train('샛강', '중앙보훈병원', { trainNo: '지나감' }),
      train('국회의사당', '중앙보훈병원', { trainNo: '가까움' }),
    ]);
    expect(chosen?.trainNo).toBe('가까움');
  });

  it('반대 방향 열차만 있으면 고르지 않는다', () => {
    expect(pickBoardingTrain(plan, [train('노량진', '개화')])).toBeNull();
  });
});

describe('추적 틱', () => {
  it('열차를 잡으면 번호를 기억하고 승차 알림을 낸다', () => {
    const result = tickTrip(plan, initialRuntime(plan), [
      train('여의도', '중앙보훈병원', { trainNo: '9101' }),
    ]);
    expect(result.state.trainNo).toBe('9101');
    expect(result.progress.currentStation).toBe('여의도');
    expect(result.alerts.map((a) => a.stage)).toEqual(['boarded']);
  });

  it('추적 중인 열차를 계속 따라간다', () => {
    let state = tickTrip(plan, initialRuntime(plan), [
      train('여의도', '중앙보훈병원', { trainNo: '9101' }),
    ]).state;
    const result = tickTrip(plan, state, [
      train('흑석', '중앙보훈병원', { trainNo: '9101' }),
      train('여의도', '중앙보훈병원', { trainNo: '9202' }),
    ]);
    expect(result.state.trainNo).toBe('9101');
    expect(result.progress.currentStation).toBe('흑석');
    expect(result.progress.remainingStops).toBe(6);
  });

  it('열차가 잠시 사라져도 직전 위치를 유지한다', () => {
    const first = tickTrip(plan, initialRuntime(plan), [
      train('노량진', '중앙보훈병원', { trainNo: '9101' }),
    ]);
    const second = tickTrip(plan, first.state, []);
    expect(second.stale).toBe(true);
    expect(second.state.lastStation).toBe('노량진');
    expect(second.state.trainNo).toBe('9101');
  });

  it('도착하면 추적을 끝내고 알림을 멈춘다', () => {
    let state = initialRuntime(plan);
    for (const station of ['여의도', '고속터미널', '사평', '신논현']) {
      state = tickTrip(plan, state, [train(station, '중앙보훈병원', { trainNo: '9101' })]).state;
    }
    expect(state.finished).toBe(true);
    expect(state.firedStages).toEqual(['boarded', 'headsUp', 'nextStop', 'arrived']);
    const after = tickTrip(plan, state, [train('언주', '중앙보훈병원', { trainNo: '9101' })]);
    expect(after.alerts).toEqual([]);
  });

  it('전체 여정에서 각 알림은 한 번씩만 나간다', () => {
    let state = initialRuntime(plan);
    const stages: string[] = [];
    for (const station of plan.path) {
      const tick = tickTrip(plan, state, [train(station, '중앙보훈병원', { trainNo: '9101' })]);
      state = tick.state;
      stages.push(...tick.alerts.map((a) => a.stage));
    }
    expect(stages).toEqual(['boarded', 'headsUp', 'nextStop', 'arrived']);
  });
});

describe('역간 소요시간 학습', () => {
  it('관측값을 지수이동평균으로 반영한다', () => {
    expect(updateStopSeconds(110, 200, 1)).toBe(137);
    expect(updateStopSeconds(110, 400, 2)).toBe(137);
  });

  it('비정상적인 관측값은 버린다', () => {
    expect(updateStopSeconds(110, 10, 1)).toBe(110);
    expect(updateStopSeconds(110, 5000, 1)).toBe(110);
    expect(updateStopSeconds(110, 300, 0)).toBe(110);
  });

  it('역이 바뀌면 소요시간을 갱신한다', () => {
    const start = 1_000_000;
    let state = tickTrip(plan, initialRuntime(plan), [
      train('여의도', '중앙보훈병원', { trainNo: '9101' }),
    ], start).state;
    expect(state.lastStationChangedAt).toBe(start);

    state = tickTrip(plan, state, [train('샛강', '중앙보훈병원', { trainNo: '9101' })], start + 180_000).state;
    expect(state.stopSeconds).toBe(updateStopSeconds(DEFAULT_STOP_SECONDS, 180, 1));
    expect(state.lastStationChangedAt).toBe(start + 180_000);
  });

  it('역이 그대로면 소요시간을 건드리지 않는다', () => {
    const start = 1_000_000;
    let state = tickTrip(plan, initialRuntime(plan), [
      train('여의도', '중앙보훈병원', { trainNo: '9101' }),
    ], start).state;
    const after = tickTrip(plan, state, [train('여의도', '중앙보훈병원', { trainNo: '9101' })], start + 60_000).state;
    expect(after.stopSeconds).toBe(DEFAULT_STOP_SECONDS);
    expect(after.lastStationChangedAt).toBe(start);
  });
});

describe('알림 시각 예측', () => {
  const now = 1_000_000;

  it('남은 단계마다 예상 시각을 낸다', () => {
    const state = { ...initialRuntime(plan), stopSeconds: 100 };
    const progress = resolveProgress(plan, '여의도'); // 10정거장 남음
    const predicted = predictAlerts(plan, progress, state, now);
    expect(predicted.map((p) => p.stage)).toEqual(['headsUp', 'nextStop', 'arrived']);
    // headsUp 은 2정거장 전 = 8정거장 뒤
    expect(predicted[0].secondsFromNow).toBe(800);
    expect(predicted[2].secondsFromNow).toBe(1000);
    expect(predicted[2].at).toBe(now + 1_000_000);
  });

  it('이미 보낸 단계는 예약하지 않는다', () => {
    const state = { ...initialRuntime(plan), stopSeconds: 100, firedStages: ['headsUp'] as const };
    const predicted = predictAlerts(plan, resolveProgress(plan, '여의도'), { ...state, firedStages: ['headsUp'] }, now);
    expect(predicted.map((p) => p.stage)).toEqual(['nextStop', 'arrived']);
  });

  it('이미 지난 단계는 예약하지 않는다', () => {
    const state = { ...initialRuntime(plan), stopSeconds: 100 };
    const predicted = predictAlerts(plan, resolveProgress(plan, '사평'), state, now);
    expect(predicted.map((p) => p.stage)).toEqual(['arrived']);
  });

  it('미리 알림이 1정거장 전이면 하차 알림과 겹치지 않게 건너뛴다', () => {
    const near = createTrip({ lineId: '1009', origin: '여의도', destination: '신논현', alertBeforeStops: 1 });
    const state = { ...initialRuntime(near), stopSeconds: 100 };
    const predicted = predictAlerts(near, resolveProgress(near, '여의도'), state, now);
    expect(predicted.map((p) => p.stage)).toEqual(['nextStop', 'arrived']);
  });

  it('경로를 벗어나면 예약하지 않는다', () => {
    const state = { ...initialRuntime(plan), stopSeconds: 100 };
    expect(predictAlerts(plan, resolveProgress(plan, '언주'), state, now)).toEqual([]);
  });
});

describe('예약 알림 중복 방지', () => {
  const now = 2_000_000;

  it('예약 시각이 지난 단계는 발송된 것으로 본다', () => {
    const state = withPredictedSchedule(initialRuntime(plan), [
      { stage: 'headsUp', at: now - 1000, secondsFromNow: 0 },
      { stage: 'arrived', at: now + 600_000, secondsFromNow: 600 },
    ]);
    expect(stagesFiredBySchedule(state, now).sort()).toEqual(['headsUp']);
  });

  it('앱이 잠든 사이 울린 알림을 다시 보내지 않는다', () => {
    // 미리 알림을 예약해 둔 뒤, 그 시각이 지나서야 앱이 깨어난 상황
    const scheduled = withPredictedSchedule(initialRuntime(plan), [
      { stage: 'headsUp', at: now - 1000, secondsFromNow: 0 },
    ]);
    const result = tickTrip(
      plan,
      scheduled,
      [train('고속터미널', '중앙보훈병원', { trainNo: '9101' })],
      now,
    );
    expect(result.alerts).toEqual([]);
    expect(result.state.firedStages).toContain('headsUp');
  });

  it('예약 시각이 아직 안 지났으면 실제 위치로 알린다', () => {
    const scheduled = withPredictedSchedule(initialRuntime(plan), [
      { stage: 'headsUp', at: now + 600_000, secondsFromNow: 600 },
    ]);
    const result = tickTrip(
      plan,
      scheduled,
      [train('고속터미널', '중앙보훈병원', { trainNo: '9101' })],
      now,
    );
    expect(result.alerts.map((a) => a.stage)).toEqual(['headsUp']);
  });
});
