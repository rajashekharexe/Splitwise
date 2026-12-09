import { useMemo, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import { formatInr } from '../utils/math';
import { CategoryIcon } from './CategoryIcon';

interface Props {
  onOpenGroup: (groupId: string) => void;
}

export function ActivityView({ onOpenGroup }: Props) {
  const { activities, expenses, groups, restoreExpense } = useSplitlyStore();
  const [filter, setFilter] = useState<'all' | 'expenses' | 'settlements' | 'deleted'>('all');
  const [search, setSearch] = useState('');

  const deletedExpenses = useMemo(() => expenses.filter((e) => e.deleted), [expenses]);

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((a) => {
      if (filter === 'expenses' && a.type !== 'expense_added') return false;
      if (filter === 'settlements' && a.type !== 'settlement') return false;
      if (q && !`${a.title} ${a.subtitle}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activities, filter, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#111827]">Activity & Search</h1>
          <p className="text-xs text-[#5C6670] mt-0.5">
            Pro global expense search + full audit trail with 1-click Restore
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search all expenses, payments..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#DCE6E0] text-xs outline-none focus:border-[#0F9D58]"
          />
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `All (${activities.length})` },
            { id: 'expenses', label: 'Expenses' },
            { id: 'settlements', label: 'Settlements' },
            { id: 'deleted', label: `Deleted / Restore (${deletedExpenses.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition-colors ${
              filter === tab.id
                ? 'bg-[#0F9D58] text-white border-[#0F9D58]'
                : 'bg-white text-[#4B5563] border-[#E5ECE8] hover:border-[#0F9D58]/40'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filter === 'deleted' ? (
        <div className="bg-white rounded-2xl border border-[#E5ECE8] divide-y divide-[#EFF4F1]">
          {deletedExpenses.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5C6670]">
              No deleted expenses. Delete any unlocked expense to test instant Undelete here.
            </div>
          ) : (
            deletedExpenses.map((exp) => {
              const g = groups.find((x) => x.id === exp.groupId);
              return (
                <div key={exp.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <CategoryIcon category={exp.category} size="sm" />
                    <div>
                      <div className="text-sm font-bold text-[#111827] line-through opacity-75">
                        {exp.title}
                      </div>
                      <div className="text-xs text-[#5C6670]">
                        {g?.name} · {formatInr(exp.amountInr)}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      restoreExpense(exp.id);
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
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5ECE8] divide-y divide-[#EFF4F1]">
          {filteredActivities.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5C6670]">No matching activity found.</div>
          ) : (
            filteredActivities.map((act) => {
              const exp = act.expenseId ? expenses.find((e) => e.id === act.expenseId) : undefined;
              return (
                <div
                  key={act.id}
                  onClick={() => act.groupId && onOpenGroup(act.groupId)}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-[#FAFDFB] cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryIcon category={exp?.category ?? 'Other'} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#111827] truncate">{act.title}</div>
                      <div className="text-xs text-[#5C6670] truncate">{act.subtitle}</div>
                    </div>
                  </div>
                  {typeof act.amountDelta === 'number' && act.amountDelta !== 0 && (
                    <div
                      className={`text-sm font-extrabold tabular-nums shrink-0 ${
                        act.amountDelta > 0 ? 'text-[#0B7B44]' : 'text-[#C92A1E]'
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
