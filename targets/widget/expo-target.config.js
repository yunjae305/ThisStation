/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'SubwayBoardWidget',
  displayName: '지하철 전광판',
  icon: '../../assets/icon.png',
  colors: {
    $accent: '#39FF7A',
    $widgetBackground: '#080C0A',
  },
  entitlements: {
    // 앱과 위젯이 설정을 주고받는 App Group. src/widget/sync.tsx 의 APP_GROUP 과 같아야 한다.
    'com.apple.security.application-groups':
      config.ios?.entitlements?.['com.apple.security.application-groups'] ?? [
        'group.com.yunjae305.thisstation.widget',
      ],
  },
});
