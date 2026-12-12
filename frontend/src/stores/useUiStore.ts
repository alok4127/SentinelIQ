import { create } from 'zustand';

export type ThemeMode = 'dark' | 'light' | 'system';
type ResolvedTheme = Exclude<ThemeMode, 'system'>;

interface UiState {
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
  sidebarCollapsed: boolean;
  mobileMenuOpen: boolean;
  reducedMotion: boolean;
  refreshInterval: number; // in seconds
  soundEnabled: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileMenuOpen: (open: boolean) => void;
  toggleMobileMenu: () => void;
  setReducedMotion: (enabled: boolean) => void;
  setRefreshInterval: (interval: number) => void;
  setSoundEnabled: (enabled: boolean) => void;
}

export const useUiStore = create<UiState>((set) => {
  // Load saved preferences
  const preference = localStorage.getItem('sentineliq_theme');
  const savedTheme = preference === 'dark' || preference === 'system' ? preference : 'light';
  const savedCollapsed = localStorage.getItem('sentineliq_sidebar_collapsed') === 'true';
  const savedReducedMotion = localStorage.getItem('sentineliq_reduced_motion') === 'true';
  const savedInterval = parseInt(localStorage.getItem('sentineliq_refresh_interval') || '10', 10);
  const savedSound = localStorage.getItem('sentineliq_sound') === 'true';

  // Apply theme class
  const systemTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
  const resolvedTheme = applyTheme(savedTheme, systemTheme?.matches);
  systemTheme?.addEventListener('change', event => {
    if (useUiStore.getState().theme === 'system') {
      set({ resolvedTheme: applyTheme('system', event.matches) });
    }
  });
  document.documentElement.classList.toggle('reduced-motion', savedReducedMotion);

  return {
    theme: savedTheme,
    resolvedTheme,
    sidebarCollapsed: savedCollapsed,
    mobileMenuOpen: false,
    reducedMotion: savedReducedMotion,
    refreshInterval: [5, 10, 30, 60].includes(savedInterval) ? savedInterval : 10,
    soundEnabled: savedSound,

    setTheme: (theme: ThemeMode) => {
      localStorage.setItem('sentineliq_theme', theme);
      set({ theme, resolvedTheme: applyTheme(theme, systemTheme?.matches) });
    },

    toggleSidebar: () => {
      set((state) => {
        const next = !state.sidebarCollapsed;
        localStorage.setItem('sentineliq_sidebar_collapsed', String(next));
        return { sidebarCollapsed: next };
      });
    },

    setSidebarCollapsed: (sidebarCollapsed: boolean) => {
      localStorage.setItem('sentineliq_sidebar_collapsed', String(sidebarCollapsed));
      set({ sidebarCollapsed });
    },

    setMobileMenuOpen: (mobileMenuOpen: boolean) => {
      set({ mobileMenuOpen });
    },

    toggleMobileMenu: () => {
      set((state) => ({ mobileMenuOpen: !state.mobileMenuOpen }));
    },

    setReducedMotion: (reducedMotion: boolean) => {
      localStorage.setItem('sentineliq_reduced_motion', String(reducedMotion));
      if (reducedMotion) {
        document.documentElement.classList.add('reduced-motion');
      } else {
        document.documentElement.classList.remove('reduced-motion');
      }
      set({ reducedMotion });
    },

    setRefreshInterval: (refreshInterval: number) => {
      localStorage.setItem('sentineliq_refresh_interval', String(refreshInterval));
      set({ refreshInterval });
    },

    setSoundEnabled: (soundEnabled: boolean) => {
      localStorage.setItem('sentineliq_sound', String(soundEnabled));
      set({ soundEnabled });
    },
  };
});

function applyTheme(theme: ThemeMode, systemDark = false): ResolvedTheme {
  const isDark = theme === 'dark' || (theme === 'system' && systemDark);
  document.documentElement.classList.toggle('dark', isDark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#201D1B' : '#FFFFFF');
  return isDark ? 'dark' : 'light';
}
