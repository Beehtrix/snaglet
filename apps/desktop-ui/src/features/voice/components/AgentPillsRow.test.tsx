import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

const mocks = vi.hoisted(() => ({
  useVoiceSession: vi.fn(),
  voiceModelsGet: vi.fn(),
}));

vi.mock('@desktop/utils/api', () => ({
  snagletHomeApi: { voiceModels: { get: mocks.voiceModelsGet, install: vi.fn() } },
}));

vi.mock('../useThreadDispatchMode.js', () => ({
  useThreadDispatchMode: () => 'mentioned',
}));

vi.mock('../useVoiceSession.js', () => ({
  useVoiceSession: mocks.useVoiceSession,
}));

vi.mock('@desktop/features/rich-markdown/editor/index.js', () => ({
  ChipEditableInput: ({ value }: { value: string }) => <div>{value}</div>,
}));

import { Composer } from '@desktop/pages/Dashboard/views/ChatView/Composer/Composer';
import { VoiceSessionProvider, useVoiceSessionContext } from '../VoiceSessionContext';
import { AgentPillsRow } from './AgentPillsRow';

const api = {
  phase: 'off' as const,
  capturing: false,
  agentSpeaking: false,
  floorHolder: null,
  lastError: null,
  inputDevice: null,
  voiceSessionId: null,
  start: vi.fn(),
  stop: vi.fn(),
  toggle: vi.fn(),
  pttPress: vi.fn(),
  pttRelease: vi.fn(),
  requestBail: vi.fn(),
};

const NAMES = new Map([
  ['agent-venus', 'Venus'],
  ['agent-clio', 'Clio'],
]);
const NO_MESSAGES: never[] = [];

function Toggles() {
  const voice = useVoiceSessionContext();
  return (
    <>
      <button onClick={voice?.toggleDictate}>dictation</button>
      <button onClick={voice?.toggleSpeak}>voice mode</button>
    </>
  );
}

function renderThread(participantAgentIds: string[], onSubmit = vi.fn()) {
  localStorage.setItem('snaglet:chat-draft:thread-1', JSON.stringify({ text: 'Hello team' }));
  render(
    <VoiceSessionProvider
      threadId="thread-1"
      messages={NO_MESSAGES}
      participantAgentIds={participantAgentIds}
      agentNameById={NAMES}
    >
      <Toggles />
      <AgentPillsRow />
      <Composer threadId="thread-1" onSubmit={onSubmit} />
    </VoiceSessionProvider>
  );
  return onSubmit;
}

async function press(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
}

const pills = () => screen.queryByRole('group', { name: 'Voice recipients' });

describe('AgentPillsRow', () => {
  beforeEach(() => {
    mocks.useVoiceSession.mockReset();
    mocks.useVoiceSession.mockReturnValue(api);
    mocks.voiceModelsGet.mockReset();
    mocks.voiceModelsGet.mockResolvedValue({ state: 'ready' });
  });

  it('shows in a group thread only while voice mode is on', async () => {
    renderThread(['agent-venus', 'agent-clio']);
    expect(pills()).not.toBeInTheDocument();

    await press('dictation');
    expect(pills()).not.toBeInTheDocument();

    await press('voice mode');
    expect(pills()).toBeInTheDocument();

    await press('voice mode');
    expect(pills()).not.toBeInTheDocument();
  });

  it('stays hidden in a one-agent thread', async () => {
    renderThread(['agent-venus']);
    await press('voice mode');
    expect(pills()).not.toBeInTheDocument();
  });

  it('targets the voice session and leaves a typed message as written', async () => {
    const onSubmit = renderThread(['agent-venus', 'agent-clio']);
    await press('voice mode');
    fireEvent.click(within(pills()!).getByRole('button', { name: 'Venus' }));

    expect(mocks.useVoiceSession).toHaveBeenLastCalledWith(
      'thread-1',
      expect.objectContaining({ targetAgentIds: ['agent-venus'] })
    );

    fireEvent.click(screen.getByLabelText('Send message'));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith('Hello team');
  });
});
