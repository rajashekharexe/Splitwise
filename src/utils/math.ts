import type {
  CurrencyCode,
  DebtEdge,
  Expense,
  ExpenseCategory,
  ReceiptItem,
  Settlement,
  SplitAllocation,
} from '../types/splitly';

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; label: string; toInr: number }
> = {
  INR: { symbol: '₹', label: 'Indian Rupee (INR)', toInr: 1 },
  USD: { symbol: '$', label: 'US Dollar (USD)', toInr: 84.5 },
  EUR: { symbol: '€', label: 'Euro (EUR)', toInr: 91.2 },
  GBP: { symbol: '£', label: 'British Pound (GBP)', toInr: 107.4 },
  AED: { symbol: 'د.إ', label: 'UAE Dirham (AED)', toInr: 23.0 },
};

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  'Food & Dining': '#0F9D58',
  Travel: '#EF4444',
  'Stay & Rent': '#2563EB',
  Shopping: '#F59E0B',
  Entertainment: '#8B5CF6',
  Utilities: '#06B6D4',
  Other: '#64748B',
};

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatInr(amount: number, showSign = false): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toLocaleString('en-IN');
  if (!showSign) return `₹${formatted}`;
  if (amount > 0) return `+₹${formatted}`;
  if (amount < 0) return `-₹${formatted}`;
  return '₹0';
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const sym = CURRENCY_META[currency]?.symbol ?? '₹';
  return `${sym}${round2(amount).toLocaleString('en-IN')}`;
}

export function convertToInr(amount: number, currency: CurrencyCode): number {
  return round2(amount * (CURRENCY_META[currency]?.toInr ?? 1));
}

/**
 * Reconciles rounded allocations so their sum matches `total` to the exact paisa.
 */
function reconcileRounding(allocs: SplitAllocation[], total: number): SplitAllocation[] {
  if (allocs.length === 0) return allocs;
  const sum = round2(allocs.reduce((acc, a) => acc + a.amount, 0));
  const diff = round2(total - sum);
  if (diff !== 0) {
    allocs[0] = { ...allocs[0], amount: round2(allocs[0].amount + diff) };
  }
  return allocs;
}

export function computeEqualSplits(total: number, memberIds: string[]): SplitAllocation[] {
  if (memberIds.length === 0) return [];
  const raw = total / memberIds.length;
  const pct = round2(100 / memberIds.length);
  const allocs = memberIds.map((memberId) => ({
    memberId,
    amount: round2(raw),
    percentage: pct,
  }));
  return reconcileRounding(allocs, total);
}

export function computePercentageSplits(
  total: number,
  percentages: Record<string, number>,
  memberIds: string[]
): SplitAllocation[] {
  const allocs = memberIds.map((memberId) => {
    const pct = percentages[memberId] ?? 0;
    return {
      memberId,
      percentage: round2(pct),
      amount: round2((total * pct) / 100),
    };
  });
  return reconcileRounding(allocs, total);
}

export function computeShareSplits(
  total: number,
  shares: Record<string, number>,
  memberIds: string[]
): SplitAllocation[] {
  const totalShares = memberIds.reduce((acc, id) => acc + Math.max(0, shares[id] ?? 0), 0);
  if (totalShares <= 0) return computeEqualSplits(total, memberIds);
  const allocs = memberIds.map((memberId) => {
    const s = Math.max(0, shares[memberId] ?? 0);
    const pct = (s / totalShares) * 100;
    return {
      memberId,
      shares: s,
      percentage: round2(pct),
      amount: round2((total * s) / totalShares),
    };
  });
  return reconcileRounding(allocs, total);
}

export function computeItemizedSplits(
  items: ReceiptItem[],
  taxPercent: number,
  tipAmount: number,
  memberIds: string[]
): { total: number; splits: SplitAllocation[] } {
  const basePerMember: Record<string, number> = {};
  memberIds.forEach((id) => (basePerMember[id] = 0));

  let subtotal = 0;
  for (const item of items) {
    const validAssignees = item.assignedTo.filter((id) => memberIds.includes(id));
    if (validAssignees.length === 0 || item.price <= 0) continue;
    subtotal += item.price;
    const each = item.price / validAssignees.length;
    for (const mId of validAssignees) {
      basePerMember[mId] = (basePerMember[mId] ?? 0) + each;
    }
  }

  const taxTotal = round2((subtotal * Math.max(0, taxPercent)) / 100);
  const extras = round2(taxTotal + Math.max(0, tipAmount));
  const grandTotal = round2(subtotal + extras);

  const allocs: SplitAllocation[] = memberIds
    .map((memberId) => {
      const base = basePerMember[memberId] ?? 0;
      const shareRatio = subtotal > 0 ? base / subtotal : 0;
      const amt = round2(base + extras * shareRatio);
      return {
        memberId,
        amount: amt,
        percentage: grandTotal > 0 ? round2((amt / grandTotal) * 100) : 0,
      };
    })
    .filter((a) => a.amount > 0);

  return { total: grandTotal, splits: reconcileRounding(allocs, grandTotal) };
}

/**
 * Computes net balance per member across expenses & settlements.
 * Positive = member is owed money; Negative = member owes money.
 */
