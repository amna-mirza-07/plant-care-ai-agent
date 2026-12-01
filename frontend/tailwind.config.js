/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#eef7f2',
          100: '#d6ecdf',
          200: '#b0d9c2',
          300: '#7dbe9d',
          400: '#499d76',
          500: '#277f59',
          600: '#196545',
          700: '#145038',
          800: '#11402d',
          900: '#0b2e21',
          950: '#061c14',
        },
      },
      boxShadow: {
        card: '0 1px 3px rgba(15, 61, 46, 0.05), 0 8px 24px -8px rgba(15, 61, 46, 0.08)',
      },
    },
  },
  plugins: [],
};
