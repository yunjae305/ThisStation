const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

/**
 * 서울열린데이터광장 실시간 API 는 HTTPS 를 제공하지 않는다.
 * 앱 전체의 평문 통신을 허용하는 대신, 해당 도메인에만 예외를 두는
 * network security config 를 심는다.
 */
const ALLOWED_DOMAINS = ['swopenapi.seoul.go.kr', 'openapi.seoul.go.kr'];

const CONFIG_FILE = 'network_security_config.xml';

function buildXml() {
  const domains = ALLOWED_DOMAINS.map(
    (domain) => `    <domain includeSubdomains="true">${domain}</domain>`,
  ).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- expo config plugin(plugins/withSubwayApiCleartext.js)이 생성합니다. 직접 수정하지 마세요. -->
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
${domains}
  </domain-config>
</network-security-config>
`;
}

const withNetworkSecurityConfigFile = (config) =>
  withDangerousMod(config, [
    'android',
    async (mod) => {
      const xmlDir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      await fs.promises.mkdir(xmlDir, { recursive: true });
      await fs.promises.writeFile(path.join(xmlDir, CONFIG_FILE), buildXml(), 'utf8');
      return mod;
    },
  ]);

const withManifestReference = (config) =>
  withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    // 평문 허용 여부는 위 설정 파일이 도메인별로 결정한다.
    delete application.$['android:usesCleartextTraffic'];
    return mod;
  });

module.exports = function withSubwayApiCleartext(config) {
  return withManifestReference(withNetworkSecurityConfigFile(config));
};
