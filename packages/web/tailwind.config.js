/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: {
          dark: '#0b1120',
          light: '#f1f5f9',
        },
      },
      fontFamily: {
        sans: [
          '"Segoe UI Variable Text"',
          '"Segoe UI"',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Roboto',
          '"Noto Sans"',
          '"Noto Sans SC"',
          '"Noto Sans JP"',
          'sans-serif',
        ],
        mono: [
          '"Cascadia Code"',
          '"JetBrains Mono"',
          '"Fira Code"',
          'Consolas',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'monospace',
        ],
        serif: [
          '"Noto Serif"',
          'Georgia',
          '"Times New Roman"',
          'Cambria',
          'serif',
        ],
      },
    },
  },
  plugins: [],
};
