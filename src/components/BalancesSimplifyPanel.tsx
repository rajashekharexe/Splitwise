import { ArrowRight, CheckCircle2, GitCompareArrows, Sparkles } from 'lucide-react';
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
  const { members, expenses, settlements, toggleSimplifyDebts } = useSplitlyStore();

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
      {/* Simplify Debts Interactive Card (Before vs After Visualizer!) */}
      <div className="bg-white rounded-2xl border border-[#E5ECE8] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <GitCompareArrows className="w-4 h-4 text-[#0F9D58]" />
              <h3 className="text-sm font-bold text-[#111827]">Smart Debt Simplification</h3>
              {savedTransfers > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EAF8F0] text-[#0B7B44] inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Saves {savedTransfers} transfer{savedTransfers > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p className="text-xs text-[#5C6670] mt-0.5">
              Compares direct pairwise debts ({pairwiseEdges.length}) against minimum-cash-flow paths ({simplifiedEdges.length}) without changing anyone&apos;s net balance.
            </p>
          </div>

          <button
            onClick={() => toggleSimplifyDebts(group.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              group.simplifyDebts
                ? 'bg-[#0F9D58] text-white border-[#0F9D58]'
                : 'bg-[#F4F7F5] text-[#374151] border-[#DCE6E0]'
            }`}
          >
            Simplify Debts: {group.simplifyDebts ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Transfer List */}
        {activeEdges.length === 0 ? (
          <div className="p-6 rounded-xl bg-[#F4FBF7] border border-[#D4EEDD] text-center text-sm font-semibold text-[#0B7B44] flex items-center justify-center gap-2">
            <CheckCircle2 className="w-5 h-5" /> Everyone in {group.name} is completely settled up!
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeEdges.map((edge, idx) => {
              const from = memberById(edge.from);
              const to = memberById(edge.to);
              return (
                <div
                  key={`${edge.from}-${edge.to}-${idx}`}
                  className="p-3.5 rounded-xl border border-[#E5ECE8] bg-[#FAFDFB] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <MemberAvatar member={from} size="sm" />
                    <span className="text-sm font-bold text-[#111827]">{from?.name}</span>
                    <ArrowRight className="w-4 h-4 text-[#0F9D58]" />
                    <MemberAvatar member={to} size="sm" />
                    <span className="text-sm font-bold text-[#111827]">{to?.name}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-base font-extrabold text-[#111827] tabular-nums">
                      {formatInr(edge.amount)}
                    </span>
                    <button
                      onClick={() => onSettleEdge(edge)}
                      className="px-3 py-1.5 rounded-lg bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-xs font-bold cursor-pointer"
                    >
                      Settle / UPI QR
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Per-Member Net Balances */}
      <div className="bg-white rounded-2xl border border-[#E5ECE8] p-5">
        <h3 className="text-sm font-bold text-[#111827] mb-3">Member Net Balances</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {group.memberIds.map((id) => {
            const m = memberById(id);
            const bal = netBalances[id] ?? 0;
            return (
              <div
                key={id}
                className="p-3 rounded-xl border border-[#EFF4F1] flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <MemberAvatar member={m} size="sm" />
                  <div>
                    <div className="text-sm font-semibold text-[#111827]">{m?.name}</div>
                    <div className="text-[11px] text-[#6B7280]">{m?.upiId}</div>
                  </div>
                </div>
                <div
                  className={`text-sm font-extrabold tabular-nums ${
                    bal > 0 ? 'text-[#0B7B44]' : bal < 0 ? 'text-[#C92A1E]' : 'text-[#6B7280]'
                  }`}
                >
                  {bal === 0 ? 'Settled' : formatInr(bal, true)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
