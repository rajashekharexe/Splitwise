import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { signOut, type User as FirebaseUser } from 'firebase/auth';
import { create } from 'zustand';
import { auth, db } from '../lib/firebase';
import type {
  ActivityEntry,
  ChatMessage,
  CurrencyCode,
  Expense,
  Group,
  Member,
  Settlement,
} from '../types/splitly';
import { getUserExpenseDelta } from '../utils/math';

interface SplitlyState {
  authReady: boolean;
  syncing: boolean;
  currentUserId: string;
  defaultCurrency: CurrencyCode;
  userProfile: Member | null;
  friends: Member[];
  members: Member[]; // combined [userProfile, ...friends]
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  messages: ChatMessage[];
  activities: ActivityEntry[];

  // Lifecycle
  bindUserSession: (fbUser: FirebaseUser | null) => void;
  logout: () => Promise<void>;

  // Firestore-backed Actions
  addExpense: (exp: Omit<Expense, 'id' | 'createdAt' | 'createdBy' | 'comments'>) => Promise<Expense>;
  softDeleteExpense: (expenseId: string) => Promise<void>;
  restoreExpense: (expenseId: string) => Promise<void>;
  toggleExpenseLock: (expenseId: string) => Promise<void>;
  addExpenseComment: (expenseId: string, text: string) => Promise<void>;

  recordSettlement: (s: Omit<Settlement, 'id' | 'createdAt' | 'createdBy'>) => Promise<void>;

  addGroup: (g: Omit<Group, 'id' | 'createdAt' | 'ownerId' | 'memberUids'>) => Promise<Group>;
  updateGroup: (groupId: string, patch: Partial<Group>) => Promise<void>;
  toggleSimplifyDebts: (groupId: string) => Promise<void>;

  addFriend: (name: string, email: string, upiId: string) => Promise<Member>;
  updateCurrentUser: (name: string, upiId: string) => Promise<void>;
  setDefaultCurrency: (c: CurrencyCode) => Promise<void>;

  sendChatMessage: (groupId: string, text: string) => Promise<void>;
  createChatPoll: (groupId: string, question: string, options: string[]) => Promise<void>;
  votePoll: (messageId: string, optionId: string) => Promise<void>;
  toggleMessageReaction: (messageId: string, emoji: string) => Promise<void>;

  importBackupJson: (raw: string) => Promise<boolean>;
}

const uid = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
const AVATAR_PALETTE = ['#0F9D58', '#2563EB', '#DB2777', '#D97706', '#7C3AED', '#0891B2', '#DC2626'];

