import '@/global.css';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { HouseholdProvider } from '@/state/store';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <HouseholdProvider>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false }} />
      </HouseholdProvider>
    </SafeAreaProvider>
  );
}
