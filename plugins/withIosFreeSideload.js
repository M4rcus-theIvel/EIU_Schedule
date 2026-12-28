const {
  withEntitlementsPlist,
  withPodfile,
  CodeGenerator,
} = require('expo/config-plugins');

const UNSIGNED_PODFILE_TAG = 'eiu-ios-unsigned-pods';

const UNSIGNED_PODFILE_SNIPPET = [
  "  if ENV['EXPO_IOS_UNSIGNED'] == '1'",
  '    installer.pods_project.targets.each do |target|',
  '      target.build_configurations.each do |bc|',
  "        bc.build_settings['EXPANDED_CODE_SIGN_IDENTITY'] = ''",
  "        bc.build_settings['CODE_SIGNING_REQUIRED'] = 'NO'",
  "        bc.build_settings['CODE_SIGNING_ALLOWED'] = 'NO'",
  '      end',
  '    end',
  '    installer.target_installation_results.pod_target_installation_results.each do |_pod_name, result|',
  '      result.resource_bundle_targets.each do |bundle_target|',
  '        bundle_target.build_configurations.each do |bc|',
  "          bc.build_settings['EXPANDED_CODE_SIGN_IDENTITY'] = ''",
  "          bc.build_settings['CODE_SIGNING_REQUIRED'] = 'NO'",
  "          bc.build_settings['CODE_SIGNING_ALLOWED'] = 'NO'",
  '        end',
  '      end',
  '    end',
  '  end',
].join('\n');

function stripUnsupportedFreeEntitlements(
  entitlements,
  enableRemotePush = process.env.EXPO_ENABLE_REMOTE_PUSH === '1',
) {
  if (entitlements && typeof entitlements === 'object') {
    if (!enableRemotePush) {
      delete entitlements['aps-environment'];
    }
    for (const key of Object.keys(entitlements)) {
      if (
        key.startsWith('com.apple.developer.icloud-') ||
        key.startsWith('com.apple.developer.ubiquity-')
      ) {
        delete entitlements[key];
      }
    }
  }
  return entitlements;
}

function injectUnsignedPodfilePostInstall(podfileContents) {
  return CodeGenerator.mergeContents({
    src: podfileContents,
    newSrc: UNSIGNED_PODFILE_SNIPPET,
    tag: UNSIGNED_PODFILE_TAG,
    anchor: /post_install do \|installer\|/,
    offset: 1,
    comment: '#',
  }).contents;
}

function withIosFreeSideload(config) {
  const withoutApns = withEntitlementsPlist(config, (cfg) => {
    stripUnsupportedFreeEntitlements(cfg.modResults);
    return cfg;
  });

  return withPodfile(withoutApns, (cfg) => {
    cfg.modResults.contents = injectUnsignedPodfilePostInstall(cfg.modResults.contents);
    return cfg;
  });
}

withIosFreeSideload.stripUnsupportedFreeEntitlements = stripUnsupportedFreeEntitlements;
withIosFreeSideload.injectUnsignedPodfilePostInstall = injectUnsignedPodfilePostInstall;

module.exports = withIosFreeSideload;
