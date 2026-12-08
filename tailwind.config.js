export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: { navy: '#062540', orange: { DEFAULT: '#F26A1B', soft: '#F28749', light: '#F2B999' }, canvas: '#F2F2F2' },
      fontFamily: { sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};
