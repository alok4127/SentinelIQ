/** @type {import('tailwindcss').Config} */
function withOpacity(variableName) {
  return ({ opacityValue }) => {
    if (opacityValue !== undefined) {
      return `rgba(var(${variableName}), ${opacityValue})`;
    }
    return `rgb(var(${variableName}))`;
  };
}

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: withOpacity('--color-canvas-rgb'),
        sidebar: withOpacity('--color-sidebar-rgb'),
        surface: withOpacity('--color-surface-rgb'),
        raised: withOpacity('--color-raised-rgb'),
        border: withOpacity('--color-border-rgb'),
        'border-hover': withOpacity('--color-border-hover-rgb'),
        'text-primary': withOpacity('--color-text-primary-rgb'),
        'text-secondary': withOpacity('--color-text-secondary-rgb'),
        'text-muted': withOpacity('--color-text-muted-rgb'),
        'accent-primary': withOpacity('--color-accent-primary-rgb'),
        'accent-secondary': withOpacity('--color-accent-secondary-rgb'),
        success: withOpacity('--color-success-rgb'),
        warning: withOpacity('--color-warning-rgb'),
        critical: withOpacity('--color-critical-rgb'),
        info: withOpacity('--color-info-rgb'),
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
