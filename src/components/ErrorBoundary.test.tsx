import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../messages';
import { ErrorBoundary } from './ErrorBoundary';

function Boom(): never {
  throw new Error('boom');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ErrorBoundary', () => {
  it('子で例外が出たら案内に切り替え、内容は Console にだけ出す', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <ErrorBoundary mac={false}>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain(messages.crashed.title);
    expect(consoleError.mock.calls.some((args) => args[0] === '[snap-redact] 想定外のエラー')).toBe(
      true,
    );
  });

  it('例外がなければ子をそのまま表示する', () => {
    render(
      <ErrorBoundary mac={false}>
        <p>ok</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('ok').textContent).toBe('ok');
  });

  it.each([
    [true, '⌘R', 'F5'],
    [false, 'F5 キー', '⌘R'],
  ])('再読み込みのキーは OS に合わせて1つだけ出す（mac=%s）', (mac, shown, hidden) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <ErrorBoundary mac={mac}>
        <Boom />
      </ErrorBoundary>,
    );
    const text = screen.getByRole('alert').textContent ?? '';
    expect(text).toContain(shown);
    expect(text).not.toContain(hidden);
  });
});
