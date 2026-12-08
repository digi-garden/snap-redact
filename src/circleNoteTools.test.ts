import { describe, expect, it } from 'vitest';
import data from '@digi-garden/circlenote-tools/tools.json';
import {
  CIRCLE_NOTE_ORIGIN,
  OTHER_CIRCLENOTE_TOOLS,
  SELF_ID,
  toCircleNoteToolLinks,
} from './circleNoteTools';

describe('circleNoteTools（フッターの他のツール、docs/01 の 3.5・docs/04 の 3.3）', () => {
  it('パッケージの一覧から、自分以外を一覧の順に並べる', () => {
    const expected = data.tools.filter((tool) => tool.id !== SELF_ID).map((tool) => tool.id);
    expect(OTHER_CIRCLENOTE_TOOLS.map((tool) => tool.id)).toEqual(expected);
    expect(OTHER_CIRCLENOTE_TOOLS.some((tool) => tool.id === SELF_ID)).toBe(false);
  });

  it('リンク先はすべて https://circle-note.com/<英小文字・数字・ハイフン>/ の形', () => {
    expect(OTHER_CIRCLENOTE_TOOLS.length).toBeGreaterThan(0);
    for (const tool of OTHER_CIRCLENOTE_TOOLS) {
      expect(tool.href).toMatch(/^https:\/\/circle-note\.com\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/);
    }
  });

  it('path の形が正しくないものは表示しない', () => {
    const links = toCircleNoteToolLinks([
      { id: 'ok', label: 'OK', path: '/ok-tool/' },
      { id: 'abs', label: 'Absolute', path: 'https://example.com/' },
      { id: 'proto', label: 'Protocol-relative', path: '//example.com/' },
      { id: 'query', label: 'Query', path: '/tool/?q=1' },
      { id: 'up', label: 'Parent', path: '/../x/' },
      { id: 'upper', label: 'Upper', path: '/Tool/' },
      { id: 'noslash', label: 'No trailing slash', path: '/tool' },
      { id: SELF_ID, label: 'Self', path: `/${SELF_ID}/` },
    ]);
    expect(links).toEqual([{ id: 'ok', label: 'OK', href: `${CIRCLE_NOTE_ORIGIN}/ok-tool/` }]);
  });
});
