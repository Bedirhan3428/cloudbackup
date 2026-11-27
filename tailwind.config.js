/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        bg:      '#000000',
        surface: '#0a0a0a',
        card:    '#0a0a0a',
        border:  '#262626',
        accent:  '#ffffff',
        accent2: '#d4d4d4',
      },
    },
  },
  plugins: [],
}
