import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OTHER_CIRCLENOTE_TOOLS } from '../circleNoteTools';
import { messages } from '../messages';
import { Footer } from './Footer';

describe('Footer', () => {
  it('既存2作と同じ順に並び、「安全性とプライバシー」で確かめ方（DL-02）を開く', () => {
    const onOpenSafety = vi.fn();
    render(<Footer onOpenSafety={onOpenSafety} />);
    const policy = screen.getByRole('navigation', { name: messages.footer.policyLabel });
    expect(Array.from(policy.children).map((el) => el.textContent)).toEqual([
      messages.footer.safety,
      messages.footer.licenses,
      messages.footer.terms,
      messages.footer.privacy,
    ]);
    fireEvent.click(screen.getByRole('button', { name: messages.footer.safety }));
    expect(onOpenSafety).toHaveBeenCalledTimes(1);
  });

  it('他のツールは CircleNote のツール一覧から自分以外を並べ、別タブで開く（docs/01 の 3.5）', () => {
    render(<Footer onOpenSafety={vi.fn()} />);
    const tools = screen.getByRole('navigation', { name: messages.footer.toolsLabel });
    const links = Array.from(tools.querySelectorAll('a'));
    expect(links.map((a) => a.textContent)).toEqual(
      OTHER_CIRCLENOTE_TOOLS.map((tool) => tool.label),
    );
    expect(links.map((a) => a.getAttribute('href'))).toEqual(
      OTHER_CIRCLENOTE_TOOLS.map((tool) => tool.href),
    );
    expect(links.map((a) => a.textContent)).not.toContain('Snap-Redact');
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });
});
