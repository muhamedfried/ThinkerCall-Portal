import assert from 'node:assert/strict';
import test from 'node:test';
import { fullAddress } from '../lib/format.ts';

test('full address combines the street and separate location fields', () => {
  assert.equal(fullAddress({ address: '123 Main St', city: 'Los Angeles', state: 'CA', zip: '90001' }), '123 Main St, Los Angeles, CA, 90001');
});

test('full address does not repeat location fields already included in the street value', () => {
  assert.equal(fullAddress({ address: '123 Main St, Los Angeles, CA 90001', city: 'Los Angeles', state: 'CA', zip: '90001' }), '123 Main St, Los Angeles, CA 90001');
  assert.equal(fullAddress({ address: '8230 Beverly Blvd Suite 13, Los Angeles, CA 90048, United States', city: 'los angeles', state: 'CA', zip: '90048' }), '8230 Beverly Blvd Suite 13, Los Angeles, CA 90048, United States');
  assert.equal(fullAddress({ address: '123 Main St, Los Angeles, CA', city: 'Los Angeles', state: 'CA', zip: '90001' }), '123 Main St, Los Angeles, CA, 90001');
});
