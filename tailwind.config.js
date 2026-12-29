/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        studio: {
          950: 'rgb(var(--studio-950) / <alpha-value>)',
          900: 'rgb(var(--studio-900) / <alpha-value>)',
          850: 'rgb(var(--studio-850) / <alpha-value>)',
          800: 'rgb(var(--studio-800) / <alpha-value>)',
          700: 'rgb(var(--studio-700) / <alpha-value>)',
          600: 'rgb(var(--studio-600) / <alpha-value>)',
        },
        accent: {
          cyan: '#06b6d4',
          emerald: '#10b981',
          violet: '#8b5cf6',
          amber: '#f59e0b',
          rose: '#f43f5e',
        },
      },
      fontFamily: {
        sans: ['var(--font-ui)', 'Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['var(--font-code)', 'JetBrains Mono', 'Cascadia Code', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
