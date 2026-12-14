/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#FAF9F6',
        surface: '#FFFFFF',
        navy: '#0F172A',
        indigoPrimary: '#4F46E5',
      },
      borderRadius: {
        card: '12px',
      },
    },
  },
  plugins: [],
};
