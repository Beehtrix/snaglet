import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

vi.mock('@desktop/utils/api', () => ({
  threadsApi: { get: vi.fn(), updateDispatchMode: vi.fn() },
}));
import { threadsApi } from '@desktop/utils/api';
import { RoutingSection } from './RoutingSection';

type Thread = Awaited<ReturnType<typeof threadsApi.get>>;
const thread = (dispatchMode: 'all' | 'mentioned') => ({ id: 'thread-1', dispatchMode }) as Thread;

beforeEach(() => {
  vi.mocked(threadsApi.get).mockReset().mockResolvedValue(thread('mentioned'));
  vi.mocked(threadsApi.updateDispatchMode).mockReset().mockResolvedValue(thread('all'));
});

describe('RoutingSection', () => {
  it('is headed Who replies and shows the saved choice with what it means', async () => {
    render(<RoutingSection threadId="thread-1" />);
    expect(screen.getByRole('heading', { name: 'Who replies' })).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: '@mention only' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Everyone' })).not.toBeChecked();
    expect(screen.getByText(/Only agents that you or another agent @mentions reply/)).toBeVisible();
  });

  it('saves a new choice', async () => {
    render(<RoutingSection threadId="thread-1" />);
    await userEvent.click(await screen.findByRole('radio', { name: 'Everyone' }));

    expect(threadsApi.updateDispatchMode).toHaveBeenCalledWith('thread-1', 'all');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Everyone' })).toBeChecked());
    expect(screen.getByText(/Every agent replies in parallel/)).toBeVisible();
  });

  it('replaces the loading hint with the error when the thread cannot load', async () => {
    vi.mocked(threadsApi.get).mockRejectedValueOnce(new Error('thread unavailable'));
    render(<RoutingSection threadId="thread-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('thread unavailable');
    expect(screen.queryByText('Loading…')).toBeNull();
    expect(screen.queryByText('Up to date')).toBeNull();
  });
});
