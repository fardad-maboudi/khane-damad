import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    path.resolve(__dirname, './site/index.html'),
    path.resolve(__dirname, './site/src/**/*.{js,jsx,ts,tsx}'),
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-body)'],
        heading: ['var(--font-heading)'],
        display: ['var(--font-display)'],
      },
      colors: {
        forest: {
          50: '#eef3ef',
          100: '#d6e3da',
          200: '#aac6b5',
          300: '#78a28b',
          400: '#4a7d63',
          500: '#2f6049',
          600: '#234c3a',
          700: '#1d3d30',
          800: '#162e24',
          900: '#0f2019',
          950: '#09140f',
        },
        brass: {
          100: '#f7f1e3',
          200: '#e6d4ac',
          300: '#d4b982',
          400: '#c2a064',
          500: '#b08d57',
          600: '#8f6f3c',
          700: '#6f5428',
          800: '#533e1c',
        },
        ivory: {
          50: '#fcfaf5',
          100: '#f7f2e7',
          200: '#ede5d1',
          300: '#ded3b9',
        },
        charcoal: {
          700: '#34363a',
          800: '#232528',
          900: '#17181a',
        },
        neutral: {
          50: '#faf7f0',
          100: '#f0eadc',
          200: '#e0d8c4',
          300: '#c9bfa5',
          400: '#a69d86',
          500: '#857d69',
          600: '#6a6354',
          700: '#4e4a40',
          800: '#34332e',
          900: '#232422',
          950: '#171816',
        },
        brand: {
          50: '#eef3ef',
          100: '#d6e3da',
          200: '#aac6b5',
          300: '#78a28b',
          400: '#4a7d63',
          500: '#2f6049',
          600: '#234c3a',
          700: '#1d3d30',
          800: '#162e24',
          900: '#0f2019',
          950: '#09140f',
        },
        danger: {
          DEFAULT: '#8a2a22',
          50: '#fbeeea',
          100: '#f6dcd7',
          200: '#ebb9b0',
          600: '#8a2a22',
          700: '#7a241c',
          800: '#702019',
          900: '#5c1b16',
        },
        primary: {
          DEFAULT: '#1d3d30',
          ink: '#0f2019',
        },
        'on-primary': '#fcfaf5',
        surface: '#fcfaf5',
        subtle: '#f0eadc',
        border: '#ded3b9',
        foreground: '#17181a',
        'muted-foreground': '#5b5a52',
      },
    },
  },
  plugins: [],
};
