import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { PlanEntry } from '../PlanEntry';

type Result = { data: unknown; error: { message: string } | null };
let mockRound: Result = { data: null, error: null };
const mockFilters: unknown[][] = [];
jest.mock('../../../../lib/supabase', () => ({ supabase: {
  from: (table: string) => {
    const b: Record<string, unknown> = {};
    b.select = () => b;
    b.eq = (...args: unknown[]) => { mockFilters.push([table, ...args]); return b; };
    b.maybeSingle = async () => mockRound;
    return b;
  },
} }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('../RoundPlanScreen', () => ({
  RoundPlanScreen: ({ roundId }: { roundId: string }) => { const { Text: T } = jest.requireActual<typeof import('react-native')>('react-native'); return <T>{`round plan ${roundId}`}</T>; },
}));
jest.mock('../../../plans/PlanScreen', () => ({
  PlanScreen: ({ planId }: { planId: string }) => { const { Text: T } = jest.requireActual<typeof import('react-native')>('react-native'); return <T>{`legacy plan ${planId}`}</T>; },
}));

async function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><PlanEntry planId="plan-1" viewerId="user-1" justSent={false} /></QueryClientProvider>);
}

describe('/plan/[id]', () => {
  beforeEach(() => { mockFilters.length = 0; });

  test('a plan a round made opens 3.7 for that round', async () => {
    mockRound = { data: { id: 'round-9' }, error: null };
    await show();
    expect(await screen.findByText('round plan round-9')).toBeTruthy();
    expect(mockFilters).toContainEqual(['planning_rounds', 'plan_id', 'plan-1']);
  });

  test('any other plan keeps the plan screen', async () => {
    mockRound = { data: null, error: null };
    await show();
    expect(await screen.findByText('legacy plan plan-1')).toBeTruthy();
  });

  test('a failed lookup offers Try again instead of guessing', async () => {
    mockRound = { data: null, error: { message: 'offline' } };
    await show();
    expect(await screen.findByText('Couldn’t load the plan')).toBeTruthy();
    expect(screen.queryByText(/plan plan-1/)).toBeNull();
  });
});
