/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
      },
      colors: {
        forest: {
          50: '#eef4ef',
          100: '#d7e6da',
          200: '#b3cfb8',
          300: '#84b08e',
          400: '#5a8f67',
          500: '#397049',
          600: '#275837',
          700: '#1d452b',
          800: '#163828',
          900: '#0f291d',
          950: '#081911',
        },
        ivory: {
          50: '#FFFDF9',
          100: '#FAF7F0',
          200: '#F3EDE1',
          300: '#E7DEC9',
        },
        sage: {
          50: '#F5F7F3',
          100: '#EBF0E8',
          200: '#D8E2D3',
          300: '#B8C9B1',
          500: '#6B8570',
          700: '#49614E',
        },
        earth: {
          100: '#EFE8DC',
          200: '#DFD3BF',
          400: '#A58B70',
          600: '#785F47',
          800: '#4E3C2B',
        },
        blush: {
          50: '#FDF5F4',
          100: '#FAE8E6',
          200: '#F2CFCB',
          500: '#C5756E',
          700: '#9B4F49',
        },
      },
      boxShadow: {
        card: '0 2px 10px -2px rgba(22, 56, 40, 0.04), 0 12px 28px -12px rgba(22, 56, 40, 0.08)',
        'card-hover': '0 4px 16px -4px rgba(22, 56, 40, 0.07), 0 18px 34px -12px rgba(22, 56, 40, 0.13)',
        soft: '0 1px 2px rgba(22, 56, 40, 0.04)',
      },
    },
  },
  plugins: [],
};
