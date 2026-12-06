/**
 * ChatSettings: the pane's "Open in sidebar" sits above the sections when the
 * thread view asks for it.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

vi.mock('./ContextSection', () => ({ ContextSection: () => <div>context-body</div> }));

import { ChatSettings } from './ChatSettings';
import { OpenInSidebarContext } from '../../../chrome/PaneChrome/openInSidebar';

describe('ChatSettings -> Open in sidebar', () => {
  const pane = { available: true, open: vi.fn(), claim: () => () => undefined };

  it("shows the pane's Open in sidebar above the sections when asked (ChatView)", async () => {
    render(
      <OpenInSidebarContext.Provider value={pane}>
        <ChatSettings threadId="t1" showOpenInSidebar />
      </OpenInSidebarContext.Provider>
    );
    const button = await screen.findByRole('button', { name: 'Open in sidebar' });
    await userEvent.click(button);
    expect(pane.open).toHaveBeenCalledTimes(1);
  });

  it('shows none unless asked', () => {
    render(
      <OpenInSidebarContext.Provider value={pane}>
        <ChatSettings threadId="t1" />
      </OpenInSidebarContext.Provider>
    );
    expect(screen.queryByRole('button', { name: 'Open in sidebar' })).not.toBeInTheDocument();
  });
});
