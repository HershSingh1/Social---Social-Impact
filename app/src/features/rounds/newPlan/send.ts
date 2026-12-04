// PLAN-1 (TEC-163): sending the New plan form. The request is saved with the draft before it goes out, so a retry
// after a lost reply (or after the app was closed mid-send) resends the same key and the same request, and the
// server returns the round it already made instead of a second one.
import { randomUUID } from 'expo-crypto';
import { RoundError, startRound } from '../api';
import type { StartRoundArgs, StartRoundResult } from '../contract';
import { discardPlanDraft, savePlanDraft, startRoundArgs, type NewPlanAction, type NewPlanDraft } from './draft';

type StartAction = Extract<NewPlanAction, { kind: 'start_round' }>;

/** The parts of the form a person chose; deadlines and dates resolved from "now" are not part of it. */
export function fingerprint(draft: NewPlanDraft, action: StartAction): string {
  const { mode, title, description, timing, range, deadline, repeat, groupId } = draft;
  return JSON.stringify([groupId, mode, title.trim(), description.trim(), timing, range, deadline, repeat, draft.useCalendars !== false, action]);
}

/** The request to send: the saved one when the form is unchanged since it went out, otherwise a fresh one. */
export function requestFor(draft: NewPlanDraft, action: StartAction, now: Date): NewPlanDraft & { sent: { fingerprint: string; args: StartRoundArgs } } {
  const print = fingerprint(draft, action);
  if (draft.sent && draft.sent.fingerprint === print && draft.sent.args.client_key === draft.clientKey) {
    return draft as NewPlanDraft & { sent: { fingerprint: string; args: StartRoundArgs } };
  }
  return { ...draft, sent: { fingerprint: print, args: startRoundArgs(draft, action, now) } };
}

export async function sendRound(userId: string, draft: NewPlanDraft, action: StartAction, now = new Date(),
  onSaved: (draft: NewPlanDraft) => void = () => {}): Promise<StartRoundResult> {
  let next = requestFor(draft, action, now);
  await savePlanDraft(userId, next);
  onSaved(next);
  try {
    const result = await startRound(next.sent.args);
    await discardPlanDraft(userId, draft.groupId);
    return result;
  } catch (error) {
    // The form changed after a send whose reply was lost. That request may have landed; this one is new, so it
    // needs its own key. If the first did land, the server answers active_round_exists.
    // invalid_deadline on a saved request: its deadlines were worked out when the form first went out, and have
    // since passed. The server checks the key before the deadlines, so a request that had landed would have
    // returned its round; this one never did, so send a new one with deadlines from now.
    const stale = error instanceof RoundError && error.code === 'invalid_deadline' && draft.sent !== undefined;
    if (!(error instanceof RoundError) || (error.code !== 'client_key_reused' && !stale)) throw error;
    next = requestFor({ ...next, clientKey: randomUUID(), sent: undefined }, action, now);
    await savePlanDraft(userId, next);
    onSaved(next);
    const result = await startRound(next.sent.args);
    await discardPlanDraft(userId, draft.groupId);
    return result;
  }
}
