import { describe, expect, it } from 'vitest';

import { themeColors } from '../../../theme/colors';
import { getLevelTone } from '../habitPresentation';

describe('habit record tones', () => {
  it('gives every quantity tier the same selected tone in both themes', () => {
    for (const colors of Object.values(themeColors)) {
      for (const key of ['water', 'fiber', 'movement'] as const) {
        const tone = getLevelTone(colors, 'good', key);
        expect(getLevelTone(colors, 'low', key)).toEqual(tone);
        expect(getLevelTone(colors, 'medium', key)).toEqual(tone);
      }
    }
  });

  it('keeps no bowel movement neutral and preserves the discomfort cue', () => {
    for (const colors of Object.values(themeColors)) {
      expect(getLevelTone(colors, 'not_today', 'bowel').color).toBe(colors.textMuted);
      expect(getLevelTone(colors, 'low', 'bowel').color).toBe(colors.warning);
    }
  });
});
