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
jest.mock('../../../plans/PlanScreen', () => ({
  PlanScreen: ({ planId, fromVote }: { planId: string; fromVote?: boolean }) => {
    const { Text: T } = jest.requireActual<typeof import('react-native')>('react-native');
    return <T>{`plan page ${planId}${fromVote ? ', confirmed by vote' : ''}`}</T>;
  },
}));

async function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><PlanEntry planId="plan-1" viewerId="user-1" justSent={false} /></QueryClientProvider>);
}

describe('/plan/[id]', () => {
  beforeEach(() => { mockFilters.length = 0; });

  test('a plan a round made opens the one plan page, tagged as confirmed by the vote (F06)', async () => {
    mockRound = { data: { id: 'round-9' }, error: null };
    await show();
    expect(await screen.findByText('plan page plan-1, confirmed by vote')).toBeTruthy();
    expect(mockFilters).toContainEqual(['planning_rounds', 'plan_id', 'plan-1']);
  });

  test('any other plan opens the same page without the vote tag', async () => {
    mockRound = { data: null, error: null };
    await show();
    expect(await screen.findByText('plan page plan-1')).toBeTruthy();
  });

  test('a failed round lookup still opens the plan; only the tag is missing', async () => {
    mockRound = { data: null, error: { message: 'offline' } };
    await show();
    expect(await screen.findByText('plan page plan-1')).toBeTruthy();
  });
});
