/**
 * The first page of an agent's popover: context use with its breakdown and
 * Compact, the thread's model, the summary model line, and the "More settings"
 * row that leads to the second page and back.
 */
import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SnagletAgent } from '@snaglet/shared/types';
import type { ThreadContextUsage, ThreadParticipant } from '@desktop/utils/api';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

const api = vi.hoisted(() => ({
  threads: { getContextUsage: vi.fn(), compactAgent: vi.fn(), setParticipantModel: vi.fn() },
  settings: { registry: vi.fn(), putEntry: vi.fn(), deleteEntry: vi.fn() },
}));

vi.mock('@desktop/utils/api', () => {
  const asMap = (value: unknown) => (value && typeof value === 'object' ? value : {});
  return {
    threadsApi: api.threads,
    settingsApi: api.settings,
    asAgentUtilityModels: asMap,
    asThreadAgentUtilityModels: asMap,
  };
});
vi.mock('@desktop/ws/useWs', () => ({
  useWs: () => ({ addMessageListener: () => () => undefined }),
}));
vi.mock('@desktop/components/ModelSelector/ModelSelector', () => ({
  refreshModelData: vi.fn(),
  useModelData: () => ({
    loading: false,
    providers: [
      { id: 'provider-a', name: 'Provider A', primaryCredentialId: 'cred-a1' },
      { id: 'provider-b', name: 'Provider B', primaryCredentialId: 'cred-b1' },
    ],
    models: [
      { id: 'm1', providerId: 'provider-a', modelId: 'model-a', displayName: 'Model A' },
      { id: 'm2', providerId: 'provider-a', modelId: 'model-a2', displayName: 'Model A2' },
      { id: 'm3', providerId: 'provider-b', modelId: 'model-b', displayName: 'Model B' },
    ],
    credentials: [
      { id: 'cred-a1', providerId: 'provider-a', label: 'Work key' },
      { id: 'cred-a2', providerId: 'provider-a', label: 'Personal key' },
      { id: 'cred-b1', providerId: 'provider-b', label: 'Only key' },
    ],
  }),
}));
vi.mock('./ThreadInstructions', () => ({ ThreadInstructions: () => <div>instructions</div> }));
vi.mock('./ToolPermissions', () => ({ ToolPermissions: () => <div>tool permissions</div> }));
vi.mock('./ThreadBudget', () => ({ ThreadBudget: () => <div>budget</div> }));
vi.mock('@desktop/features/skills', () => ({ ThreadSkillsSection: () => <div>skills</div> }));

import { AgentSettingsPage } from './AgentSettingsPage';

const THREAD_ID = 'thread-1111111111111-aaaaaaaaa';
const AGENT_ID = 'test-agent-a';

const AGENT = {
  id: AGENT_ID,
  name: 'Test Agent',
  provider: 'provider-a',
  modelId: 'model-a',
  credentialId: null,
} as unknown as SnagletAgent;

const PARTICIPANT = {
  id: 'participant-1',
  threadId: THREAD_ID,
  kind: 'agent',
  agentId: AGENT_ID,
  providerId: null,
  modelId: null,
  credentialId: null,
  disableFallback: false,
} as unknown as ThreadParticipant;

const USAGE: ThreadContextUsage = {
  threadId: THREAD_ID,
  agentId: AGENT_ID,
  provider: 'provider-a',
  model: 'model-a',
  latestSummary: null,
  tokens: {
    estimated: 83_200,
    messagesCounted: 148,
    messageTokens: 62_000,
    systemPromptChars: 40_000,
    systemPromptTokens: 12_400,
    toolCatalogTokens: 8_800,
    toolCount: 12,
  },
  budget: {
    contextWindowTokens: 200_000,
    maxOutputTokens: 16_000,
    usableBudget: 162_800,
    tokenThreshold: 122_100,
  },
  percent: 41.6,
  percentOfUsable: 38.08,
  source: 'estimate',
};

const SUMMARY_KEY = 'thread_summary_model_overrides';

function registry(settings: Record<string, unknown> = {}) {
  return Object.entries(settings).map(([key, current]) => ({ category: 'agent', key, current }));
}

