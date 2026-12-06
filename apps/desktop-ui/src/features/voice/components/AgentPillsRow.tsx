// Multi-select "To:" pills above the composer of a group thread, shown only
// in voice mode: they address spoken messages and never change a typed one.
// The current voice:floor holder glows.

import { type FC, type CSSProperties } from 'react';
import { SpeakerIcon } from '@desktop/components/Icons';
import { useVoiceSessionContext } from '../VoiceSessionContext';

const rowStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: '0.35rem',
  alignItems: 'center',
};

function pillStyle(selected: boolean, glow: boolean): CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.3rem',
    padding: '0.15rem 0.6rem',
    borderRadius: '999px',
    border: `1px solid ${selected ? 'var(--color-primary-border)' : 'var(--color-border)'}`,
    background: selected ? 'var(--color-primary-bg)' : 'var(--color-background)',
    color: selected ? 'var(--color-primary-on-selected)' : 'var(--color-text-muted)',
    font: 'inherit',
    fontSize: '0.75rem',
    cursor: 'pointer',
    ...(glow ? { boxShadow: '0 0 0 2px var(--color-primary-muted)' } : {}),
  };
}

export const AgentPillsRow: FC = () => {
  const voice = useVoiceSessionContext();
  // Dictation alone only drafts text into the composer, so targets would do nothing.
  if (!voice?.speakOn) return null;
  const { participantAgentIds, selectedAgentIds, toggleAgent, agentName } = voice.targets;
  if (participantAgentIds.length <= 1) return null;

  const floorHolder = voice.api.floorHolder;

  return (
    <div
      style={rowStyle}
      role="group"
      aria-label="Voice recipients"
      data-testid="agent-recipient-pills"
    >
      <span style={{ fontSize: '0.72rem', color: 'var(--color-text-subtle)' }}>To:</span>
      {participantAgentIds.map((id) => {
        const selected = selectedAgentIds.includes(id);
        const glow = floorHolder === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={selected}
            title={glow ? `${agentName(id)} — speaking now` : `Message ${agentName(id)}`}
            style={pillStyle(selected, glow)}
            onClick={() => toggleAgent(id)}
            data-agent-id={id}
            data-selected={selected}
            data-speaking={glow}
          >
            {glow && <SpeakerIcon />}
            <span>{agentName(id)}</span>
          </button>
        );
      })}
    </div>
  );
};
