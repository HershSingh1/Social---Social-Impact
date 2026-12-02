// The photos being added to one album. Each has its own client key from the moment it is picked, so a retry (or a lost
// reply) never posts it twice. One photo goes through the steps at a time; a failure stays on that photo only, with its
// reason, and Retry runs just that photo again. Nothing here logs a photo, a path or a link.
import { useRef, useState } from 'react';
import { albumError, canRetryUpload, newKey, postPhoto, type UploadStage } from './api';
import type { Picked } from './photo';

export type Draft = Picked & {
  key: string;
  stage: 'queued' | UploadStage | 'failed';
  /** Why it failed, in words, when it did. */
  error?: string;
  canRetry?: boolean;
};

/** How far along a photo is, for the bar. The upload call reports no byte counts, so progress moves by step. */
export const STAGE_PROGRESS: Record<Draft['stage'], number> = { queued: 0.05, preparing: 0.25, uploading: 0.6, posting: 0.9, failed: 0 };
export const STAGE_WORDS: Record<Draft['stage'], string> = {
  queued: 'Waiting', preparing: 'Preparing', uploading: 'Uploading', posting: 'Adding to the album', failed: 'Not posted',
};

export function useUploads(planId: string, onPosted: (count: number) => void | Promise<void>) {
  const source = useRef<Draft[]>([]);
  const running = useRef(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const commit = (next: Draft[]) => { source.current = next; setDrafts(next); };
  const patch = (key: string, change: Partial<Draft>) => commit(source.current.map(d => d.key === key ? { ...d, ...change } : d));
  const nextQueued = () => source.current.find(d => d.stage === 'queued');

  async function pump() {
    if (running.current) return;
    running.current = true;
    let posted = 0;
    try {
      for (let d = nextQueued(); d; d = nextQueued()) {
        const { key } = d;
        try {
          await postPhoto(planId, key, d.uri, d.width, d.height, stage => patch(key, { stage }));
          commit(source.current.filter(x => x.key !== key));
          posted += 1;
        } catch (error) {
          patch(key, { stage: 'failed', error: albumError(error, 'Couldn’t upload this photo. Try again.'), canRetry: canRetryUpload(error) });
        }
      }
    } finally { running.current = false; }
    if (posted > 0) await onPosted(posted);
    if (nextQueued()) void pump();
  }

  return {
    drafts,
    add(photos: Picked[]) {
      if (photos.length === 0) return;
      commit([...source.current, ...photos.map(p => ({ ...p, key: newKey(), stage: 'queued' as const }))]);
      void pump();
    },
    /** Runs one failed photo again with the key it already has. */
    retry(key: string) {
      if (!source.current.some(d => d.key === key && d.stage === 'failed' && d.canRetry !== false)) return;
      patch(key, { stage: 'queued', error: undefined });
      void pump();
    },
    retryAll() {
      commit(source.current.map(d => d.stage === 'failed' && d.canRetry !== false ? { ...d, stage: 'queued', error: undefined } : d));
      void pump();
    },
    remove(key: string) { commit(source.current.filter(d => d.key !== key || d.stage === 'preparing' || d.stage === 'uploading' || d.stage === 'posting')); },
    removeFailed() { commit(source.current.filter(d => d.stage !== 'failed')); },
  };
}
