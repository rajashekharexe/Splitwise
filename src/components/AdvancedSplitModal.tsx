import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import type {
  CurrencyCode,
  ExpenseCategory,
  PayerShare,
  ReceiptItem,
  RecurrenceInterval,
  SplitAllocation,
  SplitMode,
} from '../types/splitly';
import {
  CURRENCY_META,
  computeEqualSplits,
  computeItemizedSplits,
  computePercentageSplits,
  computeShareSplits,
  convertToInr,
  formatInr,
  round2,
} from '../utils/math';
import { MemberAvatar } from './CategoryIcon';

interface Props {
  open: boolean;
  defaultGroupId?: string;
  onClose: () => void;
}

const CATEGORIES: ExpenseCategory[] = [
  'Food & Dining',
  'Travel',
  'Stay & Rent',
  'Shopping',
  'Entertainment',
  'Utilities',
  'Other',
];

const MODES: Array<{ id: SplitMode; label: string }> = [
  { id: 'equal', label: 'Equal' },
  { id: 'percentage', label: 'Percentage' },
  { id: 'exact', label: 'Exact' },
  { id: 'shares', label: 'Shares' },
  { id: 'items', label: 'Items' },
];

export function AdvancedSplitModal({ open, defaultGroupId, onClose }: Props) {
  const { currentUserId, members, groups, addExpense, updateGroup } = useSplitlyStore();

  const [groupId, setGroupId] = useState(defaultGroupId ?? groups[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('2500');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [category, setCategory] = useState<ExpenseCategory>('Food & Dining');
  const [date, setDate] = useState('2026-12-09');
  const [recurrence, setRecurrence] = useState<RecurrenceInterval>('none');
  const [notes, setNotes] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  // Multi-payer support
  const [multiPayer, setMultiPayer] = useState(false);
  const [singlePayerId, setSinglePayerId] = useState(currentUserId);
  const [multiPayerAmounts, setMultiPayerAmounts] = useState<Record<string, number>>({});

  // Split mode — default to Percentage (Hero Feature #2!)
  const [splitMode, setSplitMode] = useState<SplitMode>('percentage');
  const [includedIds, setIncludedIds] = useState<string[]>([]);
  const [percentages, setPercentages] = useState<Record<string, number>>({});
  const [exactAmounts, setExactAmounts] = useState<Record<string, number>>({});
  const [shares, setShares] = useState<Record<string, number>>({});
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  // Pro Itemized receipt state
  const [items, setItems] = useState<ReceiptItem[]>([
    { id: 'it_1', name: 'Main Course Platter', price: 1400, assignedTo: [] },
    { id: 'it_2', name: 'Drinks & Desserts', price: 800, assignedTo: [] },
  ]);
  const [taxPercent, setTaxPercent] = useState(5);
  const [tipAmount, setTipAmount] = useState(190);

  const activeGroup = groups.find((g) => g.id === groupId) ?? groups[0];
  const groupMembers = useMemo(
    () => (activeGroup ? members.filter((m) => activeGroup.memberIds.includes(m.id)) : members),
    [activeGroup, members]
  );

  const resetSplitForGroup = (gId: string) => {
    const grp = groups.find((g) => g.id === gId) ?? groups[0];
    if (!grp) return;
    const ids = grp.memberIds;
    setIncludedIds(ids);

    // Seed percentages (use saved group defaults if present, else equal or 50/30/20 for 3)
    const nextPct: Record<string, number> = {};
    const nextShares: Record<string, number> = {};
    const nextExact: Record<string, number> = {};
    const baseAmt = Number(amountStr) || 0;

    if (grp.defaultPercentages) {
      ids.forEach((id) => {
        nextPct[id] = grp.defaultPercentages?.[id] ?? 0;
      });
    } else {
      const even = round2(100 / Math.max(1, ids.length));
      ids.forEach((id, idx) => {
        nextPct[id] = idx === 0 ? round2(100 - even * (ids.length - 1)) : even;
      });
    }

    ids.forEach((id) => {
      nextShares[id] = 1;
      nextExact[id] = round2((baseAmt * (nextPct[id] ?? 0)) / 100);
    });

    setPercentages(nextPct);
    setShares(nextShares);
    setExactAmounts(nextExact);
    setSinglePayerId(ids.includes(currentUserId) ? currentUserId : ids[0]);
    setMultiPayerAmounts({ [ids[0]]: baseAmt });
    setItems([
      { id: 'it_1', name: 'Shared Main Dish', price: 1400, assignedTo: ids.slice(0, 3) },
      { id: 'it_2', name: 'Beverages', price: 800, assignedTo: ids.slice(0, 2) },
    ]);
  };

  useEffect(() => {
    if (open) {
      const targetGroup = defaultGroupId ?? groups[0]?.id ?? '';
      setGroupId(targetGroup);
      resetSplitForGroup(targetGroup);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultGroupId]);

  const rawAmount = Number(amountStr) || 0;
  const itemizedCalc = useMemo(
    () =>
      computeItemizedSplits(
        items,
        taxPercent,
        tipAmount,
        groupMembers.map((m) => m.id)
      ),
    [items, taxPercent, tipAmount, groupMembers]
  );

  const effectiveOriginalAmount = splitMode === 'items' ? itemizedCalc.total : rawAmount;
  const amountInr = convertToInr(effectiveOriginalAmount, currency);

  const totalPct = round2(
    groupMembers.reduce((s, m) => s + (Number(percentages[m.id]) || 0), 0)
  );
  const totalExact = round2(
    groupMembers.reduce((s, m) => s + (Number(exactAmounts[m.id]) || 0), 0)
  );

  const resolvedSplits: SplitAllocation[] = useMemo(() => {
    const ids = groupMembers.map((m) => m.id);
    if (splitMode === 'equal') {
      return computeEqualSplits(amountInr, includedIds.length ? includedIds : ids);
    }
    if (splitMode === 'percentage') {
      return computePercentageSplits(amountInr, percentages, ids);
    }
    if (splitMode === 'shares') {
      return computeShareSplits(amountInr, shares, ids);
    }
    if (splitMode === 'items') {
      const ratio = CURRENCY_META[currency].toInr;
      return itemizedCalc.splits.map((sp) => ({ ...sp, amount: round2(sp.amount * ratio) }));
    }
    // exact
    const ratio = CURRENCY_META[currency].toInr;
    return ids
      .map((id) => {
        const amt = round2((exactAmounts[id] ?? 0) * ratio);
        return {
          memberId: id,
          amount: amt,
          percentage: amountInr > 0 ? round2((amt / amountInr) * 100) : 0,
        };
      })
      .filter((s) => s.amount > 0);
  }, [splitMode, groupMembers, amountInr, includedIds, percentages, shares, exactAmounts, currency, itemizedCalc]);

  if (!open) return null;

  // Quick Percentage Presets (Template Screen 4: 25%, 33.33%, 50%, Auto-Balance)
  const applyPreset = (preset: '25' | '33.33' | '50' | 'equal' | '50-30-20') => {
    const ids = groupMembers.map((m) => m.id);
    const next: Record<string, number> = {};
    if (preset === 'equal') {
      const even = round2(100 / Math.max(1, ids.length));
      ids.forEach((id, i) => (next[id] = i === 0 ? round2(100 - even * (ids.length - 1)) : even));
    } else if (preset === '50-30-20') {
      const weights = [50, 30, 20];
      ids.forEach((id, i) => (next[id] = weights[i] ?? 0));
    } else if (preset === '50') {
      ids.forEach((id, i) => (next[id] = i < 2 ? 50 : 0));
    } else if (preset === '33.33') {
      ids.forEach((id, i) => (next[id] = i === 0 ? 33.34 : i < 3 ? 33.33 : 0));
    } else if (preset === '25') {
      ids.forEach((id, i) => (next[id] = i < 4 ? 25 : 0));
    }
    setPercentages(next);
  };

  const autoBalancePercentages = () => {
    const ids = groupMembers.map((m) => m.id);
    const diff = round2(100 - totalPct);
    if (ids.length === 0 || diff === 0) return;
    const targetId = ids[ids.length - 1];
    setPercentages((prev) => ({
      ...prev,
      [targetId]: Math.max(0, round2((prev[targetId] ?? 0) + diff)),
    }));
  };

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 900;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        setReceiptDataUrl(canvas.toDataURL('image/jpeg', 0.72));
        toast.success('Receipt attached & compressed for cloud storage');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) {
      toast.error('Create a group first');
      return;
    }
    if (!title.trim()) {
      toast.error('Please enter an expense description');
      return;
    }
    if (amountInr <= 0) {
      toast.error('Amount must be greater than ₹0');
      return;
    }
    if (splitMode === 'percentage' && Math.abs(totalPct - 100) > 0.05) {
      toast.error(`Percentages currently sum to ${totalPct}%. Adjust to 100% or click Auto-Balance.`);
      return;
    }
    if (splitMode === 'exact' && Math.abs(totalExact - effectiveOriginalAmount) > 0.5) {
      toast.error(`Exact amounts sum to ${totalExact}, expected ${effectiveOriginalAmount}.`);
      return;
    }

    let payers: PayerShare[];
    if (multiPayer) {
      const ratio = CURRENCY_META[currency].toInr;
      payers = Object.entries(multiPayerAmounts)
        .filter(([, amt]) => amt > 0)
        .map(([memberId, amt]) => ({ memberId, amount: round2(amt * ratio) }));
      const payerSum = round2(payers.reduce((s, p) => s + p.amount, 0));
      if (Math.abs(payerSum - amountInr) > 1) {
        toast.error(`Multi-payer total (${formatInr(payerSum)}) must equal ${formatInr(amountInr)}`);
        return;
      }
    } else {
      payers = [{ memberId: singlePayerId, amount: amountInr }];
    }

    setSaving(true);
    try {
      await addExpense({
        groupId: activeGroup.id,
        title: title.trim(),
        category,
        originalAmount: effectiveOriginalAmount,
        currency,
        amountInr,
        date,
        payers,
        splitMode,
        splits: resolvedSplits.filter((s) => s.amount > 0),
        items: splitMode === 'items' ? items : undefined,
        taxPercent: splitMode === 'items' ? taxPercent : undefined,
        tipAmount: splitMode === 'items' ? tipAmount : undefined,
        receiptDataUrl,
        notes: notes.trim() || undefined,
        recurrence,
      });

      if (saveAsDefault && splitMode === 'percentage' && activeGroup) {
        await updateGroup(activeGroup.id, {
          defaultSplitMode: 'percentage',
          defaultPercentages: percentages,
        });
      }

      toast.success(`Saved "${title.trim()}" (${formatInr(amountInr)}) to Cloud Firestore`);
      setTitle('');
      setNotes('');
      setReceiptDataUrl(undefined);
      onClose();
    } catch {
      toast.error('Failed to save expense to Firestore');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <form
        onSubmit={handleSave}
        className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-[#DCE6E0] overflow-hidden my-auto flex flex-col max-h-[92vh]"
      >
        {/* Top Bar (Template Screen 4) */}
        <div className="px-5 py-4 border-b border-[#EFF4F1] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close split modal"
              className="p-1.5 rounded-full hover:bg-[#F1F5F3] text-[#374151] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-base font-bold text-[#111827]">Split Expense</h2>
          </div>
          <button
            type="button"
            onClick={() => resetSplitForGroup(activeGroup.id)}
            className="text-xs font-semibold text-[#5C6670] hover:text-[#111827] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-[#F4F7F5] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Hero Amount + Currency + Group + Title */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
            <div className="sm:col-span-5">
              <label className="text-xs font-semibold text-[#5C6670] block mb-1">Total Amount</label>
              <div className="flex items-center gap-1.5 border-b-2 border-[#0F9D58] pb-1">
                <select
                  aria-label="Currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="text-lg font-extrabold text-[#0F9D58] bg-transparent outline-none cursor-pointer"
                >
                  {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((c) => (
                    <option key={c} value={c}>
                      {CURRENCY_META[c].symbol} {c}
                    </option>
                  ))}
                </select>
                {splitMode === 'items' ? (
                  <div className="text-3xl font-extrabold text-[#111827] tabular-nums">
                    {effectiveOriginalAmount.toLocaleString('en-IN')}
                  </div>
                ) : (
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full text-3xl font-extrabold text-[#111827] tabular-nums outline-none bg-transparent"
                    placeholder="2500"
                    required
                  />
                )}
              </div>
              {currency !== 'INR' && (
                <div className="text-[11px] font-semibold text-[#0B7B44] mt-1">
                  Live rate: ≈ {formatInr(amountInr)} (Pro converter unlocked)
                </div>
              )}
            </div>

            <div className="sm:col-span-7 space-y-2.5">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What is this for? (e.g. Beach Dinner, Cab, Groceries)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE6E0] text-sm font-medium outline-none focus:border-[#0F9D58]"
                required
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  aria-label="Group"
                  value={groupId}
                  onChange={(e) => {
                    setGroupId(e.target.value);
                    resetSplitForGroup(e.target.value);
                  }}
                  className="px-2.5 py-2 rounded-xl border border-[#DCE6E0] text-xs font-semibold bg-white outline-none focus:border-[#0F9D58]"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.emoji} {g.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                  className="px-2.5 py-2 rounded-xl border border-[#DCE6E0] text-xs font-semibold bg-white outline-none focus:border-[#0F9D58]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-[#DCE6E0] text-xs font-semibold bg-white outline-none focus:border-[#0F9D58]"
                />
              </div>
            </div>
          </div>

          {/* Paid By (Single or Multi-Payer) + Recurring */}
          <div className="p-3.5 rounded-2xl bg-[#F7FAF8] border border-[#E5ECE8] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0F9D58]" />
                <span className="font-bold text-[#111827]">Paid by:</span>
                {!multiPayer && (
                  <select
                    aria-label="Paid by"
                    value={singlePayerId}
                    onChange={(e) => setSinglePayerId(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-[#D4E3DA] bg-white font-semibold text-xs"
                  >
                    {groupMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id === currentUserId ? `${m.name} (You)` : m.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => setMultiPayer((v) => !v)}
                  className="text-[11px] font-semibold text-[#0F9D58] hover:underline cursor-pointer"
                >
                  {multiPayer ? 'Switch to 1 payer' : '+ Multiple payers'}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <Repeat className="w-3.5 h-3.5 text-[#5C6670]" />
                <select
                  aria-label="Recurrence"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as RecurrenceInterval)}
                  className="px-2 py-1 rounded-lg border border-[#D4E3DA] bg-white font-medium text-xs"
                >
                  <option value="none">One-time</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
            </div>

            {multiPayer && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                {groupMembers.map((m) => (
                  <div key={m.id} className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-xl border border-[#DCE6E0]">
                    <span className="text-xs font-medium truncate flex-1">{m.name}</span>
                    <input
                      type="number"
                      min={0}
                      value={multiPayerAmounts[m.id] ?? 0}
                      onChange={(e) =>
                        setMultiPayerAmounts((prev) => ({ ...prev, [m.id]: Number(e.target.value) || 0 }))
                      }
                      className="w-20 text-right text-xs font-bold tabular-nums outline-none border-b border-[#D4E3DA]"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5 Split Mode Tabs (Template Screen 4) */}
          <div>
            <p className="text-xs text-[#5C6670] mb-2">Choose how you want to split this expense.</p>
            <div className="grid grid-cols-5 gap-1.5 p-1 rounded-2xl bg-[#F1F5F3]">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSplitMode(m.id)}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    splitMode === m.id
                      ? 'bg-[#0F9D58] text-white shadow-xs'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* MODE 1: PERCENTAGE (Hero Feature #2 matching Template Screen 4!) */}
          {splitMode === 'percentage' && (
            <div className="space-y-3">
              {groupMembers.map((member) => {
                const pct = percentages[member.id] ?? 0;
                const rupeeVal = resolvedSplits.find((s) => s.memberId === member.id)?.amount ?? 0;
                return (
                  <div
                    key={member.id}
                    className="flex items-center gap-3 p-2.5 rounded-2xl border border-[#EFF4F1] bg-[#FCFDFC]"
                  >
                    <MemberAvatar member={member} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-[#111827] truncate">
                        {member.name}
                        {member.id === currentUserId && (
                          <span className="text-xs font-normal text-[#5C6670] ml-1">(You)</span>
                        )}
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={pct}
                        onChange={(e) =>
                          setPercentages((prev) => ({
                            ...prev,
                            [member.id]: Number(e.target.value),
                          }))
                        }
                        className="w-full splitly-slider mt-1.5"
                      />
                    </div>
                    <div className="flex items-center border border-[#D4E3DA] rounded-xl bg-white px-2.5 py-1.5 w-20 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={pct}
                        onChange={(e) =>
                          setPercentages((prev) => ({
                            ...prev,
                            [member.id]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          }))
                        }
                        className="w-full text-right text-sm font-bold tabular-nums outline-none"
                      />
                      <span className="text-xs text-[#6B7280] ml-1">%</span>
                    </div>
                    <div className="w-20 text-right text-sm font-bold text-[#111827] tabular-nums shrink-0">
                      {formatInr(rupeeVal)}
                    </div>
                  </div>
                );
              })}

              {/* Validation Banner (Total 100% ✓) */}
              <div
                className={`px-4 py-2.5 rounded-xl flex items-center justify-between text-xs font-bold ${
                  Math.abs(totalPct - 100) <= 0.05
                    ? 'bg-[#E6F7EE] text-[#0B7B44]'
                    : 'bg-[#FFF1EF] text-[#C92A1E]'
                }`}
              >
                <span>Total</span>
                <div className="flex items-center gap-2">
                  <span className="tabular-nums">{totalPct}%</span>
                  {Math.abs(totalPct - 100) <= 0.05 ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <button
                      type="button"
                      onClick={autoBalancePercentages}
                      className="px-2.5 py-1 rounded-lg bg-[#C92A1E] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Auto-Balance ({round2(100 - totalPct) > 0 ? '+' : ''}
                      {round2(100 - totalPct)}%)
                    </button>
                  )}
                </div>
              </div>

              {/* Preset Chips (Template Screen 4: 25%, 33.33%, 50%, 50/30/20, Equal) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { k: '25', label: '25% (4-way)' },
                      { k: '33.33', label: '33.33%' },
                      { k: '50', label: '50% / 50%' },
                      { k: '50-30-20', label: '50 / 30 / 20' },
                      { k: 'equal', label: 'Equal All' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.k}
                      type="button"
                      onClick={() => applyPreset(p.k)}
                      className="px-3 py-1.5 rounded-full bg-[#F1F5F3] hover:bg-[#E1ECE6] text-[#374151] text-xs font-semibold cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#5C6670] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAsDefault}
                    onChange={(e) => setSaveAsDefault(e.target.checked)}
                  />
                  Save as group default
                </label>
              </div>
            </div>
          )}

          {/* MODE 2: EQUAL */}
          {splitMode === 'equal' && (
            <div className="space-y-2">
              {groupMembers.map((member) => {
                const checked = includedIds.includes(member.id);
                const shareAmt = resolvedSplits.find((s) => s.memberId === member.id)?.amount ?? 0;
                return (
                  <label
                    key={member.id}
                    className={`flex items-center justify-between p-3 rounded-2xl border cursor-pointer transition-colors ${
                      checked ? 'border-[#0F9D58]/50 bg-[#F4FBF7]' : 'border-[#E5ECE8] bg-white opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setIncludedIds((prev) =>
                            prev.includes(member.id)
                              ? prev.filter((id) => id !== member.id)
                              : [...prev, member.id]
                          )
                        }
                        className="accent-[#0F9D58] w-4 h-4"
                      />
                      <MemberAvatar member={member} size="sm" />
                      <span className="text-sm font-semibold text-[#111827]">{member.name}</span>
                    </div>
                    <span className="text-sm font-bold text-[#111827] tabular-nums">
                      {checked ? formatInr(shareAmt) : '₹0'}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {/* MODE 3: EXACT AMOUNTS */}
          {splitMode === 'exact' && (
            <div className="space-y-2.5">
              {groupMembers.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-2xl border border-[#EFF4F1] bg-[#FCFDFC]"
                >
                  <div className="flex items-center gap-2.5">
                    <MemberAvatar member={member} size="sm" />
                    <span className="text-sm font-semibold text-[#111827]">{member.name}</span>
                  </div>
                  <div className="flex items-center border border-[#D4E3DA] rounded-xl bg-white px-3 py-1.5 w-32">
                    <span className="text-xs text-[#6B7280] mr-1">{CURRENCY_META[currency].symbol}</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={exactAmounts[member.id] ?? 0}
                      onChange={(e) =>
                        setExactAmounts((prev) => ({
                          ...prev,
                          [member.id]: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full text-right text-sm font-bold tabular-nums outline-none"
                    />
                  </div>
                </div>
              ))}
              <div
                className={`px-4 py-2 rounded-xl flex justify-between text-xs font-bold ${
                  Math.abs(totalExact - effectiveOriginalAmount) <= 0.5
                    ? 'bg-[#E6F7EE] text-[#0B7B44]'
                    : 'bg-[#FFF1EF] text-[#C92A1E]'
                }`}
              >
                <span>Allocated</span>
                <span className="tabular-nums">
                  {totalExact.toLocaleString('en-IN')} / {effectiveOriginalAmount.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          )}

          {/* MODE 4: SHARES */}
          {splitMode === 'shares' && (
            <div className="space-y-2.5">
              {groupMembers.map((member) => {
                const s = shares[member.id] ?? 1;
                const amt = resolvedSplits.find((sp) => sp.memberId === member.id)?.amount ?? 0;
                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-2xl border border-[#EFF4F1]"
                  >
                    <div className="flex items-center gap-2.5">
                      <MemberAvatar member={member} size="sm" />
                      <span className="text-sm font-semibold text-[#111827]">{member.name}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center border border-[#D4E3DA] rounded-xl bg-white px-2.5 py-1.5 w-24">
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={s}
                          onChange={(e) =>
                            setShares((prev) => ({
                              ...prev,
                              [member.id]: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="w-full text-right text-sm font-bold tabular-nums outline-none"
                        />
                        <span className="text-xs text-[#6B7280] ml-1">×</span>
                      </div>
                      <span className="w-20 text-right text-sm font-bold tabular-nums">
                        {formatInr(amt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* MODE 5: PRO ITEMIZED RECEIPT SPLITTER */}
          {splitMode === 'items' && (
            <div className="space-y-3">
              <div className="space-y-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-2xl border border-[#E5ECE8] bg-[#FAFDFB] space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        value={item.name}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, name: e.target.value } : x))
                          )
                        }
                        placeholder="Line item name"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#DCE6E0] bg-white text-xs font-semibold outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        value={item.price}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === item.id ? { ...x, price: Number(e.target.value) || 0 } : x
                            )
                          )
                        }
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-[#DCE6E0] bg-white text-xs font-bold text-right tabular-nums outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                        className="p-1.5 text-[#9CA3AF] hover:text-[#C92A1E] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {groupMembers.map((m) => {
                        const assigned = item.assignedTo.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setItems((prev) =>
                                prev.map((x) =>
                                  x.id === item.id
                                    ? {
                                        ...x,
                                        assignedTo: assigned
                                          ? x.assignedTo.filter((id) => id !== m.id)
                                          : [...x.assignedTo, m.id],
                                      }
                                    : x
                                )
                              )
                            }
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                              assigned
                                ? 'bg-[#0F9D58] text-white border-[#0F9D58]'
                                : 'bg-white text-[#5C6670] border-[#DCE6E0]'
                            }`}
                          >
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      {
                        id: `it_${Date.now()}`,
                        name: '',
                        price: 0,
                        assignedTo: groupMembers.map((m) => m.id),
                      },
                    ])
                  }
                  className="px-3 py-1.5 rounded-xl bg-[#EAF8F0] text-[#0B7B44] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Receipt Item
                </button>
                <div className="flex items-center gap-3 text-xs">
                  <label className="flex items-center gap-1.5 font-medium">
                    Tax %
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={taxPercent}
                      onChange={(e) => setTaxPercent(Number(e.target.value) || 0)}
                      className="w-14 px-2 py-1 rounded-lg border border-[#DCE6E0] text-right font-bold"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 font-medium">
                    Tip ₹
                    <input
                      type="number"
                      min={0}
                      value={tipAmount}
                      onChange={(e) => setTipAmount(Number(e.target.value) || 0)}
                      className="w-16 px-2 py-1 rounded-lg border border-[#DCE6E0] text-right font-bold"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Optional Note & Receipt Image Upload */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add a note (optional)"
              className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl border border-[#E5ECE8] text-xs outline-none focus:border-[#0F9D58]"
            />
            <label className="px-3.5 py-2 rounded-xl bg-[#F4F7F5] hover:bg-[#E7EFEA] border border-[#DCE6E0] text-xs font-bold text-[#111827] inline-flex items-center gap-1.5 cursor-pointer shrink-0">
              <Camera className="w-4 h-4 text-[#0F9D58]" />
              {receiptDataUrl ? 'Receipt Attached ✓' : 'Attach Receipt'}
              <input type="file" accept="image/*" onChange={handleReceiptUpload} className="hidden" />
            </label>
          </div>
        </div>

        {/* Bottom CTA */}
        <div className="p-4 border-t border-[#EFF4F1] bg-white">
          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 rounded-2xl bg-[#0F9D58] hover:bg-[#0C7E46] disabled:opacity-60 text-white text-sm font-bold shadow-sm cursor-pointer transition-colors"
          >
            {saving ? 'Saving to Cloud...' : `Save Split · ${formatInr(amountInr)}`}
          </button>
        </div>
      </form>
    </div>
  );
}
