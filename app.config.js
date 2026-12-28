const rawIosClientId = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '').trim();
const iosClientPrefix = rawIosClientId.replace(/\.apps\.googleusercontent\.com$/i, '');
const iosUrlScheme = iosClientPrefix
  ? `com.googleusercontent.apps.${iosClientPrefix}`
  : 'com.googleusercontent.apps.placeholder';

module.exports = {
  expo: {
    name: 'EIU Thời Khóa Biểu',
    slug: 'eiu-tkb',
    version: '1.1.2',
    orientation: 'portrait',
    scheme: 'eiu-tkb',
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    ios: {
      bundleIdentifier: 'vn.edu.eiu.tkb',
      buildNumber: '6',
      supportsTablet: true,
    },
    web: {
      bundler: 'metro',
      output: 'single',
      favicon: './assets/icon.png',
    },
    android: {
      package: 'vn.edu.eiu.tkb',
      versionCode: 6,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#005A9C',
      },
      permissions: [
        'INTERNET',
        'ACCESS_NETWORK_STATE',
        'RECEIVE_BOOT_COMPLETED',
        'WAKE_LOCK',
        'SCHEDULE_EXACT_ALARM',
        'POST_NOTIFICATIONS',
      ],
    },
    plugins: [
      // Keep before 'expo-notifications': mod actions run in reverse order, stripping 'aps-environment' last for Free Apple ID sideloading
      './plugins/withIosFreeSideload',
      './plugins/withEiuTlsTrust',
      'expo-secure-store',
      'expo-document-picker',
      'expo-notifications',
      'expo-background-task',
      [
        '@react-native-google-signin/google-signin',
        {
          iosUrlScheme,
        },
      ],
    ],
    extra: {
      eas: {
        projectId: '6014b39d-4415-470b-a480-fcffcbdf1273',
      },
    },
  },
};
