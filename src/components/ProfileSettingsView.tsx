import { useRef, useState } from 'react';
import {
  CloudCheck,
  Download,
  FileSpreadsheet,
  LogOut,
  Printer,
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
    addFriend,
    updateCurrentUser,
    importBackupJson,
    logout,
  } = useSplitlyStore();

  const [name, setName] = useState(userProfile?.name ?? '');
  const [upiId, setUpiId] = useState(userProfile?.upiId ?? '');

  const [friendName, setFriendName] = useState('');
  const [friendEmail, setFriendEmail] = useState('');
  const [friendUpi, setFriendUpi] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateCurrentUser(name, upiId);
      toast.success('Profile saved to Cloud Firestore');
    } catch {
      toast.error('Failed to update profile');
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) return;
    try {
      await addFriend(friendName, friendEmail, friendUpi);
      toast.success(`Added ${friendName.trim()} to your cloud friends`);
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
    const csv = buildCsvExport(expenses, memberMap, groupMap);
    downloadFile(csv, 'splitly-expenses.csv', 'text/csv;charset=utf-8');
    toast.success('Downloaded splitly-expenses.csv');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), friends, groups, expenses, settlements },
      null,
      2
    );
    downloadFile(payload, 'splitly-cloud-backup.json', 'application/json');
    toast.success('Downloaded full JSON cloud backup');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const ok = await importBackupJson(String(reader.result ?? ''));
      if (ok) toast.success('Imported backup into Cloud Firestore');
      else toast.error('Invalid Splitly JSON backup file');
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#111827]">Profile, Friends & Cloud Data</h1>
          <p className="text-xs text-[#5C6670] mt-0.5">
            Backed by real Firebase Auth & Cloud Firestore — synced across Web & Android APK.
          </p>
        </div>
        <button
          onClick={() => void logout()}
          className="px-3.5 py-2 rounded-xl bg-[#FFF3F1] hover:bg-[#FFE3DE] text-[#C92A1E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-4 h-4" /> Sign Out
        </button>
      </div>

      {/* Profile Card */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white rounded-2xl border border-[#E5ECE8] p-5 space-y-4"
      >
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <MemberAvatar member={userProfile ?? undefined} size="lg" />
            <div>
              <div className="text-base font-bold text-[#111827]">{userProfile?.name}</div>
              <div className="text-xs text-[#5C6670]">{userProfile?.email}</div>
            </div>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#EAF8F0] text-[#0B7B44] inline-flex items-center gap-1.5">
            <CloudCheck className="w-4 h-4" /> Live Firestore Sync
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-[#5C6670] block mb-1">Display Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#DCE6E0] text-sm font-medium outline-none focus:border-[#0F9D58]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#5C6670] block mb-1">Your UPI ID (for QR Receive)</label>
            <input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#DCE6E0] text-sm font-medium outline-none focus:border-[#0F9D58]"
            />
          </div>
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-xs font-bold cursor-pointer"
        >
          Save Profile
        </button>
      </form>

      {/* Friends Manager */}
      <div className="bg-white rounded-2xl border border-[#E5ECE8] p-5 space-y-4">
        <div className="text-sm font-bold text-[#111827] flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#0F9D58]" /> Your Friends ({friends.length})
        </div>
        {friends.length === 0 ? (
          <div className="text-xs text-[#6B7280] py-2">
            No friends added yet. Add a friend below to start splitting expenses together!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {friends.map((m) => (
              <div key={m.id} className="p-3 rounded-xl border border-[#EFF4F1] flex items-center gap-3">
                <MemberAvatar member={m} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#111827] truncate">{m.name}</div>
                  <div className="text-[11px] text-[#5C6670] truncate">{m.upiId} · {m.email}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddFriend} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-[#EFF4F1]">
          <input
            value={friendName}
            onChange={(e) => setFriendName(e.target.value)}
            placeholder="Friend name *"
            className="px-3 py-2 rounded-xl border border-[#DCE6E0] text-xs outline-none focus:border-[#0F9D58]"
            required
          />
          <input
            value={friendEmail}
            onChange={(e) => setFriendEmail(e.target.value)}
            placeholder="Email (optional)"
            className="px-3 py-2 rounded-xl border border-[#DCE6E0] text-xs outline-none focus:border-[#0F9D58]"
          />
          <input
            value={friendUpi}
            onChange={(e) => setFriendUpi(e.target.value)}
            placeholder="UPI ID (e.g. name@upi)"
            className="px-3 py-2 rounded-xl border border-[#DCE6E0] text-xs outline-none focus:border-[#0F9D58]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#0F9D58] hover:bg-[#0C7E46] text-white text-xs font-bold cursor-pointer"
          >
            + Add Friend
          </button>
        </form>
      </div>

      {/* Pro Data Export / Backup / Print */}
      <div className="bg-white rounded-2xl border border-[#E5ECE8] p-5 space-y-3">
        <div className="text-sm font-bold text-[#111827]">Export, Backup & Print</div>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={handleExportCsv}
            className="px-4 py-2.5 rounded-xl bg-[#EAF8F0] hover:bg-[#D5F3E2] text-[#0B7B44] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export CSV
          </button>
          <button
            onClick={handleExportJson}
            className="px-4 py-2.5 rounded-xl bg-[#F4F7F5] hover:bg-[#E7EFEA] text-[#111827] border border-[#DCE6E0] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Full JSON Backup
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="px-4 py-2.5 rounded-xl bg-[#F4F7F5] hover:bg-[#E7EFEA] text-[#111827] border border-[#DCE6E0] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" /> Import JSON
          </button>
          <input ref={fileRef} type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          <button
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-[#F4F7F5] hover:bg-[#E7EFEA] text-[#111827] border border-[#DCE6E0] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print Summary
          </button>
        </div>
      </div>
    </div>
  );
}