export function computeNetBalances(
  expenses: Expense[],
  settlements: Settlement[],
  memberIds: string[]
): Record<string, number> {
  const balances: Record<string, number> = {};
  memberIds.forEach((id) => (balances[id] = 0));

  for (const exp of expenses) {
    if (exp.deleted) continue;
    for (const payer of exp.payers) {
      balances[payer.memberId] = round2((balances[payer.memberId] ?? 0) + payer.amount);
    }
    for (const split of exp.splits) {
      balances[split.memberId] = round2((balances[split.memberId] ?? 0) - split.amount);
    }
  }

  for (const s of settlements) {
    // `fromMemberId` paid `toMemberId`, so `from`'s balance increases (+), `to`'s decreases (-)
    balances[s.fromMemberId] = round2((balances[s.fromMemberId] ?? 0) + s.amountInr);
    balances[s.toMemberId] = round2((balances[s.toMemberId] ?? 0) - s.amountInr);
  }

  return balances;
}

/**
 * Unsimplified pairwise debts (direct expense-level debtor -> payer edges, netted pairwise).
 */
export function computePairwiseDebts(
  expenses: Expense[],
  settlements: Settlement[]
): DebtEdge[] {
  const pairNet = new Map<string, number>();

  const addPair = (debtor: string, creditor: string, amt: number) => {
    if (debtor === creditor || amt <= 0) return;
    const [a, b] = debtor < creditor ? [debtor, creditor] : [creditor, debtor];
    const key = `${a}|${b}`;
    const signed = debtor < creditor ? amt : -amt; // + means a owes b
    pairNet.set(key, round2((pairNet.get(key) ?? 0) + signed));
  };

  for (const exp of expenses) {
    if (exp.deleted) continue;
    const totalPaid = exp.payers.reduce((s, p) => s + p.amount, 0);
    if (totalPaid <= 0) continue;
    for (const split of exp.splits) {
      for (const payer of exp.payers) {
        const portion = (split.amount * payer.amount) / totalPaid;
        addPair(split.memberId, payer.memberId, portion);
      }
    }
  }

  for (const s of settlements) {
    // Payment from `from` to `to` reduces `from` owing `to`
    addPair(s.toMemberId, s.fromMemberId, s.amountInr);
  }

  const edges: DebtEdge[] = [];
  for (const [key, val] of pairNet.entries()) {
    if (Math.abs(val) < 1) continue;
    const [a, b] = key.split('|');
    if (val > 0) edges.push({ from: a, to: b, amount: round2(val) });
    else edges.push({ from: b, to: a, amount: round2(-val) });
  }
  return edges.sort((x, y) => y.amount - x.amount);
}

/**
 * Minimum-cash-flow Debt Simplification (greedy match largest debtor to largest creditor).
 * Produces the minimum number of transfers while preserving exact net balances.
 */
export function computeSimplifiedDebts(netBalances: Record<string, number>): DebtEdge[] {
  const debtors: Array<{ id: string; amt: number }> = [];
  const creditors: Array<{ id: string; amt: number }> = [];

  for (const [id, bal] of Object.entries(netBalances)) {
    if (bal < -0.5) debtors.push({ id, amt: round2(-bal) });
    else if (bal > 0.5) creditors.push({ id, amt: round2(bal) });
  }

  debtors.sort((a, b) => b.amt - a.amt);
  creditors.sort((a, b) => b.amt - a.amt);

  const edges: DebtEdge[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const transfer = round2(Math.min(debtors[i].amt, creditors[j].amt));
    if (transfer >= 1) {
      edges.push({ from: debtors[i].id, to: creditors[j].id, amount: transfer });
    }
    debtors[i].amt = round2(debtors[i].amt - transfer);
    creditors[j].amt = round2(creditors[j].amt - transfer);
    if (debtors[i].amt < 0.5) i++;
    if (creditors[j].amt < 0.5) j++;
  }

  return edges;
}

export function getUserExpenseDelta(expense: Expense, userId: string): number {
  if (expense.deleted) return 0;
  const paid = expense.payers
    .filter((p) => p.memberId === userId)
    .reduce((s, p) => s + p.amount, 0);
  const share = expense.splits
    .filter((sp) => sp.memberId === userId)
    .reduce((s, sp) => s + sp.amount, 0);
  return round2(paid - share);
}

export function buildCsvExport(
  expenses: Expense[],
  memberMap: Record<string, string>,
  groupMap: Record<string, string>
): string {
  const header = ['Date', 'Group', 'Title', 'Category', 'Amount (INR)', 'Currency', 'Split Mode', 'Paid By', 'Breakdown'];
  const rows = expenses
    .filter((e) => !e.deleted)
    .map((e) => {
      const paidBy = e.payers.map((p) => `${memberMap[p.memberId] ?? p.memberId}:${p.amount}`).join('; ');
      const breakdown = e.splits
        .map((s) => `${memberMap[s.memberId] ?? s.memberId}:${s.amount}${s.percentage ? `(${s.percentage}%)` : ''}`)
        .join('; ');
      return [
        e.date,
        groupMap[e.groupId] ?? e.groupId,
        e.title,
        e.category,
        String(e.amountInr),
        e.currency,
        e.splitMode,
        paidBy,
        breakdown,
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',');
    });
  return [header.join(','), ...rows].join('\n');
}
