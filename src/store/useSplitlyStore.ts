import { signOut, type User as FirebaseUser } from 'firebase/auth';
import { onValue, ref, set, update, type Unsubscribe } from 'firebase/database';
import { create } from 'zustand';
import { auth, rtdb } from '../lib/firebase';
import type {
  ActivityEntry,
  ChatMessage,
  CurrencyCode,
  Expense,
  Group,
  LocaleCode,
  Member,
  Settlement,
  ThemeMode,
} from '../types/splitly';
import {
  DEFAULT_CURRENCY_META,
  fetchLiveFxRates,
  getUserExpenseDelta,
  isDuplicateSettlement,
  parseCsvExpenses,
  toPaise,
} from '../utils/math';

interface SplitlyState {
  authReady: boolean;
  syncing: boolean;
  syncError: string | null;
  currentUserId: string;
  defaultCurrency: CurrencyCode;
  locale: LocaleCode;
  theme: ThemeMode;
  fxRates: Record<CurrencyCode, number>;
  fxSource: 'ecb-live' | 'cached';

  userProfile: Member | null;
  friends: Member[];
  members: Member[];
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  messages: ChatMessage[];
  activities: ActivityEntry[];

  bindUserSession: (fbUser: FirebaseUser | null) => void;
  refreshFxRates: () => Promise<void>;
  logout: () => Promise<void>;
  setLocale: (l: LocaleCode) => void;
  setTheme: (t: ThemeMode) => void;

  addExpense: (exp: Omit<Expense, 'id' | 'createdAt' | 'createdBy' | 'comments'>) => Promise<Expense>;
  updateExpense: (expenseId: string, patch: Partial<Expense>) => Promise<void>;
  softDeleteExpense: (expenseId: string) => Promise<void>;
  restoreExpense: (expenseId: string) => Promise<void>;
  toggleExpenseLock: (expenseId: string) => Promise<void>;
  addExpenseComment: (expenseId: string, text: string) => Promise<void>;
  toggleExpenseReaction: (expenseId: string, emoji: string) => Promise<void>;

  recordSettlement: (
    s: Omit<Settlement, 'id' | 'createdAt' | 'createdBy' | 'idempotencyKey'> & {
      idempotencyKey?: string;
    }
  ) => Promise<'recorded' | 'duplicate'>;
  confirmSettlement: (settlementId: string) => Promise<void>;

  addGroup: (g: Omit<Group, 'id' | 'createdAt' | 'ownerId'>) => Promise<Group>;
  updateGroup: (groupId: string, patch: Partial<Group>) => Promise<void>;
  togglePinGroup: (groupId: string) => Promise<void>;
  toggleArchiveGroup: (groupId: string) => Promise<void>;
  removeGroupMember: (groupId: string, memberId: string) => Promise<void>;
  toggleSimplifyDebts: (groupId: string) => Promise<void>;

  addFriend: (name: string, email: string, upiId: string) => Promise<Member>;
  updateCurrentUser: (name: string, upiId: string) => Promise<void>;
  setDefaultCurrency: (c: CurrencyCode) => Promise<void>;

  sendChatMessage: (groupId: string, text: string) => Promise<void>;
  createChatPoll: (groupId: string, question: string, options: string[]) => Promise<void>;
  votePoll: (messageId: string, optionId: string) => Promise<void>;
  toggleMessageReaction: (messageId: string, emoji: string) => Promise<void>;

  loadDemoData: () => Promise<void>;
  importBackupJson: (raw: string) => Promise<boolean>;
  importCsvToGroup: (groupId: string, rawCsv: string) => Promise<number>;
}

const uid = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
const AVATAR_PALETTE = ['#10B981', '#2563EB', '#DB2777', '#D97706', '#7C3AED', '#0891B2', '#DC2626'];

function clean<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  return parts
    .map((p) => p[0].toUpperCase())
    .join('')
    .slice(0, 2);
}

function objToList<T>(val: Record<string, T> | T[] | null | undefined): T[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean);
  return Object.values(val).filter(Boolean);
}

let activeUnsub: Unsubscribe | null = null;

function detachListener() {
  if (activeUnsub) {
    activeUnsub();
    activeUnsub = null;
  }
}

