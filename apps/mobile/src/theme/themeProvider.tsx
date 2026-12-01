import { createContext, type PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';

import { type ResolvedColorScheme, type ThemeColors, themeColors } from './colors';
import { type ThemeMode, useThemeStore } from './themeStore';

type AppTheme = {
  reduceMotion: boolean;
  themeMode: ThemeMode;
  resolvedScheme: ResolvedColorScheme;
  colors: ThemeColors;
  setThemeMode: (themeMode: ThemeMode) => void;
};

const ThemeContext = createContext<AppTheme | null>(null);

export function resolveColorScheme(
  themeMode: ThemeMode,
  systemColorScheme: 'light' | 'dark' | null | undefined,
): ResolvedColorScheme {
  if (themeMode === 'light' || themeMode === 'dark') {
    return themeMode;
  }

  return systemColorScheme === 'dark' ? 'dark' : 'light';
}

export function AppThemeProvider({ children }: PropsWithChildren) {
  const systemColorScheme = useColorScheme();
  const themeMode = useThemeStore((state) => state.themeMode);
  const setThemeMode = useThemeStore((state) => state.setThemeMode);
  const resolvedScheme = resolveColorScheme(themeMode, systemColorScheme);
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let useInitialValue = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      useInitialValue = false;
      setReduceMotion(enabled);
    });
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (useInitialValue) setReduceMotion(enabled);
      })
      .catch(() => undefined);
    return () => {
      useInitialValue = false;
      subscription.remove();
    };
  }, []);

  const value = useMemo<AppTheme>(
    () => ({
      themeMode,
      reduceMotion,
      resolvedScheme,
      colors: themeColors[resolvedScheme],
      setThemeMode,
    }),
    [reduceMotion, resolvedScheme, setThemeMode, themeMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  const theme = useContext(ThemeContext);

  if (!theme) {
    throw new Error('useAppTheme must be used inside AppThemeProvider');
  }

  return theme;
}
