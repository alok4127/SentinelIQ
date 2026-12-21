/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--color-canvas-rgb))',
        sidebar: 'rgb(var(--color-sidebar-rgb))',
        surface: 'rgb(var(--color-surface-rgb))',
        raised: 'rgb(var(--color-raised-rgb))',
        border: 'rgb(var(--color-border-rgb))',
        'border-hover': 'rgb(var(--color-border-hover-rgb))',
        'text-primary': 'rgb(var(--color-text-primary-rgb))',
        'text-secondary': 'rgb(var(--color-text-secondary-rgb))',
        'text-muted': 'rgb(var(--color-text-muted-rgb))',
        'accent-primary': 'rgb(var(--color-accent-primary-rgb))',
        'accent-secondary': 'rgb(var(--color-accent-secondary-rgb))',
        success: 'rgb(var(--color-success-rgb))',
        warning: 'rgb(var(--color-warning-rgb))',
        critical: 'rgb(var(--color-critical-rgb))',
        info: 'rgb(var(--color-info-rgb))',
        'chart-teal': 'var(--chart-teal)',
        'chart-coral': 'var(--chart-coral)',
        'chart-blue': 'var(--chart-blue)',
        'chart-violet': 'var(--chart-violet)',
        'chart-amber': 'var(--chart-amber)',
        'chart-mint': 'var(--chart-mint)',
      },
      fontFamily: {
        sans: ['Inter Variable', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono Variable', 'Fira Code', 'monospace'],
      },
      borderRadius: {
        card: '12px',
      },
      transitionDuration: {
        'micro': '120ms',
        'page': '180ms',
      }
    },
  },
  plugins: [],
}
