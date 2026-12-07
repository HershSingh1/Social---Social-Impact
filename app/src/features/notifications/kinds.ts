// The seven kinds in the P1-04 table (decision N4), with the label and an example for Settings. The ids match
// `private.notification_kinds()` on the server. Quiet hours are set separately (quietHours.ts); "everyone's free" alerts are not built.
export type Kind = 'plan_sent' | 'pick_opened' | 'pick_closing' | 'pick_result' | 'material_change' | 'cancellation' | 'organizer_nudge';

export const KINDS: { kind: Kind; label: string; example: string }[] = [
  { kind: 'plan_sent', label: 'Plan sent to you', example: '“Maya invited you: Sketch and stroll, Sat 2:00 PM”' },
  { kind: 'pick_opened', label: 'Pick opened', example: '“Vote: What should we do this weekend?”' },
  { kind: 'pick_closing', label: 'Pick closes in 1 hour', example: '“1 hour left to vote in Saturday crew”' },
  { kind: 'pick_result', label: 'Pick result', example: '“Sketch and stroll won the vote”' },
  { kind: 'material_change', label: 'Change to a plan you’re going to', example: '“Time changed to 3:00 PM. Still going?”' },
  { kind: 'cancellation', label: 'Plan cancelled', example: '“Maya cancelled Sketch and stroll”' },
  { kind: 'organizer_nudge', label: 'Nudges from an organizer', example: '“Maya is waiting on your answer”' },
];

// The five rows on Calendar & notifications (4169:491). Each switch covers one or more kinds. Figma's "Group invites" and
// "Everyone's free" alerts have no kind on the server yet, so those rows are left out (decision P4-2).
export const ROWS: { label: string; kinds: Kind[] }[] = [
  { label: 'Plan invites', kinds: ['plan_sent'] },
  { label: 'RSVP reminders', kinds: ['organizer_nudge'] },
  { label: 'Plan confirmations', kinds: ['pick_result'] },
  { label: 'Voting deadlines', kinds: ['pick_opened', 'pick_closing'] },
  { label: 'Plan changes and cancellations', kinds: ['material_change', 'cancellation'] },
];
