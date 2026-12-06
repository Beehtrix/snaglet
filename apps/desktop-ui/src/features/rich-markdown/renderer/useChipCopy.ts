import { useCallback, useEffect, useRef, useState } from 'react';
import { showToast } from '@desktop/utils/toast';

/** Shows a temporary copied state on success and a toast on failure. */
export function useChipCopy(resetMs = 1500): {
  copied: boolean;
  copy: (value: string | Promise<string>) => Promise<void>;
} {
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  const copy = useCallback(
    async (value: string | Promise<string>) => {
      try {
        // WebKit requires the write to start during the user gesture, before
        // the native path lookup resolves. Supply its plain text lazily.
        if (
          typeof value !== 'string' &&
          typeof ClipboardItem !== 'undefined' &&
          navigator.clipboard?.write
        ) {
          const text = value.then((path) => new Blob([path], { type: 'text/plain' }));
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]);
        } else {
          const text = typeof value === 'string' ? value : await value;
          await navigator.clipboard.writeText(text);
        }
        setCopied(true);
        if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
        timeoutRef.current = window.setTimeout(() => setCopied(false), resetMs);
      } catch {
        setCopied(false);
        showToast('Could not copy to the clipboard.');
      }
    },
    [resetMs]
  );

  return { copied, copy };
}
