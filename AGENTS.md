# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

# 이 저장소에서 일할 때

- 핵심 계산은 `src/domain` 과 `src/widget/snapshot.ts` 의 순수 함수로 두고,
  화면·알림·위젯은 그 결과만 그린다. 새 로직은 여기에 테스트와 함께 추가한다.
- 역 데이터(`src/data/stations.json`)를 고쳤으면 `npm run validate:stations` 로
  실시간 API 와 대조한다. 역 순서를 바꿨다면 `npm run audit:stations` 도 돌린다.
- 실시간 API 는 HTTPS 를 제공하지 않는다. HTTP 예외는
  `plugins/withSubwayApiCleartext.js`(안드로이드)와 Info.plist(iOS)에 있다.
- `npm test` 와 `npm run typecheck` 는 커밋 전에 통과해야 한다.
- iOS 위젯(Swift)과 안드로이드 위젯(TS)은 같은 규칙을 각자 구현한다.
  한쪽 로직을 바꾸면 `targets/widget/BoardModel.swift` 와
  `src/widget/snapshot.ts` 를 함께 맞춘다.
