/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,ts,jsx,tsx}', './components/**/*.{js,ts,jsx,tsx}', './lib/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1B2430',
        slate: '#3C4859',
        mist: '#F5F6F8',
        line: '#DDE1E7',
        brass: '#8A6D3B',
        good: '#2E7D5B',
        bad: '#B23A34'
      },
      fontFamily: {
        display: ['Georgia', 'Cambria', 'serif'],
        body: ['-apple-system', 'Segoe UI', 'Helvetica', 'Arial', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace']
      }
    }
  },
  plugins: []
};
