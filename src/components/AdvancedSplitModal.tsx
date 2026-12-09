import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Plus,
  Repeat,
  RotateCcw,
  ScanLine,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import type {
  CurrencyCode,
  Expense,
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
  parseQuickAddSentence,
  round2,
  toPaise,
} from '../utils/math';
import { MemberAvatar } from './CategoryIcon';

interface Props {
  open: boolean;
  defaultGroupId?: string;
  editExpense?: Expense | null;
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

export function AdvancedSplitModal({ open, defaultGroupId, editExpense, onClose }: Props) {
  const {
    currentUserId,
    members,
    groups,
    fxRates,
    fxSource,
    addExpense,
    updateExpense,
    updateGroup,
  } = useSplitlyStore();

  const [quickInput, setQuickInput] = useState('');
  const [groupId, setGroupId] = useState(defaultGroupId ?? groups[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('2500');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [manualRateStr, setManualRateStr] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Food & Dining');
  const [date, setDate] = useState('2026-12-09');
  const [recurrence, setRecurrence] = useState<RecurrenceInterval>('none');
  const [notes, setNotes] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | undefined>(undefined);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrRawText, setOcrRawText] = useState('');
  const [saving, setSaving] = useState(false);

  const [multiPayer, setMultiPayer] = useState(false);
  const [singlePayerId, setSinglePayerId] = useState(currentUserId);
  const [multiPayerAmounts, setMultiPayerAmounts] = useState<Record<string, number>>({});

  const [splitMode, setSplitMode] = useState<SplitMode>('percentage');
  const [includedIds, setIncludedIds] = useState<string[]>([]);
  const [percentages, setPercentages] = useState<Record<string, number>>({});
  const [exactAmounts, setExactAmounts] = useState<Record<string, number>>({});
  const [shares, setShares] = useState<Record<string, number>>({});
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  const [items, setItems] = useState<ReceiptItem[]>([
    { id: 'it_1', name: 'Main Dish', quantity: 1, price: 1400, assignedTo: [] },
    { id: 'it_2', name: 'Drinks', quantity: 2, price: 300, assignedTo: [] },
  ]);
  const [taxPercent, setTaxPercent] = useState(5);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [serviceChargePercent, setServiceChargePercent] = useState(0);
  const [tipAmount, setTipAmount] = useState(0);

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

    const nextPct: Record<string, number> = {};
    const nextShares: Record<string, number> = {};
    const nextExact: Record<string, number> = {};
    const baseAmt = Number(amountStr) || 0;

    if (grp.defaultPercentages && ids.every((id) => typeof grp.defaultPercentages?.[id] === 'number')) {
      ids.forEach((id) => (nextPct[id] = grp.defaultPercentages?.[id] ?? 0));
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
      { id: 'it_1', name: 'Main Dish', quantity: 1, price: 1400, assignedTo: ids },
      { id: 'it_2', name: 'Drinks', quantity: 2, price: 300, assignedTo: ids.slice(0, 2) },
    ]);
    if (grp.defaultCurrency) setCurrency(grp.defaultCurrency);
    if (grp.defaultCategory) setCategory(grp.defaultCategory);
  };

