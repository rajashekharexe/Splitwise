import { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowRight, CheckCircle2, Lock, Mail, ShieldCheck, User, WalletCards } from 'lucide-react';
import { toast } from 'sonner';
import { auth, googleProvider } from '../lib/firebase';

export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
        }
        toast.success('Account created! Syncing your cloud workspace...');
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        toast.success('Signed in to Splitly');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      toast.error(msg.replace('Firebase: ', ''));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      toast.success('Signed in with Google');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in unavailable';
      toast.error(msg.replace('Firebase: ', ''));
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = async () => {
    setLoading(true);
    try {
      await signInAnonymously(auth);
      toast.success('Signed in with a live Firebase cloud guest session');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Guest sign-in failed';
      toast.error(msg.replace('Firebase: ', ''));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7F5] flex items-center justify-center p-4">
      <div className="max-w-4xl w-full grid grid-cols-1 md:grid-cols-12 bg-white rounded-3xl border border-[#DCE6E0] shadow-xl overflow-hidden">
        {/* Left Value Panel */}
        <div className="md:col-span-5 bg-[#0F9D58] text-white p-8 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                <WalletCards className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-extrabold tracking-tight">Splitly</span>
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl font-extrabold leading-tight">
                Split bills your way, synced live in the cloud.
              </h1>
              <p className="text-sm text-white/85">
                Custom percentage splits, itemized receipts, live group polls, UPI QR settle-up, and debt simplification—all unlocked free.
              </p>
            </div>

            <ul className="space-y-2.5 text-xs font-medium text-white/95">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> Custom % sliders, Exact, Shares & Itemized Receipts
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> Real-time Firebase Cloud Firestore sync
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> Built-in Group Chat, Polls & Scannable UPI QR
              </li>
            </ul>
          </div>

          <div className="pt-8 text-[11px] text-white/75 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" /> Secured by Firebase Auth & Firestore Rules
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="md:col-span-7 p-7 sm:p-9 space-y-5">
          <div>
            <h2 className="text-xl font-extrabold text-[#111827]">
              {mode === 'login' ? 'Welcome back' : 'Create your Splitly account'}
            </h2>
            <p className="text-xs text-[#5C6670] mt-1">
              {mode === 'login'
                ? 'Sign in to access your real-time expenses and groups.'
                : 'Start fresh with real cloud storage—zero fake demo data.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F1F5F3] text-xs font-bold">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`py-2 rounded-lg cursor-pointer transition-colors ${
                mode === 'login' ? 'bg-white text-[#111827] shadow-2xs' : 'text-[#5C6670]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`py-2 rounded-lg cursor-pointer transition-colors ${
                mode === 'signup' ? 'bg-white text-[#111827] shadow-2xs' : 'text-[#5C6670]'
              }`}
            >
              Sign Up
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div className="relative">
                <User className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name"
                  required
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#DCE6E0] text-sm outline-none focus:border-[#0F9D58]"
                />
              </div>
            )}

            <div className="relative">
              <Mail className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                required
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#DCE6E0] text-sm outline-none focus:border-[#0F9D58]"
              />
            </div>

            <div className="relative">
              <Lock className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 characters)"
                minLength={6}
                required
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#DCE6E0] text-sm outline-none focus:border-[#0F9D58]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#0F9D58] hover:bg-[#0C7E46] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="relative text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E5ECE8]" />
            </div>
            <span className="relative px-3 bg-white text-[11px] font-semibold text-[#8A949E]">
              OR CONTINUE WITH
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogle}
              className="py-2.5 px-4 rounded-xl border border-[#DCE6E0] hover:bg-[#F7FAF8] text-xs font-bold text-[#111827] cursor-pointer"
            >
              Google Sign-In
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleGuest}
              className="py-2.5 px-4 rounded-xl bg-[#EAF8F0] hover:bg-[#D5F3E2] text-xs font-bold text-[#0B7B44] cursor-pointer"
            >
              Instant Guest Cloud Session
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