function stripUndefined<T>(obj: T): T {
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

// Active Firestore listener teardown registry
let rootUnsubs: Unsubscribe[] = [];
const groupSubUnsubs = new Map<string, Unsubscribe[]>();
const expensesByGroup = new Map<string, Expense[]>();
const settlementsByGroup = new Map<string, Settlement[]>();
const messagesByGroup = new Map<string, ChatMessage[]>();
const activitiesByGroup = new Map<string, ActivityEntry[]>();

function cleanupAllListeners() {
  rootUnsubs.forEach((u) => u());
  rootUnsubs = [];
  groupSubUnsubs.forEach((arr) => arr.forEach((u) => u()));
  groupSubUnsubs.clear();
  expensesByGroup.clear();
  settlementsByGroup.clear();
  messagesByGroup.clear();
  activitiesByGroup.clear();
}

export const useSplitlyStore = create<SplitlyState>((set, get) => {
  const flushCombined = () => {
    const allExpenses = Array.from(expensesByGroup.values())
      .flat()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const allSettlements = Array.from(settlementsByGroup.values())
      .flat()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const allMessages = Array.from(messagesByGroup.values())
      .flat()
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const allActivities = Array.from(activitiesByGroup.values())
      .flat()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    set({
      expenses: allExpenses,
      settlements: allSettlements,
      messages: allMessages,
      activities: allActivities,
    });
  };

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
    currentUserId: '',
    defaultCurrency: 'INR',
    userProfile: null,
    friends: [],
    members: [],
    groups: [],
    expenses: [],
    settlements: [],
    messages: [],
    activities: [],

    bindUserSession: (fbUser) => {
      cleanupAllListeners();

      if (!fbUser) {
        set({
          authReady: true,
          syncing: false,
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
        (fbUser.email ? fbUser.email.split('@')[0] : 'Guest User');
      const now = new Date().toISOString();
      const fallbackProfile: Member = {
        id: userUid,
        name: defaultName,
        email: fbUser.email ?? 'guest@splitly.app',
        upiId: `${defaultName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'user'}@upi`,
        avatarBg: '#0F9D58',
        initials: makeInitials(defaultName),
        isCurrentUser: true,
      };

      set({
        authReady: true,
        syncing: true,
        currentUserId: userUid,
        userProfile: fallbackProfile,
        members: [fallbackProfile],
      });

      // 1. User Profile listener (+ ensure doc exists)
      const userRef = doc(db, 'users', userUid);
      const unsubUser = onSnapshot(userRef, (snap) => {
        if (!snap.exists()) {
          void setDoc(userRef, {
            uid: userUid,
            name: fallbackProfile.name,
            email: fallbackProfile.email,
            upiId: fallbackProfile.upiId,
            avatarBg: fallbackProfile.avatarBg,
            initials: fallbackProfile.initials,
            defaultCurrency: 'INR',
            createdAt: now,
            updatedAt: now,
          });
          return;
        }
        const d = snap.data();
        const profile: Member = {
          id: userUid,
          name: d.name || fallbackProfile.name,
          email: d.email || fallbackProfile.email,
          upiId: d.upiId || fallbackProfile.upiId,
          avatarBg: d.avatarBg || '#0F9D58',
          initials: d.initials || makeInitials(d.name || fallbackProfile.name),
          isCurrentUser: true,
        };
        set((state) => ({
          userProfile: profile,
          defaultCurrency: (d.defaultCurrency as CurrencyCode) || 'INR',
          members: recomputeMembers(profile, state.friends, state.groups),
          syncing: false,
        }));
      });

      // 2. Friends listener
      const unsubFriends = onSnapshot(collection(db, 'users', userUid, 'friends'), (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as Member), id: d.id }));
        set((state) => ({
          friends: list,
          members: recomputeMembers(state.userProfile, list, state.groups),
        }));
      });

      // 3. Groups listener (where memberUids contains userUid)
      const groupsQuery = query(
        collection(db, 'groups'),
        where('memberUids', 'array-contains', userUid)
      );
      const unsubGroups = onSnapshot(groupsQuery, (snap) => {
        const groupsList = snap.docs
          .map((d) => {
            const data = d.data() as Group;
            const roster = Array.isArray(data.members) ? data.members : [];
            const derivedIds =
              Array.isArray(data.memberIds) && data.memberIds.length > 0
                ? data.memberIds
                : roster.map((m) => m.id);
            return { ...data, id: d.id, memberIds: derivedIds };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        const activeIds = new Set(groupsList.map((g) => g.id));

        // Remove stale group listeners
        for (const [gId, unsubs] of groupSubUnsubs.entries()) {
          if (!activeIds.has(gId)) {
            unsubs.forEach((u) => u());
            groupSubUnsubs.delete(gId);
            expensesByGroup.delete(gId);
            settlementsByGroup.delete(gId);
            messagesByGroup.delete(gId);
            activitiesByGroup.delete(gId);
          }
        }

        // Attach subcollection listeners for each new group
        for (const g of groupsList) {
          if (groupSubUnsubs.has(g.id)) continue;
          const uExp = onSnapshot(collection(db, 'groups', g.id, 'expenses'), (s) => {
            expensesByGroup.set(
              g.id,
              s.docs.map((x) => ({ ...(x.data() as Expense), id: x.id, groupId: g.id }))
            );
            flushCombined();
          });
          const uSet = onSnapshot(collection(db, 'groups', g.id, 'settlements'), (s) => {
            settlementsByGroup.set(
              g.id,
              s.docs.map((x) => ({ ...(x.data() as Settlement), id: x.id, groupId: g.id }))
            );
            flushCombined();
          });
          const uMsg = onSnapshot(collection(db, 'groups', g.id, 'messages'), (s) => {
            messagesByGroup.set(
              g.id,
              s.docs.map((x) => ({ ...(x.data() as ChatMessage), id: x.id, groupId: g.id }))
            );
            flushCombined();
          });
          const uAct = onSnapshot(collection(db, 'groups', g.id, 'activities'), (s) => {
            activitiesByGroup.set(
              g.id,
              s.docs.map((x) => ({ ...(x.data() as ActivityEntry), id: x.id, groupId: g.id }))
            );
            flushCombined();
          });
          groupSubUnsubs.set(g.id, [uExp, uSet, uMsg, uAct]);
        }

        set((state) => ({
          groups: groupsList,
          members: recomputeMembers(state.userProfile, state.friends, groupsList),
          syncing: false,
        }));
        flushCombined();
      });

      rootUnsubs = [unsubUser, unsubFriends, unsubGroups];
    },

    logout: async () => {
      cleanupAllListeners();
      await signOut(auth);
    },

    addExpense: async (input) => {
      const userId = get().currentUserId;
      const now = new Date().toISOString();
      const expId = uid('exp');
      const created: Expense = stripUndefined({
        ...input,
        id: expId,
        createdBy: userId,
        createdAt: now,
        locked: false,
        deleted: false,
        comments: [],
      });

      await setDoc(doc(db, 'groups', created.groupId, 'expenses', expId), created);

      const delta = getUserExpenseDelta(created, userId);
      const groupName = get().groups.find((g) => g.id === created.groupId)?.name ?? 'Group';
      const actId = uid('act');
      const activity: ActivityEntry = stripUndefined({
        id: actId,
        type: 'expense_added',
        groupId: created.groupId,
        expenseId: expId,
        title: created.title,
        subtitle: `${groupName} · ${created.splitMode} split (₹${created.amountInr.toLocaleString('en-IN')})`,
        amountDelta: delta,
        createdBy: userId,
        createdAt: now,
      });
      await setDoc(doc(db, 'groups', created.groupId, 'activities', actId), activity);

      const msgId = uid('m');
      const chatCard: ChatMessage = stripUndefined({
        id: msgId,
        groupId: created.groupId,
        senderId: userId,
        expenseId: expId,
        reactions: [],
        createdAt: now,
      });
      await setDoc(doc(db, 'groups', created.groupId, 'messages', msgId), chatCard);

      return created;
    },

    softDeleteExpense: async (expenseId) => {
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!exp || exp.locked) return;
      const userId = get().currentUserId;
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'groups', exp.groupId, 'expenses', exp.id), { deleted: true });
      const actId = uid('act');
      await setDoc(
        doc(db, 'groups', exp.groupId, 'activities', actId),
        stripUndefined({
          id: actId,
          type: 'expense_deleted',
          groupId: exp.groupId,
          expenseId: exp.id,
          title: `Deleted "${exp.title}"`,
          subtitle: 'Restore anytime from Deleted tab',
          createdBy: userId,
          createdAt: now,
        })
      );
    },

    restoreExpense: async (expenseId) => {
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!exp) return;
      const userId = get().currentUserId;
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'groups', exp.groupId, 'expenses', exp.id), { deleted: false });
      const actId = uid('act');
      await setDoc(
        doc(db, 'groups', exp.groupId, 'activities', actId),
        stripUndefined({
          id: actId,
          type: 'expense_restored',
          groupId: exp.groupId,
          expenseId: exp.id,
          title: `Restored "${exp.title}"`,
          subtitle: `₹${exp.amountInr.toLocaleString('en-IN')} added back to ledger`,
          createdBy: userId,
          createdAt: now,
        })
      );
    },

    toggleExpenseLock: async (expenseId) => {
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!exp) return;
      await updateDoc(doc(db, 'groups', exp.groupId, 'expenses', exp.id), { locked: !exp.locked });
    },

    addExpenseComment: async (expenseId, text) => {
      const trimmed = text.trim();
      const exp = get().expenses.find((e) => e.id === expenseId);
      if (!trimmed || !exp) return;
      const userId = get().currentUserId;
      const updated = [
        ...exp.comments,
        { id: uid('c'), memberId: userId, text: trimmed, createdAt: new Date().toISOString() },
      ];
      await updateDoc(doc(db, 'groups', exp.groupId, 'expenses', exp.id), { comments: updated });
    },

    recordSettlement: async (input) => {
      const userId = get().currentUserId;
      const now = new Date().toISOString();
      const sId = uid('set');
      const s: Settlement = stripUndefined({
        ...input,
        id: sId,
        createdBy: userId,
        createdAt: now,
      });
      await setDoc(doc(db, 'groups', s.groupId, 'settlements', sId), s);

      const members = get().members;
      const fromName = members.find((m) => m.id === s.fromMemberId)?.name ?? 'Member';
      const toName = members.find((m) => m.id === s.toMemberId)?.name ?? 'Member';
      const delta =
        s.toMemberId === userId ? s.amountInr : s.fromMemberId === userId ? -s.amountInr : 0;

      const actId = uid('act');
      await setDoc(
        doc(db, 'groups', s.groupId, 'activities', actId),
        stripUndefined({
          id: actId,
          type: 'settlement',
          groupId: s.groupId,
          title: `${fromName} paid ${toName}`,
          subtitle: `${s.method} settlement${s.note ? ` · ${s.note}` : ''}`,
          amountDelta: delta,
          createdBy: userId,
          createdAt: now,
        })
      );

      const msgId = uid('m');
      await setDoc(
        doc(db, 'groups', s.groupId, 'messages', msgId),
        stripUndefined({
          id: msgId,
          groupId: s.groupId,
          senderId: userId,
          text: `${fromName} settled ₹${s.amountInr.toLocaleString('en-IN')} with ${toName} via ${s.method} ✅`,
          reactions: [],
          createdAt: now,
        })
      );
    },

    addGroup: async (input) => {
      const userId = get().currentUserId;
      const now = new Date().toISOString();
      const gId = uid('g');
      const allMembers = get().members;
      const uniqueMemberIds = Array.from(new Set([userId, ...input.memberIds]));
      const memberRoster = uniqueMemberIds
        .map((id) => allMembers.find((m) => m.id === id))
        .filter((m): m is Member => Boolean(m));

      const { memberIds: _ignoreIds, ...restInput } = input;
      const firestoreDoc = stripUndefined({
        ...restInput,
        id: gId,
        ownerId: userId,
        memberUids: [userId],
        members: memberRoster,
        createdAt: now,
      });

      await setDoc(doc(db, 'groups', gId), firestoreDoc);
      const created: Group = { ...firestoreDoc, memberIds: uniqueMemberIds };

      const actId = uid('act');
      await setDoc(
        doc(db, 'groups', gId, 'activities', actId),
        stripUndefined({
          id: actId,
          type: 'group_created',
          groupId: gId,
          title: `Created group "${created.name}"`,
          subtitle: `${created.memberIds.length} members · Budget ₹${created.budget.toLocaleString('en-IN')}`,
          createdBy: userId,
          createdAt: now,
        })
      );
      return created;
    },

    updateGroup: async (groupId, patch) => {
      const { memberIds: _ignoreIds, ...cleanPatch } = patch;
      await updateDoc(doc(db, 'groups', groupId), stripUndefined(cleanPatch));
    },

    toggleSimplifyDebts: async (groupId) => {
      const grp = get().groups.find((g) => g.id === groupId);
      if (!grp) return;
      await updateDoc(doc(db, 'groups', groupId), { simplifyDebts: !grp.simplifyDebts });
    },

    addFriend: async (name, email, upiId) => {
      const userId = get().currentUserId;
      const clean = name.trim();
      const fId = uid('fr');
      const member: Member = {
        id: fId,
        name: clean,
        email: email.trim() || `${clean.toLowerCase().replace(/[^a-z0-9]/g, '') || 'friend'}@splitly.app`,
        upiId: upiId.trim() || `${clean.toLowerCase().replace(/[^a-z0-9]/g, '') || 'friend'}@upi`,
        avatarBg: AVATAR_PALETTE[(get().members.length + 1) % AVATAR_PALETTE.length],
        initials: makeInitials(clean),
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'users', userId, 'friends', fId), member);
      return member;
    },

    updateCurrentUser: async (name, upiId) => {
      const userId = get().currentUserId;
      const profile = get().userProfile;
      if (!userId || !profile) return;
      const nextName = name.trim() || profile.name;
      const nextUpi = upiId.trim() || profile.upiId;
      await updateDoc(doc(db, 'users', userId), {
        name: nextName,
        upiId: nextUpi,
        initials: makeInitials(nextName),
        updatedAt: new Date().toISOString(),
      });
    },

    setDefaultCurrency: async (defaultCurrency) => {
      const userId = get().currentUserId;
      if (!userId) return;
      await updateDoc(doc(db, 'users', userId), {
        defaultCurrency,
        updatedAt: new Date().toISOString(),
      });
    },

    sendChatMessage: async (groupId, text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const userId = get().currentUserId;
      const mId = uid('m');
      await setDoc(
        doc(db, 'groups', groupId, 'messages', mId),
        stripUndefined({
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
      if (!question.trim() || cleanOpts.length < 2) return;
      const userId = get().currentUserId;
      const mId = uid('m');
      await setDoc(
        doc(db, 'groups', groupId, 'messages', mId),
        stripUndefined({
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
      const msg = get().messages.find((m) => m.id === messageId);
      if (!msg || !msg.poll) return;
      const userId = get().currentUserId;
      const nextPoll = {
        ...msg.poll,
        options: msg.poll.options.map((opt) => {
          const withoutUser = opt.voterIds.filter((id) => id !== userId);
          if (opt.id === optionId) {
            const alreadyVoted = opt.voterIds.includes(userId);
            return { ...opt, voterIds: alreadyVoted ? withoutUser : [...withoutUser, userId] };
          }
          return { ...opt, voterIds: withoutUser };
        }),
      };
      await updateDoc(doc(db, 'groups', msg.groupId, 'messages', msg.id), { poll: nextPoll });
    },

    toggleMessageReaction: async (messageId, emoji) => {
      const msg = get().messages.find((m) => m.id === messageId);
      if (!msg) return;
      const userId = get().currentUserId;
      const existing = msg.reactions.find((r) => r.emoji === emoji);
      let nextReactions = msg.reactions;
      if (!existing) {
        nextReactions = [...msg.reactions, { emoji, memberIds: [userId] }];
      } else {
        const has = existing.memberIds.includes(userId);
        const updatedIds = has
          ? existing.memberIds.filter((id) => id !== userId)
          : [...existing.memberIds, userId];
        nextReactions = updatedIds.length
          ? msg.reactions.map((r) => (r.emoji === emoji ? { ...r, memberIds: updatedIds } : r))
          : msg.reactions.filter((r) => r.emoji !== emoji);
      }
      await updateDoc(doc(db, 'groups', msg.groupId, 'messages', msg.id), {
        reactions: nextReactions,
      });
    },

    importBackupJson: async (raw) => {
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed.groups)) return false;
        const userId = get().currentUserId;
        if (!userId) return false;

        if (Array.isArray(parsed.friends)) {
          for (const f of parsed.friends as Member[]) {
            if (f.id && f.id !== userId) {
              await setDoc(doc(db, 'users', userId, 'friends', f.id), stripUndefined(f));
            }
          }
        }
        for (const g of parsed.groups as Group[]) {
          const fixedGroup: Group = stripUndefined({
            ...g,
            ownerId: userId,
            memberUids: [userId],
            memberIds: Array.from(new Set([userId, ...(g.memberIds ?? [])])),
          });
          await setDoc(doc(db, 'groups', fixedGroup.id), fixedGroup);
        }
        if (Array.isArray(parsed.expenses)) {
          for (const e of parsed.expenses as Expense[]) {
            await setDoc(
              doc(db, 'groups', e.groupId, 'expenses', e.id),
              stripUndefined({ ...e, createdBy: userId })
            );
          }
        }
        if (Array.isArray(parsed.settlements)) {
          for (const s of parsed.settlements as Settlement[]) {
            await setDoc(
              doc(db, 'groups', s.groupId, 'settlements', s.id),
              stripUndefined({ ...s, createdBy: userId })
            );
          }
        }
        return true;
      } catch {
        return false;
      }
    },
  };
});
