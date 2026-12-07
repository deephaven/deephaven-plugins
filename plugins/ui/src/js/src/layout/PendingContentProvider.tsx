import React, {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type PendingContentRegistry,
  PendingContentRegistryContext,
  type PendingContentState,
  PendingContentStateContext,
} from './PendingContentContext';

/**
 * Tracks whether content is still loading: its own, and any content below it that reports with `usePendingContent`.
 * @param props.isPending Whether this component's own content is still loading, or failed to load
 * @param props.children The content
 * @returns The provider
 */
export function PendingContentProvider({
  isPending = false,
  children,
}: React.PropsWithChildren<{ isPending?: boolean }>): JSX.Element {
  const pendingCount = useRef(0);
  // Starts from its own content, so nothing acts on "nothing pending" before its first layout effect registers it
  const [hasPending, setHasPending] = useState(isPending);

  const registry = useMemo<PendingContentRegistry>(
    () => ({
      register: () => {
        pendingCount.current += 1;
        setHasPending(true);
        return () => {
          pendingCount.current -= 1;
          setHasPending(pendingCount.current > 0);
        };
      },
    }),
    []
  );

  // Registered the same way as content below, so it's counted before any of the commit's passive effects
  useLayoutEffect(
    () => (isPending ? registry.register() : undefined),
    [isPending, registry]
  );

  const isAnyPending = useCallback(() => pendingCount.current > 0, []);
  const state = useMemo<PendingContentState>(
    () => ({ hasPending, isPending: isAnyPending }),
    [hasPending, isAnyPending]
  );

  return (
    <PendingContentRegistryContext.Provider value={registry}>
      <PendingContentStateContext.Provider value={state}>
        {children}
      </PendingContentStateContext.Provider>
    </PendingContentRegistryContext.Provider>
  );
}

export default PendingContentProvider;
