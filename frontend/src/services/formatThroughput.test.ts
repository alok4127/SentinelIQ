import { expect, test } from 'vitest';
import { formatThroughput } from './formatThroughput';

test('rates distinguish missing samples, low activity and zero', () => {
  expect(formatThroughput(1 / 60)).toBe('0.02 eps');
  expect(formatThroughput(0.001)).toBe('<0.01 eps');
  expect(formatThroughput(0)).toBe('0 eps');
  expect(formatThroughput(undefined)).toBe('—');
  expect(formatThroughput(1200)).toBe('1,200 eps');
});
