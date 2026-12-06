/**
 * The second page of an agent's popover: each section says whether it is the
 * agent's default or overridden for this thread, tool permissions are a mode
 * and a checklist, and the budget saves as its controls change.
 */
import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SnagletAgent } from '@snaglet/shared/types';
import type { ThreadParticipant } from '@desktop/utils/api';
import { MoreSettingsPage } from './MoreSettingsPage';

const api = vi.hoisted(() => ({ updateParticipantOverrides: vi.fn() }));

vi.mock('@desktop/utils/api', () => ({ threadsApi: api }));
vi.mock('@desktop/hooks/useToolOptions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@desktop/hooks/useToolOptions')>()),
  useToolOptions: () => [
    { id: 'notes_read', name: 'Read notes', categoryPath: 'Notes' },
    { id: 'notes_write', name: 'Write notes', categoryPath: 'Notes' },
  ],
}));
vi.mock('@desktop/features/rich-markdown/workspace-editor/index.js', () => ({
  WorkspaceEditor: () => null,
  EditorSaveHint: () => null,
  useEditorSaveStatus: () => ({
    status: { state: 'idle', error: null },
    onSaveStateChange: vi.fn(),
  }),
}));
vi.mock('@desktop/features/skills', () => ({
  ThreadSkillsSection: ({ agentName }: { agentName: string }) => <div>Skills for {agentName}</div>,
}));

const AGENT: SnagletAgent = {
  id: 'test-agent-a',
  name: 'Test Agent',
  provider: 'provider-a',
  modelId: 'model-a',
  credentialId: null,
  systemPrompt: '',
  rawSystemPrompt: null,
  toolAccessMode: null,
  toolAccessAllowList: null,
  toolAccessDenyList: null,
  mcpServers: null,
  toolOverrides: null,
  maxToolCallsPerTurn: null,
  maxDurationSeconds: null,
  fallbacks: null,
  disableModelFallback: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  archived: false,
  archivedAt: null,
};

const PARTICIPANT: ThreadParticipant = {
  id: 'participant-1',
  threadId: 'thread-1',
  memberId: 'member-1',
  kind: 'agent',
  agentId: 'test-agent-a',
  role: 'assistant',
  credentialId: null,
  providerId: null,
  modelId: null,
  addedAt: '2026-01-01T00:00:00.000Z',
  systemPromptAddendum: null,
  toolAccessMode: null,
  toolAccessAllowList: null,
  toolAccessDenyList: null,
  toolOverrides: null,
  maxToolCallsPerTurn: null,
  maxDurationSeconds: null,
  autoRespond: true,
  disableFallback: false,
};

function Page({
  agent = AGENT,
  initial = PARTICIPANT,
}: {
  agent?: SnagletAgent;
  initial?: ThreadParticipant;
}) {
  const [participant, setParticipant] = useState(initial);
  return (
    <MoreSettingsPage
      threadId="thread-1"
      participant={participant}
      agent={agent}
      onParticipantUpdated={setParticipant}
      onBack={vi.fn()}
    />
  );
}

const toggle = (name: RegExp) => screen.getByRole('button', { name });
const section = (name: RegExp) => within(toggle(name).closest('section')!);

async function open(name: RegExp) {
  await userEvent.click(toggle(name));
  return section(name);
}

beforeEach(() => {
  api.updateParticipantOverrides.mockReset();
  let saved = PARTICIPANT;
  api.updateParticipantOverrides.mockImplementation(
    async (_threadId: string, _agentId: string, patch: Partial<ThreadParticipant>) => {
      saved = { ...saved, ...patch };
      return saved;
    }
  );
});

