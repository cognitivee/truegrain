import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold } from '@expo-google-fonts/geist';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Camera2Screen } from '@/screens/Camera2Screen';
import { CameraScreen } from '@/screens/CameraScreen';
import { CompareScreen } from '@/screens/CompareScreen';
import { ImportScreen } from '@/screens/ImportScreen';
import { colors } from '@/theme';
import { navigationTheme } from '@/theme/navigation';
import type { RootStackParamList } from '@/types/navigation';

void SplashScreen.preventAutoHideAsync();

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
  });

  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
    }
  }, [fontError, fontsLoaded]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <NavigationContainer theme={navigationTheme}>
          <StatusBar style="light" />
          <Stack.Navigator
            screenOptions={{
              headerShown: false,
              contentStyle: styles.content,
              animation: reduceMotion ? 'none' : 'fade',
            }}
          >
            <Stack.Screen name="Import" component={ImportScreen} />
            <Stack.Screen
              name="Camera"
              component={CameraScreen}
              options={{ gestureEnabled: false }}
            />
            <Stack.Screen
              name="Camera2"
              component={Camera2Screen}
              options={{ gestureEnabled: false }}
            />
            <Stack.Screen name="Compare" component={CompareScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    backgroundColor: colors.background,
  },
});
