import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Button, Empty, ErrorState, Label, Loading, Sheet } from '@/ui';
import { RoundCommandError, useRoundSlots } from '../availability/api';
import { windowFrom, windowLabel } from '../availability/grid';
import type { Id, Interval } from '../contract';
import { useClock } from '../useClock';
import { proposeTime, voteErrorMessage } from './api';

export function SuggestTimeSheet({ viewerId, roundId, zone, duration, offered, onClose, onAdded }: {
  viewerId: Id; roundId: Id; zone: string; duration: number; offered: Interval[];
  onClose: () => void; onAdded: (id: Id) => void;
}) {
  const slots = useRoundSlots(viewerId, roundId);
  const now = useClock();
  const keys = useRef(new Map<string, Id>());
  const [notice, setNotice] = useState<string>();
  const [selected, setSelected] = useState<Interval | null>(null);
  const existing = new Set(offered.map(time => Date.parse(time.start_at)));
  const times = (slots.data ?? []).filter(slot => Date.parse(slot.start_at) > now && !existing.has(Date.parse(slot.start_at)))
    .map(slot => windowFrom(slots.data ?? [], slot, duration, zone))
    .filter(time => Date.parse(time.end_at) - Date.parse(time.start_at) === duration * 60_000);

  async function submit() {
    if (!selected || Date.parse(selected.start_at) <= Date.now()) { setNotice('Choose a time that is still ahead.'); return; }
    const key = keys.current.get(selected.start_at) ?? randomUUID();
    keys.current.set(selected.start_at, key);
    setNotice(undefined);
    try {
      const result = await proposeTime(roundId, selected.start_at, selected.end_at, key);
      onAdded(result.time_id);
    } catch (error) {
      if (!(error instanceof RoundCommandError) || error.command.code === 'unknown') throw error;
      setNotice(voteErrorMessage(error.command.code));
    }
  }

  return <Sheet title="Suggest another time" visible onClose={onClose}>
    {slots.isPending ? <Loading label="Loading available times…" />
      : slots.isError ? <ErrorState message="Couldn’t load available times." onRetry={async () => { await slots.refetch(); }} />
      : times.length === 0 ? <Empty title="No other times in this date range" description="You can vote on the times already offered." />
      : <>
        {selected && <Button label="Add this time" revised errorMessage="Couldn’t add the time. Try again." onPress={submit} />}
        {notice && <Label accessibilityRole="alert">{notice}</Label>}
        {times.map(time => <Button key={time.start_at} label={windowLabel(time.start_at, time.end_at, zone)}
          variant={selected?.start_at === time.start_at ? 'primary' : 'secondary'} revised
          onPress={() => { setSelected(time); setNotice(undefined); }} />)}
      </>}
  </Sheet>;
}
