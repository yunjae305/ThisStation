# 이번역 전광판

실시간 지하철 위치를 승강장 전광판처럼 보여주고, 내릴 역이 다가오면 알려주는 앱입니다.
iOS·안드로이드 모두에서 동작하며 홈 화면 위젯을 지원합니다.

## 무엇을 하는 앱인가

| 기능 | 설명 |
| --- | --- |
| 전광판 | 고른 역을 기준으로 양방향 접근 열차를 실제 역 전광판과 같은 방식으로 표시 |
| 하차 알림 | 출발·도착역을 정하면 현재 역과 남은 정거장을 알림으로 안내 |
| 홈 화면 위젯 | 앱을 열지 않아도 위젯이 스스로 갱신되어 열차 위치를 표시 |

## 데이터 출처

서울열린데이터광장의 **지하철 실시간 도착정보 / 실시간 열차 위치정보** API를 사용합니다.

- 실시간 열차 위치: `realtimePosition`
- 실시간 도착정보: `realtimeStationArrival`

앱은 키 없이도 포털이 제공하는 `sample` 키로 동작하지만, 한 번에 5건까지만
조회되므로 **설정 화면에서 직접 발급받은 인증키를 넣어야** 제 성능이 납니다.
키는 [서울열린데이터광장](https://data.seoul.go.kr/dataList/OA-12764/F/1/datasetView.do)에서 무료로 발급받습니다.

> 실시간 정보는 실제 운행과 차이가 있을 수 있습니다.

지원 노선은 1~9호선, 신분당선, 수인분당선, 경의중앙선, 공항철도, 경춘선,
우이신설선, 서해선, 경강선입니다. (인천 1·2호선 등 서울시 API가 제공하지 않는
노선은 포함되지 않습니다.)

## 개발 환경 준비

```bash
npm install
npx expo start        # 개발 서버
npm test              # 도메인 로직 단위 테스트
npm run typecheck     # 타입 검사
```

네이티브 모듈(위젯·알림·백그라운드 작업)이 있으므로 Expo Go 로는 전부 확인할 수 없습니다.
개발 빌드를 만들어 사용하세요.

```bash
npx expo prebuild            # ios/ android/ 생성 (CNG)
npx expo run:android
npx expo run:ios
```

### iOS 위젯을 빌드하려면

위젯 확장 타깃은 App Group 을 쓰기 때문에 Apple Team ID 가 필요합니다.

```bash
export APPLE_TEAM_ID=XXXXXXXXXX   # Apple Developer 계정의 10자리 Team ID
npx expo prebuild --platform ios
```

App Group `group.com.yunjae305.thisstation.widget` 을
Apple Developer 포털에서 앱과 위젯 두 번들 ID 모두에 등록해야 합니다.

## 역 데이터 관리

역 순서 데이터는 `src/data/stations.json` 에 들어 있고, 노선 개편·역명 변경 때문에
시간이 지나면 실제와 어긋날 수 있습니다. 두 개의 점검 스크립트가 있습니다.

```bash
# 실시간 API 가 돌려주는 역명이 데이터셋에 모두 있는지 확인
npm run validate:stations -- <API_KEY>

# statnId 순번과 데이터셋의 역 순서가 일치하는지 감사 (관측을 누적한다)
npm run audit:stations -- --rounds 20 --key <API_KEY>
```

`validate:stations` 는 새 역 개통이나 역명 변경을, `audit:stations` 는 역 순서
오류를 잡아냅니다. 새 역명이 발견되면 `src/data/stations.json` 의 `lines` 에
추가하거나, 병기역명·운행표기라면 `aliases` 에 등록하세요.

## 구조

```
app/                     화면 (expo-router)
  (tabs)/index.tsx       전광판
  (tabs)/trip.tsx        하차 알림
  (tabs)/settings.tsx    설정
  select-station.tsx     노선·역 선택
src/
  api/                   서울열린데이터광장 API 클라이언트
  data/                  노선 메타 + 역 순서 데이터셋
  domain/                순수 계산 로직 (전광판 모델·경로·알림 판정)
  notifications/         알림 발송과 승차 추적
  widget/                두 플랫폼이 공유하는 위젯 로직
  ui/                    전광판 컴포넌트
targets/widget/          iOS WidgetKit 확장 (Swift)
plugins/                 커스텀 expo config plugin
scripts/                 데이터 점검 도구
```

핵심 계산은 전부 `src/domain` 과 `src/widget/snapshot.ts` 의 순수 함수라
네트워크 없이 테스트됩니다 (`__tests__/`).

## 하차 알림이 동작하는 방식

앱이 백그라운드에 있거나 종료된 상태에서도 알림이 울려야 하는데,
모바일 OS는 앱의 주기적 실행을 보장하지 않습니다. 그래서 두 겹으로 만들었습니다.

1. **예측 예약** — 승차 후 관측한 역간 소요시간으로 하차 시점을 계산해
   로컬 알림을 미리 예약합니다. 앱이 잠들어 있어도 예정된 시각에 울립니다.
2. **위치 보정** — 앱이 화면에 있을 때(15초 주기)와 백그라운드 작업이 깨어날 때마다
   실제 열차 위치로 예약 시각을 다시 계산합니다.

열차는 승차 시점에 잡은 열차 번호로 추적하며, 일시적으로 응답에서 사라져도
마지막 위치를 유지합니다.

## 스토어 배포

```bash
npx eas build --platform all --profile production
npx eas submit --platform all
```

배포 전에 확인할 것:

- `app.json` 의 `ios.bundleIdentifier` / `android.package` 를 본인 것으로 변경
- 앱 아이콘(`assets/`)과 스토어 스크린샷 교체
- 개인정보처리방침 URL 준비 — 이 앱은 계정·위치 권한을 쓰지 않고
  선택한 역과 설정만 기기 안에 저장하므로 그 내용을 그대로 적으면 됩니다
- iOS: App Group 과 위젯 확장 번들 ID 를 Developer 포털에 등록
- 데이터 출처 표기(서울교통공사·서울시)를 앱 설명에 포함

## 라이선스

MIT
