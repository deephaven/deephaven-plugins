import React, {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  PendingContentContext,
  type PendingContentContextValue,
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
  // Starts pending, so nothing acts on "nothing pending" before the content mounting with it has registered
  const [hasPending, setHasPending] = useState(true);

  const register = useCallback(() => {
    pendingCount.current += 1;
    setHasPending(true);
    return () => {
      pendingCount.current -= 1;
      setHasPending(pendingCount.current > 0);
    };
  }, []);

  // Registered the same way as content below, so it's counted before any of the commit's passive effects
  useLayoutEffect(
    () => (isPending ? register() : undefined),
    [isPending, register]
  );

  // Layout effects below this run first, so all content that mounted with this provider has registered by now
  useLayoutEffect(() => {
    setHasPending(pendingCount.current > 0);
  }, []);

  const isAnyPending = useCallback(() => pendingCount.current > 0, []);
  const value = useMemo<PendingContentContextValue>(
    () => ({ register, hasPending, isPending: isAnyPending }),
    [register, hasPending, isAnyPending]
  );

  return (
    <PendingContentContext.Provider value={value}>
      {children}
    </PendingContentContext.Provider>
  );
}

export default PendingContentProvider;
