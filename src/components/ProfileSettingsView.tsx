import { useRef, useState } from 'react';
import {
  CloudCheck,
  Database,
  Download,
  FileSpreadsheet,
  Globe,
  LogOut,
  Moon,
  Printer,
  Sun,
  Upload,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { useSplitlyStore } from '../store/useSplitlyStore';
import { buildCsvExport } from '../utils/math';
import { MemberAvatar } from './CategoryIcon';

export function ProfileSettingsView() {
  const {
    userProfile,
    friends,
    members,
    groups,
    expenses,
    settlements,
    locale,
    theme,
    setLocale,
    setTheme,
    addFriend,
    updateCurrentUser,
    loadDemoData,
    importBackupJson,
    importCsvToGroup,
    logout,
  } = useSplitlyStore();

  const [name, setName] = useState(userProfile?.name ?? '');
  const [upiId, setUpiId] = useState(userProfile?.upiId ?? '');
  const [friendName, setFriendName] = useState('');
  const [friendEmail, setFriendEmail] = useState('');
  const [friendUpi, setFriendUpi] = useState('');
  const [csvGroupId, setCsvGroupId] = useState(groups[0]?.id ?? '');
  const jsonFileRef = useRef<HTMLInputElement>(null);
  const csvFileRef = useRef<HTMLInputElement>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateCurrentUser(name, upiId);
      toast.success('Profile saved to cloud');
    } catch {
      toast.error('Failed to update profile');
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) return;
    try {
      await addFriend(friendName, friendEmail, friendUpi);
      toast.success(`Added ${friendName.trim()} to your friends`);
      setFriendName('');
      setFriendEmail('');
      setFriendUpi('');
    } catch {
      toast.error('Failed to add friend');
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const memberMap = Object.fromEntries(members.map((m) => [m.id, m.name]));
    const groupMap = Object.fromEntries(groups.map((g) => [g.id, g.name]));
    downloadFile(buildCsvExport(expenses, memberMap, groupMap), 'splitly-expenses.csv', 'text/csv;charset=utf-8');
    toast.success('Downloaded splitly-expenses.csv');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), friends, groups, expenses, settlements },
      null,
      2
    );
    downloadFile(payload, 'splitly-backup.json', 'application/json');
    toast.success('Downloaded full JSON backup');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const ok = await importBackupJson(String(reader.result ?? ''));
      if (ok) toast.success('Restored data from JSON backup');
      else toast.error('Invalid JSON backup file');
    };
    reader.readAsText(file);
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetGroup = csvGroupId || groups[0]?.id;
    if (!file || !targetGroup) {
      toast.error('Create a group first to import CSV expenses into');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const count = await importCsvToGroup(targetGroup, String(reader.result ?? ''));
      if (count > 0) toast.success(`Imported ${count} expenses from CSV`);
      else toast.error('No valid expense rows found in CSV');
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Profile, Friends & Preferences</h1>
          <p className="text-xs text-[#5C6670] dark:text-slate-400 mt-0.5">
            100% free forever · Real-time Firebase Cloud sync across Web & Android APK
          </p>
        </div>
        <button
          onClick={() => void logout()}
          className="px-3.5 py-2 rounded-xl bg-[#FFF3F1] dark:bg-rose-950/40 hover:bg-[#FFE3DE] text-[#C92A1E] dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-4 h-4" /> Sign Out
        </button>
      </div>

      {/* Appearance & Language */}
      <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="px-4 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#18241F] border border-[#DCE6E0] dark:border-[#24342D] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-4 h-4 text-[#10B981]" /> : <Sun className="w-4 h-4 text-amber-400" />}
            {theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          </button>

          <button
            onClick={() => setLocale(locale === 'en' ? 'hi' : 'en')}
            className="px-4 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#18241F] border border-[#DCE6E0] dark:border-[#24342D] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Globe className="w-4 h-4 text-[#10B981]" />
            Language: {locale === 'en' ? 'English' : 'हिन्दी'}
          </button>
        </div>

        <button
          onClick={async () => {
            await loadDemoData();
            toast.success('Loaded realistic sample groups & expenses into your cloud account!');
          }}
          className="px-4 py-2 rounded-xl bg-[#EAF8F0] dark:bg-[#10B981]/20 hover:bg-[#D5F3E2] text-[#0B7B44] dark:text-[#34D399] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Database className="w-4 h-4" /> Load Demo Data
        </button>
      </div>

      {/* Profile Card */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 space-y-4"
      >
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <MemberAvatar member={userProfile ?? undefined} size="lg" />
            <div>
              <div className="text-base font-bold">{userProfile?.name}</div>
              <div className="text-xs text-[#5C6670]">{userProfile?.email || 'Cloud Guest Session'}</div>
            </div>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399] inline-flex items-center gap-1.5">
            <CloudCheck className="w-4 h-4" /> Live Cloud Synced
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-[#5C6670] block mb-1">Display Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-sm font-medium outline-none focus:border-[#10B981]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#5C6670] block mb-1">Your UPI ID (for QR Receive)</label>
            <input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-sm font-medium outline-none focus:border-[#10B981]"
            />
          </div>
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold cursor-pointer"
        >
          Save Profile
        </button>
      </form>

      {/* Friends Manager */}
      <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 space-y-4">
        <div className="text-sm font-bold flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#10B981]" /> Your Friends ({friends.length})
        </div>
        {friends.length === 0 ? (
          <div className="text-xs text-[#6B7280] py-2">
            No friends added yet. Add friends below or click Load Demo Data above.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {friends.map((m) => (
              <div key={m.id} className="p-3 rounded-xl border border-[#EFF4F1] dark:border-[#24342D] flex items-center gap-3">
                <MemberAvatar member={m} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{m.name}</div>
                  <div className="text-[11px] text-[#5C6670] truncate">{m.upiId} · {m.email}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddFriend} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-[#EFF4F1] dark:border-[#24342D]">
          <input
            value={friendName}
            onChange={(e) => setFriendName(e.target.value)}
            placeholder="Friend name *"
            className="px-3 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-xs outline-none focus:border-[#10B981]"
            required
          />
          <input
            value={friendEmail}
            onChange={(e) => setFriendEmail(e.target.value)}
            placeholder="Email (optional)"
            className="px-3 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-xs outline-none focus:border-[#10B981]"
          />
          <input
            value={friendUpi}
            onChange={(e) => setFriendUpi(e.target.value)}
            placeholder="UPI ID (e.g. name@upi)"
            className="px-3 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-transparent text-xs outline-none focus:border-[#10B981]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold cursor-pointer"
          >
            + Add Friend
          </button>
        </form>
      </div>

      {/* Import, Export & Print */}
      <div className="bg-white dark:bg-[#131C18] rounded-2xl border border-[#E5ECE8] dark:border-[#24342D] p-5 space-y-3">
        <div className="text-sm font-bold">Import, Export & Print</div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleExportCsv}
            className="px-4 py-2.5 rounded-xl bg-[#EAF8F0] dark:bg-[#10B981]/20 text-[#0B7B44] dark:text-[#34D399] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export CSV
          </button>
          <button
            onClick={handleExportJson}
            className="px-4 py-2.5 rounded-xl bg-[#F4F7F5] dark:bg-[#18241F] border border-[#DCE6E0] dark:border-[#24342D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> JSON Backup
          </button>
          <button
            onClick={() => jsonFileRef.current?.click()}
            className="px-4 py-2.5 rounded-xl bg-[#F4F7F5] dark:bg-[#18241F] border border-[#DCE6E0] dark:border-[#24342D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" /> Import JSON
          </button>
          <input ref={jsonFileRef} type="file" accept=".json" onChange={handleImportJson} className="hidden" />

          {groups.length > 0 && (
            <div className="inline-flex items-center gap-1.5">
              <select
                value={csvGroupId || groups[0].id}
                onChange={(e) => setCsvGroupId(e.target.value)}
                className="px-2 py-2 rounded-xl border border-[#DCE6E0] dark:border-[#24342D] bg-white dark:bg-[#18241F] text-xs font-semibold"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <button
                onClick={() => csvFileRef.current?.click()}
                className="px-3.5 py-2.5 rounded-xl bg-[#F4F7F5] dark:bg-[#18241F] border border-[#DCE6E0] dark:border-[#24342D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4" /> Import CSV
              </button>
              <input ref={csvFileRef} type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
            </div>
          )}

          <button
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-[#F4F7F5] dark:bg-[#18241F] border border-[#DCE6E0] dark:border-[#24342D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print / PDF
          </button>
        </div>
      </div>
    </div>
  );
}