export const useSplitlyStore = create<SplitlyState>((setStore, get) => {
  const recomputeMembers = (profile: Member | null, friends: Member[], groups: Group[]) => {
    const byId = new Map<string, Member>();
    if (profile) byId.set(profile.id, profile);
    friends.forEach((f) => byId.set(f.id, f));
    groups.forEach((g) => g.members?.forEach((m) => { if (!byId.has(m.id)) byId.set(m.id, m); }));
    return Array.from(byId.values());
  };

  return {
    authReady: false,
    syncing: false,
    syncError: null,
    currentUserId: '',
    defaultCurrency: 'INR',
    locale: (typeof localStorage !== 'undefined' && (localStorage.getItem('splitly-locale') as LocaleCode)) || 'en',
    theme: (typeof localStorage !== 'undefined' && (localStorage.getItem('splitly-theme') as ThemeMode)) || 'light',
    fxRates: {
      INR: 1,
      USD: DEFAULT_CURRENCY_META.USD.toInr,
      EUR: DEFAULT_CURRENCY_META.EUR.toInr,
      GBP: DEFAULT_CURRENCY_META.GBP.toInr,
      AED: DEFAULT_CURRENCY_META.AED.toInr,
    },
    fxSource: 'cached',

    userProfile: null,
    friends: [],
    members: [],
    groups: [],
    expenses: [],
    settlements: [],
    messages: [],
    activities: [],

    refreshFxRates: async () => {
      const res = await fetchLiveFxRates();
      setStore({ fxRates: res.ratesToInr, fxSource: res.source });
    },

    setLocale: (locale) => {
      try { localStorage.setItem('splitly-locale', locale); } catch {}
      setStore({ locale });
    },

    setTheme: (theme) => {
      try { localStorage.setItem('splitly-theme', theme); } catch {}
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', theme === 'dark');
      }
      setStore({ theme });
    },

    bindUserSession: (fbUser) => {
      detachListener();

      if (!fbUser) {
        setStore({
          authReady: true,
          syncing: false,
          syncError: null,
          currentUserId: '',
          userProfile: null,
          friends: [],
          members: [],
          groups: [],
          expenses: [],
          settlements: [],
          messages: [],
          activities: [],
        });
        return;
      }

      const userUid = fbUser.uid;
      const defaultName =
        fbUser.displayName?.trim() ||
        (fbUser.email ? fbUser.email.split('@')[0] : 'Guest');
      const now = new Date().toISOString();
      const fallbackProfile: Member = {
        id: userUid,
        name: defaultName,
        email: fbUser.email ?? '',
        upiId: `${defaultName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'user'}@upi`,
        avatarBg: '#10B981',
        initials: makeInitials(defaultName),
        isCurrentUser: true,
      };

      setStore({
        authReady: true,
        syncing: true,
        syncError: null,
        currentUserId: userUid,
        userProfile: fallbackProfile,
        members: [fallbackProfile],
      });

      const userRootRef = ref(rtdb, `users/${userUid}`);
      activeUnsub = onValue(
        userRootRef,
        (snapshot) => {
          const data = snapshot.val() as {
            profile?: Member & { defaultCurrency?: CurrencyCode };
            friends?: Record<string, Member>;
            groups?: Record<string, Group>;
            expenses?: Record<string, Expense>;
            settlements?: Record<string, Settlement>;
            messages?: Record<string, ChatMessage>;
            activities?: Record<string, ActivityEntry>;
          } | null;

          if (!data || !data.profile) {
            void set(ref(rtdb, `users/${userUid}/profile`), {
              ...fallbackProfile,
              defaultCurrency: 'INR',
              createdAt: now,
              updatedAt: now,
            });
          }

          const profile: Member = data?.profile
            ? {
                ...fallbackProfile,
                ...data.profile,
                id: userUid,
                isCurrentUser: true,
              }
            : fallbackProfile;

          const friends = objToList(data?.friends);
          const groups = objToList(data?.groups)
            .map((g) => ({
              ...g,
              memberIds: Array.isArray(g.memberIds) && g.memberIds.length > 0 ? g.memberIds : [userUid],
            }))
            .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.createdAt.localeCompare(a.createdAt));

          const expenses = objToList(data?.expenses)
            .map((e) => ({
              ...e,
              comments: Array.isArray(e.comments) ? e.comments : [],
              reactions: Array.isArray(e.reactions) ? e.reactions : [],
              payers: Array.isArray(e.payers) ? e.payers : [],
              splits: Array.isArray(e.splits) ? e.splits : [],
              amountPaise: e.amountPaise ?? toPaise(e.amountInr),
              exchangeRateUsed: e.exchangeRateUsed ?? 1,
              rateSource: e.rateSource ?? 'base',
            }))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

          const settlements = objToList(data?.settlements)
            .map((s) => ({ ...s, amountPaise: s.amountPaise ?? toPaise(s.amountInr) }))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

          const messages = objToList(data?.messages)
            .map((m) => ({
              ...m,
              reactions: Array.isArray(m.reactions) ? m.reactions : [],
              poll: m.poll
                ? {
                    ...m.poll,
                    options: (m.poll.options ?? []).map((o) => ({
                      ...o,
                      voterIds: Array.isArray(o.voterIds) ? o.voterIds : [],
                    })),
                  }
                : undefined,
            }))
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

          const activities = objToList(data?.activities).sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt)
          );

          setStore({
            userProfile: profile,
            defaultCurrency: (data?.profile?.defaultCurrency as CurrencyCode) || 'INR',
            friends,
            groups,
            expenses,
            settlements,
            messages,
            activities,
            members: recomputeMembers(profile, friends, groups),
            syncing: false,
            syncError: null,
          });
        },
        (err) => {
          setStore({ syncing: false, syncError: err.message });
        }
      );
    },

    logout: async () => {
      detachListener();
      await signOut(auth);
    },

    addExpense: async (input) => {
      const userId = get().currentUserId;
      const now = new Date().toISOString();
      const expId = uid('exp');
      const created: Expense = clean({
        ...input,
        id: expId,
        amountPaise: input.amountPaise ?? toPaise(input.amountInr),
        createdBy: userId,
        createdAt: now,
        locked: false,
        deleted: false,
        comments: [],
        reactions: [],
      });

      const delta = getUserExpenseDelta(created, userId);
      const groupName = get().groups.find((g) => g.id === created.groupId)?.name ?? 'Group';
      const actId = uid('act');
      const msgId = uid('m');

      await update(ref(rtdb, `users/${userId}`), {
        [`expenses/${expId}`]: created,
        [`activities/${actId}`]: clean({
          id: actId,
          type: 'expense_added',
          groupId: created.groupId,
          expenseId: expId,
          title: created.title,
          subtitle: `${groupName} · ${created.splitMode} split (₹${created.amountInr.toLocaleString('en-IN')})`,
          amountDelta: delta,
          createdBy: userId,
          createdAt: now,
        }),
        [`messages/${msgId}`]: clean({
          id: msgId,
          groupId: created.groupId,
          senderId: userId,
          expenseId: expId,
          reactions: [],
          createdAt: now,
        }),
      });
      return created;
    },

    updateExpense: async (expenseId, patch) => {
      const userId = get().currentUserId;
      const existing = get().expenses.find((e) => e.id === expenseId);
      if (!existing || existing.locked) return;
      const now = new Date().toISOString();
      const merged: Expense = clean({
        ...existing,
        ...patch,
        id: existing.id,
        updatedAt: now,
      });
      const actId = uid('act');
      await update(ref(rtdb, `users/${userId}`), {
        [`expenses/${expenseId}`]: merged,
        [`activities/${actId}`]: clean({
          id: actId,
          type: 'expense_edited',
          groupId: merged.groupId,
          expenseId: merged.id,
          title: `Edited "${merged.title}"`,
          subtitle: `Updated to ₹${merged.amountInr.toLocaleString('en-IN')} (${merged.splitMode})`,
          createdBy: userId,
          createdAt: now,
        }),
      });
    },

    softDeleteExpense: async (expenseId) => {
      const userId = get().currentUserId;
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!exp || exp.locked) return;
      const now = new Date().toISOString();
      const actId = uid('act');
      await update(ref(rtdb, `users/${userId}`), {
        [`expenses/${expenseId}/deleted`]: true,
        [`activities/${actId}`]: clean({
          id: actId,
          type: 'expense_deleted',
          groupId: exp.groupId,
          expenseId: exp.id,
          title: `Deleted "${exp.title}"`,
          subtitle: 'One-tap restore available in Deleted tab',
          createdBy: userId,
          createdAt: now,
        }),
      });
    },

    restoreExpense: async (expenseId) => {
      const userId = get().currentUserId;
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!exp) return;
      const now = new Date().toISOString();
      const actId = uid('act');
      await update(ref(rtdb, `users/${userId}`), {
        [`expenses/${expenseId}/deleted`]: false,
        [`activities/${actId}`]: clean({
          id: actId,
          type: 'expense_restored',
          groupId: exp.groupId,
          expenseId: exp.id,
          title: `Restored "${exp.title}"`,
          subtitle: `₹${exp.amountInr.toLocaleString('en-IN')} returned to ledger`,
          createdBy: userId,
          createdAt: now,
        }),
      });
    },

    toggleExpenseLock: async (expenseId) => {
      const userId = get().currentUserId;
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!exp) return;
      await set(ref(rtdb, `users/${userId}/expenses/${expenseId}/locked`), !exp.locked);
    },

    addExpenseComment: async (expenseId, text) => {
      const trimmed = text.trim();
      const userId = get().currentUserId;
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!trimmed || !exp) return;
      const next = [
        ...exp.comments,
        { id: uid('c'), memberId: userId, text: trimmed, createdAt: new Date().toISOString() },
      ];
      await set(ref(rtdb, `users/${userId}/expenses/${expenseId}/comments`), next);
    },

    toggleExpenseReaction: async (expenseId, emoji) => {
      const userId = get().currentUserId;
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!exp) return;
      const list = exp.reactions ?? [];
      const existing = list.find((r) => r.emoji === emoji);
      let next = list;
      if (!existing) next = [...list, { emoji, memberIds: [userId] }];
      else {
        const has = existing.memberIds.includes(userId);
        const ids = has ? existing.memberIds.filter((i) => i !== userId) : [...existing.memberIds, userId];
        next = ids.length ? list.map((r) => (r.emoji === emoji ? { ...r, memberIds: ids } : r)) : list.filter((r) => r.emoji !== emoji);
      }
      await set(ref(rtdb, `users/${userId}/expenses/${expenseId}/reactions`), next);
    },

    recordSettlement: async (input) => {
      const userId = get().currentUserId;
      const idempotencyKey =
        input.idempotencyKey ||
        `${input.groupId}-${input.fromMemberId}-${input.toMemberId}-${toPaise(input.amountInr)}-${input.date}-${Math.floor(Date.now() / 60000)}`;

      if (isDuplicateSettlement(get().settlements, idempotencyKey)) {
        return 'duplicate';
      }

      const now = new Date().toISOString();
      const sId = uid('set');
      const s: Settlement = clean({
        ...input,
        id: sId,
        idempotencyKey,
        amountPaise: input.amountPaise ?? toPaise(input.amountInr),
        confirmedByReceiver: input.toMemberId === userId,
        createdBy: userId,
        createdAt: now,
      });

      const members = get().members;
      const fromName = members.find((m) => m.id === s.fromMemberId)?.name ?? 'Member';
      const toName = members.find((m) => m.id === s.toMemberId)?.name ?? 'Member';
      const delta = s.toMemberId === userId ? s.amountInr : s.fromMemberId === userId ? -s.amountInr : 0;
      const actId = uid('act');
      const msgId = uid('m');

      await update(ref(rtdb, `users/${userId}`), {
        [`settlements/${sId}`]: s,
        [`activities/${actId}`]: clean({
          id: actId,
          type: 'settlement',
          groupId: s.groupId,
          title: `${fromName} paid ${toName}`,
          subtitle: `${s.method} settlement${s.note ? ` · ${s.note}` : ''}`,
          amountDelta: delta,
          createdBy: userId,
          createdAt: now,
        }),
        [`messages/${msgId}`]: clean({
          id: msgId,
          groupId: s.groupId,
          senderId: userId,
          text: `${fromName} settled ₹${s.amountInr.toLocaleString('en-IN')} with ${toName} via ${s.method} ✅`,
          reactions: [],
          createdAt: now,
        }),
      });
      return 'recorded';
    },

    confirmSettlement: async (settlementId) => {
      const userId = get().currentUserId;
      await set(ref(rtdb, `users/${userId}/settlements/${settlementId}/confirmedByReceiver`), true);
    },

    addGroup: async (input) => {
      const userId = get().currentUserId;
      const now = new Date().toISOString();
      const gId = uid('g');
      const allMembers = get().members;
      const uniqueIds = Array.from(new Set([userId, ...input.memberIds]));
      const roster = uniqueIds
        .map((id) => allMembers.find((m) => m.id === id))
        .filter((m): m is Member => Boolean(m));

      const created: Group = clean({
        ...input,
        id: gId,
        ownerId: userId,
        memberIds: uniqueIds,
        members: roster,
        pinned: false,
        archived: false,
        createdAt: now,
      });

      const actId = uid('act');
      await update(ref(rtdb, `users/${userId}`), {
        [`groups/${gId}`]: created,
        [`activities/${actId}`]: clean({
          id: actId,
          type: 'group_created',
          groupId: gId,
          title: `Created group "${created.name}"`,
          subtitle: `${created.memberIds.length} members · Budget ₹${created.budget.toLocaleString('en-IN')}`,
          createdBy: userId,
          createdAt: now,
        }),
      });
      return created;
    },

    updateGroup: async (groupId, patch) => {
      const userId = get().currentUserId;
      await update(ref(rtdb, `users/${userId}/groups/${groupId}`), clean(patch));
    },

    togglePinGroup: async (groupId) => {
      const userId = get().currentUserId;
      const g = get().groups.find((x) => x.id === groupId);
      if (!g) return;
      await set(ref(rtdb, `users/${userId}/groups/${groupId}/pinned`), !g.pinned);
    },

    toggleArchiveGroup: async (groupId) => {
      const userId = get().currentUserId;
      const g = get().groups.find((x) => x.id === groupId);
      if (!g) return;
      await set(ref(rtdb, `users/${userId}/groups/${groupId}/archived`), !g.archived);
    },

    removeGroupMember: async (groupId, memberId) => {
      const userId = get().currentUserId;
      const g = get().groups.find((x) => x.id === groupId);
      if (!g || memberId === userId) return;
      const nextIds = g.memberIds.filter((id) => id !== memberId);
      const nextRoster = (g.members ?? []).filter((m) => m.id !== memberId);
      await update(ref(rtdb, `users/${userId}/groups/${groupId}`), {
        memberIds: nextIds,
        members: nextRoster,
      });
    },

    toggleSimplifyDebts: async (groupId) => {
      const userId = get().currentUserId;
      const g = get().groups.find((x) => x.id === groupId);
      if (!g) return;
      await set(ref(rtdb, `users/${userId}/groups/${groupId}/simplifyDebts`), !g.simplifyDebts);
    },

    addFriend: async (name, email, upiId) => {
      const userId = get().currentUserId;
      const cleanName = name.trim();
      const fId = uid('fr');
      const member: Member = {
        id: fId,
        name: cleanName,
        email: email.trim() || `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'friend'}@splitly.app`,
        upiId: upiId.trim() || `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'friend'}@upi`,
        avatarBg: AVATAR_PALETTE[(get().members.length + 1) % AVATAR_PALETTE.length],
        initials: makeInitials(cleanName),
        createdAt: new Date().toISOString(),
      };
      await set(ref(rtdb, `users/${userId}/friends/${fId}`), member);
      return member;
    },

    updateCurrentUser: async (name, upiId) => {
      const userId = get().currentUserId;
      const profile = get().userProfile;
      if (!userId || !profile) return;
      const nextName = name.trim() || profile.name;
      const nextUpi = upiId.trim() || profile.upiId;
      await update(ref(rtdb, `users/${userId}/profile`), {
        name: nextName,
        upiId: nextUpi,
        initials: makeInitials(nextName),
        updatedAt: new Date().toISOString(),
      });
    },

    setDefaultCurrency: async (defaultCurrency) => {
      const userId = get().currentUserId;
      if (!userId) return;
      await update(ref(rtdb, `users/${userId}/profile`), { defaultCurrency });
    },

    sendChatMessage: async (groupId, text) => {
      const trimmed = text.trim();
      const userId = get().currentUserId;
      if (!trimmed || !userId) return;
      const mId = uid('m');
      await set(
        ref(rtdb, `users/${userId}/messages/${mId}`),
        clean({
          id: mId,
          groupId,
          senderId: userId,
          text: trimmed,
          reactions: [],
          createdAt: new Date().toISOString(),
        })
      );
    },

    createChatPoll: async (groupId, question, options) => {
      const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
      const userId = get().currentUserId;
      if (!question.trim() || cleanOpts.length < 2 || !userId) return;
      const mId = uid('m');
      await set(
        ref(rtdb, `users/${userId}/messages/${mId}`),
        clean({
          id: mId,
          groupId,
          senderId: userId,
          poll: {
            question: question.trim(),
            endsInLabel: 'Live poll',
            options: cleanOpts.map((label, idx) => ({
              id: `opt_${Date.now()}_${idx}`,
              label,
              voterIds: [],
            })),
          },
          reactions: [],
          createdAt: new Date().toISOString(),
        })
      );
    },

    votePoll: async (messageId, optionId) => {
      const userId = get().currentUserId;
      const msg = get().messages.find((m) => m.id === messageId);
      if (!msg || !msg.poll) return;
      const nextPoll = {
        ...msg.poll,
        options: msg.poll.options.map((opt) => {
          const without = opt.voterIds.filter((id) => id !== userId);
          if (opt.id === optionId) {
            return {
              ...opt,
              voterIds: opt.voterIds.includes(userId) ? without : [...without, userId],
            };
          }
          return { ...opt, voterIds: without };
        }),
      };
      await set(ref(rtdb, `users/${userId}/messages/${messageId}/poll`), nextPoll);
    },

    toggleMessageReaction: async (messageId, emoji) => {
      const userId = get().currentUserId;
      const msg = get().messages.find((m) => m.id === messageId);
      if (!msg) return;
      const existing = msg.reactions.find((r) => r.emoji === emoji);
      let next = msg.reactions;
      if (!existing) next = [...msg.reactions, { emoji, memberIds: [userId] }];
      else {
        const has = existing.memberIds.includes(userId);
        const ids = has ? existing.memberIds.filter((i) => i !== userId) : [...existing.memberIds, userId];
        next = ids.length ? msg.reactions.map((r) => (r.emoji === emoji ? { ...r, memberIds: ids } : r)) : msg.reactions.filter((r) => r.emoji !== emoji);
      }
      await set(ref(rtdb, `users/${userId}/messages/${messageId}/reactions`), next);
    },

    /** Explicit opt-in Demo Data Seeder for competition judge demos (zero fake data by default). */
    loadDemoData: async () => {
      const userId = get().currentUserId;
      const me = get().userProfile;
      if (!userId || !me) return;
      const now = new Date().toISOString();

      const fRohan: Member = { id: 'demo_rohan', name: 'Rohan', email: 'rohan@demo.app', upiId: 'rohan@okhdfcbank', avatarBg: '#2563EB', initials: 'R', createdAt: now };
      const fSneha: Member = { id: 'demo_sneha', name: 'Sneha', email: 'sneha@demo.app', upiId: 'sneha@ybl', avatarBg: '#DB2777', initials: 'S', createdAt: now };
      const fPriya: Member = { id: 'demo_priya', name: 'Priya', email: 'priya@demo.app', upiId: 'priya@okicici', avatarBg: '#D97706', initials: 'P', createdAt: now };
      const fKabir: Member = { id: 'demo_kabir', name: 'Kabir', email: 'kabir@demo.app', upiId: 'kabir@ibl', avatarBg: '#7C3AED', initials: 'K', createdAt: now };
      const roster = [me, fRohan, fSneha, fPriya, fKabir];

      const gGoa: Group = {
        id: 'demo_goa',
        name: 'Goa Trip',
        type: 'Trip Group',
        emoji: '✈️',
        coverPreset: 'goa-beach',
        ownerId: userId,
        memberIds: roster.map((m) => m.id),
        members: roster,
        budget: 30000,
        pinned: true,
        archived: false,
        simplifyDebts: true,
        defaultSplitMode: 'percentage',
        defaultPercentages: { [me.id]: 20, demo_rohan: 20, demo_sneha: 20, demo_priya: 20, demo_kabir: 20 },
        createdAt: '2026-12-01T09:00:00Z',
      };

      const gFlat: Group = {
        id: 'demo_flat',
        name: 'Flat 402 Crew',
        type: 'Home & Flat',
        emoji: '🏠',
        coverPreset: 'city-flat',
        ownerId: userId,
        memberIds: [me.id, 'demo_rohan', 'demo_kabir'],
        members: [me, fRohan, fKabir],
        budget: 18000,
        pinned: false,
        archived: false,
        simplifyDebts: true,
        defaultSplitMode: 'percentage',
        defaultPercentages: { [me.id]: 40, demo_rohan: 35, demo_kabir: 25 },
        createdAt: '2026-11-20T09:00:00Z',
      };

      const expenses: Record<string, Expense> = {
        demo_exp1: {
          id: 'demo_exp1',
          groupId: 'demo_goa',
          title: 'Flight Tickets',
          category: 'Travel',
          originalAmount: 8000,
          currency: 'INR',
          exchangeRateUsed: 1,
          rateSource: 'base',
          amountInr: 8000,
          amountPaise: 800000,
          date: '2026-12-07',
          createdBy: userId,
          createdAt: '2026-12-07T08:30:00Z',
          payers: [{ memberId: me.id, amount: 8000, amountPaise: 800000 }],
          splitMode: 'equal',
          splits: roster.map((m) => ({ memberId: m.id, amount: 1600, amountPaise: 160000, percentage: 20 })),
          recurrence: 'none',
          comments: [{ id: 'dc1', memberId: 'demo_rohan', text: 'Booked window seats for all of us!', createdAt: '2026-12-07T09:00:00Z' }],
          reactions: [{ emoji: '🔥', memberIds: [me.id] }],
        },
        demo_exp2: {
          id: 'demo_exp2',
          groupId: 'demo_goa',
          title: 'Beach Resort Stay',
          category: 'Stay & Rent',
          originalAmount: 6000,
          currency: 'INR',
          exchangeRateUsed: 1,
          rateSource: 'base',
          amountInr: 6000,
          amountPaise: 600000,
          date: '2026-12-07',
          createdBy: userId,
          createdAt: '2026-12-07T14:20:00Z',
          payers: [{ memberId: 'demo_rohan', amount: 6000, amountPaise: 600000 }],
          splitMode: 'equal',
          splits: roster.map((m) => ({ memberId: m.id, amount: 1200, amountPaise: 120000, percentage: 20 })),
          recurrence: 'none',
          comments: [],
          reactions: [],
        },
        demo_exp3: {
          id: 'demo_exp3',
          groupId: 'demo_goa',
          title: 'Dinner at Beach Shack',
          category: 'Food & Dining',
          originalAmount: 2400,
          currency: 'INR',
          exchangeRateUsed: 1,
          rateSource: 'base',
          amountInr: 2400,
          amountPaise: 240000,
          date: '2026-12-08',
          createdBy: userId,
          createdAt: '2026-12-08T20:45:00Z',
          payers: [{ memberId: 'demo_sneha', amount: 2400, amountPaise: 240000 }],
          splitMode: 'percentage',
          splits: [
            { memberId: me.id, amount: 960, amountPaise: 96000, percentage: 40 },
            { memberId: 'demo_rohan', amount: 720, amountPaise: 72000, percentage: 30 },
            { memberId: 'demo_sneha', amount: 480, amountPaise: 48000, percentage: 20 },
            { memberId: 'demo_priya', amount: 240, amountPaise: 24000, percentage: 10 },
          ],
          recurrence: 'none',
          notes: 'Custom percentage split (40% / 30% / 20% / 10%)',
          comments: [],
          reactions: [],
        },
        demo_exp4: {
          id: 'demo_exp4',
          groupId: 'demo_goa',
          title: 'Scooters & Fuel',
          category: 'Travel',
          originalAmount: 4250,
          currency: 'INR',
          exchangeRateUsed: 1,
          rateSource: 'base',
          amountInr: 4250,
          amountPaise: 425000,
          date: '2026-12-08',
          createdBy: userId,
          createdAt: '2026-12-08T11:00:00Z',
          payers: [{ memberId: 'demo_priya', amount: 4250, amountPaise: 425000 }],
          splitMode: 'equal',
          splits: roster.map((m) => ({ memberId: m.id, amount: 850, amountPaise: 85000, percentage: 20 })),
          recurrence: 'none',
          comments: [],
          reactions: [],
        },
        demo_exp5: {
          id: 'demo_exp5',
          groupId: 'demo_flat',
          title: 'Wi-Fi & Electricity',
          category: 'Utilities',
          originalAmount: 3600,
          currency: 'INR',
          exchangeRateUsed: 1,
          rateSource: 'base',
          amountInr: 3600,
          amountPaise: 360000,
          date: '2026-12-05',
          createdBy: userId,
          createdAt: '2026-12-05T10:00:00Z',
          payers: [{ memberId: me.id, amount: 3600, amountPaise: 360000 }],
          splitMode: 'percentage',
          splits: [
            { memberId: me.id, amount: 1440, amountPaise: 144000, percentage: 40 },
            { memberId: 'demo_rohan', amount: 1260, amountPaise: 126000, percentage: 35 },
            { memberId: 'demo_kabir', amount: 900, amountPaise: 90000, percentage: 25 },
          ],
          recurrence: 'monthly',
          comments: [],
          reactions: [],
        },
      };

      const messages: Record<string, ChatMessage> = {
        dm1: { id: 'dm1', groupId: 'demo_goa', senderId: 'demo_rohan', text: 'Dinner at beach side tonight? 🌊', reactions: [], createdAt: '2026-12-08T20:24:00Z' },
        dm2: { id: 'dm2', groupId: 'demo_goa', senderId: me.id, text: 'Sounds good! 👍', reactions: [], createdAt: '2026-12-08T20:25:00Z' },
        dm3: {
          id: 'dm3',
          groupId: 'demo_goa',
          senderId: 'demo_sneha',
          expenseId: 'demo_exp3',
          reactions: [
            { emoji: '👍', memberIds: [me.id, 'demo_rohan'] },
            { emoji: '❤️', memberIds: ['demo_priya'] },
          ],
          createdAt: '2026-12-08T20:46:00Z',
        },
        dm4: {
          id: 'dm4',
          groupId: 'demo_goa',
          senderId: 'demo_sneha',
          poll: {
            question: 'Where shall we eat tomorrow?',
            endsInLabel: 'Ends in 1h',
            options: [
              { id: 'dopt1', label: 'Beach Cafe', voterIds: [me.id, 'demo_rohan', 'demo_sneha'] },
              { id: 'dopt2', label: 'Local Goan Restaurant', voterIds: ['demo_priya', 'demo_kabir'] },
            ],
          },
          reactions: [],
          createdAt: '2026-12-08T20:48:00Z',
        },
      };

      const activities: Record<string, ActivityEntry> = {
        da1: { id: 'da1', type: 'expense_added', groupId: 'demo_goa', expenseId: 'demo_exp3', title: 'Dinner at Beach Shack', subtitle: 'Goa Trip · 40/30/20/10% split (₹2,400)', amountDelta: -960, createdBy: userId, createdAt: '2026-12-08T20:45:00Z' },
        da2: { id: 'da2', type: 'expense_added', groupId: 'demo_goa', expenseId: 'demo_exp1', title: 'Flight Tickets', subtitle: 'Goa Trip · equal split (₹8,000)', amountDelta: 6400, createdBy: userId, createdAt: '2026-12-07T08:30:00Z' },
        da3: { id: 'da3', type: 'expense_added', groupId: 'demo_flat', expenseId: 'demo_exp5', title: 'Wi-Fi & Electricity', subtitle: 'Flat 402 Crew · 40/35/25% split (₹3,600)', amountDelta: 2160, createdBy: userId, createdAt: '2026-12-05T10:00:00Z' },
      };

      await update(ref(rtdb, `users/${userId}`), {
        friends: { demo_rohan: fRohan, demo_sneha: fSneha, demo_priya: fPriya, demo_kabir: fKabir },
        groups: { demo_goa: gGoa, demo_flat: gFlat },
        expenses,
        messages,
        activities,
      });
    },

    importBackupJson: async (raw) => {
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed.groups)) return false;
        const userId = get().currentUserId;
        if (!userId) return false;

        const patch: Record<string, unknown> = {};
        if (Array.isArray(parsed.friends)) {
          (parsed.friends as Member[]).forEach((f) => {
            if (f.id && f.id !== userId) patch[`friends/${f.id}`] = clean(f);
          });
        }
        (parsed.groups as Group[]).forEach((g) => {
          patch[`groups/${g.id}`] = clean({
            ...g,
            ownerId: userId,
            memberIds: Array.from(new Set([userId, ...(g.memberIds ?? [])])),
          });
        });
        if (Array.isArray(parsed.expenses)) {
          (parsed.expenses as Expense[]).forEach((e) => {
            patch[`expenses/${e.id}`] = clean({ ...e, createdBy: userId });
          });
        }
        if (Array.isArray(parsed.settlements)) {
          (parsed.settlements as Settlement[]).forEach((s) => {
            patch[`settlements/${s.id}`] = clean({ ...s, createdBy: userId });
          });
        }
        await update(ref(rtdb, `users/${userId}`), patch);
        return true;
      } catch {
        return false;
      }
    },

    importCsvToGroup: async (groupId, rawCsv) => {
      const parsed = parseCsvExpenses(rawCsv);
      const grp = get().groups.find((g) => g.id === groupId);
      const userId = get().currentUserId;
      if (!grp || !userId || parsed.length === 0) return 0;

      const fx = get().fxRates;
      for (const row of parsed) {
        const rate = fx[row.currency] ?? 1;
        const amountInr = Math.round(row.amount * rate * 100) / 100;
        const each = Math.round((amountInr / grp.memberIds.length) * 100) / 100;
        await get().addExpense({
          groupId,
          title: row.title,
          category: row.category,
          originalAmount: row.amount,
          currency: row.currency,
          exchangeRateUsed: rate,
          rateSource: row.currency === 'INR' ? 'base' : 'cached',
          amountInr,
          amountPaise: toPaise(amountInr),
          date: row.date,
          payers: [{ memberId: userId, amount: amountInr, amountPaise: toPaise(amountInr) }],
          splitMode: 'equal',
          splits: grp.memberIds.map((id) => ({ memberId: id, amount: each, amountPaise: toPaise(each) })),
          recurrence: 'none',
        });
      }
      return parsed.length;
    },
  };
});
