import { useMemo, useState } from 'react';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import type { ExpenseCategory } from '../types/splitly';
import { formatInr } from '../utils/math';
import { CategoryIcon } from './CategoryIcon';

interface Props {
  onOpenGroup: (groupId: string) => void;
}

const CATEGORIES: Array<'All' | ExpenseCategory> = [
  'All',
  'Food & Dining',
  'Travel',
  'Stay & Rent',
  'Shopping',
  'Entertainment',
  'Utilities',
  'Other',
];

export function ActivityView({ onOpenGroup }: Props) {
  const { activities, expenses, groups, members, restoreExpense } = useSplitlyStore();
  const [tab, setTab] = useState<'all' | 'expenses' | 'settlements' | 'deleted'>('all');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | ExpenseCategory>('All');
  const [groupFilter, setGroupFilter] = useState<string>('All');
  const [minAmt, setMinAmt] = useState('');
  const [maxAmt, setMaxAmt] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'amount-desc' | 'amount-asc'>('newest');
  const [history, setHistory] = useState<string[]>([]);

  const deletedExpenses = useMemo(() => expenses.filter((e) => e.deleted), [expenses]);
  const activeExpenses = useMemo(() => expenses.filter((e) => !e.deleted), [expenses]);

  const recordSearch = (term: string) => {
    const clean = term.trim();
    if (clean && !history.includes(clean)) {
      setHistory((prev) => [clean, ...prev].slice(0, 5));
    }
  };

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    const min = Number(minAmt) || 0;
    const max = Number(maxAmt) || Number.POSITIVE_INFINITY;

    const list = activeExpenses.filter((e) => {
      if (catFilter !== 'All' && e.category !== catFilter) return false;
      if (groupFilter !== 'All' && e.groupId !== groupFilter) return false;
      if (e.amountInr < min || e.amountInr > max) return false;
      if (q) {
        const gName = groups.find((g) => g.id === e.groupId)?.name ?? '';
        const mNames = e.payers
          .map((p) => members.find((m) => m.id === p.memberId)?.name ?? '')
          .join(' ');
        const hay = `${e.title} ${e.category} ${e.notes ?? ''} ${gName} ${mNames} ${e.date} ${e.amountInr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'amount-desc') sorted.sort((a, b) => b.amountInr - a.amountInr);
    else if (sortBy === 'amount-asc') sorted.sort((a, b) => a.amountInr - b.amountInr);
    else sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return sorted;
  }, [activeExpenses, search, catFilter, groupFilter, minAmt, maxAmt, sortBy, groups, members]);

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((a) => {
      if (tab === 'settlements' && a.type !== 'settlement') return false;
      if (groupFilter !== 'All' && a.groupId !== groupFilter) return false;
      if (q && !`${a.title} ${a.subtitle}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activities, tab, groupFilter, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Activity & Expense Search</h1>
          <p className="text-xs text-[#5C6670] dark:text-slate-400 mt-0.5">
            Unlimited search across groups, categories, amounts, and audit log with one-tap Restore
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            recordSearch(search);
          }}
          className="relative w-full sm:w-80"
        >
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onBlur={() => recordSearch(search)}
            placeholder="Search by title, member, group, date, amount..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#131C18] border border-[#DCE6E0] dark:border-[#24342D] text-xs outline-none focus:border-[#10B981]"
          />
        </form>
      </div>

      {/* Search History Chips */}
      {history.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[#5C6670]">Recent:</span>
          {history.map((h) => (
            <button
              key={h}
              onClick={() => setSearch(h)}
              className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#131C18] border border-[#E5ECE8] dark:border-[#24342D] font-semibold cursor-pointer"
            >
              {h}
            </button>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `Audit Log (${activities.length})` },
            { id: 'expenses', label: `Filter Expenses (${activeExpenses.length})` },
            { id: 'settlements', label: 'Settlements' },
            { id: 'deleted', label: `Deleted / Restore (${deletedExpenses.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition-colors ${
              tab === t.id
                ? 'bg-[#10B981] text-white border-[#10B981]'
                : 'bg-white dark:bg-[#131C18] text-[#4B5563] dark:text-slate-300 border-[#E5ECE8] dark:border-[#24342D]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Multi-Filter Bar when filtering expenses */}
      {tab === 'expenses' && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#131C18] border border-[#E5ECE8] dark:border-[#24342D] grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <div className="flex items-center gap-1.5 col-span-2 sm:col-span-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'All' | ExpenseCategory)}
              className="w-full px-2 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#24342D] bg-white dark:bg-[#18241F] font-semibold"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="px-2 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#24342D] bg-white dark:bg-[#18241F] font-semibold"
          >
            <option value="All">All Groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
          <input
            type="number"
            placeholder="Min ₹"
            value={minAmt}
            onChange={(e) => setMinAmt(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#24342D] bg-transparent"
          />
          <input
            type="number"
            placeholder="Max ₹"
            value={maxAmt}
            onChange={(e) => setMaxAmt(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#24342D] bg-transparent"
          />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-2 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#24342D] bg-white dark:bg-[#18241F] font-semibold"
          >
            <option value="newest">Newest first</option>
            <option value="amount-desc">Highest ₹ first</option>
            <option value="amount-asc">Lowest ₹ first</option>
          </select>
        </div>
      )}

      {tab === 'deleted' ? (
        <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] divide-y divide-[#EFF4F1] dark:divide-[#24342D]">
          {deletedExpenses.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5C6670]">
              No deleted expenses. Delete any unlocked expense to test one-tap Restore here.
            </div>
          ) : (
            deletedExpenses.map((exp) => {
              const g = groups.find((x) => x.id === exp.groupId);
              return (
                <div key={exp.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <CategoryIcon category={exp.category} size="sm" />
                    <div>
                      <div className="text-sm font-bold line-through opacity-75">{exp.title}</div>
                      <div className="text-xs text-[#5C6670]">{g?.name} · {formatInr(exp.amountInr)}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      void restoreExpense(exp.id);
                      toast.success(`Restored "${exp.title}"`);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#EAF8F0] hover:bg-[#D5F3E2] text-[#0B7B44] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restore
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : tab === 'expenses' ? (
        <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] divide-y divide-[#EFF4F1] dark:divide-[#24342D]">
          {filteredExpenses.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5C6670]">No matching expenses found.</div>
          ) : (
            filteredExpenses.map((exp) => {
              const g = groups.find((x) => x.id === exp.groupId);
              return (
                <div
                  key={exp.id}
                  onClick={() => onOpenGroup(exp.groupId)}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-[#FAFDFB] dark:hover:bg-[#18241F] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryIcon category={exp.category} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{exp.title}</div>
                      <div className="text-xs text-[#5C6670] truncate">
                        {g?.name} · {exp.category} · {exp.date} · {exp.splitMode}
                      </div>
                    </div>
                  </div>
                  <div className="text-sm font-extrabold tabular-nums shrink-0">
                    {formatInr(exp.amountInr)}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] divide-y divide-[#EFF4F1] dark:divide-[#24342D]">
          {filteredActivities.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5C6670]">No activity yet.</div>
          ) : (
            filteredActivities.map((act) => {
              const exp = act.expenseId ? expenses.find((e) => e.id === act.expenseId) : undefined;
              return (
                <div
                  key={act.id}
                  onClick={() => act.groupId && onOpenGroup(act.groupId)}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-[#FAFDFB] dark:hover:bg-[#18241F] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryIcon category={exp?.category ?? 'Other'} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{act.title}</div>
                      <div className="text-xs text-[#5C6670] truncate">{act.subtitle}</div>
                    </div>
                  </div>
                  {typeof act.amountDelta === 'number' && act.amountDelta !== 0 && (
                    <div
                      className={`text-sm font-extrabold tabular-nums shrink-0 ${
                        act.amountDelta > 0 ? 'text-[#0B7B44] dark:text-[#34D399]' : 'text-[#C92A1E] dark:text-rose-400'
                      }`}
                    >
                      {formatInr(act.amountDelta, true)}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
