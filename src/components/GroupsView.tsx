import { useMemo, useState } from 'react';
import {
  Archive,
  BarChart3,
  Check,
  Copy,
  Edit3,
  KeyRound,
  Lock,
  MessageSquare,
  Pin,
  Plus,
  Send,
  Share2,
  Sparkles,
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
import type { DebtEdge, Expense, ExpenseCategory, Group } from '../types/splitly';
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
  onEditExpense: (expense: Expense) => void;
  onOpenSettleUp: (groupId: string, edge?: DebtEdge) => void;
}

type GroupTab = 'expenses' | 'chat' | 'balances' | 'analytics';

export function GroupsView({
  selectedGroupId,
  onSelectGroup,
  onOpenAddExpense,
  onEditExpense,
  onOpenSettleUp,
}: Props) {
  const {
    currentUserId,
    members,
    groups,
    expenses,
    settlements,
    addGroup,
    joinGroupByCode,
    addFriend,
    updateGroup,
    togglePinGroup,
    toggleArchiveGroup,
    softDeleteExpense,
    restoreExpense,
    toggleExpenseLock,
    addExpenseComment,
    toggleExpenseReaction,
  } = useSplitlyStore();

  const [tab, setTab] = useState<GroupTab>('expenses');
  const [showArchived, setShowArchived] = useState(false);
  const [inspectExpenseId, setInspectExpenseId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [joinGroupOpen, setJoinGroupOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [ngName, setNgName] = useState('');
  const [ngType, setNgType] = useState<Group['type']>('Trip Group');
  const [ngBudget, setNgBudget] = useState('15000');
  const [ngMembers, setNgMembers] = useState<string[]>([]);
  const [inlineFriendName, setInlineFriendName] = useState('');
  const [inlineFriendUpi, setInlineFriendUpi] = useState('');

  const visibleGroups = useMemo(
    () => groups.filter((g) => (showArchived ? true : !g.archived)),
    [groups, showArchived]
  );

  const activeGroup =
    visibleGroups.find((g) => g.id === selectedGroupId) ?? visibleGroups[0] ?? groups[0];

  const activeExpenses = useMemo(
    () => expenses.filter((e) => e.groupId === activeGroup?.id && !e.deleted),
    [expenses, activeGroup]
  );
  const gSettlements = useMemo(
    () => settlements.filter((s) => s.groupId === activeGroup?.id),
    [settlements, activeGroup]
  );

  const memberById = (id: string) => members.find((m) => m.id === id);

  const {
    totalSpent,
    myOwe,
    myOwed,
    budgetPct,
    categoryBreakdown,
    memberCompare,
    biggestSpender,
    topCategory,
  } = useMemo(() => {
    if (!activeGroup) {
      return {
        totalSpent: 0,
        myOwe: 0,
        myOwed: 0,
        budgetPct: 0,
        categoryBreakdown: [],
        memberCompare: [],
        biggestSpender: null as { name: string; amount: number } | null,
        topCategory: null as { name: string; value: number } | null,
      };
    }
    const spent = activeExpenses.reduce((s, e) => s + e.amountInr, 0);
    const balances = computeNetBalances(activeExpenses, gSettlements, activeGroup.memberIds);
    const myBal = balances[currentUserId] ?? 0;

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

    const topSpender = [...memArr].sort((a, b) => b.Paid - a.Paid)[0];

    return {
      totalSpent: Math.round(spent),
      myOwe: myBal < 0 ? Math.round(Math.abs(myBal)) : 0,
      myOwed: myBal > 0 ? Math.round(myBal) : 0,
      budgetPct: activeGroup.budget > 0 ? Math.round((spent / activeGroup.budget) * 100) : 0,
      categoryBreakdown: catArr,
      memberCompare: memArr,
      biggestSpender: topSpender && topSpender.Paid > 0 ? { name: topSpender.name, amount: topSpender.Paid } : null,
      topCategory: catArr[0] ?? null,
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
    if (!ngName.trim() || creatingGroup) return;
    setCreatingGroup(true);
    try {
      const selectedIds = Array.from(new Set([currentUserId, ...ngMembers]));
      const created = await addGroup({
        name: ngName.trim(),
        type: ngType,
        emoji: ngType === 'Trip Group' ? '✈️' : ngType === 'Home & Flat' ? '🏠' : '🎉',
        coverPreset: ngType === 'Trip Group' ? 'goa-beach' : ngType === 'Home & Flat' ? 'city-flat' : 'mountain-trip',
        memberIds: selectedIds,
        budget: Math.max(1, Number(ngBudget) || 10000),
        simplifyDebts: true,
        defaultSplitMode: 'percentage',
      });
      onSelectGroup(created.id);
      setNewGroupOpen(false);
      setNgName('');
      toast.success(`Group "${created.name}" synced! Invite code: ${created.inviteCode ?? ''}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create group';
      toast.error(`Create group failed: ${msg}`);
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || joining) return;
    setJoining(true);
    try {
      const res = await joinGroupByCode(joinCode);
      if (res.ok && res.groupId) {
        onSelectGroup(res.groupId);
        setJoinGroupOpen(false);
        setJoinCode('');
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } finally {
      setJoining(false);
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Fallback ignored on restricted WebView
    }
    setCopiedCode(true);
    toast.success(`Invite code ${code} copied! Share it with friends.`);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const renderJoinGroupModal = () =>
    joinGroupOpen && (
      <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
        <form
          onSubmit={(e) => void handleJoinGroup(e)}
          className="bg-white dark:bg-[#131C18] rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-[#DCE6E0] dark:border-[#24342D] space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#10B981]" /> Join Live Group
            </h3>
            <button type="button" onClick={() => setJoinGroupOpen(false)} className="cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
          <p className="text-xs text-[#5C6670] dark:text-slate-400">
            Enter your friend&apos;s 6-character Splitly Invite Code to join their group with real-time expense, chat, and settlement sync.
          </p>
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            placeholder="e.g. G7K4M2"
            maxLength={6}
            className="w-full px-4 py-3 rounded-2xl border border-[#DCE6E0] dark:border-[#24342D] bg-[#F7FAF8] dark:bg-[#18241F] text-center text-xl font-extrabold tracking-[0.28em] uppercase outline-none focus:border-[#10B981]"
            required
          />
          <button
            type="submit"
            disabled={joining || joinCode.trim().length < 6}
            className="w-full py-3 rounded-2xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
          >
            {joining ? 'Joining...' : 'Join Shared Group'}
          </button>
        </form>
      </div>
    );

  const renderNewGroupModal = () =>
    newGroupOpen && (
      <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
        <form
          onSubmit={handleCreateGroup}
          className="bg-white dark:bg-[#131C18] rounded-3xl max-w-md w-full p-5 shadow-2xl border border-[#DCE6E0] dark:border-[#24342D] space-y-4 my-auto"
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
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-sm outline-none focus:border-[#10B981]"
            required
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={ngType}
              onChange={(e) => setNgType(e.target.value as Group['type'])}
              className="px-3 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-white dark:bg-[#18241F] text-xs font-semibold"
            >
              <option value="Trip Group">Trip Group</option>
              <option value="Home & Flat">Home & Flat</option>
              <option value="Friends">Friends</option>
              <option value="Couple">Couple</option>
              <option value="Event">Event</option>
            </select>
            <input
              type="number"
              min={1}
              value={ngBudget}
              onChange={(e) => setNgBudget(e.target.value)}
              placeholder="Budget ₹"
              className="px-3 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-xs font-bold"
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
                      sel
                        ? 'bg-[#10B981] text-white border-[#10B981]'
                        : 'bg-white dark:bg-[#18241F] border-[#DCE6E0] dark:border-[#24342D]'
                    }`}
                  >
                    {m.name} {isSelf ? '(You)' : ''}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-1.5 pt-1">
              <input
                value={inlineFriendName}
                onChange={(e) => setInlineFriendName(e.target.value)}
                placeholder="Quick add friend name..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-xs outline-none focus:border-[#10B981]"
              />
              <input
                value={inlineFriendUpi}
                onChange={(e) => setInlineFriendUpi(e.target.value)}
                placeholder="UPI (optional)"
                className="w-28 px-2.5 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-xs outline-none focus:border-[#10B981]"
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
            disabled={creatingGroup}
            className="w-full py-3 rounded-2xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
          >
            {creatingGroup ? 'Creating...' : 'Create Group'}
          </button>
        </form>
      </div>
    );

  if (!activeGroup) {
    return (
      <div className="bg-white dark:bg-[#131C18] rounded-3xl border border-[#E5ECE8] dark:border-[#24342D] p-10 text-center space-y-4">
        <div className="text-4xl">✈️</div>
        <h2 className="text-xl font-extrabold">Create your first Splitly Group</h2>
        <p className="text-sm text-[#5C6670] dark:text-slate-400 max-w-md mx-auto">
          Add friends, set a budget, split bills with custom percentages, chat, run polls, and settle via UPI QR—100% free with live cloud sync.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            onClick={() => setNewGroupOpen(true)}
            className="px-6 py-3 rounded-2xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Create New Group
          </button>
          <button
            onClick={() => setJoinGroupOpen(true)}
            className="px-5 py-3 rounded-2xl bg-[#F4F7F5] dark:bg-[#18241F] hover:bg-[#EAF8F0] text-[#0B7B44] dark:text-[#34D399] border border-[#CFE6D8] dark:border-[#24342D] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <KeyRound className="w-4 h-4" /> Join by Code
          </button>
        </div>
        {renderNewGroupModal()}
        {renderJoinGroupModal()}
      </div>
    );
  }

  const tripWrappedText = encodeURIComponent(
    `✨ ${activeGroup.name} Trip Wrapped (Splitly)\nTotal Spent: ${formatInr(totalSpent)} (${activeExpenses.length} expenses)\nTop Category: ${
      topCategory ? `${topCategory.name} (${formatInr(topCategory.value)})` : 'N/A'
    }\nBiggest Spender: ${
      biggestSpender ? `${biggestSpender.name} (${formatInr(biggestSpender.amount)})` : 'N/A'
    }\nSplit freely. Live freely.`
  );

  return (
    <div className="space-y-5">
      {/* Group Selector Pills */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {visibleGroups.map((g) => (
            <button
              key={g.id}
              onClick={() => onSelectGroup(g.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                g.id === activeGroup.id
                  ? 'bg-[#10B981] text-white border-[#10B981] shadow-xs'
                  : 'bg-white dark:bg-[#131C18] text-[#374151] dark:text-slate-200 border-[#E5ECE8] dark:border-[#24342D]'
              }`}
            >
              {g.pinned && <Pin className="w-3 h-3" />}
              {g.emoji} {g.name}
              {g.archived && <span className="text-[10px] opacity-75">(Archived)</span>}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {groups.some((g) => g.archived) && (
            <button
              onClick={() => setShowArchived((v) => !v)}
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#131C18] border border-[#DCE6E0] dark:border-[#24342D] text-xs font-semibold cursor-pointer"
            >
              {showArchived ? 'Hide Archived' : 'Show Archived'}
            </button>
          )}
          <button
            onClick={() => setJoinGroupOpen(true)}
            className="px-3 py-2 rounded-xl bg-[#EAF8F0] dark:bg-[#10B981]/15 hover:bg-[#D9F3E5] text-[#0B7B44] dark:text-[#34D399] border border-[#CFE6D8] dark:border-[#10B981]/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" /> Join by Code
          </button>
          <button
            onClick={() => setNewGroupOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#131C18] hover:bg-[#F7FAF8] text-[#0B7B44] dark:text-[#34D399] border border-[#CFE6D8] dark:border-[#24342D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> New Group
          </button>
        </div>
      </div>

      {/* Group Details Card */}
      <div className="bg-white dark:bg-[#131C18] rounded-3xl border border-[#E5ECE8] dark:border-[#24342D] p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#EAF8F0] dark:bg-[#10B981]/15 flex items-center justify-center text-2xl">
              {activeGroup.emoji}
            </div>
            <div>
              <h1 className="text-xl font-extrabold flex items-center gap-2">
                {activeGroup.name} {activeGroup.emoji}
                {activeGroup.archived && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                    Archived
                  </span>
                )}
              </h1>
              <div className="text-xs text-[#5C6670] dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                <span>
                  {activeGroup.memberIds.length} Members · {activeGroup.type}
                </span>
                {activeGroup.inviteCode && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EAF8F0] dark:bg-[#10B981]/20 border border-[#C6F0D8] dark:border-[#10B981]/30 text-[#0B7B44] dark:text-[#34D399] font-bold">
                    <KeyRound className="w-3 h-3" />
                    <span className="tracking-wider font-mono">{activeGroup.inviteCode}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteCode(activeGroup.inviteCode!)}
                      title="Copy invite code"
                      className="ml-0.5 hover:opacity-75 cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `Join my live group "${activeGroup.name}" on Splitly!\nOpen Splitly -> Groups -> Join by Code -> Enter: ${activeGroup.inviteCode}`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      title="Share invite on WhatsApp"
                      className="hover:opacity-75"
                    >
                      <Share2 className="w-3 h-3" />
                    </a>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => {
                void togglePinGroup(activeGroup.id);
                toast.success(activeGroup.pinned ? 'Unpinned group' : 'Pinned group to top');
              }}
              title="Pin favourite group"
              className={`p-2 rounded-xl border cursor-pointer ${
                activeGroup.pinned
                  ? 'bg-[#EAF8F0] border-[#10B981] text-[#0B7B44]'
                  : 'border-[#DCE6E0] dark:border-[#24342D] text-[#5C6670]'
              }`}
            >
              <Pin className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                void toggleArchiveGroup(activeGroup.id);
                toast.info(activeGroup.archived ? 'Group unarchived' : 'Trip archived');
              }}
              title="Archive trip"
              className="p-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] text-[#5C6670] hover:text-[#111827] cursor-pointer"
            >
              <Archive className="w-4 h-4" />
            </button>
            <button
              onClick={() => onOpenSettleUp(activeGroup.id)}
              className="px-3.5 py-2 rounded-xl bg-[#FFF3F1] dark:bg-rose-950/50 hover:bg-[#FFE4DF] text-[#C92A1E] dark:text-rose-300 text-xs font-bold cursor-pointer"
            >
              Settle Up
            </button>
          </div>
        </div>

        <CoverBanner
          preset={activeGroup.coverPreset}
          customUrl={activeGroup.customCoverUrl}
          onEdit={() => setEditGroupOpen((v) => !v)}
        />

        {editGroupOpen && (
          <div className="p-3.5 rounded-2xl bg-[#F7FAF8] dark:bg-[#18241F] border border-[#DCECE2] dark:border-[#24342D] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="font-semibold text-[#5C6670] block mb-1">Group Budget (₹)</label>
              <input
                type="number"
                min={1}
                step={100}
                value={activeGroup.budget}
                onChange={(e) =>
                  void updateGroup(activeGroup.id, { budget: Math.max(1, Number(e.target.value) || 1000) })
                }
                className="w-full px-3 py-1.5 rounded-lg border border-[#D4E3DA] dark:border-[#2A3C34] bg-white dark:bg-[#131C18] font-bold"
              />
            </div>
            <div>
              <label className="font-semibold text-[#5C6670] block mb-1">Cover Theme</label>
              <select
                value={activeGroup.coverPreset}
                onChange={(e) =>
                  void updateGroup(activeGroup.id, {
                    coverPreset: e.target.value as Group['coverPreset'],
                    customCoverUrl: undefined,
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg border border-[#D4E3DA] dark:border-[#2A3C34] bg-white dark:bg-[#131C18] font-semibold"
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
                className="w-full py-1.5 rounded-lg bg-[#10B981] text-white font-bold cursor-pointer"
              >
                Done Editing
              </button>
            </div>
          </div>
        )}

        {/* 3 Compact Stat Tiles */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-[#F7FAF8] dark:bg-[#18241F] border border-[#E5ECE8] dark:border-[#24342D] p-3.5">
            <div className="text-[11px] font-semibold text-[#5C6670] dark:text-slate-400 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-[#10B981]" /> Total Spent
            </div>
            <div className="text-lg sm:text-xl font-extrabold tabular-nums mt-1">
              {formatInr(totalSpent)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#FFF3F1] dark:bg-rose-950/35 border border-[#FCDAD4] dark:border-rose-900/50 p-3.5">
            <div className="text-[11px] font-semibold text-[#8A3A33] dark:text-rose-300">You Owe</div>
            <div className="text-lg sm:text-xl font-extrabold text-[#C92A1E] dark:text-rose-400 tabular-nums mt-1">
              {formatInr(myOwe)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#ECFDF3] dark:bg-[#10B981]/15 border border-[#C6F0D8] dark:border-[#10B981]/30 p-3.5">
            <div className="text-[11px] font-semibold text-[#1B6B45] dark:text-[#34D399]">You&apos;re Owed</div>
            <div className="text-lg sm:text-xl font-extrabold text-[#0B7B44] dark:text-[#34D399] tabular-nums mt-1">
              {formatInr(myOwed)}
            </div>
          </div>
        </div>

        {/* Budget Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold">Budget Progress</span>
            <span className="font-bold tabular-nums">
              {formatInr(totalSpent)} / {formatInr(activeGroup.budget)}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex-1 h-2.5 rounded-full bg-[#E6EFEA] dark:bg-[#1E2C26] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  budgetPct >= 90 ? 'bg-[#D93829]' : 'bg-[#10B981]'
                }`}
                style={{ width: `${Math.min(100, budgetPct)}%` }}
              />
            </div>
            <span
              className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full tabular-nums ${
                budgetPct >= 90
                  ? 'bg-[#FFF1EF] text-[#C92A1E]'
                  : 'bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399]'
              }`}
            >
              {budgetPct}%
            </span>
          </div>
          <div
            className={`text-[11px] font-semibold ${
              totalSpent > activeGroup.budget
                ? 'text-[#C92A1E] dark:text-rose-400'
                : budgetPct >= 80
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-[#5C6670] dark:text-slate-400'
            }`}
          >
            {totalSpent > activeGroup.budget
              ? `Over budget by ${formatInr(totalSpent - activeGroup.budget)} (${budgetPct}% used)`
              : `${formatInr(Math.max(0, activeGroup.budget - totalSpent))} remaining of ${formatInr(activeGroup.budget)} budget`}
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex border-b border-[#E5ECE8] dark:border-[#24342D] gap-1 pt-1 overflow-x-auto">
          {(
            [
              { id: 'expenses', label: `Expenses (${activeExpenses.length})` },
              { id: 'chat', label: 'Chat & Polls' },
              { id: 'balances', label: 'Simplify Debts' },
              { id: 'analytics', label: 'Analytics & Wrapped' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-[#10B981] text-[#0B7B44] dark:text-[#34D399]'
                  : 'border-transparent text-[#5C6670] dark:text-slate-400'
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
              <div className="divide-y divide-[#EFF4F1] dark:divide-[#24342D]">
                {activeExpenses.map((exp) => {
                  const delta = getUserExpenseDelta(exp, currentUserId);
                  const payerNames = exp.payers
                    .map((p) => memberById(p.memberId)?.name ?? 'Member')
                    .join(', ');
                  return (
                    <button
                      key={exp.id}
                      onClick={() => setInspectExpenseId(exp.id)}
                      className="w-full py-3.5 px-2 -mx-2 rounded-xl hover:bg-[#F7FAF8] dark:hover:bg-[#18241F] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <CategoryIcon category={exp.category} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold truncate">{exp.title}</span>
                            {exp.locked && <Lock className="w-3.5 h-3.5 text-[#10B981] shrink-0" />}
                            {exp.recurrence !== 'none' && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EAF8F0] text-[#0B7B44] capitalize">
                                {exp.recurrence}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#5C6670] dark:text-slate-400 truncate">
                            {exp.date} · {exp.category} · Paid by {payerNames}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold tabular-nums">
                          {formatInr(exp.amountInr)}
                        </div>
                        <div className="text-[11px] font-semibold tabular-nums">
                          <span className="text-[#5C6670] dark:text-slate-400 mr-1.5">
                            Split {exp.splits.length} ways ({exp.splitMode})
                          </span>
                          {delta !== 0 && (
                            <span className={delta > 0 ? 'text-[#0B7B44] dark:text-[#34D399]' : 'text-[#C92A1E] dark:text-rose-400'}>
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

            <button
              onClick={() => onOpenAddExpense(activeGroup.id)}
              className="w-full py-3.5 rounded-2xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-bold shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" /> Add Expense
            </button>
          </div>
        )}

        {/* TAB 2: GROUP CHAT & POLLS */}
        {tab === 'chat' && (
          <GroupChatTab
            group={activeGroup}
            onSelectExpense={(id) => setInspectExpenseId(id)}
            onQuickAddExpense={() => onOpenAddExpense(activeGroup.id)}
          />
        )}

        {/* TAB 3: SIMPLIFY DEBTS */}
        {tab === 'balances' && (
          <BalancesSimplifyPanel
            group={activeGroup}
            onSettleEdge={(edge) => onOpenSettleUp(activeGroup.id, edge)}
          />
        )}

        {/* TAB 4: ANALYTICS & TRIP WRAPPED CARD */}
        {tab === 'analytics' && (
          <div className="space-y-4">
            {/* Shareable Trip Wrapped Card */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-[#0F9D58] to-[#065F46] text-white space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider bg-white/15 px-2.5 py-1 rounded-full">
                  <Sparkles className="w-3.5 h-3.5" /> Trip Wrapped · {activeGroup.name}
                </div>
                <a
                  href={`https://wa.me/?text=${tripWrappedText}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-white text-[#065F46] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" /> Share on WhatsApp
                </a>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-white/12">
                  <div className="text-[11px] text-white/80">Total Group Spend</div>
                  <div className="text-xl font-extrabold tabular-nums mt-0.5">{formatInr(totalSpent)}</div>
                </div>
                <div className="p-3 rounded-xl bg-white/12">
                  <div className="text-[11px] text-white/80">Top Category</div>
                  <div className="text-base font-extrabold mt-0.5 truncate">
                    {topCategory ? `${topCategory.name} (${formatInr(topCategory.value)})` : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/12">
                  <div className="text-[11px] text-white/80">Biggest Spender</div>
                  <div className="text-base font-extrabold mt-0.5 truncate">
                    {biggestSpender ? `${biggestSpender.name} (${formatInr(biggestSpender.amount)})` : '—'}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] bg-[#FAFDFB] dark:bg-[#18241F]">
                <div className="text-xs font-bold mb-2 flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-[#10B981]" /> Spending by Category
                </div>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categoryBreakdown} dataKey="value" nameKey="name" innerRadius={42} outerRadius={76} paddingAngle={3}>
                        {categoryBreakdown.map((c) => (
                          <Cell key={c.name} fill={c.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] bg-[#FAFDFB] dark:bg-[#18241F]">
                <div className="text-xs font-bold mb-2">Who Paid vs. Fair Share (₹)</div>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={memberCompare}>
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} />
                      <Bar dataKey="Paid" fill="#10B981" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="Share" fill="#94D3B2" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Expense Details Modal (with Edit, Lock, Reactions, Undo Delete, Comments, Receipt) */}
      {inspectedExpense && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#131C18] rounded-3xl max-w-lg w-full shadow-2xl border border-[#DCE6E0] dark:border-[#24342D] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EFF4F1] dark:border-[#24342D] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CategoryIcon category={inspectedExpense.category} size="sm" />
                <div>
                  <h3 className="text-sm font-bold">{inspectedExpense.title}</h3>
                  <div className="text-xs text-[#5C6670]">
                    {inspectedExpense.date} · {inspectedExpense.splitMode} split
                    {inspectedExpense.currency !== 'INR' &&
                      ` · ${inspectedExpense.currency} ${inspectedExpense.originalAmount} @ ₹${inspectedExpense.exchangeRateUsed}`}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setInspectExpenseId(null)}
                className="p-1.5 rounded-full hover:bg-[#F1F5F3] dark:hover:bg-[#1E2B25] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-2xl font-extrabold tabular-nums">
                  {formatInr(inspectedExpense.amountInr)}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    disabled={inspectedExpense.locked}
                    onClick={() => {
                      const target = inspectedExpense;
                      setInspectExpenseId(null);
                      onEditExpense(target);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#24342D] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    onClick={() => {
                      void toggleExpenseLock(inspectedExpense.id);
                      toast.info(inspectedExpense.locked ? 'Expense unlocked' : 'Expense locked');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#DCE6E0] dark:border-[#24342D] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {inspectedExpense.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    {inspectedExpense.locked ? 'Unlock' : 'Lock'}
                  </button>
                  <button
                    disabled={inspectedExpense.locked}
                    onClick={() => {
                      const idToUndo = inspectedExpense.id;
                      void softDeleteExpense(idToUndo);
                      setInspectExpenseId(null);
                      toast('Expense deleted', {
                        action: {
                          label: 'Undo',
                          onClick: () => void restoreExpense(idToUndo),
                        },
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#FFF1EF] text-[#C92A1E] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>

              {/* Emoji Reactions on Expense */}
              <div className="flex items-center gap-1.5">
                {['👍', '❤️', '🔥', '😂'].map((emoji) => {
                  const rec = inspectedExpense.reactions?.find((r) => r.emoji === emoji);
                  const active = rec?.memberIds.includes(currentUserId);
                  return (
                    <button
                      key={emoji}
                      onClick={() => void toggleExpenseReaction(inspectedExpense.id, emoji)}
                      className={`px-2.5 py-1 rounded-full text-xs border cursor-pointer ${
                        active
                          ? 'bg-[#EAF8F0] border-[#10B981] text-[#0B7B44] font-bold'
                          : 'border-[#E5ECE8] dark:border-[#24342D] text-[#5C6670]'
                      }`}
                    >
                      {emoji} {rec?.memberIds.length || ''}
                    </button>
                  );
                })}
              </div>

              {inspectedExpense.notes && (
                <p className="text-xs text-[#5C6670] dark:text-slate-300 bg-[#F7FAF8] dark:bg-[#18241F] p-3 rounded-xl">
                  {inspectedExpense.notes}
                </p>
              )}

              {inspectedExpense.receiptDataUrl && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold">Attached Receipt</div>
                  <img
                    src={inspectedExpense.receiptDataUrl}
                    alt="Expense receipt"
                    className="w-full max-h-56 object-contain rounded-xl border border-[#E5ECE8] dark:border-[#24342D]"
                  />
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-bold">Split Breakdown</div>
                {inspectedExpense.splits.map((s) => {
                  const m = memberById(s.memberId);
                  return (
                    <div
                      key={s.memberId}
                      className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-[#FAFDFB] dark:bg-[#18241F] border border-[#EFF4F1] dark:border-[#24342D]"
                    >
                      <div className="flex items-center gap-2">
                        <MemberAvatar member={m} size="xs" />
                        <span className="font-semibold">{m?.name}</span>
                      </div>
                      <div className="tabular-nums font-bold">
                        {s.percentage !== undefined && (
                          <span className="text-[#0B7B44] dark:text-[#34D399] mr-2">{s.percentage}%</span>
                        )}
                        {formatInr(s.amount)}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 pt-2 border-t border-[#EFF4F1] dark:border-[#24342D]">
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#10B981]" /> Comments ({inspectedExpense.comments.length})
                </div>
                {inspectedExpense.comments.map((c) => (
                  <div key={c.id} className="text-xs bg-[#F4F7F5] dark:bg-[#18241F] p-2.5 rounded-xl">
                    <span className="font-bold">{memberById(c.memberId)?.name}: </span>
                    <span>{c.text}</span>
                  </div>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void addExpenseComment(inspectedExpense.id, commentText);
                    setCommentText('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add a comment..."
                    className="flex-1 px-3 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-xs outline-none focus:border-[#10B981]"
                  />
                  <button type="submit" className="px-3 py-2 rounded-xl bg-[#10B981] text-white cursor-pointer">
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {renderNewGroupModal()}
      {renderJoinGroupModal()}
    </div>
  );
}