describe('the sections', () => {
  it('are closed rows that say the agent’s defaults are in use', () => {
    render(<Page />);

    expect(toggle(/^Thread instructions/)).toHaveAccessibleName('Thread instructions, None');
    expect(toggle(/^Tool permissions/)).toHaveAccessibleName('Tool permissions, All tools');
    expect(toggle(/^Budget/)).toHaveAccessibleName('Budget, Agent defaults');
    for (const name of [/^Thread instructions/, /^Tool permissions/, /^Budget/]) {
      expect(toggle(name)).toHaveAttribute('aria-expanded', 'false');
      expect(section(name).getByText('default')).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: 'Back to default' })).toBeNull();
    expect(screen.getByText('Skills for Test Agent')).toBeInTheDocument();
  });

  it('say what is overridden for this thread', () => {
    render(
      <Page
        initial={{
          ...PARTICIPANT,
          systemPromptAddendum: 'Reply in French.',
          toolAccessMode: 'deny_list',
          toolAccessAllowList: [],
          toolAccessDenyList: ['notes_write'],
          maxToolCallsPerTurn: 40,
          maxDurationSeconds: 900,
        }}
      />
    );

    expect(toggle(/^Thread instructions/)).toHaveAccessibleName(
      'Thread instructions, Custom instructions'
    );
    expect(toggle(/^Tool permissions/)).toHaveAccessibleName('Tool permissions, All except: 1');
    expect(toggle(/^Budget/)).toHaveAccessibleName(
      'Budget, 40 tool calls per turn · run time limited'
    );
    for (const name of [/^Thread instructions/, /^Tool permissions/, /^Budget/]) {
      expect(section(name).getByText('overridden')).toBeInTheDocument();
    }
  });

  it('show the agent’s own tool access as the default, not as an override', () => {
    render(
      <Page
        agent={{ ...AGENT, toolAccessMode: 'allow_list', toolAccessAllowList: ['notes_read'] }}
      />
    );
    expect(toggle(/^Tool permissions/)).toHaveAccessibleName('Tool permissions, Only these: 1');
    expect(section(/^Tool permissions/).getByText('default')).toBeInTheDocument();
  });

  it('leave tool permissions out for a subagent helper, whose instructions are not an override', () => {
    render(<Page agent={{ ...AGENT, parentAgentId: 'test-agent-b' }} />);
    expect(toggle(/^Instructions/)).toHaveAccessibleName('Instructions, None');
    expect(section(/^Instructions/).queryByText('default')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Tool permissions/ })).toBeNull();
    expect(toggle(/^Budget/)).toBeInTheDocument();
    expect(screen.getByText('Skills for Test Agent')).toBeInTheDocument();
  });
});

describe('tool permissions', () => {
  it('offers the three modes, with a checklist only for the two that list tools', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const tools = await open(/^Tool permissions/);

    expect(tools.getAllByRole('radio').map((option) => option.textContent)).toEqual([
      'All tools',
      'Only these',
      'All except',
    ]);
    expect(tools.getByRole('radio', { name: 'All tools' })).toBeChecked();
    expect(tools.queryByRole('checkbox')).toBeNull();

    await user.click(tools.getByRole('radio', { name: 'Only these' }));
    expect(tools.getByRole('checkbox', { name: /Read notes/ })).not.toBeChecked();
    expect(tools.getByRole('checkbox', { name: /Write notes/ })).not.toBeChecked();

    await user.click(tools.getByRole('radio', { name: 'All except' }));
    expect(tools.getAllByRole('checkbox')).toHaveLength(2);
    expect(api.updateParticipantOverrides).not.toHaveBeenCalled();
  });

  it('saves the tools picked as this thread’s override, and goes back to the default', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const tools = await open(/^Tool permissions/);

    await user.click(tools.getByRole('radio', { name: 'Only these' }));
    await user.click(tools.getByRole('checkbox', { name: /Read notes/ }));
    await user.click(tools.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(api.updateParticipantOverrides).toHaveBeenCalledWith('thread-1', 'test-agent-a', {
        toolAccessMode: 'allow_list',
        toolAccessAllowList: ['notes_read'],
        toolAccessDenyList: [],
      })
    );
    expect(await tools.findByText('overridden')).toBeInTheDocument();
    expect(toggle(/^Tool permissions/)).toHaveAccessibleName('Tool permissions, Only these: 1');

    await user.click(tools.getByRole('button', { name: 'Back to default' }));

    await waitFor(() =>
      expect(api.updateParticipantOverrides).toHaveBeenLastCalledWith('thread-1', 'test-agent-a', {
        toolAccessMode: null,
        toolAccessAllowList: null,
        toolAccessDenyList: null,
      })
    );
    expect(await tools.findByText('default')).toBeInTheDocument();
    expect(tools.getByRole('radio', { name: 'All tools' })).toBeChecked();
    expect(tools.queryByRole('button', { name: 'Back to default' })).toBeNull();
  });

  it('reports a failed return to the default', async () => {
    const user = userEvent.setup();
    api.updateParticipantOverrides.mockRejectedValue(new Error('participant is locked'));
    render(
      <Page
        initial={{
          ...PARTICIPANT,
          toolAccessMode: 'deny_list',
          toolAccessDenyList: ['notes_write'],
        }}
      />
    );
    const tools = await open(/^Tool permissions/);

    await user.click(tools.getByRole('button', { name: 'Back to default' }));

    expect(await tools.findByRole('alert')).toHaveTextContent('participant is locked');
    expect(tools.getByText('overridden')).toBeInTheDocument();
  });
});

