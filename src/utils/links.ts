import { Alert, Linking } from 'react-native';

export function openExternalUrl(url: string): void {
  Linking.openURL(url).catch(() => {
    Alert.alert('Không mở được liên kết', 'Thiết bị không thể mở đường dẫn này.');
  });
}
