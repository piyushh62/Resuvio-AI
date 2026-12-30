import { it, expect } from 'vitest';
import { addedNumbers } from './reviewNumbers';

it('distinguishes a plain count from a percentage and removes duplicates', () => {
  expect(addedNumbers('12 users', '12% faster, 12 % lower cost')).toEqual(['12%']);
});
it('compares decimals, years and currency amounts', () => {
  expect(addedNumbers('2024, 2.5x', '2024, 2.5x and ₹ 1,000')).toEqual(['₹1,000']);
});
it('ignores removed metrics and unchanged numbers', () => {
  expect(addedNumbers('10 customers, 5 projects', '5 projects')).toEqual([]);
});