  useEffect(() => {
    if (!open) return;
    setQuickInput('');
    setOcrRawText('');

    if (editExpense) {
      setGroupId(editExpense.groupId);
      setTitle(editExpense.title);
      setAmountStr(String(editExpense.originalAmount));
      setCurrency(editExpense.currency);
      setManualRateStr(editExpense.rateSource === 'manual' ? String(editExpense.exchangeRateUsed) : '');
      setCategory(editExpense.category);
      setDate(editExpense.date);
      setRecurrence(editExpense.recurrence);
      setNotes(editExpense.notes ?? '');
      setReceiptDataUrl(editExpense.receiptDataUrl);
      setSplitMode(editExpense.splitMode);
      setIncludedIds(editExpense.splits.map((s) => s.memberId));
      const pcts: Record<string, number> = {};
      const ex: Record<string, number> = {};
      const sh: Record<string, number> = {};
      editExpense.splits.forEach((s) => {
        pcts[s.memberId] = s.percentage ?? 0;
        ex[s.memberId] = round2(s.amount / (editExpense.exchangeRateUsed || 1));
        sh[s.memberId] = s.shares ?? 1;
      });
      setPercentages(pcts);
      setExactAmounts(ex);
      setShares(sh);
      if (editExpense.payers.length > 1) {
        setMultiPayer(true);
        const mp: Record<string, number> = {};
        editExpense.payers.forEach((p) => (mp[p.memberId] = round2(p.amount / (editExpense.exchangeRateUsed || 1))));
        setMultiPayerAmounts(mp);
      } else {
        setMultiPayer(false);
        setSinglePayerId(editExpense.payers[0]?.memberId ?? currentUserId);
      }
      if (editExpense.items) setItems(editExpense.items);
      setTaxPercent(editExpense.taxPercent ?? 5);
      setDiscountAmount(editExpense.discountAmount ?? 0);
      setServiceChargePercent(editExpense.serviceChargePercent ?? 0);
      setTipAmount(editExpense.tipAmount ?? 0);
      return;
    }

    const targetGroup = defaultGroupId ?? groups[0]?.id ?? '';
    setGroupId(targetGroup);
    setTitle('');
    setAmountStr('2500');
    setManualRateStr('');
    setNotes('');
    setReceiptDataUrl(undefined);
    setMultiPayer(false);
    setSplitMode('percentage');
    resetSplitForGroup(targetGroup);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultGroupId, editExpense]);

  const rawAmount = Number(amountStr) || 0;
  const activeRate =
    currency === 'INR'
      ? 1
      : Number(manualRateStr) > 0
      ? Number(manualRateStr)
      : fxRates[currency] ?? CURRENCY_META[currency].toInr;
  const activeRateSource: Expense['rateSource'] =
    currency === 'INR' ? 'base' : Number(manualRateStr) > 0 ? 'manual' : fxSource;

  const itemizedCalc = useMemo(
    () =>
      computeItemizedSplits(
        items,
        taxPercent,
        tipAmount,
        groupMembers.map((m) => m.id),
        discountAmount,
        serviceChargePercent
      ),
    [items, taxPercent, tipAmount, groupMembers, discountAmount, serviceChargePercent]
  );

  const effectiveOriginalAmount = splitMode === 'items' ? itemizedCalc.total : rawAmount;
  const amountInr = convertToInr(effectiveOriginalAmount, currency, activeRate);
  const amountPaise = toPaise(amountInr);

