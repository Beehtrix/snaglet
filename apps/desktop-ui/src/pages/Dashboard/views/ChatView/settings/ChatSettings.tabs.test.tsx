/**
 * Which settings tabs a thread shows: a regular thread has four (its
 * project, prompt, notifications and conversation limits live under General,
 * section id `context`); a subagent's thread only Maintenance (Snaglet sets
 * its limits itself, and nobody watches a helper thread for a run-ended
 * alert). Each agent's settings are on its avatar above the composer.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

vi.mock('./ContextSection', () => ({ ContextSection: () => <div>context-body</div> }));
vi.mock('./RoutingSection', () => ({ RoutingSection: () => <div>routing-body</div> }));
vi.mock('./MaintenanceSection', () => ({ MaintenanceSection: () => <div>maintenance-body</div> }));

import { ChatSettings } from './ChatSettings';

describe('ChatSettings tabs', () => {
  it('a regular thread shows General, Routing and Maintenance, and opens on General', () => {
    render(<ChatSettings threadId="thread-1" />);
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['General', 'Routing', 'Maintenance']);
    expect(screen.getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('context-body')).toBeInTheDocument();
  });

  it('has no Notifications, Context or Agents tab', () => {
    render(<ChatSettings threadId="thread-1" />);
    expect(screen.queryByRole('tab', { name: 'Agents' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Notifications' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Context' })).not.toBeInTheDocument();
  });

  it('General is reachable again after switching tabs', () => {
    render(<ChatSettings threadId="thread-1" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Routing' }));
    expect(screen.queryByText('context-body')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'General' }));
    expect(screen.getByText('context-body')).toBeInTheDocument();
  });

  it("a subagent's thread shows Maintenance alone, with no tab strip", () => {
    render(<ChatSettings threadId="thread-1" helperThread onOpenTrim={vi.fn()} />);
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByText('maintenance-body')).toBeInTheDocument();
    expect(screen.queryByText('context-body')).not.toBeInTheDocument();
  });
});
