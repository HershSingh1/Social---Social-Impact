import { expect, jest, test } from '@jest/globals';
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

import { BUDGET_ERROR, budgetText, parseBudget, SAVE_FAILED } from '../defaults';

test('the budget field takes dollars and cents, tolerates $ and commas, and refuses anything else', () => {
  expect(parseBudget('')).toEqual({ value: null });
  expect(parseBudget('  35 ')).toEqual({ value: 35 });
  expect(parseBudget('$12.50')).toEqual({ value: 12.5 });
  expect(parseBudget('1,000')).toEqual({ value: 1000 });
  expect(parseBudget('0')).toEqual({ value: 0 });
  for (const bad of ['1000.01', '1500', '-5', '12.345', 'ten', '1e3', '12,5,0x']) expect(parseBudget(bad).error).toBe(BUDGET_ERROR);
  expect(budgetText(35)).toBe('35');
  expect(budgetText(12.5)).toBe('12.50');
  expect(budgetText(null)).toBe('');
});
