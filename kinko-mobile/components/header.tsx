import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/context/auth-context';
import { KINKO_RED } from './ui/form';

export default function Header() {
  const { logout } = useAuth();
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.container, { paddingTop: top + 14 }]}>
      <Image source={require('@/assets/images/logo.png')} style={styles.logo} contentFit="contain" accessibilityLabel="Kinko" />
      <Pressable accessibilityRole="button" accessibilityLabel="Log out" hitSlop={12} onPress={logout}>
        <MaterialIcons name="logout" size={24} color={KINKO_RED} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 6 },
  logo: { width: 120, height: 30 },
});