function Page({
  agent = AGENT,
  compacting = false,
  overrides,
}: {
  agent?: SnagletAgent | null;
  compacting?: boolean;
  overrides?: Partial<ThreadParticipant>;
}) {
  const [participant, setParticipant] = useState({ ...PARTICIPANT, ...overrides });
  return (
    <AgentSettingsPage
      threadId={THREAD_ID}
      entry={{ participant, agent }}
      compacting={compacting}
      onParticipantUpdated={setParticipant}
    />
  );
}

const modelGroup = () => screen.getByRole('group', { name: 'Model' });
const optionValues = (select: HTMLElement) =>
  within(select)
    .getAllByRole('option')
    .map((option) => (option as HTMLOptionElement).value);

beforeEach(() => {
  for (const group of Object.values(api)) for (const fn of Object.values(group)) fn.mockReset();
  api.threads.getContextUsage.mockResolvedValue(USAGE);
  api.threads.setParticipantModel.mockImplementation(
    async (_threadId: string, _agentId: string, next: Partial<ThreadParticipant>) => ({
      ...PARTICIPANT,
      ...next,
    })
  );
  api.settings.registry.mockResolvedValue(registry());
});

describe('context use', () => {
  it('shows the percent used, and the figures behind it on a click', async () => {
    const user = userEvent.setup();
    render(<Page />);

    const toggle = await screen.findByRole('button', { name: '42% of context used' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: 'Current context' })).toBeNull();

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'Current context' })).toBeInTheDocument();
    const rows = Object.fromEntries(
      screen.getAllByRole('term').map((term) => [term.textContent, term.nextSibling?.textContent])
    );
    expect(rows).toEqual({
      'Total sent': '83,200 / 200,000 tokens · 41.6%',
      'Messages counted': '148',
      'System prompt': '12,400 tokens',
      'Tool schemas': '8,800 tokens · 12 advertised',
      Messages: '62,000 tokens',
      'Usable message budget': '162,800 tokens · messages at 38.1%',
      'Compression threshold': '122,100 tokens',
      'Output reserve': '16,000 tokens',
    });

    await user.click(toggle);
    expect(screen.queryByRole('heading', { name: 'Current context' })).toBeNull();
  });

  it('adds what compression kept and the last compaction when the server reports them', async () => {
    const user = userEvent.setup();
    api.threads.getContextUsage.mockResolvedValue({
      ...USAGE,
      tokens: { ...USAGE.tokens, compressed: true, keptMessages: 31 },
      latestSummary: { version: 3, updatedAt: new Date().toISOString(), messagesCovered: 117 },
    });
    render(<Page />);
    await user.click(await screen.findByRole('button', { name: '42% of context used' }));

    expect(screen.getByText('148 → 31 after compression')).toBeInTheDocument();
    expect(screen.getByText('Last compacted').nextSibling).toHaveTextContent(/^v3 · /);
  });

  it('offers no breakdown while the context use is unknown', async () => {
    api.threads.getContextUsage.mockRejectedValue(new Error('no model'));
    render(<Page />);
    expect(await screen.findByRole('button', { name: 'Context use unknown' })).toBeDisabled();
  });
});

