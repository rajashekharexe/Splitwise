import type {
  CurrencyCode,
  DebtEdge,
  Expense,
  ExpenseCategory,
  Member,
  ReceiptItem,
  Settlement,
  SplitAllocation,
} from '../types/splitly';

export const DEFAULT_CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; label: string; toInr: number }
> = {
  INR: { symbol: '₹', label: 'Indian Rupee (INR)', toInr: 1 },
  USD: { symbol: '$', label: 'US Dollar (USD)', toInr: 84.5 },
  EUR: { symbol: '€', label: 'Euro (EUR)', toInr: 91.2 },
  GBP: { symbol: '£', label: 'British Pound (GBP)', toInr: 107.4 },
  AED: { symbol: 'د.إ', label: 'UAE Dirham (AED)', toInr: 23.0 },
};

export const CURRENCY_META = DEFAULT_CURRENCY_META;

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  'Food & Dining': '#10B981',
  Travel: '#EF4444',
  'Stay & Rent': '#2563EB',
  Shopping: '#F59E0B',
  Entertainment: '#8B5CF6',
  Utilities: '#06B6D4',
  Other: '#64748B',
};

const FX_CACHE_KEY = 'splitly-fx-rates-v1';

export interface FxRateResult {
  ratesToInr: Record<CurrencyCode, number>;
  source: 'ecb-live' | 'cached';
  updatedAt: string;
}

/**
 * Fetches live no-key ECB rates from Frankfurter API, with automatic cache & offline fallback.
 */
