import { describe, expect, it } from 'vitest';
import { PRODUCT } from '@ingot-ledger/core';

describe('product', () => {
  it('is named Ingot Ledger', () => {
    expect(PRODUCT.name).toBe('Ingot Ledger');
    expect(PRODUCT.short).toBe('Ledger');
  });
});
