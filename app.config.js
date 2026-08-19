/**
 * app.json 위에 환경 변수로 채우는 값들을 얹는다.
 *
 * APPLE_TEAM_ID: iOS 위젯 확장(App Group + 확장 타깃)을 서명하려면 필요하다.
 *                Apple Developer 계정의 Team ID(10자리)를 넣는다.
 */
module.exports = ({ config }) => ({
  ...config,
  ios: {
    ...config.ios,
    ...(process.env.APPLE_TEAM_ID ? { appleTeamId: process.env.APPLE_TEAM_ID } : {}),
  },
});
