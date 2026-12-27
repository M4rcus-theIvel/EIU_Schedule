const rawIosClientId = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '').trim();
const iosClientPrefix = rawIosClientId.replace(/\.apps\.googleusercontent\.com$/i, '');
const iosUrlScheme = iosClientPrefix
  ? `com.googleusercontent.apps.${iosClientPrefix}`
  : 'com.googleusercontent.apps.placeholder';

module.exports = {
  expo: {
    name: 'EIU Thời Khóa Biểu',
    slug: 'eiu-tkb',
    version: '1.0.0',
    orientation: 'portrait',
    scheme: 'eiu-tkb',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    ios: {
      bundleIdentifier: 'vn.edu.eiu.tkb',
      supportsTablet: true,
    },
    android: {
      package: 'vn.edu.eiu.tkb',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#005A9C',
      },
      permissions: [
        'RECEIVE_BOOT_COMPLETED',
        'WAKE_LOCK',
        'SCHEDULE_EXACT_ALARM',
        'POST_NOTIFICATIONS',
      ],
    },
    plugins: [
      'expo-secure-store',
      'expo-notifications',
      'expo-background-task',
      [
        '@react-native-google-signin/google-signin',
        {
          iosUrlScheme,
        },
      ],
    ],
  },
};
