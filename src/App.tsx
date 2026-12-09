import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Bell,
  CloudCheck,
  Home,
  LogOut,
  Moon,
  Plus,
  Sun,
  User,
  Users,
  WalletCards,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { ActivityView } from './components/ActivityView';
import { AdvancedSplitModal } from './components/AdvancedSplitModal';
import { AuthScreen } from './components/AuthScreen';
import { MemberAvatar } from './components/CategoryIcon';
import { GroupsView } from './components/GroupsView';
import { HomeDashboard } from './components/HomeDashboard';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { SettleUpModal } from './components/SettleUpModal';
import { auth } from './lib/firebase';
import { useSplitlyStore } from './store/useSplitlyStore';
import type { DebtEdge, Expense } from './types/splitly';
import { t } from './utils/i18n';

type NavTab = 'home' | 'groups' | 'activity' | 'profile';

export default function App() {
  const {
    authReady,
    currentUserId,
    userProfile,
    groups,
    activities,
    locale,
    theme,
    setTheme,
    bindUserSession,
    refreshFxRates,
    logout,
  } = useSplitlyStore();

  const [nav, setNav] = useState<NavTab>('home');
  const [selectedGroupId, setSelectedGroupId] = useState('');

  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitDefaultGroup, setSplitDefaultGroup] = useState<string | undefined>(undefined);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);

  const [settleOpen, setSettleOpen] = useState(false);
  const [settleGroup, setSettleGroup] = useState<string | undefined>(undefined);
  const [settleEdge, setSettleEdge] = useState<DebtEdge | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    void refreshFxRates();
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      bindUserSession(fbUser);
    });
    return () => unsub();
  }, [bindUserSession, refreshFxRates]);

  useEffect(() => {
    if (groups.length > 0 && !groups.some((g) => g.id === selectedGroupId)) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F7F5] dark:bg-[#0B120F] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-[#10B981] text-white flex items-center justify-center mx-auto animate-pulse">
            <WalletCards className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold">Connecting to Splitly Cloud...</div>
        </div>
      </div>
    );
  }

  if (!currentUserId) {
    return (
      <>
        <Toaster position="top-right" richColors />
        <AuthScreen />
      </>
    );
  }

  const openGroup = (id: string) => {
    setSelectedGroupId(id);
    setNav('groups');
  };

  const openAddExpense = (groupId?: string) => {
    if (groups.length === 0) {
      toast.info('Create your first group first, then add expenses!');
      setNav('groups');
      return;
    }
    setEditingExpense(null);
    setSplitDefaultGroup(groupId ?? selectedGroupId ?? groups[0]?.id);
    setSplitModalOpen(true);
  };

  const openEditExpense = (expense: Expense) => {
    setEditingExpense(expense);
    setSplitDefaultGroup(expense.groupId);
    setSplitModalOpen(true);
  };

  const openSettleUp = (groupId?: string, edge?: DebtEdge) => {
    if (groups.length === 0) {
      toast.info('Create a group and add expenses before settling up.');
      setNav('groups');
      return;
    }
    setSettleGroup(groupId ?? selectedGroupId ?? groups[0]?.id);
    setSettleEdge(edge ?? null);
    setSettleOpen(true);
  };

  const navItems: Array<{ id: NavTab; label: string; Icon: typeof Home }> = [
    { id: 'home', label: t(locale, 'home'), Icon: Home },
    { id: 'groups', label: t(locale, 'groups'), Icon: Users },
    { id: 'activity', label: t(locale, 'activity'), Icon: Bell },
    { id: 'profile', label: t(locale, 'profile'), Icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7F5] dark:bg-[#0B120F] text-[#111827] dark:text-slate-100 flex flex-col lg:flex-row">
      <Toaster position="top-right" richColors />

      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white dark:bg-[#131C18] border-r border-[#E5ECE8] dark:border-[#24342D] p-5 sticky top-0 h-screen justify-between">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <button onClick={() => setNav('home')} className="flex items-center gap-2.5 text-left cursor-pointer">
              <div className="w-9 h-9 rounded-xl bg-[#10B981] text-white flex items-center justify-center shadow-xs">
                <WalletCards className="w-5 h-5" />
              </div>
              <div>
                <div className="text-lg font-extrabold tracking-tight leading-none">Splitly</div>
                <div className="text-[11px] font-semibold text-[#10B981] mt-0.5 inline-flex items-center gap-1">
                  <CloudCheck className="w-3 h-3" /> Cloud Synced
                </div>
              </div>
            </button>
            <button
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              aria-label="Toggle theme"
              className="p-2 rounded-xl hover:bg-[#F4F7F5] dark:hover:bg-[#18241F] cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4 text-[#5C6670]" /> : <Sun className="w-4 h-4 text-amber-400" />}
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setNav(id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  nav === id
                    ? 'bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399]'
                    : 'text-[#4B5563] dark:text-slate-300 hover:bg-[#F7FAF8] dark:hover:bg-[#18241F]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {label}
                </span>
                {id === 'activity' && activities.length > 0 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-[#131C18] text-[#0B7B44] dark:text-[#34D399] border border-[#D4EEDD] dark:border-[#24342D]">
                    {activities.length}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="pt-4 border-t border-[#EFF4F1] dark:border-[#24342D] space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#8A949E] px-2">
              Your Groups ({groups.filter((g) => !g.archived).length})
            </div>
            {groups.length === 0 ? (
              <button
                onClick={() => setNav('groups')}
                className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-[#10B981] bg-[#F4FBF7] dark:bg-[#10B981]/10 cursor-pointer"
              >
                + Create first group
              </button>
            ) : (
              <div className="space-y-1">
                {groups
                  .filter((g) => !g.archived)
                  .map((g) => (
                    <button
                      key={g.id}
                      onClick={() => openGroup(g.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        nav === 'groups' && selectedGroupId === g.id
                          ? 'bg-[#F1F8F4] dark:bg-[#10B981]/15 text-[#0B7B44] dark:text-[#34D399]'
                          : 'text-[#4B5563] dark:text-slate-300 hover:bg-[#F7FAF8] dark:hover:bg-[#18241F]'
                      }`}
                    >
                      <span>{g.emoji}</span>
                      <span className="truncate">{g.name}</span>
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <button
            onClick={() => openAddExpense()}
            className="w-full py-3 rounded-2xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-bold shadow-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" /> {t(locale, 'splitExpense')}
          </button>

          <div className="p-2.5 rounded-2xl border border-[#EFF4F1] dark:border-[#24342D] flex items-center justify-between gap-2">
            <button
              onClick={() => setNav('profile')}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <MemberAvatar member={userProfile ?? undefined} size="sm" />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{userProfile?.name ?? 'User'}</div>
                <div className="text-[11px] text-[#5C6670] dark:text-slate-400 truncate">
                  {userProfile?.email || 'Cloud Account'}
                </div>
              </div>
            </button>
            <button
              onClick={() => void logout()}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#C92A1E] cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="no-print lg:hidden sticky top-0 z-30 bg-white/95 dark:bg-[#131C18]/95 backdrop-blur-xs border-b border-[#E5ECE8] dark:border-[#24342D] px-4 py-3 flex items-center justify-between">
        <button onClick={() => setNav('home')} className="flex items-center gap-2 cursor-pointer">
          <div className="w-8 h-8 rounded-lg bg-[#10B981] text-white flex items-center justify-center">
            <WalletCards className="w-4 h-4" />
          </div>
          <span className="text-base font-extrabold">Splitly</span>
        </button>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            aria-label="Toggle theme"
            className="p-2 rounded-full hover:bg-[#F4F7F5] dark:hover:bg-[#18241F] cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
          </button>
          <button onClick={() => setNav('profile')} className="cursor-pointer">
            <MemberAvatar member={userProfile ?? undefined} size="sm" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-8">
        {nav === 'home' && (
          <HomeDashboard
            onOpenGroup={openGroup}
            onGoGroups={() => setNav('groups')}
            onGoProfile={() => setNav('profile')}
            onSeeAllActivity={() => setNav('activity')}
            onOpenAddExpense={openAddExpense}
            onOpenSettleUp={(gId) => openSettleUp(gId)}
          />
        )}
        {nav === 'groups' && (
          <GroupsView
            selectedGroupId={selectedGroupId}
            onSelectGroup={setSelectedGroupId}
            onOpenAddExpense={(gId) => openAddExpense(gId)}
            onEditExpense={openEditExpense}
            onOpenSettleUp={(gId, edge) => openSettleUp(gId, edge)}
          />
        )}
        {nav === 'activity' && <ActivityView onOpenGroup={openGroup} />}
        {nav === 'profile' && <ProfileSettingsView />}
      </main>

      {/* Floating Frosted-Light Pill Mobile Bottom Nav (44px+ tap targets) */}
      <nav className="no-print lg:hidden fixed bottom-4 inset-x-4 max-w-sm mx-auto z-30 rounded-full bg-white/95 dark:bg-[#16221D]/95 backdrop-blur-md border border-[#DCE6E0] dark:border-[#24342D] shadow-[0_10px_28px_rgba(15,23,42,0.12)] px-2.5 py-2 flex items-center justify-between">
        <button
          onClick={() => setNav('home')}
          aria-label={t(locale, 'home')}
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            nav === 'home'
              ? 'bg-[#EAF8F0] text-[#0B7B44] dark:bg-[#10B981]/25 dark:text-[#34D399]'
              : 'text-[#6B7280] hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
          }`}
        >
          <Home className="w-5 h-5" />
        </button>
        <button
          onClick={() => setNav('groups')}
          aria-label={t(locale, 'groups')}
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            nav === 'groups'
              ? 'bg-[#EAF8F0] text-[#0B7B44] dark:bg-[#10B981]/25 dark:text-[#34D399]'
              : 'text-[#6B7280] hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
          }`}
        >
          <Users className="w-5 h-5" />
        </button>
        <button
          onClick={() => openAddExpense()}
          aria-label="Add Expense"
          className="w-12 h-12 rounded-full bg-[#10B981] hover:bg-[#059669] text-white shadow-md shadow-[#10B981]/30 flex items-center justify-center cursor-pointer transition-transform active:scale-95"
        >
          <Plus className="w-6 h-6 stroke-[2.5]" />
        </button>
        <button
          onClick={() => setNav('activity')}
          aria-label={t(locale, 'activity')}
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer relative ${
            nav === 'activity'
              ? 'bg-[#EAF8F0] text-[#0B7B44] dark:bg-[#10B981]/25 dark:text-[#34D399]'
              : 'text-[#6B7280] hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
          }`}
        >
          <Bell className="w-5 h-5" />
          {activities.length > 0 && nav !== 'activity' && (
            <span className="w-2 h-2 rounded-full bg-[#10B981] absolute top-2.5 right-2.5" />
          )}
        </button>
        <button
          onClick={() => setNav('profile')}
          aria-label={t(locale, 'profile')}
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            nav === 'profile'
              ? 'bg-[#EAF8F0] text-[#0B7B44] dark:bg-[#10B981]/25 dark:text-[#34D399]'
              : 'text-[#6B7280] hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
          }`}
        >
          <User className="w-5 h-5" />
        </button>
      </nav>

      <AdvancedSplitModal
        open={splitModalOpen}
        defaultGroupId={splitDefaultGroup}
        editExpense={editingExpense}
        onClose={() => {
          setSplitModalOpen(false);
          setEditingExpense(null);
        }}
      />
      <SettleUpModal
        open={settleOpen}
        defaultGroupId={settleGroup}
        prefillEdge={settleEdge}
        onClose={() => setSettleOpen(false)}
      />
    </div>
  );
}
