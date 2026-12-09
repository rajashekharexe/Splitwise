import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, MessageCircle, QrCode, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import type { DebtEdge, Settlement } from '../types/splitly';
import { formatInr, toPaise } from '../utils/math';

interface Props {
  open: boolean;
  defaultGroupId?: string;
  prefillEdge?: DebtEdge | null;
  onClose: () => void;
}

export function SettleUpModal({ open, defaultGroupId, prefillEdge, onClose }: Props) {
  const { currentUserId, members, groups, recordSettlement } = useSplitlyStore();

  const [groupId, setGroupId] = useState(defaultGroupId ?? groups[0]?.id ?? '');
  const [fromId, setFromId] = useState(currentUserId);
  const [toId, setToId] = useState(members[1]?.id ?? '');
  const [amountStr, setAmountStr] = useState('500');
  const [method, setMethod] = useState<Settlement['method']>('UPI');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      const gId = defaultGroupId ?? groups[0]?.id ?? '';
      setGroupId(gId);
      if (prefillEdge) {
        setFromId(prefillEdge.from);
        setToId(prefillEdge.to);
        setAmountStr(String(Math.round(prefillEdge.amount)));
      } else {
        setFromId(currentUserId);
        const grp = groups.find((g) => g.id === gId);
        const other = grp?.memberIds.find((id) => id !== currentUserId) ?? members[1]?.id ?? '';
        setToId(other);
      }
    }
  }, [open, defaultGroupId, prefillEdge, groups, currentUserId, members]);

  if (!open) return null;

  const activeGroup = groups.find((g) => g.id === groupId) ?? groups[0];
  const groupMembers = activeGroup
    ? members.filter((m) => activeGroup.memberIds.includes(m.id))
    : members;
  const payer = members.find((m) => m.id === fromId);
  const receiver = members.find((m) => m.id === toId);
  const amount = Math.max(0, Number(amountStr) || 0);

  const upiUri = `upi://pay?pa=${encodeURIComponent(receiver?.upiId ?? 'demo@upi')}&pn=${encodeURIComponent(
    receiver?.name ?? 'Friend'
  )}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Splitly ${activeGroup?.name ?? ''}`)}`;

  const whatsappText = encodeURIComponent(
    `Hi ${payer?.name ?? 'friend'}! Friendly Splitly reminder for ${activeGroup?.name ?? 'our group'}: ${formatInr(
      amount
    )} to ${receiver?.name ?? ''} (UPI: ${receiver?.upiId ?? ''}). Pay directly: ${upiUri}`
  );

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    if (fromId === toId) {
      toast.error('Payer and receiver must be different');
      return;
    }
    if (amount <= 0) {
      toast.error('Enter an amount greater than ₹0');
      return;
    }
    setSaving(true);
    try {
      const res = await recordSettlement({
        groupId: activeGroup.id,
        fromMemberId: fromId,
        toMemberId: toId,
        amountInr: amount,
        amountPaise: toPaise(amount),
        method,
        note: note.trim() || undefined,
        date: '2026-12-09',
      });
      if (res === 'duplicate') {
        toast.info('Duplicate settlement blocked automatically (already recorded)');
      } else {
        toast.success(`Recorded ${formatInr(amount)} settlement via ${method}`);
      }
      setNote('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <form
        onSubmit={handleConfirm}
        className="bg-white dark:bg-[#131C18] rounded-3xl max-w-md w-full shadow-2xl border border-[#DCE6E0] dark:border-[#24342D] overflow-hidden my-auto"
      >
        <div className="px-5 py-4 border-b border-[#EFF4F1] dark:border-[#24342D] flex items-center justify-between">
          <h2 className="text-base font-bold">Settle Up · UPI & WhatsApp</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#F1F5F3] dark:hover:bg-[#1E2B25] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-xs font-semibold text-[#5C6670] block mb-1">Payer</label>
              <select
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] text-xs font-semibold bg-white dark:bg-[#18241F]"
              >
                {groupMembers.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5C6670] block mb-1">Paid To</label>
              <select
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] text-xs font-semibold bg-white dark:bg-[#18241F]"
              >
                {groupMembers.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#5C6670] block mb-1">Amount (INR)</label>
            <div className="flex items-center border-b-2 border-[#10B981] pb-1">
              <span className="text-xl font-bold text-[#10B981] mr-1.5">₹</span>
              <input
                type="number"
                min={1}
                step="any"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full text-2xl font-extrabold tabular-nums outline-none bg-transparent"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {(['UPI', 'Cash', 'Bank Transfer', 'Card'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                  method === m
                    ? 'bg-[#EAF8F0] dark:bg-[#10B981]/20 border-[#10B981] text-[#0B7B44] dark:text-[#34D399]'
                    : 'bg-white dark:bg-[#18241F] border-[#E5ECE8] dark:border-[#24342D] text-[#5C6670]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {method === 'UPI' && amount > 0 && (
            <div className="p-4 rounded-2xl bg-[#F7FAF8] dark:bg-[#18241F] border border-[#DCECE2] dark:border-[#24342D] flex flex-col items-center text-center space-y-2.5">
              <div className="text-xs font-bold text-[#0B7B44] dark:text-[#34D399] flex items-center gap-1.5">
                <QrCode className="w-4 h-4" /> Scan with GPay / PhonePe / Paytm
              </div>
              <div className="p-3 bg-white rounded-xl border border-[#E5ECE8] shadow-2xs">
                <QRCodeSVG value={upiUri} size={136} fgColor="#111827" />
              </div>
              <div className="text-[11px] text-[#5C6670] dark:text-slate-300">
                Paying <strong>{receiver?.name}</strong> ({receiver?.upiId}) · <strong>{formatInr(amount)}</strong>
              </div>
              <div className="flex gap-2 w-full">
                <a
                  href={upiUri}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Pay via UPI App
                </a>
                <a
                  href={`https://wa.me/?text=${whatsappText}`}
                  target="_blank"
                  rel="noreferrer"
                  className="py-2 px-3 rounded-xl bg-[#EAF8F0] hover:bg-[#D5F3E2] text-[#0B7B44] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Nudge
                </a>
              </div>
            </div>
          )}

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note / UPI reference ID"
            className="w-full px-3.5 py-2 rounded-xl border border-[#E5ECE8] dark:border-[#24342D] bg-transparent text-xs outline-none focus:border-[#10B981]"
          />

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-2xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" /> {saving ? 'Recording...' : `Mark as Paid · ${formatInr(amount)}`}
          </button>
        </div>
      </form>
    </div>
  );
}
