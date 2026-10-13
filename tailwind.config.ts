import type { Config } from 'tailwindcss';
const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './components/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: { extend: { colors: { brand: '#4F46E5', ink: '#0F172A', muted: '#64748B', success: '#10B981', warning: '#F59E0B' }, borderRadius: { card: '12px' }, boxShadow: { soft: '0 14px 45px rgba(15,23,42,.08)' } } },
  plugins: []
};
export default config;