describe('Compact', () => {
  it('compacts this agent now, and says so until it is done', async () => {
    const user = userEvent.setup();
    let finish: () => void = () => undefined;
    api.threads.compactAgent.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    render(<Page />);

    await user.click(screen.getByRole('button', { name: 'Compact' }));

    expect(api.threads.compactAgent).toHaveBeenCalledWith(THREAD_ID, AGENT_ID);
    expect(screen.getByRole('button', { name: 'Compacting…' })).toBeDisabled();
    finish();
    expect(await screen.findByRole('button', { name: 'Compact' })).toBeEnabled();
  });

  it('is busy while a compaction started elsewhere runs', () => {
    render(<Page compacting />);
    expect(screen.getByRole('button', { name: 'Compacting…' })).toBeDisabled();
  });

  it('reports a compaction that failed', async () => {
    const user = userEvent.setup();
    api.threads.compactAgent.mockRejectedValue(new Error('Already compacting'));
    render(<Page />);
    await user.click(screen.getByRole('button', { name: 'Compact' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Already compacting');
    expect(screen.getByRole('button', { name: 'Compact' })).toBeEnabled();
  });
});

describe('the model', () => {
  it('shows the agent default, with the models of its provider only', () => {
    render(<Page />);
    const group = within(modelGroup());

    expect(group.getByRole('combobox', { name: 'Provider' })).toHaveValue('provider-a');
    const model = group.getByRole('combobox', { name: 'Model' });
    expect(model).toHaveValue('model-a');
    expect(optionValues(model)).toEqual(['model-a', 'model-a2']);
    expect(screen.getByText('Agent default')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back to default' })).toBeNull();
  });

  it('lists another provider’s models once it is picked, and saves when a model is', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const group = within(modelGroup());

    await user.selectOptions(group.getByRole('combobox', { name: 'Provider' }), 'provider-b');

    const model = group.getByRole('combobox', { name: 'Model' });
    expect(optionValues(model)).toEqual(['', 'model-b']);
    expect(api.threads.setParticipantModel).not.toHaveBeenCalled();

    await user.selectOptions(model, 'model-b');

    expect(api.threads.setParticipantModel).toHaveBeenCalledWith(THREAD_ID, AGENT_ID, {
      providerId: 'provider-b',
      modelId: 'model-b',
      credentialId: 'cred-b1',
      disableFallback: false,
    });
    expect(await screen.findByText('Changed for this thread')).toBeInTheDocument();
    expect(screen.queryByText('Agent default')).toBeNull();
  });

  it('goes back to the agent default', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.selectOptions(
      within(modelGroup()).getByRole('combobox', { name: 'Model' }),
      'model-a2'
    );
    await user.click(await screen.findByRole('button', { name: 'Back to default' }));

    expect(api.threads.setParticipantModel).toHaveBeenLastCalledWith(THREAD_ID, AGENT_ID, {
      providerId: null,
      modelId: null,
      credentialId: null,
      disableFallback: false,
    });
    expect(await screen.findByText('Agent default')).toBeInTheDocument();
    expect(within(modelGroup()).getByRole('combobox', { name: 'Model' })).toHaveValue('model-a');
    expect(screen.queryByRole('button', { name: 'Back to default' })).toBeNull();
  });

  it('offers a credential only where the provider has more than one', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const group = within(modelGroup());

    const credential = group.getByRole('combobox', { name: 'Credential' });
    expect(credential).toHaveValue('cred-a1');
    await user.selectOptions(credential, 'cred-a2');
    expect(api.threads.setParticipantModel).toHaveBeenCalledWith(THREAD_ID, AGENT_ID, {
      providerId: 'provider-a',
      modelId: 'model-a',
      credentialId: 'cred-a2',
      disableFallback: false,
    });

    await user.selectOptions(group.getByRole('combobox', { name: 'Provider' }), 'provider-b');
    expect(group.queryByRole('combobox', { name: 'Credential' })).toBeNull();
  });

  it('reports a save that failed', async () => {
    const user = userEvent.setup();
    api.threads.setParticipantModel.mockRejectedValue(new Error('Model not available'));
    render(<Page />);
    await user.selectOptions(
      within(modelGroup()).getByRole('combobox', { name: 'Model' }),
      'model-a2'
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Model not available');
    expect(screen.getByText('Agent default')).toBeInTheDocument();
  });
});

describe('the summary model', () => {
  const summaryGroup = () => screen.queryByRole('group', { name: 'Summary model' });

  it('is one line until "Change" reveals the dropdowns, on the model in use', async () => {
    const user = userEvent.setup();
    render(<Page />);

    expect(await screen.findByText('Summaries use the same model (default)')).toBeInTheDocument();
    expect(summaryGroup()).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Change' }));

    const group = within(summaryGroup()!);
    expect(group.getByRole('combobox', { name: 'Provider' })).toHaveValue('provider-a');
    expect(group.getByRole('combobox', { name: 'Model' })).toHaveValue('model-a');

    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(summaryGroup()).toBeNull();
  });

  it('saves a choice for this thread, and goes back to the default', async () => {
    const user = userEvent.setup();
    const chosen = { providerId: 'provider-a', modelId: 'model-a2', credentialId: 'cred-a1' };
    api.settings.putEntry.mockResolvedValue({ [THREAD_ID]: { [AGENT_ID]: chosen } });
    api.settings.deleteEntry.mockResolvedValue({});
    render(<Page />);
    await user.click(await screen.findByRole('button', { name: 'Change' }));

    await user.selectOptions(
      within(summaryGroup()!).getByRole('combobox', { name: 'Model' }),
      'model-a2'
    );

    expect(api.settings.putEntry).toHaveBeenCalledWith(
      'agent',
      SUMMARY_KEY,
      [THREAD_ID, AGENT_ID],
      chosen
    );
    expect(
      await screen.findByText('Summaries use model-a2 (changed for this thread)')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    // The thread's own model is untouched.
    expect(api.threads.setParticipantModel).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Back to default' }));

    expect(api.settings.deleteEntry).toHaveBeenCalledWith('agent', SUMMARY_KEY, [
      THREAD_ID,
      AGENT_ID,
    ]);
    expect(await screen.findByText('Summaries use the same model (default)')).toBeInTheDocument();
    expect(summaryGroup()).toBeNull();
  });

  it('opens on a choice already saved for this thread', async () => {
    api.settings.registry.mockResolvedValue(
      registry({
        [SUMMARY_KEY]: {
          [THREAD_ID]: { [AGENT_ID]: { providerId: 'provider-b', modelId: 'model-b' } },
        },
      })
    );
    render(<Page />);
    expect(
      await screen.findByText('Summaries use model-b (changed for this thread)')
    ).toBeInTheDocument();
    expect(within(summaryGroup()!).getByRole('combobox', { name: 'Model' })).toHaveValue('model-b');
  });

  it('names the agent’s own summary model when it has one', async () => {
    api.settings.registry.mockResolvedValue(
      registry({
        summary_model_overrides: { [AGENT_ID]: { providerId: 'provider-b', modelId: 'model-b' } },
      })
    );
    render(<Page />);
    expect(await screen.findByText('Summaries use model-b (agent default)')).toBeInTheDocument();
  });

  it('says so when the setting cannot be read', async () => {
    api.settings.registry.mockRejectedValue(new Error('Settings unavailable'));
    render(<Page />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Settings unavailable');
  });
});

describe('"More settings"', () => {
  const moreRow = () => screen.getByRole('button', { name: /^More settings/ });

  it('opens a second page in place of the first, with focus on Back', async () => {
    const user = userEvent.setup();
    render(<Page />);
    expect(screen.queryByText('instructions')).toBeNull();

    await user.click(moreRow());

    expect(screen.getByRole('heading', { name: 'More settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toHaveFocus();
    for (const section of ['instructions', 'tool permissions', 'budget', 'skills']) {
      expect(screen.getByText(section)).toBeInTheDocument();
    }
    expect(screen.queryByRole('group', { name: 'Model' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Compact' })).toBeNull();
  });

  it('goes back to the first page, with focus on the row that led away', async () => {
    const user = userEvent.setup();
    render(<Page />);
    expect(moreRow()).not.toHaveFocus();

    await user.click(moreRow());
    await user.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.queryByRole('heading', { name: 'More settings' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Model' })).toBeInTheDocument();
    expect(moreRow()).toHaveFocus();
  });

  it('says what the page holds, or how much of it is overridden for this thread', () => {
    const { unmount } = render(<Page />);
    expect(moreRow()).toHaveTextContent('Instructions, tools, budget');
    unmount();

    render(
      <Page
        overrides={{
          systemPromptAddendum: 'Reply in French.',
          toolAccessMode: 'deny_list',
          maxDurationSeconds: 900,
        }}
      />
    );
    expect(moreRow()).toHaveTextContent('3 overridden');
  });

  it('leaves tool permissions out for a subagent helper', async () => {
    const user = userEvent.setup();
    render(<Page agent={{ ...AGENT, parentAgentId: 'test-agent-b' } as SnagletAgent} />);
    expect(moreRow()).toHaveTextContent('Instructions, budget');

    await user.click(moreRow());

    expect(screen.getByText('instructions')).toBeInTheDocument();
    expect(screen.getByText('budget')).toBeInTheDocument();
    expect(screen.queryByText('tool permissions')).toBeNull();
  });

  it('shows only the missing-agent notice for a participant whose agent is gone', async () => {
    render(<Page agent={null} />);
    expect(screen.getByText(/Agent record not found for participant/)).toHaveTextContent(AGENT_ID);
    expect(screen.queryByRole('group', { name: 'Model' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Compact' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^More settings/ })).toBeNull();
    await waitFor(() => expect(api.threads.getContextUsage).toHaveBeenCalled());
  });
});
