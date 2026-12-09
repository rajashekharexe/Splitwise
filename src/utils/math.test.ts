import { describe, expect, it } from 'vitest';
import type { Expense, Member, Settlement } from '../types/splitly';
import {
  computeEqualSplits,
  computeItemizedSplits,
  computeNetBalances,
  computePercentageSplits,
  computeShareSplits,
  computeSimplifiedDebts,
  convertToInr,
  isDuplicateSettlement,
  parseQuickAddSentence,
  toPaise,
} from './math';

describe('Splitly Integer-Paise Money Math', () => {
  it.each([2, 3, 5, 7])('handles %i-way equal split with zero paise drift', (n) => {
    const ids = Array.from({ length: n }, (_, i) => `u${i + 1}`);
    const total = 100;
    const splits = computeEqualSplits(total, ids);
    const sumPaise = splits.reduce((s, a) => s + (a.amountPaise ?? 0), 0);
    expect(sumPaise).toBe(toPaise(total));
    const amounts = splits.map((s) => s.amountPaise ?? 0);
    expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1);
  });

  it('handles custom percentages accurately (50/30/20 and 33.33/33.33/33.34)', () => {
    const s1 = computePercentageSplits(2500, { a: 50, b: 30, c: 20 }, ['a', 'b', 'c']);
    expect(s1.map((x) => x.amount)).toEqual([1250, 750, 500]);

    const s2 = computePercentageSplits(100, { a: 33.33, b: 33.33, c: 33.34 }, ['a', 'b', 'c']);
    expect(s2.reduce((sum, x) => sum + (x.amountPaise ?? 0), 0)).toBe(10000);
  });

  it('handles weighted shares accurately', () => {
    const splits = computeShareSplits(1000, { a: 2, b: 1, c: 1 }, ['a', 'b', 'c']);
    expect(splits.map((x) => x.amount)).toEqual([500, 250, 250]);
  });

  it('handles item-wise split with quantity, discount, service charge, and tax', () => {
    const res = computeItemizedSplits(
      [
        { id: '1', name: 'Pizza', quantity: 2, price: 400, assignedTo: ['a', 'b'] }, // 800
        { id: '2', name: 'Juice', quantity: 1, price: 200, assignedTo: ['b'] }, // 200
      ],
      10, // 10% tax
      50, // ₹50 tip
      ['a', 'b'],
      100, // ₹100 discount -> 900 subtotal
      5 // 5% service charge -> 945 -> +10% tax 94.5 -> 1039.5 + 50 tip = 1089.5
    );
    expect(res.totalPaise).toBe(108950);
    expect(res.splits.reduce((s, x) => s + (x.amountPaise ?? 0), 0)).toBe(res.totalPaise);
  });

  it('converts multi-currency using explicit stored rate', () => {
    expect(convertToInr(10, 'USD', 85.25)).toBe(852.5);
  });

  it('simplifies A->B->C chain into 1 direct transfer preserving net balances', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        groupId: 'g1',
        title: 'Lunch',
        category: 'Food & Dining',
        originalAmount: 1000,
        currency: 'INR',
        exchangeRateUsed: 1,
        rateSource: 'base',
        amountInr: 1000,
        amountPaise: 100000,
        date: '2026-12-09',
        createdBy: 'a',
        createdAt: '2026-12-09T10:00:00Z',
        payers: [{ memberId: 'a', amount: 1000, amountPaise: 100000 }],
        splitMode: 'equal',
        splits: [
          { memberId: 'a', amount: 500, amountPaise: 50000 },
          { memberId: 'b', amount: 500, amountPaise: 50000 },
        ],
        recurrence: 'none',
        comments: [],
      },
      {
        id: 'e2',
        groupId: 'g1',
        title: 'Cab',
        category: 'Travel',
        originalAmount: 1000,
        currency: 'INR',
        exchangeRateUsed: 1,
        rateSource: 'base',
        amountInr: 1000,
        amountPaise: 100000,
        date: '2026-12-09',
        createdBy: 'b',
        createdAt: '2026-12-09T11:00:00Z',
        payers: [{ memberId: 'b', amount: 1000, amountPaise: 100000 }],
        splitMode: 'equal',
        splits: [
          { memberId: 'b', amount: 500, amountPaise: 50000 },
          { memberId: 'c', amount: 500, amountPaise: 50000 },
        ],
        recurrence: 'none',
        comments: [],
      },
    ];
    const net = computeNetBalances(expenses, [], ['a', 'b', 'c']);
    expect(net).toEqual({ a: 500, b: 0, c: -500 });
    const simplified = computeSimplifiedDebts(net);
    expect(simplified).toHaveLength(1);
    expect(simplified[0]).toMatchObject({ from: 'c', to: 'a', amount: 500 });
  });

  it('prevents duplicate settlements via idempotency key', () => {
    const existing: Settlement[] = [
      {
        id: 's1',
        idempotencyKey: 'g1-a-b-500-2026-12-09',
        groupId: 'g1',
        fromMemberId: 'a',
        toMemberId: 'b',
        amountInr: 500,
        amountPaise: 50000,
        method: 'UPI',
        date: '2026-12-09',
        createdBy: 'a',
        createdAt: '2026-12-09T12:00:00Z',
      },
    ];
    expect(isDuplicateSettlement(existing, 'g1-a-b-500-2026-12-09')).toBe(true);
    expect(isDuplicateSettlement(existing, 'g1-a-b-600-2026-12-09')).toBe(false);
  });

  it('parses natural-language Quick Add sentences accurately', () => {
    const members: Member[] = [
      { id: 'me', name: 'Abhishek', email: '', upiId: '', avatarBg: '', initials: 'A', isCurrentUser: true },
      { id: 'u2', name: 'Rahul', email: '', upiId: '', avatarBg: '', initials: 'R' },
      { id: 'u3', name: 'Priya', email: '', upiId: '', avatarBg: '', initials: 'P' },
    ];
    const parsed = parseQuickAddSentence('Dinner 1200 with Rahul and Priya, I paid', members, 'me');
    expect(parsed.title).toBe('Dinner');
    expect(parsed.amount).toBe(1200);
    expect(parsed.category).toBe('Food & Dining');
    expect(parsed.payerId).toBe('me');
    expect(parsed.participantIds).toEqual(['me', 'u2', 'u3']);
  });
});
