import { describe, expect, it } from 'vitest';
import { GRUMPYS_COLOR, contrastWithWhite, readableColor, withCurrentColor } from './theme.ts';

describe('business colours', () => {
  it('[F14-01] the old amber of Grumpy\'s reads as black; a picked colour and other businesses are kept', () => {
    expect(withCurrentColor({ id: 'grumpys', color: '#b45309' }).color).toBe('#111111');
    expect(withCurrentColor({ id: 'grumpys', color: '#7C3AED' }).color).toBe('#7C3AED');
    expect(withCurrentColor({ id: 'stall', color: '#B45309' }).color).toBe('#B45309');
  });

  it('[F14-03] dark colours are kept, light ones darkened until white text is readable', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 1);
    expect(readableColor('#111111')).toBe('#111111');
    expect(readableColor('#0F766E')).toBe('#0F766E');
    for (const light of ['#FFFF00', '#FFFFFF', '#F2B705', '#FF69B4']) expect(contrastWithWhite(readableColor(light))).toBeGreaterThanOrEqual(4.5);
    expect(readableColor('red')).toBe(GRUMPYS_COLOR);
  });
});
