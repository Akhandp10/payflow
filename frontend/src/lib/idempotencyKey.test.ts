import { expect, it } from 'vitest';
import { IdempotencyKey } from './idempotencyKey';

it('repeats the key for the same action until it is finished', () => {
  const key = new IdempotencyKey();
  const first = key.keyFor('100');
  expect(key.keyFor('100')).toBe(first);
  key.finish();
  expect(key.keyFor('100')).not.toBe(first);
});

it('uses a new key when the content changes', () => {
  const key = new IdempotencyKey();
  expect(key.keyFor('100')).not.toBe(key.keyFor('200'));
});

it('survives a reload when it has a storage name', () => {
  const beforeReload = new IdempotencyKey('pay.1').keyFor('SUCCESS');
  expect(new IdempotencyKey('pay.1').keyFor('SUCCESS')).toBe(beforeReload);
  expect(new IdempotencyKey('pay.2').keyFor('SUCCESS')).not.toBe(beforeReload);
});
