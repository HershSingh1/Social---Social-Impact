import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { AuthStatus } from './authContext';

/** Signing out (or being signed out) drops every cached answer, so the next account never sees the last one's data. */
export function ClearCacheOnSignOut({ status }: { status: AuthStatus }) {
  const queryClient = useQueryClient();
  useEffect(() => { if (status === 'signed-out') queryClient.clear(); }, [status, queryClient]);
  return null;
}
