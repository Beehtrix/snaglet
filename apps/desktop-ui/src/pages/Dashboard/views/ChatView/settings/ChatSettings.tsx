import { useCallback, useEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { ContextSection } from './ContextSection';
import { RoutingSection } from './RoutingSection';
import { MaintenanceSection } from './MaintenanceSection';
import { Tabs } from '@desktop/components';
import { useElementWidth } from '@desktop/hooks/useElementWidth';
import { OpenInSidebarButton } from '../../../chrome/PaneChrome/openInSidebar';
import styles from './ChatSettings.module.scss';

/**
 * Below this pane width the settings surface switches from a left tab
 * rail to a horizontal tab strip on top.
 */
const COMPACT_WIDTH = 560;

// Each section is its own module: ContextSection is the "General" tab
// (text size, system prompt, notifications, conversation limits),
// RoutingSection holds dispatch_mode.

interface ChatSettingsProps {
  threadId: string;
  /** Current thread size for Maintenance, e.g. "1,820 messages · 12.6 MB". */
  trimSummary?: string | null;
  trimDetail?: string | null;
  trimError?: string | null;
  trimResult?: string | null;
  onOpenTrim?: () => void;
  /**
   * Whether the Trim view is open. ChatView owns trim state (the message list
   * dims against the same plan), so this surface only hosts `trimPanel` inside
   * the Maintenance tab and reports when the user leaves it via `onCloseTrim`.
   */
  trimOpen?: boolean;
  trimPanel?: ReactNode;
  onCloseTrim?: () => void;
  /**
   * The thread is a subagent helper's hidden thread: it has one agent and
   * nothing to route, so only Maintenance shows.
   */
  helperThread?: boolean;
  /**
   * Show the pane's "Open in sidebar" above the sections. Only ChatView sets
   * it (it claims the button off the topbar).
   */
  showOpenInSidebar?: boolean;
}

// `context` is the General tab: the id predates the label.
type SettingsSection = 'context' | 'routing' | 'maintenance';
const ALL_SECTION_IDS = ['context', 'routing', 'maintenance'] as const;

// General (and its run-ended Notifications row) is left out on purpose: a
// helper's thread is hidden and NotificationService drops its run:end, so the
// setting could never fire.
const HELPER_SECTIONS: ReadonlySet<SettingsSection> = new Set(['maintenance']);
const ALL_SECTIONS: ReadonlySet<SettingsSection> = new Set(ALL_SECTION_IDS);

const SECTIONS: Array<{ id: SettingsSection; label: string }> = [
  { id: 'context', label: 'General' },
  { id: 'routing', label: 'Routing' },
  { id: 'maintenance', label: 'Maintenance' },
];

/**
 * Thread-settings surface: section tabs on the left, the active section on
 * the right. Tabs are General, Routing and Maintenance (thread size and the
 * Trim view). A subagent's thread shows only Maintenance. Each agent's settings
 * are on its avatar above the composer (ThreadAvatars).
 */
export const ChatSettings: FC<ChatSettingsProps> = ({
  threadId,
  trimSummary = null,
  trimDetail = null,
  trimError = null,
  trimResult = null,
  onOpenTrim,
  trimOpen = false,
  trimPanel = null,
  onCloseTrim,
  helperThread = false,
  showOpenInSidebar = false,
}) => {
  // A subagent's thread shows only Maintenance: Snaglet sets its limits itself
  // (no wave cap, the largest output budget; see resolveThreadRuntimeConfig).
  const allowed = helperThread ? HELPER_SECTIONS : ALL_SECTIONS;
  const sections = SECTIONS.filter((section) => allowed.has(section.id));
  // A remount while Trim is open (the pane crossing the sidebar/drawer width)
  // must land back on Maintenance, where the Trim view lives.
  const [active, setActive] = useState<SettingsSection>(() => {
    if (trimOpen && allowed.has('maintenance')) return 'maintenance';
    return allowed.has('context') ? 'context' : 'maintenance';
  });

  // Trim is a sub-view of Maintenance. Every entry point (Maintenance's
  // "Trim now", General's near-threshold notice) selects that tab first, so
  // Cancel returns to Maintenance rather than wherever Trim was opened from.
  const openTrim = useCallback(() => {
    setActive('maintenance');
    onOpenTrim?.();
  }, [onOpenTrim]);

  // Trim must never stay open behind another tab: the thread would keep
  // dimming a cut the user can't see. Leaving only closes the view; deleting
  // still requires the panel's own confirmation.
  const showTrim = trimOpen && active === 'maintenance' && trimPanel != null;
  useEffect(() => {
    if (trimOpen && active !== 'maintenance') onCloseTrim?.();
  }, [trimOpen, active, onCloseTrim]);

  const selectSection = (next: SettingsSection) => {
    // Any tab click while Trim is open leaves it — clicking Maintenance
    // itself returns to the Maintenance overview.
    if (trimOpen) onCloseTrim?.();
    setActive(next);
  };

  // Measure the pane so the layout can collapse responsively. The
  // settings surface lives inside an independently-resizable split
  // pane, so viewport media queries don't apply — we watch our own box.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const width = useElementWidth(rootRef);
  const compact = width !== null && width < COMPACT_WIDTH;

  // One section (a subagent's thread) needs no chooser: render the section
  // alone, no tab strip and no `tab` roles.
  const showTabs = sections.length > 1;

  return (
    <div className={`${styles.root} ${compact ? styles.rootCompact : ''}`} ref={rootRef}>
      {showTabs && (
        <Tabs
          className={`${styles.sidebar} ${compact ? styles.sidebarHorizontal : ''}`}
          orientation={compact ? 'horizontal' : 'vertical'}
          value={active}
          onChange={(next) => {
            const section = sections.find((s) => s.id === next);
            if (section) selectSection(section.id);
          }}
          size="sm"
          aria-label="Settings sections"
        >
          {sections.map((s) => (
            <Tabs.Tab key={s.id} value={s.id}>
              {s.label}
            </Tabs.Tab>
          ))}
        </Tabs>
      )}
      <div className={styles.main}>
        {/* The thread's "Open in sidebar" sits in its own row above the
            scrolling body (ChatView claims it off the topbar). The Trim tool
            keeps the panel to itself. */}
        {showOpenInSidebar && !showTrim && (
          <div className={styles.openInSidebarRow}>
            <OpenInSidebarButton />
          </div>
        )}
        <div
          className={[styles.body, showTrim ? styles.bodyFlush : compact ? styles.bodyCompact : '']
            .filter(Boolean)
            .join(' ')}
        >
          {active === 'context' && allowed.has('context') && (
            <ContextSection threadId={threadId} onOpenTrim={onOpenTrim ? openTrim : undefined} />
          )}
          {active === 'routing' && allowed.has('routing') && <RoutingSection threadId={threadId} />}
          {showTrim
            ? trimPanel
            : active === 'maintenance' &&
              allowed.has('maintenance') &&
              onOpenTrim && (
                <MaintenanceSection
                  trimSummary={trimSummary}
                  trimDetail={trimDetail}
                  trimError={trimError}
                  trimResult={trimResult}
                  onOpenTrim={openTrim}
                />
              )}
        </div>
      </div>
    </div>
  );
};
