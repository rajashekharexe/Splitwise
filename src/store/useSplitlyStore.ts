import { signOut, type User as FirebaseUser } from 'firebase/auth';
import { get as dbGet, onValue, ref, set, update, type Unsubscribe } from 'firebase/database';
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

interface SharedGroupPayload {
  meta: Group;
  memberUids?: Record<string, boolean>;
  members?: Record<string, Member>;
  expenses?: Record<string, Expense>;
  settlements?: Record<string, Settlement>;
  messages?: Record<string, ChatMessage>;
  activities?: Record<string, ActivityEntry>;
}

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

  addGroup: (g: Omit<Group, 'id' | 'createdAt' | 'ownerId' | 'inviteCode'>) => Promise<Group>;
  joinGroupByCode: (code: string) => Promise<{ ok: boolean; groupId?: string; message: string }>;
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

function makeInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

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

let userUnsub: Unsubscribe | null = null;
const groupUnsubs = new Map<string, Unsubscribe>();
const sharedDataByGroup = new Map<string, SharedGroupPayload>();

function detachAllListeners() {
  if (userUnsub) {
    userUnsub();
    userUnsub = null;
  }
  groupUnsubs.forEach((u) => u());
  groupUnsubs.clear();
  sharedDataByGroup.clear();
}

