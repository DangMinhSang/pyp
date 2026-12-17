/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: {
          dark: '#16181c',
          light: '#ffffff',
        },
        chrome: {
          dark: '#111214',
          light: '#f6f7f9',
        },
        panel: {
          dark: '#1c1f24',
          light: '#ffffff',
        },
        divider: {
          dark: '#2a2e35',
          light: '#e4e7ec',
        },
        accent: {
          DEFAULT: '#2563eb',
          dark: '#3b76e8',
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
