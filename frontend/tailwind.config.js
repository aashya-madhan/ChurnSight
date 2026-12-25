/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        plum: {
          DEFAULT: '#49375F',
          dark: '#3A2B4C',
          soft: '#EDE7F3',
        },
        violet: {
          DEFAULT: '#8061A2',
        },
        canvas: '#F6F4FA',
        surface: '#FFFFFF',
        ink: {
          DEFAULT: '#292331',
          soft: '#62596E',
        },
        line: '#E1DCE8',
        clay: '#B1846C',
        danger: {
          DEFAULT: '#8C2F2F',
          soft: '#F8EEEE',
        },
        ok: {
          DEFAULT: '#1F6B45',
          soft: '#E8F3EC',
        },
        warn: {
          DEFAULT: '#7A4E32',
          soft: '#F6EFE8',
        },
      },
      fontFamily: {
        sans: ['Segoe UI', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        sm: '4px',
        md: '6px',
      },
      boxShadow: {
        none: 'none',
      },
    },
  },
  plugins: [],
}
