import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Database,
  FolderPlus,
  Lightbulb,
  Pin,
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
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import type { ExpenseCategory } from '../types/splitly';
import { t } from '../utils/i18n';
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
  const {
    currentUserId,
    userProfile,
    groups,
    expenses,
    settlements,
    activities,
    locale,
    loadDemoData,
  } = useSplitlyStore();

  const [chartRange, setChartRange] = useState<'week' | 'all'>('week');
  const activeExpenses = useMemo(() => expenses.filter((e) => !e.deleted), [expenses]);
  const activeGroups = useMemo(() => groups.filter((g) => !g.archived), [groups]);

  const { totalYouOwe, totalYouAreOwed, groupNetMap, totalMySpend } = useMemo(() => {
    let owe = 0;
    let owed = 0;
    let mySpend = 0;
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
    for (const e of activeExpenses) {
      mySpend += e.splits.find((s) => s.memberId === currentUserId)?.amount ?? 0;
    }
    return {
      totalYouOwe: Math.round(owe),
      totalYouAreOwed: Math.round(owed),
      groupNetMap: map,
      totalMySpend: Math.round(mySpend),
    };
  }, [groups, activeExpenses, settlements, currentUserId]);

  const netBalance = totalYouAreOwed - totalYouOwe;

  const weeklyData = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const paidTotals = [0, 0, 0, 0, 0, 0, 0];
    const spentTotals = [0, 0, 0, 0, 0, 0, 0];
    for (const exp of activeExpenses) {
      const d = new Date(exp.date + 'T00:00:00');
      const dayIdx = (d.getDay() + 6) % 7;
      const myPaid = exp.payers.find((p) => p.memberId === currentUserId)?.amount ?? 0;
      const myShare = exp.splits.find((s) => s.memberId === currentUserId)?.amount ?? 0;
      if (chartRange === 'week') {
        paidTotals[dayIdx] += Math.round(myPaid);
        spentTotals[dayIdx] += Math.round(myShare);
      } else {
        paidTotals[dayIdx] += Math.round(exp.amountInr);
        spentTotals[dayIdx] += Math.round(myShare);
      }
    }
    return days.map((day, idx) => ({
      day,
      paid: paidTotals[idx],
      spent: spentTotals[idx],
      amount: spentTotals[idx],
    }));
  }, [activeExpenses, currentUserId, chartRange]);

  const sparkOwe = useMemo(
    () =>
      weeklyData.map((d, i) => ({
        v: Math.max(0, Math.round((totalYouOwe * (i + 1)) / 7) + (d.amount % 100)),
      })),
    [weeklyData, totalYouOwe]
  );

  const sparkOwed = useMemo(
    () =>
      weeklyData.map((d, i) => ({
        v: Math.max(0, Math.round((totalYouAreOwed * (i + 1)) / 7) + (d.amount % 120)),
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
      .slice(0, 5);
  }, [activeExpenses, currentUserId]);

  // Rule-based Smart Insight (zero paid AI)
  const smartInsight = useMemo(() => {
    for (const g of activeGroups) {
      const spent = activeExpenses.filter((e) => e.groupId === g.id).reduce((s, e) => s + e.amountInr, 0);
      const pct = g.budget > 0 ? Math.round((spent / g.budget) * 100) : 0;
      if (pct > 100) {
        return `${g.name} is over budget at ${pct}% (${formatInr(spent - g.budget)} over ${formatInr(g.budget)}).`;
      }
      if (pct >= 80) {
        return `${g.name} has reached ${pct}% of its ${formatInr(g.budget)} budget (${formatInr(
          Math.max(0, g.budget - spent)
        )} left).`;
      }
    }
    if (categoryData[0]) {
      return `Your top category is ${categoryData[0].name} at ${categoryData[0].pct}% (${formatInr(
        categoryData[0].value
      )}).`;
    }
    return null;
  }, [activeGroups, activeExpenses, categoryData]);

  const firstName = (userProfile?.name ?? 'there').split(/\s+/)[0];

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {t(locale, 'hello')}, {firstName}! <span aria-hidden="true">👋</span>
          </h1>
          <p className="text-sm text-[#5C6670] dark:text-slate-400 mt-0.5">
            {activeGroups.length === 0
              ? t(locale, 'tagline')
              : `${activeGroups.length} active group${activeGroups.length === 1 ? '' : 's'} · ${activeExpenses.length} expense${activeExpenses.length === 1 ? '' : 's'} · Live cloud sync`}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onOpenSettleUp()}
            className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#131C18] hover:bg-[#F9FBFA] border border-[#DCE6E0] dark:border-[#24342D] text-sm font-semibold shadow-2xs cursor-pointer transition-colors"
          >
            {t(locale, 'settleUp')}
          </button>
          <button
            onClick={() => onOpenAddExpense()}
            className="px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" /> {t(locale, 'addExpense')}
          </button>
        </div>
      </div>

      {/* Empty-Account Onboarding with explicit Load Demo Data option */}
      {groups.length === 0 && (
        <div className="bg-white dark:bg-[#131C18] rounded-3xl border border-[#CFE6D8] dark:border-[#24342D] p-6 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-[#10B981]">
              Fresh Cloud Account · Zero Fake Data
            </div>
            <h2 className="text-lg font-extrabold">Start splitting real bills or load sample demo data</h2>
            <p className="text-xs text-[#5C6670] dark:text-slate-400">
              Everything saves live to Firebase Realtime Database across your web browser and Android APK.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              onClick={async () => {
                await loadDemoData();
                toast.success('Demo groups, splits & live chat loaded into your cloud account!');
              }}
              className="px-4 py-2.5 rounded-xl bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Database className="w-4 h-4" /> {t(locale, 'loadDemo')}
            </button>
            <button
              onClick={onGoProfile}
              className="px-4 py-2.5 rounded-xl bg-[#F4F7F5] dark:bg-[#18241F] border border-[#DCE6E0] dark:border-[#24342D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#10B981]" /> Add Friends
            </button>
            <button
              onClick={onGoGroups}
              className="px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" /> Create Group
            </button>
          </div>
        </div>
      )}

      {/* Rule-Based Smart Insight Strip */}
      {smartInsight && (
        <div className="px-4 py-3 rounded-2xl bg-[#ECFDF3] dark:bg-[#10B981]/15 border border-[#C6F0D8] dark:border-[#10B981]/30 flex items-center gap-2.5 text-xs font-semibold text-[#0B7B44] dark:text-[#34D399]">
          <Lightbulb className="w-4 h-4 shrink-0" />
          <span>{smartInsight}</span>
        </div>
      )}

      {/* KPI Row: You Owe & You Are Owed */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#FFF3F1] dark:bg-rose-950/35 border border-[#FCDAD4] dark:border-rose-900/50 p-5 relative overflow-hidden">
          <div className="flex items-start justify-between relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#FFE2DD] dark:bg-rose-900/60 text-[#D93829] dark:text-rose-300 flex items-center justify-center">
                <ArrowUpRight className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#8A3A33] dark:text-rose-300">{t(locale, 'youOwe')}</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-[#C92A1E] dark:text-rose-400 tabular-nums mt-0.5">
                  {totalYouOwe > 0 ? `-${formatInr(totalYouOwe)}` : '₹0'}
                </div>
              </div>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/80 dark:bg-black/30 text-[#C92A1E] dark:text-rose-300">
              {totalYouOwe === 0 ? 'All clear' : 'Payable'}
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

        <div className="rounded-2xl bg-[#ECFDF3] dark:bg-[#10B981]/15 border border-[#C6F0D8] dark:border-[#10B981]/30 p-5 relative overflow-hidden">
          <div className="flex items-start justify-between relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#D3F5E1] dark:bg-[#10B981]/30 text-[#0F9D58] dark:text-[#34D399] flex items-center justify-center">
                <ArrowDownLeft className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#1B6B45] dark:text-[#34D399]">{t(locale, 'youAreOwed')}</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-[#0B7B44] dark:text-[#34D399] tabular-nums mt-0.5">
                  {totalYouAreOwed > 0 ? `+${formatInr(totalYouAreOwed)}` : '₹0'}
                </div>
              </div>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/80 dark:bg-black/30 text-[#0B7B44] dark:text-[#34D399]">
              {totalYouAreOwed === 0 ? 'Settled' : 'Receivable'}
            </span>
          </div>
          <div className="h-14 mt-2 -mx-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sparkOwed}>
                <defs>
                  <linearGradient id="owedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#10B981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="v" stroke="#10B981" strokeWidth={2} fill="url(#owedGrad)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold">{t(locale, 'weeklySpending')}</h2>
              <p className="text-xs text-[#5C6670] dark:text-slate-400">
                {chartRange === 'week' ? 'Your personal share by weekday' : 'Total group spend by weekday'}
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-[#F1F5F3] dark:bg-[#18241F] p-0.5 text-xs font-semibold">
              <button
                onClick={() => setChartRange('week')}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  chartRange === 'week' ? 'bg-white dark:bg-[#131C18] shadow-2xs' : 'text-[#5C6670]'
                }`}
              >
                My Share
              </button>
              <button
                onClick={() => setChartRange('all')}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  chartRange === 'all' ? 'bg-white dark:bg-[#131C18] shadow-2xs' : 'text-[#5C6670]'
                }`}
              >
                Group Total
              </button>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barGap={4}>
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#6B7280', fontSize: 12 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9CA3AF', fontSize: 11 }} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)} />
                <Tooltip
                  formatter={(value, name) => [
                    `₹${Number(value).toLocaleString('en-IN')}`,
                    name === 'paid' ? (chartRange === 'week' ? 'You Paid' : 'Group Total') : 'Your Share',
                  ]}
                />
                <Bar dataKey="paid" fill="#10B981" radius={[6, 6, 3, 3]} maxBarSize={18} />
                <Bar dataKey="spent" fill="#EF4444" radius={[6, 6, 3, 3]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center justify-between pt-3 mt-1 border-t border-[#EFF4F1] dark:border-[#24342D] text-xs">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#374151] dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                {chartRange === 'week' ? 'You Paid' : 'Group Paid'}
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#374151] dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]" />
                Your Share
              </span>
            </div>
            <span className="text-[11px] font-bold text-[#0B7B44] dark:text-[#34D399] tabular-nums">
              {formatInr(totalMySpend)} total share
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 grid grid-cols-1 gap-4">
          {/* Circular Ring Donut + Per-Category Progress Bars */}
          <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h2 className="text-base font-bold">Expense by Category</h2>
                <p className="text-xs text-[#5C6670] dark:text-slate-400 tabular-nums">
                  {formatInr(totalMySpend)} total spent
                </p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#F4F7F5] dark:bg-[#18241F] text-[#5C6670] dark:text-slate-300">
                {categoryData.length} categories
              </span>
            </div>
            {categoryData.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B7280]">
                Circular category breakdown will appear after your first expense.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="h-44 w-full relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={50}
                        outerRadius={76}
                        paddingAngle={3}
                        cornerRadius={6}
                        stroke="none"
                        isAnimationActive={false}
                      >
                        {categoryData.map((c) => (
                          <Cell key={c.name} fill={c.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      Total
                    </span>
                    <span className="text-base font-extrabold tabular-nums">
                      {formatInr(totalMySpend)}
                    </span>
                  </div>
                </div>

                {/* Per-Category Colored Horizontal Progress Bar Rows */}
                <div className="space-y-2.5">
                  {categoryData.map((cat) => (
                    <div key={cat.name} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <CategoryIcon category={cat.name} size="sm" />
                          <span className="font-bold truncate">{cat.name}</span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                          <span className="text-[11px] font-semibold text-[#5C6670] dark:text-slate-400">
                            {cat.pct}%
                          </span>
                          <span className="font-extrabold">{formatInr(cat.value)}</span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#EFF4F1] dark:bg-[#1E2C26] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(4, cat.pct)}%`, backgroundColor: cat.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 shadow-2xs flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-[#5C6670] dark:text-slate-400">{t(locale, 'netBalance')}</div>
              <div className={`text-3xl font-extrabold tabular-nums mt-1 ${netBalance >= 0 ? 'text-[#0B7B44] dark:text-[#34D399]' : 'text-[#C92A1E] dark:text-rose-400'}`}>
                {formatInr(netBalance, true)}
              </div>
              <div className={`inline-flex items-center gap-1.5 mt-2.5 px-3 py-1 rounded-full text-xs font-semibold ${netBalance > 0 ? 'bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399]' : netBalance < 0 ? 'bg-[#FFF1EF] text-[#C92A1E]' : 'bg-[#F1F5F3] dark:bg-[#18241F] text-[#4B5563]'}`}>
                {netBalance > 0 ? t(locale, 'inCredit') : netBalance < 0 ? t(locale, 'oweOverall') : t(locale, 'allSettled')}
              </div>
            </div>
            <div className="w-14 h-14 rounded-2xl bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#10B981] flex items-center justify-center shrink-0">
              <TrendingUp className="w-7 h-7" />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold">Pinned & Active Groups</h2>
            <button onClick={onGoGroups} className="text-xs font-semibold text-[#10B981] cursor-pointer">
              + Manage
            </button>
          </div>
          {activeGroups.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6B7280]">No active groups yet.</div>
          ) : (
            <div className="space-y-2.5">
              {activeGroups.map((g) => {
                const gExp = activeExpenses.filter((e) => e.groupId === g.id);
                const spent = gExp.reduce((s, e) => s + e.amountInr, 0);
                const pct = g.budget > 0 ? Math.min(100, Math.round((spent / g.budget) * 100)) : 0;
                const bal = groupNetMap[g.id] ?? 0;
                return (
                  <button
                    key={g.id}
                    onClick={() => onOpenGroup(g.id)}
                    className="w-full text-left p-3.5 rounded-xl border border-[#E5ECE8] dark:border-[#24342D] hover:border-[#10B981]/50 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xl">{g.emoji}</span>
                        <div>
                          <div className="text-sm font-bold group-hover:text-[#10B981] flex items-center gap-1.5">
                            {g.name}
                            {g.pinned && <Pin className="w-3 h-3 text-[#10B981]" />}
                          </div>
                          <div className="text-[11px] text-[#5C6670] dark:text-slate-400">
                            {g.memberIds.length} Members · {g.type}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-sm font-bold tabular-nums ${bal > 0 ? 'text-[#0B7B44] dark:text-[#34D399]' : bal < 0 ? 'text-[#C92A1E] dark:text-rose-400' : 'text-[#6B7280]'}`}>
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

        <div className="lg:col-span-7 bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold">{t(locale, 'recentActivity')}</h2>
            <button onClick={onSeeAllActivity} className="text-xs font-semibold text-[#10B981] inline-flex items-center gap-1 cursor-pointer">
              See All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {activities.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6B7280]">No recent activity yet.</div>
          ) : (
            <div className="divide-y divide-[#EFF4F1] dark:divide-[#24342D]">
              {activities.slice(0, 5).map((act) => {
                const exp = act.expenseId ? expenses.find((e) => e.id === act.expenseId) : undefined;
                return (
                  <div
                    key={act.id}
                    onClick={() => act.groupId && onOpenGroup(act.groupId)}
                    className="py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#FAFDFB] dark:hover:bg-[#18241F] -mx-2 px-2 rounded-lg"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CategoryIcon category={exp?.category ?? 'Other'} size="sm" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{act.title}</div>
                        <div className="text-xs text-[#5C6670] dark:text-slate-400 truncate">{act.subtitle}</div>
                      </div>
                    </div>
                    {typeof act.amountDelta === 'number' && act.amountDelta !== 0 && (
                      <div className={`text-sm font-bold tabular-nums shrink-0 ${act.amountDelta > 0 ? 'text-[#0B7B44] dark:text-[#34D399]' : 'text-[#C92A1E] dark:text-rose-400'}`}>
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
