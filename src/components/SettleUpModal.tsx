import { useEffect, useState } from 'react';
import { CheckCircle2, QrCode, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import type { DebtEdge, Settlement } from '../types/splitly';
import { formatInr } from '../utils/math';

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
  const receiver = members.find((m) => m.id === toId);
  const amount = Math.max(0, Number(amountStr) || 0);
  const upiUri = `upi://pay?pa=${encodeURIComponent(receiver?.upiId ?? 'demo@upi')}&pn=${encodeURIComponent(
    receiver?.name ?? 'Friend'
  )}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Splitly ${activeGroup?.name ?? ''}`)}`;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (fromId === toId) {
      toast.error('Payer and receiver must be different');
      return;
    }
    if (amount <= 0) {
      toast.error('Enter an amount greater than ₹0');
      return;
    }
    recordSettlement({
      groupId: activeGroup.id,
      fromMemberId: fromId,
      toMemberId: toId,
      amountInr: amount,
      method,
      note: note.trim() || undefined,
      date: '2026-12-09',
    });
    toast.success(`Recorded ${formatInr(amount)} settlement via ${method}`);
    setNote('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <form
        onSubmit={handleConfirm}
        className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-[#DCE6E0] overflow-hidden my-auto"
      >
        <div className="px-5 py-4 border-b border-[#EFF4F1] flex items-center justify-between">
          <h2 className="text-base font-bold text-[#111827]">Settle Up & UPI QR</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#F1F5F3] cursor-pointer"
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
                className="w-full px-3 py-2 rounded-xl border border-[#DCE6E0] text-xs font-semibold bg-white"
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
                className="w-full px-3 py-2 rounded-xl border border-[#DCE6E0] text-xs font-semibold bg-white"
              >
                {groupMembers.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#5C6670] block mb-1">Amount (INR)</label>
            <div className="flex items-center border-b-2 border-[#0F9D58] pb-1">
              <span className="text-xl font-bold text-[#0F9D58] mr-1.5">₹</span>
              <input
                type="number"
                min={1}
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full text-2xl font-extrabold tabular-nums outline-none"
                required
              />
            </div>
          </div>

          {/* Payment Method Pills */}
          <div className="grid grid-cols-4 gap-1.5">
            {(['UPI', 'Cash', 'Bank Transfer', 'Card'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                  method === m
                    ? 'bg-[#EAF8F0] border-[#0F9D58] text-[#0B7B44]'
                    : 'bg-white border-[#E5ECE8] text-[#5C6670]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Instant Scannable UPI QR Code (Uniqueness Upgrade!) */}
          {method === 'UPI' && amount > 0 && (
            <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#DCECE2] flex flex-col items-center text-center space-y-2">
              <div className="text-xs font-bold text-[#0B7B44] flex items-center gap-1.5">
                <QrCode className="w-4 h-4" /> Scan with GPay / PhonePe / Paytm
              </div>
              <div className="p-3 bg-white rounded-xl border border-[#E5ECE8] shadow-2xs">
                <QRCodeSVG value={upiUri} size={136} fgColor="#111827" />
              </div>
              <div className="text-[11px] text-[#5C6670]">
                Paying <strong>{receiver?.name}</strong> ({receiver?.upiId}) · <strong>{formatInr(amount)}</strong>
              </div>
            </div>
          )}

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note / UPI transaction ref"
            className="w-full px-3.5 py-2 rounded-xl border border-[#E5ECE8] text-xs outline-none focus:border-[#0F9D58]"
          />

          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" /> Record Payment · {formatInr(amount)}
          </button>
        </div>
      </form>
    </div>
  );
}