export async function fetchLiveFxRates(): Promise<FxRateResult> {
  const fallback: Record<CurrencyCode, number> = {
    INR: 1,
    USD: DEFAULT_CURRENCY_META.USD.toInr,
    EUR: DEFAULT_CURRENCY_META.EUR.toInr,
    GBP: DEFAULT_CURRENCY_META.GBP.toInr,
    AED: DEFAULT_CURRENCY_META.AED.toInr,
  };

  try {
    const rawCached = typeof localStorage !== 'undefined' ? localStorage.getItem(FX_CACHE_KEY) : null;
    if (rawCached) {
      const parsed = JSON.parse(rawCached) as FxRateResult;
      const ageMs = Date.now() - new Date(parsed.updatedAt).getTime();
      if (ageMs < 6 * 60 * 60 * 1000 && parsed.ratesToInr?.USD) {
        return { ...parsed, source: 'cached' };
      }
    }
  } catch {
    // ignore cache errors
  }

  try {
    const res = await fetch('https://api.frankfurter.app/latest?from=INR&to=USD,EUR,GBP', {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = (await res.json()) as { rates?: Record<string, number> };
      const rates = data.rates ?? {};
      const ratesToInr: Record<CurrencyCode, number> = {
        INR: 1,
        USD: rates.USD ? round2(1 / rates.USD) : fallback.USD,
        EUR: rates.EUR ? round2(1 / rates.EUR) : fallback.EUR,
        GBP: rates.GBP ? round2(1 / rates.GBP) : fallback.GBP,
        // AED is pegged to USD at 3.6725
        AED: rates.USD ? round2(1 / rates.USD / 3.6725) : fallback.AED,
      };
      const result: FxRateResult = {
        ratesToInr,
        source: 'ecb-live',
        updatedAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem(FX_CACHE_KEY, JSON.stringify(result));
      } catch {
        // ignore storage quota errors
      }
      return result;
    }
  } catch {
    // offline or blocked -> graceful fallback
  }

  return { ratesToInr: fallback, source: 'cached', updatedAt: new Date().toISOString() };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Convert rupees to exact integer paise (minor units). */
export function toPaise(rupees: number): number {
  return Math.round((rupees + Number.EPSILON) * 100);
}

/** Convert integer paise back to rupees with 2 decimals. */
export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

/** Format Indian Rupees using Indian numbering (e.g., ₹1,00,000 or ₹1,250.50). */
export function formatInr(amount: number, showSign = false): string {
  const abs = Math.abs(round2(amount));
  const hasDecimals = Math.abs(abs - Math.round(abs)) > 0.004;
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  if (!showSign) return `₹${formatted}`;
  if (amount > 0.004) return `+₹${formatted}`;
  if (amount < -0.004) return `-₹${formatted}`;
  return '₹0';
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const sym = DEFAULT_CURRENCY_META[currency]?.symbol ?? '₹';
  return `${sym}${round2(amount).toLocaleString('en-IN')}`;
}

export function convertToInr(amount: number, currency: CurrencyCode, customRate?: number): number {
  const rate = customRate && customRate > 0 ? customRate : DEFAULT_CURRENCY_META[currency]?.toInr ?? 1;
  return fromPaise(toPaise(amount * rate));
}

/**
 * Largest-Remainder Method (Hamilton apportionment) in integer paise.
 * Guarantees sum(allocations) === totalPaise with zero floating-point drift.
 */
export function distributeByWeightsPaise(
  totalPaise: number,
  entries: Array<{ id: string; weight: number }>
): Record<string, number> {
  const result: Record<string, number> = {};
  entries.forEach((e) => (result[e.id] = 0));

  const positive = entries.filter((e) => e.weight > 0);
  const weightSum = positive.reduce((s, e) => s + e.weight, 0);
  if (totalPaise <= 0 || positive.length === 0 || weightSum <= 0) return result;

  const quotas = positive.map((e, index) => {
    const exact = (totalPaise * e.weight) / weightSum;
    const floor = Math.floor(exact);
    return { id: e.id, floor, remainder: exact - floor, index };
  });

  let remainderUnits = totalPaise - quotas.reduce((s, q) => s + q.floor, 0);
  quotas.forEach((q) => (result[q.id] = q.floor));

  // Distribute leftover paise to the largest fractional remainders
  const sortedByRem = [...quotas].sort(
    (a, b) => b.remainder - a.remainder || a.index - b.index
  );
  for (let i = 0; i < remainderUnits; i++) {
    const target = sortedByRem[i % sortedByRem.length];
    result[target.id] += 1;
  }

  return result;
}

export function computeEqualSplits(totalRupees: number, memberIds: string[]): SplitAllocation[] {
  if (memberIds.length === 0) return [];
  const totalPaise = toPaise(totalRupees);
  const dist = distributeByWeightsPaise(
    totalPaise,
    memberIds.map((id) => ({ id, weight: 1 }))
  );
  const pct = round2(100 / memberIds.length);
  return memberIds.map((memberId) => ({
    memberId,
    amountPaise: dist[memberId],
    amount: fromPaise(dist[memberId]),
    percentage: pct,
  }));
}

export function computePercentageSplits(
  totalRupees: number,
  percentages: Record<string, number>,
  memberIds: string[]
): SplitAllocation[] {
  const totalPaise = toPaise(totalRupees);
  const dist = distributeByWeightsPaise(
    totalPaise,
    memberIds.map((id) => ({ id, weight: Math.max(0, percentages[id] ?? 0) }))
  );
  return memberIds.map((memberId) => ({
    memberId,
    amountPaise: dist[memberId],
    amount: fromPaise(dist[memberId]),
    percentage: round2(Math.max(0, percentages[memberId] ?? 0)),
  }));
}

export function computeShareSplits(
  totalRupees: number,
  shares: Record<string, number>,
  memberIds: string[]
): SplitAllocation[] {
  const totalShares = memberIds.reduce((s, id) => s + Math.max(0, shares[id] ?? 0), 0);
  if (totalShares <= 0) return computeEqualSplits(totalRupees, memberIds);
  const totalPaise = toPaise(totalRupees);
  const dist = distributeByWeightsPaise(
    totalPaise,
    memberIds.map((id) => ({ id, weight: Math.max(0, shares[id] ?? 0) }))
  );
  return memberIds.map((memberId) => {
    const sh = Math.max(0, shares[memberId] ?? 0);
    return {
      memberId,
      shares: sh,
      amountPaise: dist[memberId],
      amount: fromPaise(dist[memberId]),
      percentage: round2((sh / totalShares) * 100),
    };
  });
}

export function computeItemizedSplits(
  items: ReceiptItem[],
  taxPercent: number,
  tipAmount: number,
  memberIds: string[],
  discountAmount = 0,
  serviceChargePercent = 0
): { total: number; totalPaise: number; splits: SplitAllocation[] } {
  const basePaisePerMember: Record<string, number> = {};
  memberIds.forEach((id) => (basePaisePerMember[id] = 0));

  let subtotalPaise = 0;
  for (const item of items) {
    const valid = item.assignedTo.filter((id) => memberIds.includes(id));
    const qty = Math.max(1, item.quantity || 1);
    const linePaise = toPaise(Math.max(0, item.price) * qty);
    if (valid.length === 0 || linePaise <= 0) continue;
    subtotalPaise += linePaise;
    const perLine = distributeByWeightsPaise(
      linePaise,
      valid.map((id) => ({ id, weight: 1 }))
    );
    for (const id of valid) {
      basePaisePerMember[id] = (basePaisePerMember[id] ?? 0) + perLine[id];
    }
  }

  const discountPaise = Math.min(subtotalPaise, toPaise(Math.max(0, discountAmount)));
  const discountedSubtotalPaise = Math.max(0, subtotalPaise - discountPaise);
  const servicePaise = Math.round((discountedSubtotalPaise * Math.max(0, serviceChargePercent)) / 100);
  const taxPaise = Math.round(((discountedSubtotalPaise + servicePaise) * Math.max(0, taxPercent)) / 100);
  const tipPaise = toPaise(Math.max(0, tipAmount));
  const grandTotalPaise = Math.max(0, discountedSubtotalPaise + servicePaise + taxPaise + tipPaise);

  const dist = distributeByWeightsPaise(
    grandTotalPaise,
    memberIds.map((id) => ({ id, weight: basePaisePerMember[id] ?? 0 }))
  );

  const splits: SplitAllocation[] = memberIds
    .map((memberId) => ({
      memberId,
      amountPaise: dist[memberId],
      amount: fromPaise(dist[memberId]),
      percentage: grandTotalPaise > 0 ? round2((dist[memberId] / grandTotalPaise) * 100) : 0,
    }))
    .filter((s) => (s.amountPaise ?? 0) > 0);

  return { total: fromPaise(grandTotalPaise), totalPaise: grandTotalPaise, splits };
}

/**
 * Derives exact net balances in integer paise from the ledger of expenses & settlements.
 */
export function computeNetBalances(
  expenses: Expense[],
  settlements: Settlement[],
  memberIds: string[]
): Record<string, number> {
  const paiseBal: Record<string, number> = {};
  memberIds.forEach((id) => (paiseBal[id] = 0));

  for (const exp of expenses) {
    if (exp.deleted) continue;
    for (const payer of exp.payers) {
      const p = payer.amountPaise ?? toPaise(payer.amount);
      paiseBal[payer.memberId] = (paiseBal[payer.memberId] ?? 0) + p;
    }
    for (const split of exp.splits) {
      const p = split.amountPaise ?? toPaise(split.amount);
      paiseBal[split.memberId] = (paiseBal[split.memberId] ?? 0) - p;
    }
  }

  for (const s of settlements) {
    const p = s.amountPaise ?? toPaise(s.amountInr);
    paiseBal[s.fromMemberId] = (paiseBal[s.fromMemberId] ?? 0) + p;
    paiseBal[s.toMemberId] = (paiseBal[s.toMemberId] ?? 0) - p;
  }

  const out: Record<string, number> = {};
  for (const [id, p] of Object.entries(paiseBal)) {
    out[id] = fromPaise(p);
  }
  return out;
}

export function computePairwiseDebts(
  expenses: Expense[],
  settlements: Settlement[]
): DebtEdge[] {
  const pairNetPaise = new Map<string, number>();

  const addPair = (debtor: string, creditor: string, paise: number) => {
    if (debtor === creditor || paise <= 0) return;
    const [a, b] = debtor < creditor ? [debtor, creditor] : [creditor, debtor];
    const key = `${a}|${b}`;
    const signed = debtor < creditor ? paise : -paise;
    pairNetPaise.set(key, (pairNetPaise.get(key) ?? 0) + signed);
  };

  for (const exp of expenses) {
    if (exp.deleted) continue;
    const totalPaidPaise = exp.payers.reduce((s, p) => s + (p.amountPaise ?? toPaise(p.amount)), 0);
    if (totalPaidPaise <= 0) continue;
    for (const split of exp.splits) {
      const splitP = split.amountPaise ?? toPaise(split.amount);
      for (const payer of exp.payers) {
        const payP = payer.amountPaise ?? toPaise(payer.amount);
        const portion = Math.round((splitP * payP) / totalPaidPaise);
        addPair(split.memberId, payer.memberId, portion);
      }
    }
  }

  for (const s of settlements) {
    addPair(s.toMemberId, s.fromMemberId, s.amountPaise ?? toPaise(s.amountInr));
  }

  const edges: DebtEdge[] = [];
  for (const [key, val] of pairNetPaise.entries()) {
    if (Math.abs(val) < 100) continue;
    const [a, b] = key.split('|');
    if (val > 0) edges.push({ from: a, to: b, amountPaise: val, amount: fromPaise(val) });
    else edges.push({ from: b, to: a, amountPaise: -val, amount: fromPaise(-val) });
  }
  return edges.sort((x, y) => y.amount - x.amount);
}

export function computeSimplifiedDebts(netBalances: Record<string, number>): DebtEdge[] {
  const debtors: Array<{ id: string; paise: number }> = [];
  const creditors: Array<{ id: string; paise: number }> = [];

  for (const [id, bal] of Object.entries(netBalances)) {
    const p = toPaise(bal);
    if (p < -50) debtors.push({ id, paise: -p });
    else if (p > 50) creditors.push({ id, paise: p });
  }

  debtors.sort((a, b) => b.paise - a.paise);
  creditors.sort((a, b) => b.paise - a.paise);

  const edges: DebtEdge[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const transfer = Math.min(debtors[i].paise, creditors[j].paise);
    if (transfer >= 50) {
      edges.push({
        from: debtors[i].id,
        to: creditors[j].id,
        amountPaise: transfer,
        amount: fromPaise(transfer),
      });
    }
    debtors[i].paise -= transfer;
    creditors[j].paise -= transfer;
    if (debtors[i].paise < 50) i++;
    if (creditors[j].paise < 50) j++;
  }
  return edges;
}

export function isDuplicateSettlement(
  existing: Settlement[],
  idempotencyKey: string
): boolean {
  return existing.some((s) => s.idempotencyKey === idempotencyKey);
}

export function getUserExpenseDelta(expense: Expense, userId: string): number {
  if (expense.deleted) return 0;
  const paidP = expense.payers
    .filter((p) => p.memberId === userId)
    .reduce((s, p) => s + (p.amountPaise ?? toPaise(p.amount)), 0);
  const shareP = expense.splits
    .filter((sp) => sp.memberId === userId)
    .reduce((s, sp) => s + (sp.amountPaise ?? toPaise(sp.amount)), 0);
  return fromPaise(paidP - shareP);
}

/**
 * Local zero-API natural-language Quick Add parser.
 * Example: "Dinner 1200 with Rahul and Priya, I paid"
 */
export function parseQuickAddSentence(
  input: string,
  members: Member[],
  currentUserId: string
): {
  title: string;
  amount: number | null;
  currency: CurrencyCode;
  category: ExpenseCategory;
  payerId: string;
  participantIds: string[];
} {
  const text = input.trim();
  const lower = text.toLowerCase();

  let currency: CurrencyCode = 'INR';
  if (/\$|\busd\b/.test(lower)) currency = 'USD';
  else if (/€|\beur\b/.test(lower)) currency = 'EUR';
  else if (/£|\bgbp\b/.test(lower)) currency = 'GBP';
  else if (/\baed\b/.test(lower)) currency = 'AED';

  const amtMatch = text.match(/(?:₹|rs\.?|inr|\$|€|£)?\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)/i);
  const amount = amtMatch ? Number(amtMatch[1].replace(/,/g, '')) : null;

  let category: ExpenseCategory = 'Other';
  if (/dinner|lunch|breakfast|cafe|coffee|food|pizza|biryani|snacks|meal|chai|tea/.test(lower)) {
    category = 'Food & Dining';
  } else if (/flight|cab|uber|ola|auto|taxi|train|bus|fuel|petrol|scooter|trip/.test(lower)) {
    category = 'Travel';
  } else if (/hotel|stay|rent|room|airbnb|hostel|flat/.test(lower)) {
    category = 'Stay & Rent';
  } else if (/shop|grocery|groceries|mart|clothes|gift|amazon/.test(lower)) {
    category = 'Shopping';
  } else if (/movie|ticket|club|turf|game|concert|bowling|kayak/.test(lower)) {
    category = 'Entertainment';
  } else if (/wifi|internet|electric|bill|water|gas|recharge/.test(lower)) {
    category = 'Utilities';
  }

  let payerId = currentUserId;
  const paidByMatch = lower.match(/\b([a-z]+)\s+paid\b|\bpaid\s+by\s+([a-z]+)\b/);
  if (paidByMatch) {
    const token = (paidByMatch[1] || paidByMatch[2] || '').trim();
    if (token === 'i' || token === 'me') {
      payerId = currentUserId;
    } else {
      const found = members.find((m) => m.name.toLowerCase().startsWith(token));
      if (found) payerId = found.id;
    }
  }

  const matchedParticipants = members
    .filter((m) => m.id !== currentUserId && lower.includes(m.name.toLowerCase().split(/\s+/)[0]))
    .map((m) => m.id);
  const participantIds =
    matchedParticipants.length > 0
      ? Array.from(new Set([currentUserId, payerId, ...matchedParticipants]))
      : members.map((m) => m.id);

  // Clean title by stripping amount, "with ...", and "paid" phrases
  let title = text
    .replace(/(?:₹|rs\.?|inr|\$|€|£)?\s*\d+(?:,\d+)*(?:\.\d{1,2})?/gi, '')
    .replace(/,?\s*\b(?:i|me|[a-z]+)\s+paid\b/gi, '')
    .replace(/,?\s*\bpaid\s+by\s+[a-z]+\b/gi, '')
    .replace(/\bwith\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!title) title = category;

  return { title, amount, currency, category, payerId, participantIds };
}

export function buildCsvExport(
  expenses: Expense[],
  memberMap: Record<string, string>,
  groupMap: Record<string, string>
): string {
  const header = [
    'Date',
    'Group',
    'Title',
    'Category',
    'Amount (INR)',
    'Original Amount',
    'Currency',
    'FX Rate',
    'Split Mode',
    'Paid By',
    'Breakdown',
  ];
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
        String(e.originalAmount),
        e.currency,
        String(e.exchangeRateUsed ?? 1),
        e.splitMode,
        paidBy,
        breakdown,
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',');
    });
  return [header.join(','), ...rows].join('\n');
}

export function parseCsvExpenses(rawCsv: string): Array<{
  date: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  currency: CurrencyCode;
}> {
  const lines = rawCsv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const results: Array<{
    date: string;
    title: string;
    category: ExpenseCategory;
    amount: number;
    currency: CurrencyCode;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
    if (cols.length < 4) continue;
    // Supports Splitwise CSV (Date, Description, Category, Cost, Currency) & Splitly CSV
    const date = /^\d{4}-\d{2}-\d{2}/.test(cols[0]) ? cols[0].slice(0, 10) : '2026-12-09';
    const numericCol = cols.find((c, idx) => idx >= 2 && !Number.isNaN(Number(c)) && Number(c) > 0);
    const amount = numericCol ? Number(numericCol) : 0;
    if (amount <= 0) continue;
    const title = cols[1] || cols[2] || 'Imported Expense';
    const rawCur = (cols.find((c) => ['INR', 'USD', 'EUR', 'GBP', 'AED'].includes(c.toUpperCase())) ?? 'INR').toUpperCase() as CurrencyCode;
    results.push({ date, title, category: 'Other', amount, currency: rawCur });
  }
  return results;
}
