import { describe, expect, it, vi } from 'vitest';
import { api } from '../../../services/api.svc';
import { apprenticeshipService } from './apprenticeship.service';

vi.mock('../../../services/api.svc', () => ({
  api: { post: vi.fn().mockResolvedValue({}) },
  unwrap: (p: Promise<unknown>) => p,
}));

// The API answers 428 to these three writes without an Idempotency-Key.
describe('apprenticeship writes', () => {
  it('send a fresh Idempotency-Key for checkout, enroll and project start', async () => {
    await apprenticeshipService.createOrder({ programId: 'p' });
    await apprenticeshipService.enroll({ programId: 'p', paymentId: 'pay', orderId: 'o', signature: 's' });
    await apprenticeshipService.startProject('proj');
    const keys = vi.mocked(api.post).mock.calls.map((c) => c[2]?.headers?.['Idempotency-Key'] as string);
    expect(keys).toHaveLength(3);
    expect(keys.every((k) => k?.length >= 12)).toBe(true);
    expect(new Set(keys).size).toBe(3);
  });
});
