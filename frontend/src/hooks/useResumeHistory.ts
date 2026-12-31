import { useState, useCallback } from 'react';
import type { ResumeWorkspace } from '../components/resume-builder/types';

export function useResumeHistory() {
  const [past, setPast] = useState<ResumeWorkspace[]>([]);
  const [future, setFuture] = useState<ResumeWorkspace[]>([]);
  // The editor clones before mutating. Snapshot the previous state synchronously.
  const pushState = useCallback((state: ResumeWorkspace) => {
    setPast(prev => [...prev.slice(-49), state]);
    setFuture([]);
  }, []);
  const undo = useCallback((current: ResumeWorkspace) => {
    if (!past.length) return null;
    setPast(past.slice(0, -1));
    setFuture(prev => [...prev, current]);
    return past[past.length - 1];
  }, [past]);
  const redo = useCallback((current: ResumeWorkspace) => {
    if (!future.length) return null;
    setFuture(future.slice(0, -1));
    setPast(prev => [...prev, current]);
    return future[future.length - 1];
  }, [future]);
  const resetHistory = useCallback(() => {
    setPast([]);
    setFuture([]);
  }, []);
  return { canUndo: !!past.length, canRedo: !!future.length, undo, redo, pushState, resetHistory };
}
