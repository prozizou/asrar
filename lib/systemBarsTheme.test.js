import { describe, it, expect } from 'vitest';
import { systemBarsStyle, themeColor } from './systemBarsTheme';

describe('barres système selon le thème', () => {
  it('icônes sombres en thème clair, claires en thème sombre', () => {
    expect(systemBarsStyle('light')).toBe('LIGHT');
    expect(systemBarsStyle('dark')).toBe('DARK');
    expect(systemBarsStyle(undefined)).toBe('DARK');
  });
  it('theme-color = fond du thème', () => {
    expect(themeColor('light')).toBe('#f4f4f5');
    expect(themeColor('dark')).toBe('#121212');
  });
});
