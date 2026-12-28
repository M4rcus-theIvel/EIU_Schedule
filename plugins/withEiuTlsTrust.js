const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  AndroidConfig,
} = require('expo/config-plugins');

const CERT_SOURCE_PATH = path.resolve(__dirname, '..', 'certs', 'globalsign_root_r46.pem');

const NETWORK_SECURITY_CONFIG_XML = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<network-security-config>',
  '  <domain-config cleartextTrafficPermitted="false">',
  '    <domain includeSubdomains="true">eiu.edu.vn</domain>',
  '    <trust-anchors>',
  '      <certificates src="@raw/globalsign_root_r46" />',
  '      <certificates src="system" />',
  '    </trust-anchors>',
  '  </domain-config>',
  '</network-security-config>',
  '',
].join('\n');

function applyManifestNetworkSecurityConfig(androidManifest) {
  const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  mainApplication.$ = mainApplication.$ || {};
  mainApplication.$['android:networkSecurityConfig'] = '@xml/network_security_config';
  return androidManifest;
}

async function writeAndroidTlsResources(platformProjectRoot) {
  const rawDir = path.join(platformProjectRoot, 'app', 'src', 'main', 'res', 'raw');
  const xmlDir = path.join(platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');

  await fs.promises.mkdir(rawDir, { recursive: true });
  await fs.promises.mkdir(xmlDir, { recursive: true });

  await fs.promises.copyFile(CERT_SOURCE_PATH, path.join(rawDir, 'globalsign_root_r46.pem'));
  await fs.promises.writeFile(
    path.join(xmlDir, 'network_security_config.xml'),
    NETWORK_SECURITY_CONFIG_XML,
    'utf8',
  );
}

function withEiuTlsTrust(config) {
  const withManifest = withAndroidManifest(config, (cfg) => {
    applyManifestNetworkSecurityConfig(cfg.modResults);
    return cfg;
  });

  return withDangerousMod(withManifest, [
    'android',
    async (cfg) => {
      await writeAndroidTlsResources(cfg.modRequest.platformProjectRoot);
      return cfg;
    },
  ]);
}

withEiuTlsTrust.applyManifestNetworkSecurityConfig = applyManifestNetworkSecurityConfig;
withEiuTlsTrust.writeAndroidTlsResources = writeAndroidTlsResources;

module.exports = withEiuTlsTrust;