describe('budget', () => {
  it('saves the 15-minute limit the moment Limited is picked', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const budget = await open(/^Budget/);

    await user.click(budget.getByRole('radio', { name: 'Limited' }));

    await waitFor(() => expect(api.updateParticipantOverrides).toHaveBeenCalledTimes(1));
    expect(api.updateParticipantOverrides).toHaveBeenCalledWith('thread-1', 'test-agent-a', {
      maxToolCallsPerTurn: null,
      maxDurationSeconds: 900,
    });
    expect(await budget.findByText('overridden')).toBeInTheDocument();
  });

  it('saves null the moment Unlimited is picked after a limit', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const budget = await open(/^Budget/);

    await user.click(budget.getByRole('radio', { name: 'Limited' }));
    await user.click(budget.getByRole('radio', { name: 'Unlimited' }));

    await waitFor(() => expect(api.updateParticipantOverrides).toHaveBeenCalledTimes(2));
    expect(api.updateParticipantOverrides).toHaveBeenLastCalledWith('thread-1', 'test-agent-a', {
      maxToolCallsPerTurn: null,
      maxDurationSeconds: null,
    });
  });

  it('saves the tool calls per turn when the field is left', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const budget = await open(/^Budget/);

    await user.type(budget.getByRole('spinbutton', { name: 'Tool calls per turn' }), '40');
    await user.tab();

    await waitFor(() =>
      expect(api.updateParticipantOverrides).toHaveBeenCalledWith('thread-1', 'test-agent-a', {
        maxToolCallsPerTurn: 40,
        maxDurationSeconds: null,
      })
    );
    await waitFor(() =>
      expect(toggle(/^Budget/)).toHaveAccessibleName('Budget, 40 tool calls per turn')
    );
  });

  it('goes back to the agent’s limits', async () => {
    const user = userEvent.setup();
    render(<Page initial={{ ...PARTICIPANT, maxToolCallsPerTurn: 40, maxDurationSeconds: 900 }} />);
    const budget = await open(/^Budget/);
    expect(budget.getByRole('spinbutton', { name: 'Tool calls per turn' })).toHaveValue(40);

    await user.click(budget.getByRole('button', { name: 'Back to default' }));

    await waitFor(() =>
      expect(api.updateParticipantOverrides).toHaveBeenCalledWith('thread-1', 'test-agent-a', {
        maxToolCallsPerTurn: null,
        maxDurationSeconds: null,
      })
    );
    expect(await budget.findByText('default')).toBeInTheDocument();
    expect(budget.getByRole('spinbutton', { name: 'Tool calls per turn' })).toHaveValue(null);
    expect(budget.getByRole('radio', { name: 'Unlimited' })).toBeChecked();
    expect(budget.queryByRole('button', { name: 'Back to default' })).toBeNull();
  });

  it('shows a failed save and puts the saved limit back', async () => {
    api.updateParticipantOverrides.mockRejectedValue(new Error('participant is locked'));
    const user = userEvent.setup();
    render(<Page />);
    const budget = await open(/^Budget/);

    await user.click(budget.getByRole('radio', { name: 'Limited' }));

    expect(await budget.findByRole('alert')).toHaveTextContent('participant is locked');
    expect(budget.getByRole('radio', { name: 'Unlimited' })).toBeChecked();
    expect(budget.getByText('default')).toBeInTheDocument();
  });

  it('names every budget control for assistive tech', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const budget = await open(/^Budget/);

    expect(budget.getByRole('spinbutton', { name: 'Tool calls per turn' })).toBeInTheDocument();
    await user.click(budget.getByRole('radio', { name: 'Limited' }));
    expect(budget.getByRole('spinbutton', { name: 'Run time limit amount' })).toHaveValue(15);
    expect(budget.getByRole('combobox', { name: 'Run time limit unit' })).toBeInTheDocument();
  });
});
