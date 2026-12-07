import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { roundPlanHref, roundStep } from '../../steps';
import { RoundPlanScreen } from '../RoundPlanScreen';

type Result = { data: unknown; error: { message: string } | null };
let mockRound: unknown;
let mockFailing = false;
jest.mock('../../../../lib/supabase', () => ({ supabase: {
  from: () => {
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq']) b[m] = () => b;
    b.single = async (): Promise<Result> => (mockFailing ? { data: null, error: { message: 'offline' } } : { data: mockRound, error: null });
    return b;
  },
} }));
// The plan page has its own tests (plans/__tests__); here it only has to show which plan it was given.
jest.mock('../../../plans/PlanScreen', () => ({
  PlanScreen: ({ planId, fromVote }: { planId: string; fromVote?: boolean }) => {
    const { Text: T } = jest.requireActual<typeof import('react-native')>('react-native');
    return <T>{`plan page ${planId}${fromVote ? ', confirmed by vote' : ''}`}</T>;
  },
}));

const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

async function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}><RoundPlanScreen viewerId="user-1" roundId="round-1" onBack={() => {}} /></QueryClientProvider>
  </SafeAreaProvider>);
  await flush();
}

beforeEach(() => {
  mockFailing = false;
  mockRound = { title: 'Saturday hangout', time_zone: 'America/Chicago', plan_id: 'plan-1' };
});

describe('/round/[id]/plan', () => {
  test('a round with a plan opens the one plan page, tagged as confirmed by the vote (F06)', async () => {
    await show();
    expect(screen.getByText('plan page plan-1, confirmed by vote')).toBeTruthy();
  });

  test('a round without a plan says so', async () => {
    mockRound = { title: 'Saturday hangout', time_zone: 'America/Chicago', plan_id: null };
    await show();
    expect(screen.getByText('No plan yet')).toBeTruthy();
  });

  test('a first-load error, then Try again loads', async () => {
    mockFailing = true;
    await show();
    expect(screen.getByText('Couldn’t load the plan')).toBeTruthy();
    mockFailing = false;
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
    await flush();
    expect(screen.getByText('plan page plan-1, confirmed by vote')).toBeTruthy();
  });

  test('a confirmed round opens its frozen vote result, whose See plan goes to the plan screen', () => {
    expect(roundStep({ stage: 'confirmed', mode: 'quiz' }, true)).toBe('vote');
    expect(roundPlanHref('round-1')).toBe('/round/round-1/plan');
  });
});
