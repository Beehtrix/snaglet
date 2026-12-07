/**
 * TextSizeSection: one "A" per text size and a sample line. Picking a size
 * applies live to anything showing that thread and is kept per thread.
 */

import { render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { setThreadTextSize, useThreadTextSize } from '../threadTextSize';
import { TextSizeSection } from './TextSizeSection';

const THREAD_ID = 'thread-1111111111111-aaaaaaaaa';
const OTHER_THREAD_ID = 'thread-2222222222222-bbbbbbbbb';

afterEach(() => {
  setThreadTextSize(THREAD_ID, 'small');
  setThreadTextSize(OTHER_THREAD_ID, 'small');
  window.localStorage.clear();
});

describe('TextSizeSection', () => {
  it('offers one "A" per size, each drawn at its size, with Small selected by default', () => {
    render(<TextSizeSection threadId={THREAD_ID} />);
    expect(screen.getByRole('heading', { name: /Text size/ })).toBeInTheDocument();
    const radios = within(screen.getByRole('radiogroup', { name: 'Text size' })).getAllByRole(
      'radio'
    );
    expect(radios.map((radio) => radio.getAttribute('aria-label'))).toEqual([
      'Small',
      'Medium',
      'Large',
      'Extra large',
    ]);
    expect(radios.map((radio) => radio.textContent)).toEqual(['A', 'A', 'A', 'A']);
    expect(radios.map((radio) => (radio.firstElementChild as HTMLElement).style.fontSize)).toEqual([
      '14px',
      '15.5px',
      '17px',
      '19px',
    ]);
    expect(screen.getByRole('radio', { name: 'Small' })).toHaveAttribute('aria-checked', 'true');
  });

  it('previews a sample line at the selected size, with its name', async () => {
    const user = userEvent.setup();
    render(<TextSizeSection threadId={THREAD_ID} />);
    const sample = screen.getByTestId('text-size-sample');
    expect(sample).toHaveTextContent('Aa Bb Cc 123');
    expect(sample).toHaveStyle({ fontSize: '14px' });

    await user.click(screen.getByRole('radio', { name: 'Large' }));
    expect(sample).toHaveStyle({ fontSize: '17px' });
    expect(sample.previousElementSibling).toHaveTextContent('Large');
  });

  it('applies the picked size live to this thread only, and keeps it', async () => {
    const user = userEvent.setup();
    const chat = renderHook(() => useThreadTextSize(THREAD_ID));
    const other = renderHook(() => useThreadTextSize(OTHER_THREAD_ID));
    render(<TextSizeSection threadId={THREAD_ID} />);

    await user.click(screen.getByRole('radio', { name: 'Extra large' }));

    expect(screen.getByRole('radio', { name: 'Extra large' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(chat.result.current).toBe('xlarge');
    expect(other.result.current).toBe('small');
    expect(window.localStorage.getItem(`snaglet.dashboard.chat.textSize.${THREAD_ID}`)).toBe(
      'xlarge'
    );
  });

  it('shows the size already chosen for the thread', () => {
    setThreadTextSize(THREAD_ID, 'medium');
    render(<TextSizeSection threadId={THREAD_ID} />);
    expect(screen.getByRole('radio', { name: 'Medium' })).toHaveAttribute('aria-checked', 'true');
  });
});