  const totalPct = round2(groupMembers.reduce((s, m) => s + (Number(percentages[m.id]) || 0), 0));
  const leftPct = round2(100 - totalPct);
  const totalExact = round2(groupMembers.reduce((s, m) => s + (Number(exactAmounts[m.id]) || 0), 0));
  const leftExact = round2(effectiveOriginalAmount - totalExact);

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
      return itemizedCalc.splits.map((sp) => {
        const amt = convertToInr(sp.amount, currency, activeRate);
        return { ...sp, amount: amt, amountPaise: toPaise(amt) };
      });
    }
    return ids
      .map((id) => {
        const amt = convertToInr(exactAmounts[id] ?? 0, currency, activeRate);
        return {
          memberId: id,
          amount: amt,
          amountPaise: toPaise(amt),
          percentage: amountInr > 0 ? round2((amt / amountInr) * 100) : 0,
        };
      })
      .filter((s) => s.amount > 0);
  }, [splitMode, groupMembers, amountInr, includedIds, percentages, shares, exactAmounts, currency, activeRate, itemizedCalc]);

  if (!open) return null;

  const handleQuickAddParse = () => {
    if (!quickInput.trim()) return;
    const parsed = parseQuickAddSentence(quickInput, groupMembers, currentUserId);
    setTitle(parsed.title);
    if (parsed.amount && parsed.amount > 0) setAmountStr(String(parsed.amount));
    setCurrency(parsed.currency);
    setCategory(parsed.category);
    setSinglePayerId(parsed.payerId);
    setMultiPayer(false);
    setIncludedIds(parsed.participantIds);
    // Distribute % evenly among parsed participants
    const nextPct: Record<string, number> = {};
    const even = round2(100 / Math.max(1, parsed.participantIds.length));
    groupMembers.forEach((m) => {
      if (parsed.participantIds.includes(m.id)) {
        nextPct[m.id] = even;
      } else {
        nextPct[m.id] = 0;
      }
    });
    const first = parsed.participantIds[0];
    if (first) {
      const sum = round2(Object.values(nextPct).reduce((a, b) => a + b, 0));
      nextPct[first] = round2((nextPct[first] ?? 0) + (100 - sum));
    }
    setPercentages(nextPct);
    toast.success(`Parsed: "${parsed.title}" (${parsed.amount ? `${parsed.currency} ${parsed.amount}` : 'enter amount'})`);
  };

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>, runOcr = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onload = async () => {
        const maxW = 900;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.72);
        setReceiptDataUrl(compressed);

        if (!runOcr) {
          toast.success('Receipt attached');
          return;
        }

        setOcrRunning(true);
        try {
          const { createWorker } = await import('tesseract.js');
          const worker = await createWorker('eng');
          const { data: ocrData } = await worker.recognize(compressed);
          await worker.terminate();
          const text = ocrData.text || '';
          setOcrRawText(text);

          // Parse lines for merchant, total, and items
          const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          if (lines[0] && !title.trim()) setTitle(lines[0].slice(0, 50));

          const extractedItems: ReceiptItem[] = [];
          let detectedTotal = 0;
          for (const line of lines) {
            const m = line.match(/^(.+?)\s+(?:₹|rs\.?|inr)?\s*(\d+(?:[.,]\d{1,2})?)\s*$/i);
            if (!m) continue;
            const label = m[1].trim();
            const val = Number(m[2].replace(',', '.'));
            if (Number.isNaN(val) || val <= 0) continue;
            if (/total|grand|payable|net/i.test(label)) {
              detectedTotal = Math.max(detectedTotal, val);
            } else if (label.length >= 2 && extractedItems.length < 15) {
              extractedItems.push({
                id: `ocr_${extractedItems.length}_${Date.now()}`,
                name: label.slice(0, 40),
                quantity: 1,
                price: val,
                assignedTo: groupMembers.map((gm) => gm.id),
              });
            }
          }

          if (detectedTotal > 0) setAmountStr(String(detectedTotal));
          if (extractedItems.length > 0) {
            setItems(extractedItems);
            setSplitMode('items');
          }
          toast.success(
            detectedTotal > 0
              ? `OCR extracted ₹${detectedTotal} (${extractedItems.length} items) — review below!`
              : 'Receipt scanned — please verify fields below'
          );
        } catch {
          toast.error('Local OCR could not parse image (offline or blurry) — receipt saved for manual entry');
        } finally {
          setOcrRunning(false);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const updateMemberPercentage = (memberId: string, rawVal: number) => {
    const val = round2(Math.max(0, Math.min(100, Number.isFinite(rawVal) ? rawVal : 0)));
    const ids = groupMembers.map((m) => m.id);
    const otherIds = ids.filter((id) => id !== memberId);
    setPercentages((prev) => {
      if (otherIds.length === 0) return { [memberId]: 100 };
      const remaining = round2(100 - val);
      const next: Record<string, number> = { [memberId]: val };
      if (otherIds.length === 1) {
        next[otherIds[0]] = remaining;
        return next;
      }
      const otherSum = otherIds.reduce((s, id) => s + Math.max(0, prev[id] ?? 0), 0);
      let assigned = 0;
      otherIds.forEach((id, idx) => {
        if (idx === otherIds.length - 1) {
          next[id] = Math.max(0, round2(remaining - assigned));
        } else {
          const share =
            otherSum > 0
              ? round2((remaining * Math.max(0, prev[id] ?? 0)) / otherSum)
              : round2(remaining / otherIds.length);
          next[id] = share;
          assigned = round2(assigned + share);
        }
      });
      return next;
    });
  };

  const applyPreset = (preset: '25' | '33.33' | '50' | 'equal' | '50-30-20') => {
    const ids = groupMembers.map((m) => m.id);
    if (ids.length === 0) return;
    const next: Record<string, number> = {};
    if (ids.length === 1) {
      next[ids[0]] = 100;
    } else if (preset === 'equal') {
      const even = round2(100 / ids.length);
      ids.forEach((id, i) => (next[id] = i === 0 ? round2(100 - even * (ids.length - 1)) : even));
    } else if (preset === '50-30-20') {
      if (ids.length === 2) {
        next[ids[0]] = 60;
        next[ids[1]] = 40;
      } else {
        const weights = [50, 30, 20];
        ids.forEach((id, i) => (next[id] = weights[i] ?? 0));
      }
    } else if (preset === '50') {
      ids.forEach((id, i) => (next[id] = i < 2 ? 50 : 0));
    } else if (preset === '33.33') {
      if (ids.length === 2) {
        next[ids[0]] = 33.33;
        next[ids[1]] = 66.67;
      } else {
        ids.forEach((id, i) => (next[id] = i === 0 ? 33.34 : i < 3 ? 33.33 : 0));
      }
    } else if (preset === '25') {
      if (ids.length === 2) {
        next[ids[0]] = 25;
        next[ids[1]] = 75;
      } else if (ids.length === 3) {
        next[ids[0]] = 25;
        next[ids[1]] = 25;
        next[ids[2]] = 50;
      } else {
        ids.forEach((id, i) => (next[id] = i < 4 ? 25 : 0));
      }
    }
    setPercentages(next);
  };

  const autoBalancePercentages = () => {
    const ids = groupMembers.map((m) => m.id);
    if (ids.length === 0 || leftPct === 0) return;
    const targetId = ids[ids.length - 1];
    setPercentages((prev) => ({
      ...prev,
      [targetId]: Math.max(0, round2((prev[targetId] ?? 0) + leftPct)),
    }));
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
      toast.error(`Percentages sum to ${totalPct}%. Left to assign: ${leftPct}%.`);
      return;
    }
    if (splitMode === 'exact' && Math.abs(leftExact) > 0.5) {
      toast.error(`Left to assign: ${CURRENCY_META[currency].symbol}${leftExact}`);
      return;
    }

    let payers: PayerShare[];
    if (multiPayer) {
      payers = Object.entries(multiPayerAmounts)
        .filter(([, amt]) => amt > 0)
        .map(([memberId, amt]) => {
          const inr = convertToInr(amt, currency, activeRate);
          return { memberId, amount: inr, amountPaise: toPaise(inr) };
        });
      const payerSum = round2(payers.reduce((s, p) => s + p.amount, 0));
      if (Math.abs(payerSum - amountInr) > 1) {
        toast.error(`Multi-payer total (${formatInr(payerSum)}) must equal ${formatInr(amountInr)}`);
        return;
      }
    } else {
      payers = [{ memberId: singlePayerId, amount: amountInr, amountPaise }];
    }

    setSaving(true);
    try {
      const payload = {
        groupId: activeGroup.id,
        title: title.trim(),
        category,
        originalAmount: effectiveOriginalAmount,
        currency,
        exchangeRateUsed: activeRate,
        rateSource: activeRateSource,
        amountInr,
        amountPaise,
        date,
        payers,
        splitMode,
        splits: resolvedSplits.filter((s) => (s.amountPaise ?? toPaise(s.amount)) > 0),
        items: splitMode === 'items' ? items : undefined,
        taxPercent: splitMode === 'items' ? taxPercent : undefined,
        discountAmount: splitMode === 'items' ? discountAmount : undefined,
        serviceChargePercent: splitMode === 'items' ? serviceChargePercent : undefined,
        tipAmount: splitMode === 'items' ? tipAmount : undefined,
        receiptDataUrl,
        notes: notes.trim() || undefined,
        recurrence,
      };

      if (editExpense) {
        await updateExpense(editExpense.id, payload);
        toast.success(`Updated "${payload.title}" (${formatInr(amountInr)})`);
      } else {
        await addExpense(payload);
        toast.success(`Saved "${payload.title}" (${formatInr(amountInr)})`);
      }

      if (saveAsDefault && activeGroup) {
        await updateGroup(activeGroup.id, {
          defaultSplitMode: splitMode,
          defaultCurrency: currency,
          defaultCategory: category,
          defaultPercentages: splitMode === 'percentage' ? percentages : activeGroup.defaultPercentages,
        });
      }

      onClose();
    } catch {
      toast.error('Could not save expense — check connection and retry');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#131C18] rounded-3xl w-full max-w-2xl shadow-2xl border border-[#DCE6E0] dark:border-[#24342D] overflow-hidden my-auto flex flex-col max-h-[92vh]"
      >
        {/* Top Bar */}
        <div className="px-5 py-4 border-b border-[#EFF4F1] dark:border-[#24342D] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close split modal"
              className="p-1.5 rounded-full hover:bg-[#F1F5F3] dark:hover:bg-[#1E2B25] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-base font-bold">
              {editExpense ? 'Edit Expense' : 'Split Expense'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-[#EAF8F0] dark:bg-[#10B981]/15 text-[#0B7B44] dark:text-[#34D399] inline-flex items-center gap-1.5 cursor-pointer">
              {ocrRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanLine className="w-3.5 h-3.5" />}
              {ocrRunning ? 'Scanning...' : 'Scan Receipt (OCR)'}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleReceiptUpload(e, true)}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={() => activeGroup && resetSplitForGroup(activeGroup.id)}
              className="text-xs font-semibold text-[#5C6670] hover:text-[#111827] dark:text-slate-300 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-[#F4F7F5] dark:hover:bg-[#1E2B25] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Quick Add Natural-Language Bar */}
          {!editExpense && (
            <div className="flex gap-2 p-2 rounded-2xl bg-[#F4FBF7] dark:bg-[#10B981]/10 border border-[#CFEAD9] dark:border-[#10B981]/30">
              <div className="flex items-center pl-2 text-[#10B981]">
                <Sparkles className="w-4 h-4" />
              </div>
              <input
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleQuickAddParse();
                  }
                }}
                placeholder='Quick Add: e.g. "Dinner 1200 with Rohan and Priya, I paid"'
                className="flex-1 bg-transparent text-xs font-medium outline-none"
              />
              <button
                type="button"
                onClick={handleQuickAddParse}
                className="px-3 py-1.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold cursor-pointer shrink-0"
              >
                Parse
              </button>
            </div>
          )}

          {/* OCR Raw Review Strip */}
          {ocrRawText && (
            <div className="p-3 rounded-xl bg-[#FFFBEB] dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] space-y-1">
              <div className="font-bold text-amber-900 dark:text-amber-300">
                Receipt OCR Extracted — Review & edit values below before saving:
              </div>
              <div className="line-clamp-2 text-amber-800 dark:text-amber-200/80 font-mono">
                {ocrRawText}
              </div>
            </div>
          )}

          {/* Hero Amount + Currency + Live FX Override + Title */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
            <div className="sm:col-span-5">
              <label className="text-xs font-semibold text-[#5C6670] dark:text-slate-400 block mb-1">
                Total Amount
              </label>
              <div className="flex items-center gap-1.5 border-b-2 border-[#10B981] pb-1">
                <select
                  aria-label="Currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="text-lg font-extrabold text-[#10B981] bg-transparent outline-none cursor-pointer"
                >
                  {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((c) => (
                    <option key={c} value={c} className="text-black">
                      {CURRENCY_META[c].symbol} {c}
                    </option>
                  ))}
                </select>
                {splitMode === 'items' ? (
                  <div className="text-3xl font-extrabold tabular-nums">
                    {effectiveOriginalAmount.toLocaleString('en-IN')}
                  </div>
                ) : (
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full text-3xl font-extrabold tabular-nums outline-none bg-transparent"
                    placeholder="2500"
                    required
                  />
                )}
              </div>
              {currency !== 'INR' && (
                <div className="mt-1.5 flex items-center gap-2 text-[11px]">
                  <span className="font-semibold text-[#0B7B44] dark:text-[#34D399]">
                    ≈ {formatInr(amountInr)} (1 {currency} = ₹{activeRate})
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    value={manualRateStr}
                    onChange={(e) => setManualRateStr(e.target.value)}
                    placeholder="Override rate"
                    className="w-24 px-2 py-0.5 rounded border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-[11px]"
                  />
                </div>
              )}
            </div>

            <div className="sm:col-span-7 space-y-2.5">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Description (e.g. Beach Dinner, Cab, Groceries)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-sm font-medium outline-none focus:border-[#10B981]"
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
                  className="px-2.5 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] text-xs font-semibold bg-white dark:bg-[#18241F] outline-none"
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
                  className="px-2.5 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] text-xs font-semibold bg-white dark:bg-[#18241F] outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] text-xs font-semibold bg-white dark:bg-[#18241F] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Paid By + Recurrence */}
          <div className="p-3.5 rounded-2xl bg-[#F7FAF8] dark:bg-[#18241F] border border-[#E5ECE8] dark:border-[#24342D] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#10B981]" />
                <span className="font-bold">Paid by:</span>
                {!multiPayer && (
                  <select
                    aria-label="Paid by"
                    value={singlePayerId}
                    onChange={(e) => setSinglePayerId(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-[#D4E3DA] dark:border-[#2A3C34] bg-white dark:bg-[#131C18] font-semibold text-xs"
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
                  className="text-[11px] font-semibold text-[#10B981] hover:underline cursor-pointer"
                >
                  {multiPayer ? '1 payer' : '+ Multiple payers'}
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <Repeat className="w-3.5 h-3.5 text-[#5C6670]" />
                <select
                  aria-label="Recurrence"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as RecurrenceInterval)}
                  className="px-2 py-1 rounded-lg border border-[#D4E3DA] dark:border-[#2A3C34] bg-white dark:bg-[#131C18] font-medium text-xs"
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
                  <div key={m.id} className="flex items-center gap-2 bg-white dark:bg-[#131C18] px-2.5 py-1.5 rounded-xl border border-[#DCE6E0] dark:border-[#24342D]">
                    <span className="text-xs font-medium truncate flex-1">{m.name}</span>
                    <input
                      type="number"
                      min={0}
                      value={multiPayerAmounts[m.id] ?? 0}
                      onChange={(e) =>
                        setMultiPayerAmounts((prev) => ({ ...prev, [m.id]: Number(e.target.value) || 0 }))
                      }
                      className="w-20 text-right text-xs font-bold tabular-nums outline-none bg-transparent border-b border-[#D4E3DA]"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5 Split Modes */}
          <div>
            <div className="grid grid-cols-5 gap-1.5 p-1 rounded-2xl bg-[#F1F5F3] dark:bg-[#18241F]">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSplitMode(m.id)}
                  className={`py-2 px-1 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer truncate ${
                    splitMode === m.id
                      ? 'bg-[#10B981] text-white shadow-xs'
                      : 'text-[#4B5563] dark:text-slate-300 hover:text-[#111827]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* PERCENTAGE MODE */}
          {splitMode === 'percentage' && (
            <div className="space-y-3">
              {groupMembers.map((member) => {
                const pct = percentages[member.id] ?? 0;
                const rupeeVal = resolvedSplits.find((s) => s.memberId === member.id)?.amount ?? 0;
                return (
                  <div
                    key={member.id}
                    className="flex items-center gap-3 p-2.5 rounded-2xl border border-[#EFF4F1] dark:border-[#24342D] bg-[#FCFDFC] dark:bg-[#18241F]/60"
                  >
                    <MemberAvatar member={member} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold truncate">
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
                        onChange={(e) => updateMemberPercentage(member.id, Number(e.target.value))}
                        className="w-full splitly-slider mt-1.5"
                      />
                    </div>
                    <div className="flex items-center border border-[#D4E3DA] dark:border-[#2A3C34] rounded-xl bg-white dark:bg-[#131C18] px-2.5 py-1.5 w-20 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={pct}
                        onChange={(e) => updateMemberPercentage(member.id, Number(e.target.value) || 0)}
                        className="w-full text-right text-sm font-bold tabular-nums outline-none bg-transparent"
                      />
                      <span className="text-xs text-[#6B7280] ml-1">%</span>
                    </div>
                    <div className="w-24 text-right text-sm font-bold tabular-nums shrink-0">
                      {formatInr(rupeeVal)}
                    </div>
                  </div>
                );
              })}

              {/* Live Left-to-Assign Banner */}
              <div
                className={`px-4 py-2.5 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${
                  Math.abs(leftPct) <= 0.05
                    ? 'bg-[#E6F7EE] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399]'
                    : 'bg-[#FFF1EF] dark:bg-rose-950/50 text-[#C92A1E] dark:text-rose-300'
                }`}
              >
                <span>
                  {Math.abs(leftPct) <= 0.05
                    ? 'Total: 100% — Exact match'
                    : `Left to assign: ${leftPct > 0 ? '+' : ''}${leftPct}% (${formatInr((amountInr * leftPct) / 100)})`}
                </span>
                <div className="flex items-center gap-2">
                  <span className="tabular-nums">{totalPct}%</span>
                  {Math.abs(leftPct) <= 0.05 ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <button
                      type="button"
                      onClick={autoBalancePercentages}
                      className="px-2.5 py-1 rounded-lg bg-[#C92A1E] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Auto-Balance
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { k: '25', label: '25%' },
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
                      className="px-3 py-1.5 rounded-full bg-[#F1F5F3] dark:bg-[#18241F] hover:bg-[#E1ECE6] text-xs font-semibold cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#5C6670] dark:text-slate-400 cursor-pointer">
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

          {/* EQUAL MODE */}
          {splitMode === 'equal' && (
            <div className="space-y-2">
              {groupMembers.map((member) => {
                const checked = includedIds.includes(member.id);
                const shareAmt = resolvedSplits.find((s) => s.memberId === member.id)?.amount ?? 0;
                return (
                  <label
                    key={member.id}
                    className={`flex items-center justify-between p-3 rounded-2xl border cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#10B981]/50 bg-[#F4FBF7] dark:bg-[#10B981]/10'
                        : 'border-[#E5ECE8] dark:border-[#24342D] opacity-60'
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
                        className="accent-[#10B981] w-4 h-4"
                      />
                      <MemberAvatar member={member} size="sm" />
                      <span className="text-sm font-semibold">{member.name}</span>
                    </div>
                    <span className="text-sm font-bold tabular-nums">
                      {checked ? formatInr(shareAmt) : '₹0'}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {/* EXACT MODE */}
          {splitMode === 'exact' && (
            <div className="space-y-2.5">
              {groupMembers.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-2xl border border-[#EFF4F1] dark:border-[#24342D]"
                >
                  <div className="flex items-center gap-2.5">
                    <MemberAvatar member={member} size="sm" />
                    <span className="text-sm font-semibold">{member.name}</span>
                  </div>
                  <div className="flex items-center border border-[#D4E3DA] dark:border-[#2A3C34] rounded-xl bg-white dark:bg-[#131C18] px-3 py-1.5 w-32">
                    <span className="text-xs text-[#6B7280] mr-1">{CURRENCY_META[currency].symbol}</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={exactAmounts[member.id] ?? 0}
                      onChange={(e) =>
                        setExactAmounts((prev) => ({ ...prev, [member.id]: Number(e.target.value) || 0 }))
                      }
                      className="w-full text-right text-sm font-bold tabular-nums outline-none bg-transparent"
                    />
                  </div>
                </div>
              ))}
              <div
                className={`px-4 py-2 rounded-xl flex justify-between text-xs font-bold ${
                  Math.abs(leftExact) <= 0.5
                    ? 'bg-[#E6F7EE] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399]'
                    : 'bg-[#FFF1EF] dark:bg-rose-950/50 text-[#C92A1E] dark:text-rose-300'
                }`}
              >
                <span>
                  {Math.abs(leftExact) <= 0.5
                    ? 'Exact match ✓'
                    : `Left to assign: ${CURRENCY_META[currency].symbol}${leftExact.toLocaleString('en-IN')}`}
                </span>
                <span className="tabular-nums">
                  {totalExact.toLocaleString('en-IN')} / {effectiveOriginalAmount.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          )}

          {/* SHARES MODE */}
          {splitMode === 'shares' && (
            <div className="space-y-2.5">
              {groupMembers.map((member) => {
                const s = shares[member.id] ?? 1;
                const amt = resolvedSplits.find((sp) => sp.memberId === member.id)?.amount ?? 0;
                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-2xl border border-[#EFF4F1] dark:border-[#24342D]"
                  >
                    <div className="flex items-center gap-2.5">
                      <MemberAvatar member={member} size="sm" />
                      <span className="text-sm font-semibold">{member.name}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center border border-[#D4E3DA] dark:border-[#2A3C34] rounded-xl px-2.5 py-1.5 w-24">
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
                          className="w-full text-right text-sm font-bold tabular-nums outline-none bg-transparent"
                        />
                        <span className="text-xs text-[#6B7280] ml-1">×</span>
                      </div>
                      <span className="w-24 text-right text-sm font-bold tabular-nums">
                        {formatInr(amt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ITEMIZED BILL MODE (Qty, Price, Discount, Service Charge, Tax, Tip) */}
          {splitMode === 'items' && (
            <div className="space-y-3">
              <div className="space-y-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] bg-[#FAFDFB] dark:bg-[#18241F] space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        value={item.name}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, name: e.target.value } : x))
                          )
                        }
                        placeholder="Item name"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#2A3C34] bg-white dark:bg-[#131C18] text-xs font-semibold outline-none"
                      />
                      <input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === item.id ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x
                            )
                          )
                        }
                        title="Quantity"
                        className="w-14 px-2 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#2A3C34] bg-white dark:bg-[#131C18] text-xs font-bold text-center tabular-nums outline-none"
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
                        title="Unit Price"
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#2A3C34] bg-white dark:bg-[#131C18] text-xs font-bold text-right tabular-nums outline-none"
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
                                ? 'bg-[#10B981] text-white border-[#10B981]'
                                : 'bg-white dark:bg-[#131C18] text-[#5C6670] border-[#DCE6E0] dark:border-[#2A3C34]'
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

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      {
                        id: `it_${Date.now()}`,
                        name: '',
                        quantity: 1,
                        price: 0,
                        assignedTo: groupMembers.map((m) => m.id),
                      },
                    ])
                  }
                  className="px-3 py-1.5 rounded-xl bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </button>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <label className="flex flex-col gap-0.5 font-medium">
                    <span className="text-[10px] text-[#5C6670]">Discount</span>
                    <input
                      type="number"
                      min={0}
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)}
                      className="w-16 px-2 py-1 rounded-lg border border-[#DCE6E0] dark:border-[#2A3C34] bg-transparent text-right font-bold"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 font-medium">
                    <span className="text-[10px] text-[#5C6670]">Svc %</span>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={serviceChargePercent}
                      onChange={(e) => setServiceChargePercent(Number(e.target.value) || 0)}
                      className="w-14 px-2 py-1 rounded-lg border border-[#DCE6E0] dark:border-[#2A3C34] bg-transparent text-right font-bold"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 font-medium">
                    <span className="text-[10px] text-[#5C6670]">Tax %</span>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={taxPercent}
                      onChange={(e) => setTaxPercent(Number(e.target.value) || 0)}
                      className="w-14 px-2 py-1 rounded-lg border border-[#DCE6E0] dark:border-[#2A3C34] bg-transparent text-right font-bold"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 font-medium">
                    <span className="text-[10px] text-[#5C6670]">Tip</span>
                    <input
                      type="number"
                      min={0}
                      value={tipAmount}
                      onChange={(e) => setTipAmount(Number(e.target.value) || 0)}
                      className="w-16 px-2 py-1 rounded-lg border border-[#DCE6E0] dark:border-[#2A3C34] bg-transparent text-right font-bold"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Note & Receipt Upload */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add a note (optional)"
              className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl border border-[#E5ECE8] dark:border-[#24342D] bg-transparent text-xs outline-none focus:border-[#10B981]"
            />
            <label className="px-3.5 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#18241F] border border-[#DCE6E0] dark:border-[#24342D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
              <Camera className="w-4 h-4 text-[#10B981]" />
              {receiptDataUrl ? 'Receipt Attached ✓' : 'Attach Photo'}
              <input type="file" accept="image/*" onChange={(e) => handleReceiptUpload(e, false)} className="hidden" />
            </label>
          </div>
        </div>

        {/* Save CTA */}
        <div className="p-4 border-t border-[#EFF4F1] dark:border-[#24342D]">
          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 rounded-2xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white text-sm font-bold shadow-sm cursor-pointer transition-colors"
          >
            {saving
              ? 'Saving...'
              : editExpense
              ? `Update Expense · ${formatInr(amountInr)}`
              : `Save Split · ${formatInr(amountInr)}`}
          </button>
        </div>
      </form>
    </div>
  );
}
