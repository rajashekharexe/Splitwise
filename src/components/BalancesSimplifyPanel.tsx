import { ArrowRight, CheckCircle2, GitCompareArrows, MessageCircle, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import type { DebtEdge, Group } from '../types/splitly';
import {
  computeNetBalances,
  computePairwiseDebts,
  computeSimplifiedDebts,
  formatInr,
} from '../utils/math';
import { MemberAvatar } from './CategoryIcon';

interface Props {
  group: Group;
  onSettleEdge: (edge: DebtEdge) => void;
}

export function BalancesSimplifyPanel({ group, onSettleEdge }: Props) {
  const { members, expenses, settlements, toggleSimplifyDebts, confirmSettlement } = useSplitlyStore();

  const gExpenses = expenses.filter((e) => e.groupId === group.id && !e.deleted);
  const gSettlements = settlements.filter((s) => s.groupId === group.id);
  const netBalances = computeNetBalances(gExpenses, gSettlements, group.memberIds);
  const pairwiseEdges = computePairwiseDebts(gExpenses, gSettlements);
  const simplifiedEdges = computeSimplifiedDebts(netBalances);

  const activeEdges = group.simplifyDebts ? simplifiedEdges : pairwiseEdges;
  const savedTransfers = Math.max(0, pairwiseEdges.length - simplifiedEdges.length);
  const memberById = (id: string) => members.find((m) => m.id === id);

  return (
    <div className="space-y-4">
      {/* Before vs After Visual Debt Simplifier */}
      <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <GitCompareArrows className="w-4 h-4 text-[#10B981]" />
              <h3 className="text-sm font-bold">Smart Debt Simplifier</h3>
              {savedTransfers > 0 && (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399] inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> {pairwiseEdges.length} → {simplifiedEdges.length} payments (saves {savedTransfers})
                </span>
              )}
            </div>
            <p className="text-xs text-[#5C6670] dark:text-slate-400 mt-0.5">
              Minimum-cash-flow graph reduction preserving every member&apos;s exact net balance.
            </p>
          </div>

          <button
            onClick={() => void toggleSimplifyDebts(group.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              group.simplifyDebts
                ? 'bg-[#10B981] text-white border-[#10B981]'
                : 'bg-[#F4F7F5] dark:bg-[#18241F] text-[#374151] dark:text-slate-200 border-[#DCE6E0] dark:border-[#24342D]'
            }`}
          >
            Simplify Debts: {group.simplifyDebts ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Side-by-Side Visual Comparison Bar (Before vs After) */}
        {pairwiseEdges.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#FFF7F6] dark:bg-rose-950/25 border border-[#FCDAD4] dark:border-rose-900/50 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#C92A1E] dark:text-rose-300">
                Before Simplification ({pairwiseEdges.length} transfers)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {pairwiseEdges.slice(0, 6).map((e, i) => (
                  <span key={i} className="text-[11px] px-2 py-1 rounded-lg bg-white dark:bg-[#131C18] border border-[#FCDAD4] dark:border-rose-900/40 font-semibold tabular-nums">
                    {memberById(e.from)?.name} → {memberById(e.to)?.name} ({formatInr(e.amount)})
                  </span>
                ))}
                {pairwiseEdges.length > 6 && (
                  <span className="text-[11px] px-2 py-1 text-[#8A3A33]">+{pairwiseEdges.length - 6} more</span>
                )}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#ECFDF3] dark:bg-[#10B981]/10 border border-[#C6F0D8] dark:border-[#10B981]/30 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B7B44] dark:text-[#34D399]">
                After Simplification ({simplifiedEdges.length} transfers)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {simplifiedEdges.map((e, i) => (
                  <span key={i} className="text-[11px] px-2 py-1 rounded-lg bg-white dark:bg-[#131C18] border border-[#C6F0D8] dark:border-[#10B981]/30 font-bold text-[#0B7B44] dark:text-[#34D399] tabular-nums">
                    {memberById(e.from)?.name} → {memberById(e.to)?.name} ({formatInr(e.amount)})
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Active Transfer Action Rows */}
        {activeEdges.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#ECFDF3] dark:bg-[#10B981]/15 border border-[#C6F0D8] dark:border-[#10B981]/30 text-center space-y-1">
            <div className="text-2xl">🎉</div>
            <div className="text-sm font-extrabold text-[#0B7B44] dark:text-[#34D399] flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-5 h-5" /> All settled up in {group.name}!
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeEdges.map((edge, idx) => {
              const from = memberById(edge.from);
              const to = memberById(edge.to);
              const nudgeUrl = `https://wa.me/?text=${encodeURIComponent(
                `Hi ${from?.name ?? ''}! Splitly reminder (${group.name}): ${formatInr(edge.amount)} owed to ${to?.name ?? ''} (UPI: ${to?.upiId ?? ''}).`
              )}`;
              return (
                <div
                  key={`${edge.from}-${edge.to}-${idx}`}
                  className="p-3.5 rounded-xl border border-[#E5ECE8] dark:border-[#24342D] bg-[#FAFDFB] dark:bg-[#18241F] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <MemberAvatar member={from} size="sm" />
                    <span className="text-sm font-bold">{from?.name}</span>
                    <ArrowRight className="w-4 h-4 text-[#10B981]" />
                    <MemberAvatar member={to} size="sm" />
                    <span className="text-sm font-bold">{to?.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-extrabold tabular-nums mr-1">
                      {formatInr(edge.amount)}
                    </span>
                    <a
                      href={nudgeUrl}
                      target="_blank"
                      rel="noreferrer"
                      title="Send WhatsApp reminder"
                      className="p-2 rounded-lg bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399]"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </a>
                    <button
                      onClick={() => onSettleEdge(edge)}
                      className="px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold cursor-pointer"
                    >
                      Pay / UPI QR
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Per-Member Net Balances */}
      <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5">
        <h3 className="text-sm font-bold mb-3">Member Net Balances</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {group.memberIds.map((id) => {
            const m = memberById(id);
            const bal = netBalances[id] ?? 0;
            return (
              <div
                key={id}
                className="p-3 rounded-xl border border-[#EFF4F1] dark:border-[#24342D] flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <MemberAvatar member={m} size="sm" />
                  <div>
                    <div className="text-sm font-semibold">{m?.name}</div>
                    <div className="text-[11px] text-[#6B7280]">{m?.upiId}</div>
                  </div>
                </div>
                <div
                  className={`text-sm font-extrabold tabular-nums ${
                    bal > 0 ? 'text-[#0B7B44] dark:text-[#34D399]' : bal < 0 ? 'text-[#C92A1E] dark:text-rose-400' : 'text-[#6B7280]'
                  }`}
                >
                  {bal === 0 ? 'Settled' : formatInr(bal, true)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Settlement History with Receiver Confirmation */}
      {gSettlements.length > 0 && (
        <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 space-y-2.5">
          <h3 className="text-sm font-bold">Settlement History ({gSettlements.length})</h3>
          {gSettlements.map((s) => (
            <div key={s.id} className="p-3 rounded-xl border border-[#EFF4F1] dark:border-[#24342D] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <strong>{memberById(s.fromMemberId)?.name}</strong> paid <strong>{memberById(s.toMemberId)?.name}</strong> ·{' '}
                <span className="font-bold text-[#0B7B44] dark:text-[#34D399]">{formatInr(s.amountInr)}</span> ({s.method})
              </div>
              {s.confirmedByReceiver ? (
                <span className="px-2 py-0.5 rounded-full bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399] font-bold">
                  Confirmed ✓
                </span>
              ) : (
                <button
                  onClick={() => {
                    void confirmSettlement(s.id);
                    toast.success('Settlement confirmed');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#10B981] text-white font-bold cursor-pointer"
                >
                  Confirm Received
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
