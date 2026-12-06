/**
 * ChatSettings: one scrolling page. The sections are stubbed; their order,
 * who sees which, and the hosted Trim view are under test.
 */
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

vi.mock('./TextSizeSection', () => ({
  TextSizeSection: () => <p data-testid="section">text-size</p>,
}));
vi.mock('./RoutingSection', () => ({
  RoutingSection: () => <p data-testid="section">who-replies</p>,
}));
vi.mock('./ThreadInstructionsSection', () => ({
  ThreadInstructionsSection: () => <p data-testid="section">instructions</p>,
}));
vi.mock('./ConversationLimits', () => ({
  ConversationLimits: () => <p data-testid="section">limits</p>,
}));
vi.mock('./HistorySection', () => ({
  HistorySection: ({ onOpenTrim }: { onOpenTrim: () => void }) => (
    <div>
      <p data-testid="section">history</p>
      <button onClick={onOpenTrim}>Trim…</button>
    </div>
  ),
}));

import { ChatSettings } from './ChatSettings';
import { OpenInSidebarContext } from '../../../chrome/PaneChrome/openInSidebar';

const sections = () => screen.getAllByTestId('section').map((el) => el.textContent);

describe('ChatSettings page', () => {
  it('shows every section in order when the thread has several agents', () => {
    render(<ChatSettings threadId="thread-1" agentCount={2} onOpenTrim={vi.fn()} />);
    expect(sections()).toEqual(['text-size', 'who-replies', 'instructions', 'limits', 'history']);
  });

  it('hides Who replies when the thread has one agent', () => {
    render(<ChatSettings threadId="thread-1" agentCount={1} onOpenTrim={vi.fn()} />);
    expect(sections()).toEqual(['text-size', 'instructions', 'limits', 'history']);
  });

  it('has no tabs and no notifications', () => {
    render(<ChatSettings threadId="thread-1" agentCount={2} onOpenTrim={vi.fn()} />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText(/notification/i)).toBeNull();
  });

  it("a subagent's thread shows History alone", () => {
    render(<ChatSettings threadId="thread-1" agentCount={2} helperThread onOpenTrim={vi.fn()} />);
    expect(sections()).toEqual(['history']);
  });

  it("shows the pane's Open in sidebar above the sections", async () => {
    const pane = { available: true, open: vi.fn(), claim: () => () => undefined };
    render(
      <OpenInSidebarContext.Provider value={pane}>
        <ChatSettings threadId="thread-1" agentCount={1} onOpenTrim={vi.fn()} />
      </OpenInSidebarContext.Provider>
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Open in sidebar' }));
    expect(pane.open).toHaveBeenCalledTimes(1);
  });
});

function TrimHarness() {
  const [trimActive, setTrimActive] = useState(false);
  return (
    <ChatSettings
      threadId="thread-1"
      agentCount={2}
      onOpenTrim={() => setTrimActive(true)}
      trimPanel={
        trimActive ? (
          <div data-testid="trim-panel">
            <button onClick={() => setTrimActive(false)}>Cancel</button>
          </div>
        ) : null
      }
    />
  );
}

describe('ChatSettings hosted Trim view', () => {
  it('replaces the page with the Trim view, and Cancel returns to the page', async () => {
    const user = userEvent.setup();
    render(<TrimHarness />);

    await user.click(screen.getByRole('button', { name: 'Trim…' }));
    expect(screen.getByTestId('trim-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('section')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open in sidebar' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('trim-panel')).toBeNull();
    expect(sections()).toEqual(['text-size', 'who-replies', 'instructions', 'limits', 'history']);
  });
});
