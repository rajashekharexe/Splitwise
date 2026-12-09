import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Bell,
  CloudCheck,
  Home,
  LogOut,
  Plus,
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
import type { DebtEdge } from './types/splitly';

type NavTab = 'home' | 'groups' | 'activity' | 'profile';

export default function App() {
  const {
    authReady,
    currentUserId,
    userProfile,
    groups,
    activities,
    bindUserSession,
    logout,
  } = useSplitlyStore();

  const [nav, setNav] = useState<NavTab>('home');
  const [selectedGroupId, setSelectedGroupId] = useState('');

  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitDefaultGroup, setSplitDefaultGroup] = useState<string | undefined>(undefined);

  const [settleOpen, setSettleOpen] = useState(false);
  const [settleGroup, setSettleGroup] = useState<string | undefined>(undefined);
  const [settleEdge, setSettleEdge] = useState<DebtEdge | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      bindUserSession(fbUser);
    });
    return () => unsub();
  }, [bindUserSession]);

  useEffect(() => {
    if (groups.length > 0 && !groups.some((g) => g.id === selectedGroupId)) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F7F5] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-[#0F9D58] text-white flex items-center justify-center mx-auto animate-pulse">
            <WalletCards className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold text-[#111827]">Connecting to Splitly Cloud...</div>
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
    setSplitDefaultGroup(groupId ?? selectedGroupId ?? groups[0]?.id);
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
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'groups', label: 'Groups', Icon: Users },
    { id: 'activity', label: 'Activity', Icon: Bell },
    { id: 'profile', label: 'Profile', Icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7F5] text-[#111827] flex flex-col lg:flex-row">
      <Toaster position="top-right" richColors />

      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-[#E5ECE8] p-5 sticky top-0 h-screen justify-between">
        <div className="space-y-6">
          <button
            onClick={() => setNav('home')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#0F9D58] text-white flex items-center justify-center shadow-xs">
              <WalletCards className="w-5 h-5" />
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight text-[#111827] leading-none">
                Splitly
              </div>
              <div className="text-[11px] font-semibold text-[#0F9D58] mt-0.5 inline-flex items-center gap-1">
                <CloudCheck className="w-3 h-3" /> Cloud Synced
              </div>
            </div>
          </button>

          <nav className="space-y-1">
            {navItems.map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setNav(id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  nav === id
                    ? 'bg-[#EAF8F0] text-[#0B7B44]'
                    : 'text-[#4B5563] hover:bg-[#F7FAF8] hover:text-[#111827]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {label}
                </span>
                {id === 'activity' && activities.length > 0 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white text-[#0B7B44] border border-[#D4EEDD]">
                    {activities.length}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="pt-4 border-t border-[#EFF4F1] space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#8A949E] px-2">
              Your Groups ({groups.length})
            </div>
            {groups.length === 0 ? (
              <button
                onClick={() => setNav('groups')}
                className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-[#0F9D58] bg-[#F4FBF7] hover:bg-[#EAF8F0] cursor-pointer"
              >
                + Create first group
              </button>
            ) : (
              <div className="space-y-1">
                {groups.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => openGroup(g.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      nav === 'groups' && selectedGroupId === g.id
                        ? 'bg-[#F1F8F4] text-[#0B7B44]'
                        : 'text-[#4B5563] hover:bg-[#F7FAF8]'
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
            className="w-full py-3 rounded-2xl bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-sm font-bold shadow-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" /> Split Expense
          </button>

          <div className="p-2.5 rounded-2xl border border-[#EFF4F1] flex items-center justify-between gap-2">
            <button
              onClick={() => setNav('profile')}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <MemberAvatar member={userProfile ?? undefined} size="sm" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#111827] truncate">
                  {userProfile?.name ?? 'User'}
                </div>
                <div className="text-[11px] text-[#5C6670] truncate">
                  {userProfile?.email}
                </div>
              </div>
            </button>
            <button
              onClick={() => void logout()}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#C92A1E] hover:bg-[#FFF1EF] cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="no-print lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#E5ECE8] px-4 py-3 flex items-center justify-between">
        <button onClick={() => setNav('home')} className="flex items-center gap-2 cursor-pointer">
          <div className="w-8 h-8 rounded-lg bg-[#0F9D58] text-white flex items-center justify-center">
            <WalletCards className="w-4 h-4" />
          </div>
          <span className="text-base font-extrabold text-[#111827]">Splitly</span>
        </button>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setNav('activity')}
            aria-label="Activity"
            className="p-2 rounded-full hover:bg-[#F4F7F5] text-[#374151] cursor-pointer"
          >
            <Bell className="w-5 h-5" />
          </button>
          <button onClick={() => setNav('profile')} className="cursor-pointer">
            <MemberAvatar member={userProfile ?? undefined} size="sm" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-8">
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
            onOpenSettleUp={(gId, edge) => openSettleUp(gId, edge)}
          />
        )}
        {nav === 'activity' && <ActivityView onOpenGroup={openGroup} />}
        {nav === 'profile' && <ProfileSettingsView />}
      </main>

      {/* Mobile Bottom Nav with Center + FAB */}
      <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5ECE8] px-4 py-2 flex items-center justify-around">
        <button
          onClick={() => setNav('home')}
          className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
            nav === 'home' ? 'text-[#0F9D58]' : 'text-[#6B7280]'
          }`}
        >
          <Home className="w-5 h-5" /> Home
        </button>
        <button
          onClick={() => setNav('groups')}
          className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
            nav === 'groups' ? 'text-[#0F9D58]' : 'text-[#6B7280]'
          }`}
        >
          <Users className="w-5 h-5" /> Groups
        </button>
        <button
          onClick={() => openAddExpense()}
          aria-label="Add Expense"
          className="-mt-6 w-12 h-12 rounded-full bg-[#0F9D58] hover:bg-[#0C7E46] text-white shadow-lg flex items-center justify-center cursor-pointer"
        >
          <Plus className="w-6 h-6" />
        </button>
        <button
          onClick={() => setNav('activity')}
          className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
            nav === 'activity' ? 'text-[#0F9D58]' : 'text-[#6B7280]'
          }`}
        >
          <Bell className="w-5 h-5" /> Activity
        </button>
        <button
          onClick={() => setNav('profile')}
          className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
            nav === 'profile' ? 'text-[#0F9D58]' : 'text-[#6B7280]'
          }`}
        >
          <User className="w-5 h-5" /> Profile
        </button>
      </nav>

      <AdvancedSplitModal
        open={splitModalOpen}
        defaultGroupId={splitDefaultGroup}
        onClose={() => setSplitModalOpen(false)}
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
