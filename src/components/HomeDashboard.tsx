import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  FolderPlus,
  Plus,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSplitlyStore } from '../store/useSplitlyStore';
import type { ExpenseCategory } from '../types/splitly';
import {
  CATEGORY_COLORS,
  computeNetBalances,
  formatInr,
} from '../utils/math';
import { CategoryIcon } from './CategoryIcon';

interface Props {
  onOpenGroup: (groupId: string) => void;
  onGoGroups: () => void;
  onGoProfile: () => void;
  onSeeAllActivity: () => void;
  onOpenAddExpense: (groupId?: string) => void;
  onOpenSettleUp: (groupId?: string) => void;
}

export function HomeDashboard({
  onOpenGroup,
  onGoGroups,
  onGoProfile,
  onSeeAllActivity,
  onOpenAddExpense,
  onOpenSettleUp,
}: Props) {
  const { currentUserId, userProfile, groups, expenses, settlements, activities } = useSplitlyStore();
  const [chartRange, setChartRange] = useState<'week' | 'all'>('week');

  const activeExpenses = useMemo(() => expenses.filter((e) => !e.deleted), [expenses]);

  const { totalYouOwe, totalYouAreOwed, groupNetMap } = useMemo(() => {
    let owe = 0;
    let owed = 0;
    const map: Record<string, number> = {};
    for (const g of groups) {
      const gExp = activeExpenses.filter((e) => e.groupId === g.id);
      const gSet = settlements.filter((s) => s.groupId === g.id);
      const balances = computeNetBalances(gExp, gSet, g.memberIds);
      const myBal = balances[currentUserId] ?? 0;
      map[g.id] = myBal;
      if (myBal < 0) owe += Math.abs(myBal);
      else if (myBal > 0) owed += myBal;
    }
    return { totalYouOwe: Math.round(owe), totalYouAreOwed: Math.round(owed), groupNetMap: map };
  }, [groups, activeExpenses, settlements, currentUserId]);

  const netBalance = totalYouAreOwed - totalYouOwe;

  const weeklyData = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const totals = [0, 0, 0, 0, 0, 0, 0];
    for (const exp of activeExpenses) {
      const d = new Date(exp.date + 'T00:00:00');
      const dayIdx = (d.getDay() + 6) % 7;
      const myShare = exp.splits.find((s) => s.memberId === currentUserId)?.amount ?? 0;
      totals[dayIdx] += Math.round(chartRange === 'week' ? myShare : exp.amountInr);
    }
    const maxVal = Math.max(...totals, 1);
    return days.map((day, idx) => ({
      day,
      amount: totals[idx],
      highlight: totals[idx] > 0 && totals[idx] >= maxVal * 0.75,
    }));
  }, [activeExpenses, currentUserId, chartRange]);

  const sparkOwe = useMemo(
    () =>
      weeklyData.map((d, i) => ({
        v: Math.max(0, Math.round((totalYouOwe * (i + 1)) / 7) + (d.amount % 120)),
      })),
    [weeklyData, totalYouOwe]
  );

  const sparkOwed = useMemo(
    () =>
      weeklyData.map((d, i) => ({
        v: Math.max(0, Math.round((totalYouAreOwed * (i + 1)) / 7) + (d.amount % 150)),
      })),
    [weeklyData, totalYouAreOwed]
  );

  const categoryData = useMemo(() => {
    const byCat: Partial<Record<ExpenseCategory, number>> = {};
    let sum = 0;
    for (const exp of activeExpenses) {
      const myShare = exp.splits.find((s) => s.memberId === currentUserId)?.amount ?? 0;
      if (myShare <= 0) continue;
      byCat[exp.category] = (byCat[exp.category] ?? 0) + myShare;
      sum += myShare;
    }
    return Object.entries(byCat)
      .map(([name, value]) => ({
        name: name as ExpenseCategory,
        value: Math.round(value),
        pct: sum > 0 ? Math.round((value / sum) * 100) : 0,
        color: CATEGORY_COLORS[name as ExpenseCategory] ?? '#64748B',
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 4);
  }, [activeExpenses, currentUserId]);

  const firstName = (userProfile?.name ?? 'there').split(/\s+/)[0];

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Hello, {firstName}! <span aria-hidden="true">👋</span>
          </h1>
          <p className="text-sm text-[#5C6670] mt-0.5">
            {groups.length === 0
              ? 'Your cloud workspace is ready—create a group to start splitting.'
              : `Live cloud overview across ${groups.length} group${groups.length === 1 ? '' : 's'} & ${activeExpenses.length} expense${activeExpenses.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onOpenSettleUp()}
            className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#F9FBFA] text-[#111827] border border-[#DCE6E0] text-sm font-semibold shadow-2xs cursor-pointer transition-colors"
          >
            Settle Up
          </button>
          <button
            onClick={() => onOpenAddExpense()}
            className="px-4 py-2.5 rounded-xl bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-sm font-semibold shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Expense
          </button>
        </div>
      </div>

      {/* Onboarding Banner for brand-new zero-data accounts */}
      {groups.length === 0 && (
        <div className="bg-white rounded-3xl border border-[#CFE6D8] p-6 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-[#0F9D58]">
              Fresh Cloud Account
            </div>
            <h2 className="text-lg font-extrabold text-[#111827]">
              Start tracking real expenses in 2 quick steps
            </h2>
            <p className="text-xs text-[#5C6670]">
              Add your friends and create your first group—every split, chat message, poll, and receipt syncs live to Firebase Firestore.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              onClick={onGoProfile}
              className="px-4 py-2.5 rounded-xl bg-[#F4F7F5] hover:bg-[#E7EFEA] text-[#111827] border border-[#DCE6E0] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#0F9D58]" /> Add Friends
            </button>
            <button
              onClick={onGoGroups}
              className="px-4 py-2.5 rounded-xl bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" /> Create First Group
            </button>
          </div>
        </div>
      )}

      {/* KPI Row: You Owe & You Are Owed */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#FFF3F1] border border-[#FCDAD4] p-5 relative overflow-hidden">
          <div className="flex items-start justify-between relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#FFE2DD] text-[#D93829] flex items-center justify-center">
                <ArrowUpRight className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#8A3A33]">You owe</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-[#C92A1E] tabular-nums mt-0.5">
                  {formatInr(totalYouOwe)}
                </div>
              </div>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/80 text-[#C92A1E]">
              {totalYouOwe === 0 ? 'All clear' : 'Due'}
            </span>
          </div>
          <div className="h-14 mt-2 -mx-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sparkOwe}>
                <defs>
                  <linearGradient id="oweGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#EF4444" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#EF4444" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="v" stroke="#E5483B" strokeWidth={2} fill="url(#oweGrad)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-[#ECFDF3] border border-[#C6F0D8] p-5 relative overflow-hidden">
          <div className="flex items-start justify-between relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#D3F5E1] text-[#0F9D58] flex items-center justify-center">
                <ArrowDownLeft className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#1B6B45]">You are owed</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-[#0B7B44] tabular-nums mt-0.5">
                  {formatInr(totalYouAreOwed)}
                </div>
              </div>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/80 text-[#0B7B44]">
              {totalYouAreOwed === 0 ? 'Settled' : 'Collectable'}
            </span>
          </div>
          <div className="h-14 mt-2 -mx-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sparkOwed}>
                <defs>
                  <linearGradient id="owedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0F9D58" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#0F9D58" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="v" stroke="#0F9D58" strokeWidth={2} fill="url(#owedGrad)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5ECE8] p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#111827]">Your Weekly Spending</h2>
              <p className="text-xs text-[#5C6670]">
                {chartRange === 'week' ? 'Your personal share by weekday' : 'Total group spend by weekday'}
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-[#F1F5F3] p-0.5 text-xs font-semibold">
              <button
                onClick={() => setChartRange('week')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  chartRange === 'week' ? 'bg-white text-[#111827] shadow-2xs' : 'text-[#5C6670]'
                }`}
              >
                My Share
              </button>
              <button
                onClick={() => setChartRange('all')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  chartRange === 'all' ? 'bg-white text-[#111827] shadow-2xs' : 'text-[#5C6670]'
                }`}
              >
                Group Total
              </button>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#6B7280', fontSize: 12, fontWeight: 500 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9CA3AF', fontSize: 11 }} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)} />
                <Tooltip
                  cursor={{ fill: '#F3F8F5' }}
                  formatter={(value) => [`₹${Number(value).toLocaleString('en-IN')}`, 'Spent']}
                  contentStyle={{ borderRadius: 12, border: '1px solid #E5ECE8', fontSize: 12 }}
                />
                <Bar dataKey="amount" radius={[8, 8, 4, 4]} maxBarSize={36}>
                  {weeklyData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.highlight ? '#0F9D58' : '#7ADBA8'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
          <div className="bg-white rounded-2xl border border-[#E5ECE8] p-5 shadow-2xs">
            <h2 className="text-base font-bold text-[#111827] mb-3">Top Category</h2>
            {categoryData.length === 0 ? (
              <div className="py-7 text-center text-xs text-[#6B7280]">
                Category breakdown will appear here after your first expense.
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <div className="w-28 h-28 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={30} outerRadius={50} paddingAngle={3} stroke="none" isAnimationActive={false}>
                        {categoryData.map((c) => (
                          <Cell key={c.name} fill={c.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex-1 space-y-2 text-xs">
                  {categoryData.map((cat) => (
                    <div key={cat.name} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-[#374151] font-medium truncate">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                        <span className="truncate">{cat.name}</span>
                      </span>
                      <span className="font-bold text-[#111827] tabular-nums">{cat.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#E5ECE8] p-5 shadow-2xs flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-[#5C6670]">Net Balance</div>
              <div className={`text-3xl font-extrabold tabular-nums mt-1 ${netBalance >= 0 ? 'text-[#0B7B44]' : 'text-[#C92A1E]'}`}>
                {formatInr(Math.abs(netBalance))}
              </div>
              <div className={`inline-flex items-center gap-1.5 mt-2.5 px-3 py-1 rounded-full text-xs font-semibold ${netBalance > 0 ? 'bg-[#EAF8F0] text-[#0B7B44]' : netBalance < 0 ? 'bg-[#FFF1EF] text-[#C92A1E]' : 'bg-[#F1F5F3] text-[#4B5563]'}`}>
                {netBalance > 0 ? "You're in credit! 🎉" : netBalance < 0 ? 'You owe overall' : 'All settled up ✓'}
              </div>
            </div>
            <div className="w-14 h-14 rounded-2xl bg-[#EAF8F0] text-[#0F9D58] flex items-center justify-center shrink-0">
              <TrendingUp className="w-7 h-7" />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Groups + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E5ECE8] p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#111827]">Your Groups</h2>
            <button onClick={onGoGroups} className="text-xs font-semibold text-[#0F9D58] cursor-pointer">
              + Manage
            </button>
          </div>
          {groups.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6B7280] space-y-2">
              <p>No groups yet.</p>
              <button
                onClick={onGoGroups}
                className="px-3.5 py-2 rounded-xl bg-[#EAF8F0] text-[#0B7B44] font-bold cursor-pointer"
              >
                + Create Group
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {groups.map((g) => {
                const gExp = activeExpenses.filter((e) => e.groupId === g.id);
                const spent = gExp.reduce((s, e) => s + e.amountInr, 0);
                const pct = g.budget > 0 ? Math.min(100, Math.round((spent / g.budget) * 100)) : 0;
                const bal = groupNetMap[g.id] ?? 0;
                return (
                  <button
                    key={g.id}
                    onClick={() => onOpenGroup(g.id)}
                    className="w-full text-left p-3.5 rounded-xl border border-[#E5ECE8] hover:border-[#0F9D58]/50 hover:bg-[#FAFDFB] transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xl">{g.emoji}</span>
                        <div>
                          <div className="text-sm font-bold text-[#111827] group-hover:text-[#0F9D58]">{g.name}</div>
                          <div className="text-[11px] text-[#5C6670]">{g.memberIds.length} Members · {g.type}</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-sm font-bold tabular-nums ${bal > 0 ? 'text-[#0B7B44]' : bal < 0 ? 'text-[#C92A1E]' : 'text-[#6B7280]'}`}>
                          {bal === 0 ? 'Settled' : formatInr(bal, true)}
                        </div>
                        <div className="text-[11px] text-[#5C6670] tabular-nums">
                          {pct}% of ₹{g.budget.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5ECE8] p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#111827]">Recent Activity</h2>
            <button onClick={onSeeAllActivity} className="text-xs font-semibold text-[#0F9D58] inline-flex items-center gap-1 cursor-pointer">
              See All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {activities.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6B7280]">
              No activity yet—expenses, settlements, and group events appear here in real time.
            </div>
          ) : (
            <div className="divide-y divide-[#EFF4F1]">
              {activities.slice(0, 5).map((act) => {
                const exp = act.expenseId ? expenses.find((e) => e.id === act.expenseId) : undefined;
                return (
                  <div
                    key={act.id}
                    onClick={() => act.groupId && onOpenGroup(act.groupId)}
                    className="py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#FAFDFB] -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CategoryIcon category={exp?.category ?? 'Other'} size="sm" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#111827] truncate">{act.title}</div>
                        <div className="text-xs text-[#5C6670] truncate">{act.subtitle}</div>
                      </div>
                    </div>
                    {typeof act.amountDelta === 'number' && act.amountDelta !== 0 && (
                      <div className={`text-sm font-bold tabular-nums shrink-0 ${act.amountDelta > 0 ? 'text-[#0B7B44]' : 'text-[#C92A1E]'}`}>
                        {formatInr(act.amountDelta, true)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
