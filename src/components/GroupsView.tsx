import { useMemo, useState } from 'react';
import {
  BarChart3,
  Lock,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import {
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
import type { DebtEdge, ExpenseCategory, Group } from '../types/splitly';
import {
  CATEGORY_COLORS,
  computeNetBalances,
  formatInr,
  getUserExpenseDelta,
} from '../utils/math';
import { BalancesSimplifyPanel } from './BalancesSimplifyPanel';
import { CategoryIcon, MemberAvatar } from './CategoryIcon';
import { CoverBanner } from './CoverBanner';
import { GroupChatTab } from './GroupChatTab';

interface Props {
  selectedGroupId: string;
  onSelectGroup: (id: string) => void;
  onOpenAddExpense: (groupId: string) => void;
  onOpenSettleUp: (groupId: string, edge?: DebtEdge) => void;
}

type GroupTab = 'expenses' | 'chat' | 'balances' | 'analytics';

export function GroupsView({
  selectedGroupId,
  onSelectGroup,
  onOpenAddExpense,
  onOpenSettleUp,
}: Props) {
  const {
    currentUserId,
    members,
    groups,
    expenses,
    settlements,
    addGroup,
    addFriend,
    updateGroup,
    softDeleteExpense,
    toggleExpenseLock,
    addExpenseComment,
  } = useSplitlyStore();

  const [tab, setTab] = useState<GroupTab>('expenses');
  const [inspectExpenseId, setInspectExpenseId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);

  // New group form state
  const [ngName, setNgName] = useState('');
  const [ngType, setNgType] = useState<Group['type']>('Trip Group');
  const [ngBudget, setNgBudget] = useState('15000');
  const [ngMembers, setNgMembers] = useState<string[]>([]);
  const [inlineFriendName, setInlineFriendName] = useState('');
  const [inlineFriendUpi, setInlineFriendUpi] = useState('');

  const activeGroup = groups.find((g) => g.id === selectedGroupId) ?? groups[0];
  const activeExpenses = useMemo(
    () =>
      expenses.filter((e) => e.groupId === activeGroup?.id && !e.deleted),
    [expenses, activeGroup]
  );
  const gSettlements = useMemo(
    () => settlements.filter((s) => s.groupId === activeGroup?.id),
    [settlements, activeGroup]
  );

  const memberById = (id: string) => members.find((m) => m.id === id);

  const { totalSpent, myOwe, myOwed, budgetPct, categoryBreakdown, memberCompare } = useMemo(() => {
    if (!activeGroup) {
      return { totalSpent: 0, myOwe: 0, myOwed: 0, budgetPct: 0, categoryBreakdown: [], memberCompare: [] };
    }
    const spent = activeExpenses.reduce((s, e) => s + e.amountInr, 0);
    const balances = computeNetBalances(activeExpenses, gSettlements, activeGroup.memberIds);
    const myBal = balances[currentUserId] ?? 0;

    // Also compute raw positive/negative splits for clear Template Screen 2 readout
    let owe = 0;
    let owed = 0;
    if (myBal < 0) owe = Math.abs(myBal);
    else owed = myBal;

    const byCat: Partial<Record<ExpenseCategory, number>> = {};
    const paidByM: Record<string, number> = {};
    const shareByM: Record<string, number> = {};
    activeGroup.memberIds.forEach((id) => {
      paidByM[id] = 0;
      shareByM[id] = 0;
    });

    for (const e of activeExpenses) {
      byCat[e.category] = (byCat[e.category] ?? 0) + e.amountInr;
      e.payers.forEach((p) => (paidByM[p.memberId] = (paidByM[p.memberId] ?? 0) + p.amount));
      e.splits.forEach((sp) => (shareByM[sp.memberId] = (shareByM[sp.memberId] ?? 0) + sp.amount));
    }

    const catArr = Object.entries(byCat)
      .map(([name, value]) => ({
        name: name as ExpenseCategory,
        value: Math.round(value),
        color: CATEGORY_COLORS[name as ExpenseCategory] ?? '#64748B',
      }))
      .sort((a, b) => b.value - a.value);

    const memArr = activeGroup.memberIds.map((id) => ({
      name: memberById(id)?.name ?? id,
      Paid: Math.round(paidByM[id] ?? 0),
      Share: Math.round(shareByM[id] ?? 0),
    }));

    return {
      totalSpent: Math.round(spent),
      myOwe: Math.round(owe),
      myOwed: Math.round(owed),
      budgetPct: activeGroup.budget > 0 ? Math.min(100, Math.round((spent / activeGroup.budget) * 100)) : 0,
      categoryBreakdown: catArr,
      memberCompare: memArr,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroup, activeExpenses, gSettlements, currentUserId, members]);

  const inspectedExpense = inspectExpenseId
    ? expenses.find((e) => e.id === inspectExpenseId)
    : undefined;

  const handleQuickAddInlineFriend = async () => {
    if (!inlineFriendName.trim()) return;
    const f = await addFriend(inlineFriendName, '', inlineFriendUpi);
    setNgMembers((prev) => Array.from(new Set([...prev, currentUserId, f.id])));
    setInlineFriendName('');
    setInlineFriendUpi('');
    toast.success(`Added ${f.name}`);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ngName.trim()) return;
    const selectedIds = Array.from(new Set([currentUserId, ...ngMembers]));
    const created = await addGroup({
      name: ngName.trim(),
      type: ngType,
      emoji: ngType === 'Trip Group' ? '✈️' : ngType === 'Home & Flat' ? '🏠' : '🎉',
      coverPreset: ngType === 'Trip Group' ? 'goa-beach' : ngType === 'Home & Flat' ? 'city-flat' : 'mountain-trip',
      memberIds: selectedIds,
      budget: Math.max(500, Number(ngBudget) || 10000),
      simplifyDebts: true,
      defaultSplitMode: 'percentage',
    });
    onSelectGroup(created.id);
    setNewGroupOpen(false);
    setNgName('');
    toast.success(`Group "${created.name}" synced to Firebase!`);
  };

  const renderNewGroupModal = () =>
    newGroupOpen && (
      <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
        <form
          onSubmit={handleCreateGroup}
          className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl border border-[#DCE6E0] space-y-4 my-auto"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">Create New Group</h3>
            <button type="button" onClick={() => setNewGroupOpen(false)} className="cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
          <input
            value={ngName}
            onChange={(e) => setNgName(e.target.value)}
            placeholder="Group name (e.g. Goa Trip, Flat 402)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE6E0] text-sm outline-none focus:border-[#0F9D58]"
            required
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={ngType}
              onChange={(e) => setNgType(e.target.value as Group['type'])}
              className="px-3 py-2 rounded-xl border border-[#DCE6E0] text-xs font-semibold"
            >
              <option value="Trip Group">Trip Group</option>
              <option value="Home & Flat">Home & Flat</option>
              <option value="Friends">Friends</option>
              <option value="Couple">Couple</option>
              <option value="Event">Event</option>
            </select>
            <input
              type="number"
              min={500}
              value={ngBudget}
              onChange={(e) => setNgBudget(e.target.value)}
              placeholder="Budget ₹"
              className="px-3 py-2 rounded-xl border border-[#DCE6E0] text-xs font-bold"
            />
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#5C6670]">Group Members</div>
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => {
                const isSelf = m.id === currentUserId;
                const sel = isSelf || ngMembers.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isSelf}
                    onClick={() =>
                      setNgMembers((prev) =>
                        sel ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                      )
                    }
                    className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                      sel ? 'bg-[#0F9D58] text-white border-[#0F9D58]' : 'bg-white border-[#DCE6E0]'
                    }`}
                  >
                    {m.name} {isSelf ? '(You)' : ''}
                  </button>
                );
              })}
            </div>
            {/* Inline Quick Add Friend */}
            <div className="flex gap-1.5 pt-1">
              <input
                value={inlineFriendName}
                onChange={(e) => setInlineFriendName(e.target.value)}
                placeholder="Quick add friend name..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-[#DCE6E0] text-xs outline-none focus:border-[#0F9D58]"
              />
              <input
                value={inlineFriendUpi}
                onChange={(e) => setInlineFriendUpi(e.target.value)}
                placeholder="UPI (optional)"
                className="w-28 px-2.5 py-1.5 rounded-lg border border-[#DCE6E0] text-xs outline-none focus:border-[#0F9D58]"
              />
              <button
                type="button"
                onClick={() => void handleQuickAddInlineFriend()}
                className="px-2.5 py-1.5 rounded-lg bg-[#EAF8F0] text-[#0B7B44] text-xs font-bold cursor-pointer shrink-0"
              >
                + Add
              </button>
            </div>
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-sm font-bold cursor-pointer"
          >
            Create Group
          </button>
        </form>
      </div>
    );

  if (!activeGroup) {
    return (
      <div className="bg-white rounded-3xl border border-[#E5ECE8] p-10 text-center space-y-4">
        <div className="text-4xl">✈️</div>
        <h2 className="text-xl font-extrabold text-[#111827]">Create your first Splitly Group</h2>
        <p className="text-sm text-[#5C6670] max-w-md mx-auto">
          Add friends, set a group budget, split bills by custom percentages, chat, run live polls, and settle with UPI QR—synced live in Firebase Firestore.
        </p>
        <button
          onClick={() => setNewGroupOpen(true)}
          className="px-6 py-3 rounded-2xl bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Create New Group
        </button>
        {renderNewGroupModal()}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Group Selector Pills + Create Group */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {groups.map((g) => (
            <button
              key={g.id}
              onClick={() => onSelectGroup(g.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border whitespace-nowrap transition-all cursor-pointer ${
                g.id === activeGroup.id
                  ? 'bg-[#0F9D58] text-white border-[#0F9D58] shadow-xs'
                  : 'bg-white text-[#374151] border-[#E5ECE8] hover:border-[#0F9D58]/40'
              }`}
            >
              {g.emoji} {g.name}
            </button>
          ))}
        </div>
        <button
          onClick={() => setNewGroupOpen(true)}
          className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F7FAF8] text-[#0B7B44] border border-[#CFE6D8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> New Group
        </button>
      </div>

      {/* Group Details Hero Card (Template Screen 2) */}
      <div className="bg-white rounded-3xl border border-[#E5ECE8] p-5 shadow-2xs space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#EAF8F0] flex items-center justify-center text-2xl">
              {activeGroup.emoji}
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#111827]">
                {activeGroup.name} {activeGroup.emoji}
              </h1>
              <div className="text-xs text-[#5C6670]">
                {activeGroup.memberIds.length} Members · {activeGroup.type}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex -space-x-2 mr-1">
              {activeGroup.memberIds.slice(0, 5).map((id) => (
                <div key={id} className="ring-2 ring-white rounded-full">
                  <MemberAvatar member={memberById(id)} size="xs" />
                </div>
              ))}
            </div>
            <button
              onClick={() => onOpenSettleUp(activeGroup.id)}
              className="px-3.5 py-2 rounded-xl bg-[#FFF3F1] hover:bg-[#FFE4DF] text-[#C92A1E] text-xs font-bold cursor-pointer"
            >
              Settle Up
            </button>
          </div>
        </div>

        {/* Cover Photo Banner with Edit Button */}
        <CoverBanner
          preset={activeGroup.coverPreset}
          customUrl={activeGroup.customCoverUrl}
          onEdit={() => setEditGroupOpen((v) => !v)}
        />

        {/* Inline Cover & Budget Editor */}
        {editGroupOpen && (
          <div className="p-3.5 rounded-2xl bg-[#F7FAF8] border border-[#DCECE2] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="font-semibold text-[#5C6670] block mb-1">Group Budget (₹)</label>
              <input
                type="number"
                min={500}
                step={500}
                value={activeGroup.budget}
                onChange={(e) =>
                  updateGroup(activeGroup.id, { budget: Math.max(500, Number(e.target.value) || 1000) })
                }
                className="w-full px-3 py-1.5 rounded-lg border border-[#D4E3DA] bg-white font-bold"
              />
            </div>
            <div>
              <label className="font-semibold text-[#5C6670] block mb-1">Cover Theme</label>
              <select
                value={activeGroup.coverPreset}
                onChange={(e) =>
                  updateGroup(activeGroup.id, {
                    coverPreset: e.target.value as Group['coverPreset'],
                    customCoverUrl: undefined,
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg border border-[#D4E3DA] bg-white font-semibold"
              >
                <option value="goa-beach">Tropical Coast</option>
                <option value="mountain-trip">Mountain Escape</option>
                <option value="city-flat">City Flat</option>
                <option value="turf-night">Fresh Mint</option>
              </select>
            </div>
            <div className="flex items-end">
              <button
                onClick={() => setEditGroupOpen(false)}
                className="w-full py-1.5 rounded-lg bg-[#0F9D58] text-white font-bold cursor-pointer"
              >
                Done Editing
              </button>
            </div>
          </div>
        )}

        {/* 3 Compact Stat Tiles (Template Screen 2: Total Spent, You Owe, You're Owed) */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-[#F7FAF8] border border-[#E5ECE8] p-3.5">
            <div className="text-[11px] font-semibold text-[#5C6670] flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-[#1E3A5F]" /> Total Spent
            </div>
            <div className="text-lg sm:text-xl font-extrabold text-[#111827] tabular-nums mt-1">
              {formatInr(totalSpent)}
            </div>
          </div>

          <div className="rounded-2xl bg-[#FFF3F1] border border-[#FCDAD4] p-3.5">
            <div className="text-[11px] font-semibold text-[#8A3A33]">You Owe</div>
            <div className="text-lg sm:text-xl font-extrabold text-[#C92A1E] tabular-nums mt-1">
              {formatInr(myOwe)}
            </div>
          </div>

          <div className="rounded-2xl bg-[#ECFDF3] border border-[#C6F0D8] p-3.5">
            <div className="text-[11px] font-semibold text-[#1B6B45]">You&apos;re Owed</div>
            <div className="text-lg sm:text-xl font-extrabold text-[#0B7B44] tabular-nums mt-1">
              {formatInr(myOwed)}
            </div>
          </div>
        </div>

        {/* Budget Progress Bar (Template Screen 2: ₹24,850 / ₹30,000 · 83%) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[#111827]">Budget Progress</span>
            <span className="font-bold text-[#374151] tabular-nums">
              {formatInr(totalSpent)} / {formatInr(activeGroup.budget)}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex-1 h-2.5 rounded-full bg-[#E6EFEA] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  budgetPct >= 95 ? 'bg-[#D93829]' : 'bg-[#0F9D58]'
                }`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
            <span
              className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full tabular-nums ${
                budgetPct >= 95
                  ? 'bg-[#FFF1EF] text-[#C92A1E]'
                  : 'bg-[#EAF8F0] text-[#0B7B44]'
              }`}
            >
              {budgetPct}%
            </span>
          </div>
        </div>

        {/* Sub-Navigation Tabs: Expenses | Chat | Balances | Analytics */}
        <div className="flex border-b border-[#E5ECE8] gap-1 pt-1">
          {(
            [
              { id: 'expenses', label: `Expenses (${activeExpenses.length})` },
              { id: 'chat', label: 'Chat & Polls' },
              { id: 'balances', label: 'Simplify Debts' },
              { id: 'analytics', label: 'Analytics' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-[#0F9D58] text-[#0B7B44]'
                  : 'border-transparent text-[#5C6670] hover:text-[#111827]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: EXPENSES */}
        {tab === 'expenses' && (
          <div className="space-y-3">
            {activeExpenses.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#5C6670]">
                No expenses in this group yet. Add your first split below!
              </div>
            ) : (
              <div className="divide-y divide-[#EFF4F1]">
                {activeExpenses.map((exp) => {
                  const delta = getUserExpenseDelta(exp, currentUserId);
                  const payerNames = exp.payers
                    .map((p) => memberById(p.memberId)?.name ?? 'Member')
                    .join(', ');
                  return (
                    <button
                      key={exp.id}
                      onClick={() => setInspectExpenseId(exp.id)}
                      className="w-full py-3.5 px-2 -mx-2 rounded-xl hover:bg-[#F7FAF8] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <CategoryIcon category={exp.category} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-[#111827] truncate">
                              {exp.title}
                            </span>
                            {exp.locked && <Lock className="w-3.5 h-3.5 text-[#0F9D58] shrink-0" />}
                            {exp.recurrence !== 'none' && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EAF8F0] text-[#0B7B44] capitalize">
                                {exp.recurrence}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#5C6670] truncate">
                            {exp.date} · {exp.category} · Paid by {payerNames}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-[#111827] tabular-nums">
                          {formatInr(exp.amountInr)}
                        </div>
                        <div className="text-[11px] font-semibold tabular-nums">
                          <span className="text-[#5C6670] mr-1.5">
                            Split {exp.splits.length} ways ({exp.splitMode})
                          </span>
                          {delta !== 0 && (
                            <span className={delta > 0 ? 'text-[#0B7B44]' : 'text-[#C92A1E]'}>
                              {formatInr(delta, true)}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Full-Width Emerald + Add Expense Button (Template Screen 2) */}
            <button
              onClick={() => onOpenAddExpense(activeGroup.id)}
              className="w-full py-3.5 rounded-2xl bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-sm font-bold shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" /> Add Expense
            </button>
          </div>
        )}

        {/* TAB 2: GROUP CHAT & POLLS (Template Screen 3) */}
        {tab === 'chat' && (
          <GroupChatTab
            group={activeGroup}
            onSelectExpense={(id) => setInspectExpenseId(id)}
            onQuickAddExpense={() => onOpenAddExpense(activeGroup.id)}
          />
        )}

        {/* TAB 3: SIMPLIFY DEBTS & BALANCES */}
        {tab === 'balances' && (
          <BalancesSimplifyPanel
            group={activeGroup}
            onSettleEdge={(edge) => onOpenSettleUp(activeGroup.id, edge)}
          />
        )}

        {/* TAB 4: PRO GROUP ANALYTICS */}
        {tab === 'analytics' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl border border-[#E5ECE8] bg-[#FAFDFB]">
              <div className="text-xs font-bold text-[#111827] mb-2 flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#0F9D58]" /> Spending by Category
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={42}
                      outerRadius={76}
                      paddingAngle={3}
                    >
                      {categoryBreakdown.map((c) => (
                        <Cell key={c.name} fill={c.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="p-4 rounded-2xl border border-[#E5ECE8] bg-[#FAFDFB]">
              <div className="text-xs font-bold text-[#111827] mb-2">
                Who Paid vs. Fair Share (₹)
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={memberCompare}>
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} />
                    <Bar dataKey="Paid" fill="#0F9D58" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Share" fill="#94D3B2" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Expense Details & Comments Modal */}
      {inspectedExpense && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-[#DCE6E0] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EFF4F1] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CategoryIcon category={inspectedExpense.category} size="sm" />
                <div>
                  <h3 className="text-sm font-bold text-[#111827]">{inspectedExpense.title}</h3>
                  <div className="text-xs text-[#5C6670]">
                    {inspectedExpense.date} · {inspectedExpense.splitMode} split
                  </div>
                </div>
              </div>
              <button
                onClick={() => setInspectExpenseId(null)}
                className="p-1.5 rounded-full hover:bg-[#F1F5F3] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <div className="text-2xl font-extrabold text-[#111827] tabular-nums">
                  {formatInr(inspectedExpense.amountInr)}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      toggleExpenseLock(inspectedExpense.id);
                      toast.info(inspectedExpense.locked ? 'Expense unlocked' : 'Expense locked against edits');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#DCE6E0] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {inspectedExpense.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    {inspectedExpense.locked ? 'Unlock' : 'Lock'}
                  </button>
                  <button
                    disabled={inspectedExpense.locked}
                    onClick={() => {
                      softDeleteExpense(inspectedExpense.id);
                      setInspectExpenseId(null);
                      toast.success('Expense moved to deleted (restore anytime in Activity)');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#FFF1EF] text-[#C92A1E] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>

              {inspectedExpense.notes && (
                <p className="text-xs text-[#5C6670] bg-[#F7FAF8] p-3 rounded-xl">
                  {inspectedExpense.notes}
                </p>
              )}

              {inspectedExpense.receiptDataUrl && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[#111827]">Attached Receipt</div>
                  <img
                    src={inspectedExpense.receiptDataUrl}
                    alt="Expense receipt"
                    className="w-full max-h-56 object-contain rounded-xl border border-[#E5ECE8] bg-[#F9FBFA]"
                  />
                </div>
              )}

              {/* Split Breakdown */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#111827]">Split Breakdown</div>
                {inspectedExpense.splits.map((s) => {
                  const m = memberById(s.memberId);
                  return (
                    <div
                      key={s.memberId}
                      className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-[#FAFDFB] border border-[#EFF4F1]"
                    >
                      <div className="flex items-center gap-2">
                        <MemberAvatar member={m} size="xs" />
                        <span className="font-semibold">{m?.name}</span>
                      </div>
                      <div className="tabular-nums font-bold">
                        {s.percentage !== undefined && (
                          <span className="text-[#0B7B44] mr-2">{s.percentage}%</span>
                        )}
                        {formatInr(s.amount)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Comments */}
              <div className="space-y-2 pt-2 border-t border-[#EFF4F1]">
                <div className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#0F9D58]" /> Comments ({inspectedExpense.comments.length})
                </div>
                {inspectedExpense.comments.map((c) => (
                  <div key={c.id} className="text-xs bg-[#F4F7F5] p-2.5 rounded-xl">
                    <span className="font-bold text-[#111827]">{memberById(c.memberId)?.name}: </span>
                    <span className="text-[#374151]">{c.text}</span>
                  </div>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addExpenseComment(inspectedExpense.id, commentText);
                    setCommentText('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add a comment..."
                    className="flex-1 px-3 py-2 rounded-xl border border-[#DCE6E0] text-xs outline-none focus:border-[#0F9D58]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-[#0F9D58] text-white cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Group Modal */}
      {renderNewGroupModal()}
    </div>
  );
}
