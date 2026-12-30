/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#0B0E11',
        charcoal: '#12161C',
        slatecard: '#181E27',
        gold: {
          DEFAULT: '#D4AF37',
          light: '#E8C96A',
          dark: '#A47F1B',
          soft: '#F4E4B0',
        },
        felt: {
          light: '#116B49',
          DEFAULT: '#0C4F35',
          dark: '#072E20',
        },
      },
      fontFamily: {
        display: ['Cinzel', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        gold: '0 0 24px rgba(212, 175, 55, 0.25)',
        table: '0 32px 80px rgba(0, 0, 0, 0.72), inset 0 0 90px rgba(0, 0, 0, 0.45)',
        card: '0 6px 18px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
};