export const useSplitlyStore = create<SplitlyState>((setStore, get) => {
  const recomputeMembers = (profile: Member | null, friends: Member[], groups: Group[]) => {
    const byId = new Map<string, Member>();
    if (profile) byId.set(profile.id, profile);
    friends.forEach((f) => byId.set(f.id, f));
    groups.forEach((g) => g.members?.forEach((m) => { if (!byId.has(m.id)) byId.set(m.id, m); }));
    return Array.from(byId.values());
  };

  const flushSharedGroups = () => {
    const userId = get().currentUserId;
    const groups: Group[] = [];
    const expenses: Expense[] = [];
    const settlements: Settlement[] = [];
    const messages: ChatMessage[] = [];
    const activities: ActivityEntry[] = [];

    for (const [gId, payload] of sharedDataByGroup.entries()) {
      if (!payload?.meta) continue;
      const roster = objToList(payload.members);
      const rosterIds = roster.map((m) => m.id);
      const metaIds = Array.isArray(payload.meta.memberIds) ? payload.meta.memberIds : [];
      const mergedIds = Array.from(new Set([...metaIds, ...rosterIds, ...(userId ? [userId] : [])]));

      groups.push({
        ...payload.meta,
        id: gId,
        memberIds: mergedIds,
        members: roster,
      });

      objToList(payload.expenses).forEach((e) => {
        expenses.push({
          ...e,
          groupId: gId,
          comments: Array.isArray(e.comments) ? e.comments : [],
          reactions: Array.isArray(e.reactions) ? e.reactions : [],
          payers: Array.isArray(e.payers) ? e.payers : [],
          splits: Array.isArray(e.splits) ? e.splits : [],
          amountPaise: e.amountPaise ?? toPaise(e.amountInr),
          exchangeRateUsed: e.exchangeRateUsed ?? 1,
          rateSource: e.rateSource ?? 'base',
        });
      });

      objToList(payload.settlements).forEach((s) => {
        settlements.push({
          ...s,
          groupId: gId,
          amountPaise: s.amountPaise ?? toPaise(s.amountInr),
        });
      });

      objToList(payload.messages).forEach((m) => {
        messages.push({
          ...m,
          groupId: gId,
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
        });
      });

      objToList(payload.activities).forEach((a) => {
        activities.push({ ...a, groupId: gId });
      });
    }

    groups.sort(
      (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.createdAt.localeCompare(a.createdAt)
    );
    expenses.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    settlements.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    activities.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    setStore((state) => ({
      groups,
      expenses,
      settlements,
      messages,
      activities,
      members: recomputeMembers(state.userProfile, state.friends, groups),
      syncing: false,
      syncError: null,
    }));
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
      detachAllListeners();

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

      // Listen to /users/{uid} (profile, friends, joinedGroupIds)
      userUnsub = onValue(
        ref(rtdb, `users/${userUid}`),
        (snapshot) => {
          const data = snapshot.val() as {
            profile?: Member & { defaultCurrency?: CurrencyCode };
            friends?: Record<string, Member>;
            joinedGroupIds?: Record<string, boolean>;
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
            ? { ...fallbackProfile, ...data.profile, id: userUid, isCurrentUser: true }
            : fallbackProfile;
          const friends = objToList(data?.friends);
          const joinedIds = Object.entries(data?.joinedGroupIds ?? {})
            .filter(([, ok]) => Boolean(ok))
            .map(([id]) => id);
          const joinedSet = new Set(joinedIds);

          // Remove listeners for left groups
          for (const [gId, unsub] of groupUnsubs.entries()) {
            if (!joinedSet.has(gId)) {
              unsub();
              groupUnsubs.delete(gId);
              sharedDataByGroup.delete(gId);
            }
          }

          // Attach live listeners to each shared group
          for (const gId of joinedIds) {
            if (groupUnsubs.has(gId)) continue;
            const unsub = onValue(ref(rtdb, `sharedGroups/${gId}`), (gSnap) => {
              const val = gSnap.val() as SharedGroupPayload | null;
              if (val) sharedDataByGroup.set(gId, val);
              else sharedDataByGroup.delete(gId);
              flushSharedGroups();
            });
            groupUnsubs.set(gId, unsub);
          }

          setStore((state) => ({
            userProfile: profile,
            defaultCurrency: (data?.profile?.defaultCurrency as CurrencyCode) || 'INR',
            friends,
            members: recomputeMembers(profile, friends, state.groups),
            syncing: false,
            syncError: null,
          }));

          if (joinedIds.length === 0) {
            flushSharedGroups();
          }
        },
        (err) => {
          setStore({ syncing: false, syncError: err.message });
        }
      );
    },

    logout: async () => {
      detachAllListeners();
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

      await update(ref(rtdb, `sharedGroups/${created.groupId}`), {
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
      const merged: Expense = clean({ ...existing, ...patch, id: existing.id, updatedAt: now });
      const actId = uid('act');
      await update(ref(rtdb, `sharedGroups/${merged.groupId}`), {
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
      await update(ref(rtdb, `sharedGroups/${exp.groupId}`), {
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
      await update(ref(rtdb, `sharedGroups/${exp.groupId}`), {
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
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!exp) return;
      await set(ref(rtdb, `sharedGroups/${exp.groupId}/expenses/${expenseId}/locked`), !exp.locked);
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
      await set(ref(rtdb, `sharedGroups/${exp.groupId}/expenses/${expenseId}/comments`), next);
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
      await set(ref(rtdb, `sharedGroups/${exp.groupId}/expenses/${expenseId}/reactions`), next);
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

      await update(ref(rtdb, `sharedGroups/${s.groupId}`), {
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
      const s = get().settlements.find((x) => x.id === settlementId);
      if (!s) return;
      await set(ref(rtdb, `sharedGroups/${s.groupId}/settlements/${settlementId}/confirmedByReceiver`), true);
    },

    addGroup: async (input) => {
      const userId = get().currentUserId;
      const now = new Date().toISOString();
      const gId = uid('g');
      const inviteCode = makeInviteCode();
      const allMembers = get().members;
      const uniqueIds = Array.from(new Set([userId, ...input.memberIds]));
      const membersMap: Record<string, Member> = {};
      uniqueIds.forEach((id) => {
        const m = allMembers.find((x) => x.id === id);
        if (m) membersMap[id] = clean(m);
      });

      const meta: Group = clean({
        ...input,
        id: gId,
        ownerId: userId,
        inviteCode,
        memberIds: uniqueIds,
        pinned: false,
        archived: false,
        createdAt: now,
      });

      const actId = uid('act');
      await set(ref(rtdb, `sharedGroups/${gId}`), {
        meta,
        memberUids: { [userId]: true },
        members: membersMap,
        activities: {
          [actId]: clean({
            id: actId,
            type: 'group_created',
            groupId: gId,
            title: `Created group "${meta.name}"`,
            subtitle: `Invite Code: ${inviteCode} · ${uniqueIds.length} members`,
            createdBy: userId,
            createdAt: now,
          }),
        },
      });

      await set(ref(rtdb, `inviteCodes/${inviteCode}`), {
        groupId: gId,
        groupName: meta.name,
        createdBy: userId,
        createdAt: now,
      });

      await set(ref(rtdb, `users/${userId}/joinedGroupIds/${gId}`), true);

      return { ...meta, members: Object.values(membersMap) };
    },

    joinGroupByCode: async (rawCode) => {
      const code = rawCode.trim().toUpperCase();
      const userId = get().currentUserId;
      const profile = get().userProfile;
      if (!code || !userId || !profile) {
        return { ok: false, message: 'Enter a valid 6-character invite code' };
      }

      const codeSnap = await dbGet(ref(rtdb, `inviteCodes/${code}`));
      if (!codeSnap.exists()) {
        return { ok: false, message: `Invite code "${code}" not found` };
      }
      const { groupId, groupName } = codeSnap.val() as { groupId: string; groupName?: string };

      // 1. Add self to sharedGroups/{groupId}/memberUids/{userId}
      await set(ref(rtdb, `sharedGroups/${groupId}/memberUids/${userId}`), true);
      // 2. Add real user profile to sharedGroups/{groupId}/members/{userId}
      await set(ref(rtdb, `sharedGroups/${groupId}/members/${userId}`), clean(profile));
      // 3. Link group to user's joinedGroupIds + post live welcome message
      await set(ref(rtdb, `users/${userId}/joinedGroupIds/${groupId}`), true);
      const mId = uid('m');
      await set(
        ref(rtdb, `sharedGroups/${groupId}/messages/${mId}`),
        clean({
          id: mId,
          groupId,
          senderId: userId,
          text: `${profile.name} joined the group live! 🎉`,
          reactions: [],
          createdAt: new Date().toISOString(),
        })
      );

      return { ok: true, groupId, message: `Joined "${groupName ?? 'group'}" live!` };
    },

    updateGroup: async (groupId, patch) => {
      await update(ref(rtdb, `sharedGroups/${groupId}/meta`), clean(patch));
    },

    togglePinGroup: async (groupId) => {
      const g = get().groups.find((x) => x.id === groupId);
      if (!g) return;
      await set(ref(rtdb, `sharedGroups/${groupId}/meta/pinned`), !g.pinned);
    },

    toggleArchiveGroup: async (groupId) => {
      const g = get().groups.find((x) => x.id === groupId);
      if (!g) return;
      await set(ref(rtdb, `sharedGroups/${groupId}/meta/archived`), !g.archived);
    },

    removeGroupMember: async (groupId, memberId) => {
      const userId = get().currentUserId;
      const g = get().groups.find((x) => x.id === groupId);
      if (!g || memberId === userId) return;
      const nextIds = g.memberIds.filter((id) => id !== memberId);
      await update(ref(rtdb, `sharedGroups/${groupId}`), {
        'meta/memberIds': nextIds,
        [`members/${memberId}`]: null,
      });
    },

    toggleSimplifyDebts: async (groupId) => {
      const g = get().groups.find((x) => x.id === groupId);
      if (!g) return;
      await set(ref(rtdb, `sharedGroups/${groupId}/meta/simplifyDebts`), !g.simplifyDebts);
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
      const updated = {
        ...profile,
        name: nextName,
        upiId: nextUpi,
        initials: makeInitials(nextName),
        updatedAt: new Date().toISOString(),
      };
      await update(ref(rtdb, `users/${userId}/profile`), updated);
      // Sync updated display name & UPI across all joined shared groups too
      for (const g of get().groups) {
        await set(ref(rtdb, `sharedGroups/${g.id}/members/${userId}`), clean(updated));
      }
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
        ref(rtdb, `sharedGroups/${groupId}/messages/${mId}`),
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
        ref(rtdb, `sharedGroups/${groupId}/messages/${mId}`),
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
      await set(ref(rtdb, `sharedGroups/${msg.groupId}/messages/${messageId}/poll`), nextPoll);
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
      await set(ref(rtdb, `sharedGroups/${msg.groupId}/messages/${messageId}/reactions`), next);
    },

    loadDemoData: async () => {
      const userId = get().currentUserId;
      const me = get().userProfile;
      if (!userId || !me) return;

      const fRohan = await get().addFriend('Rohan', 'rohan@demo.app', 'rohan@okhdfcbank');
      const fSneha = await get().addFriend('Sneha', 'sneha@demo.app', 'sneha@ybl');
      const fPriya = await get().addFriend('Priya', 'priya@demo.app', 'priya@okicici');

      const goa = await get().addGroup({
        name: 'Goa Trip',
        type: 'Trip Group',
        emoji: '✈️',
        coverPreset: 'goa-beach',
        memberIds: [userId, fRohan.id, fSneha.id, fPriya.id],
        budget: 30000,
        simplifyDebts: true,
        defaultSplitMode: 'percentage',
        defaultPercentages: { [userId]: 25, [fRohan.id]: 25, [fSneha.id]: 25, [fPriya.id]: 25 },
      });

      await get().addExpense({
        groupId: goa.id,
        title: 'Flight Tickets',
        category: 'Travel',
        originalAmount: 8000,
        currency: 'INR',
        exchangeRateUsed: 1,
        rateSource: 'base',
        amountInr: 8000,
        amountPaise: 800000,
        date: '2026-12-07',
        payers: [{ memberId: userId, amount: 8000, amountPaise: 800000 }],
        splitMode: 'equal',
        splits: [userId, fRohan.id, fSneha.id, fPriya.id].map((id) => ({
          memberId: id,
          amount: 2000,
          amountPaise: 200000,
          percentage: 25,
        })),
        recurrence: 'none',
      });

      await get().addExpense({
        groupId: goa.id,
        title: 'Dinner at Beach Shack',
        category: 'Food & Dining',
        originalAmount: 2400,
        currency: 'INR',
        exchangeRateUsed: 1,
        rateSource: 'base',
        amountInr: 2400,
        amountPaise: 240000,
        date: '2026-12-08',
        payers: [{ memberId: fSneha.id, amount: 2400, amountPaise: 240000 }],
        splitMode: 'percentage',
        splits: [
          { memberId: userId, amount: 960, amountPaise: 96000, percentage: 40 },
          { memberId: fRohan.id, amount: 720, amountPaise: 72000, percentage: 30 },
          { memberId: fSneha.id, amount: 480, amountPaise: 48000, percentage: 20 },
          { memberId: fPriya.id, amount: 240, amountPaise: 24000, percentage: 10 },
        ],
        recurrence: 'none',
        notes: 'Custom percentage split (40% / 30% / 20% / 10%)',
      });

      await get().createChatPoll(goa.id, 'Where shall we eat tomorrow?', [
        'Beach Cafe',
        'Local Goan Restaurant',
      ]);
    },

    importBackupJson: async (raw) => {
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed.groups)) return false;
        for (const g of parsed.groups as Group[]) {
          await get().addGroup({
            name: g.name,
            type: g.type ?? 'Friends',
            emoji: g.emoji ?? '🎉',
            coverPreset: g.coverPreset ?? 'goa-beach',
            memberIds: g.memberIds ?? [],
            budget: g.budget ?? 10000,
            simplifyDebts: Boolean(g.simplifyDebts),
            defaultSplitMode: g.defaultSplitMode ?? 'percentage',
          });
        }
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
