import React from 'react';
import { useUiStore } from '../../stores/useUiStore';
import { Sun, Moon, Monitor, Sliders, Bell, Eye, Volume2, VolumeX } from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const {
    theme,
    reducedMotion,
    refreshInterval,
    soundEnabled,
    setTheme,
    setReducedMotion,
    setRefreshInterval,
    setSoundEnabled,
  } = useUiStore();

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-text-primary tracking-tight">Console Preferences</h1>
        <p className="text-xs text-text-muted mt-0.5">
          Appearance and recovery preferences for this browser
        </p>
      </div>

      <div className="space-y-6">
        {/* Appearance Settings */}
        <div className="p-6 rounded-xl bg-surface border border-border space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <Eye className="w-4 h-4 text-accent-primary" />
            <h3 className="font-semibold text-sm text-text-primary">Interface Theme</h3>
          </div>
          <p className="text-xs text-text-muted">
            Light mode pairs signal red with charcoal navigation. Dark mode uses merlot and white. Choose System to follow your device.
          </p>

          <div className="grid grid-cols-3 gap-3 max-w-md pt-2">
            <button
              aria-pressed={theme === 'dark'}
              onClick={() => setTheme('dark')}
              className={`p-3 rounded-lg border text-xs font-mono flex items-center justify-center gap-2 transition-all ${
                theme === 'dark'
                  ? 'bg-raised border-accent-primary text-accent-primary font-bold shadow-sm ring-1 ring-accent-primary'
                  : 'bg-raised/40 border-border text-text-muted hover:text-text-primary'
              }`}
            >
              <Moon className="w-4 h-4" /> Dark
            </button>

            <button
              aria-pressed={theme === 'light'}
              onClick={() => setTheme('light')}
              className={`p-3 rounded-lg border text-xs font-mono flex items-center justify-center gap-2 transition-all ${
                theme === 'light'
                  ? 'bg-raised border-accent-primary text-accent-primary font-bold shadow-sm ring-1 ring-accent-primary'
                  : 'bg-raised/40 border-border text-text-muted hover:text-text-primary'
              }`}
            >
              <Sun className="w-4 h-4" /> Light
            </button>

            <button
              aria-pressed={theme === 'system'}
              onClick={() => setTheme('system')}
              className={`p-3 rounded-lg border text-xs font-mono flex items-center justify-center gap-2 transition-all ${
                theme === 'system'
                  ? 'bg-raised border-accent-primary text-accent-primary font-bold shadow-sm ring-1 ring-accent-primary'
                  : 'bg-raised/40 border-border text-text-muted hover:text-text-primary'
              }`}
            >
              <Monitor className="w-4 h-4" /> System
            </button>
          </div>
        </div>

        {/* Accessibility & Motion */}
        <div className="p-6 rounded-xl bg-surface border border-border space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <Sliders className="w-4 h-4 text-accent-secondary" />
            <h3 className="font-semibold text-sm text-text-primary">Motion & Accessibility</h3>
          </div>
          <p className="text-xs text-text-muted">
            Respect system accessibility preferences or suppress live chart and drawer motion.
          </p>

          <div className="flex items-center justify-between pt-2 max-w-md">
            <div>
              <span className="text-xs font-bold text-text-primary block">Reduce Motion</span>
              <span className="text-[11px] text-text-muted">Disable CSS transitions and slide-in animations</span>
            </div>
            <input
              type="checkbox"
              aria-label="Reduce motion"
              checked={reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
              className="w-4 h-4 accent-accent-primary cursor-pointer"
            />
          </div>
        </div>

        {/* Audio Alerts */}
        <div className="p-6 rounded-xl bg-surface border border-border space-y-4">
          <div className="flex items-center gap-2 mb-2">
            {soundEnabled ? <Volume2 className="w-4 h-4 text-success" /> : <VolumeX className="w-4 h-4 text-text-muted" />}
            <h3 className="font-semibold text-sm text-text-primary">Incident Audio Chimes</h3>
          </div>
          <p className="text-xs text-text-muted">
            This console stores your audio preference. Audible notifications are currently unavailable.
          </p>

          <div className="flex items-center justify-between pt-2 max-w-md">
            <div>
              <span className="text-xs font-bold text-text-primary block">Critical Alert Sound</span>
              <span className="text-[11px] text-text-muted">Save this preference on this browser</span>
            </div>
            <input
              type="checkbox"
              aria-label="Incident audio chimes"
              checked={soundEnabled}
              onChange={(e) => setSoundEnabled(e.target.checked)}
              className="w-4 h-4 accent-accent-primary cursor-pointer"
            />
          </div>
        </div>

        {/* Telemetry Polling & Alerts */}
        <div className="p-6 rounded-xl bg-surface border border-border space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <Bell className="w-4 h-4 text-warning" />
            <h3 className="font-semibold text-sm text-text-primary">Polling Cadence</h3>
          </div>
          <p className="text-xs text-text-muted">
            During stream outages, refresh active views at this interval. Regular polling continues. Missed stream messages cannot be replayed.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-lg pt-2 text-xs font-mono">
            <div>
              <label htmlFor="resync-interval" className="text-text-muted block mb-1.5">REST Resync Interval (seconds):</label>
              <select
                id="resync-interval"
                value={refreshInterval}
                onChange={(e) => setRefreshInterval(parseInt(e.target.value, 10))}
                className="w-full px-3 py-2 rounded-lg border border-border bg-raised text-text-primary outline-none"
              >
                <option value={5}>5 seconds</option>
                <option value={10}>10 seconds (Default)</option>
                <option value={30}>30 seconds</option>
                <option value={60}>60 seconds</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
