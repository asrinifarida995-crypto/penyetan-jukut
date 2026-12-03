import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Lock, Mail, Smartphone, Trash2, UserPlus, X } from 'lucide-react';
import type { CustomerUser } from '../shared/types';
import { apiFetch } from '../utils/api';
import {
  forgetDeviceEmail,
  getDeviceSavedEmails,
  rememberDeviceEmail,
} from '../utils/format';

interface AuthModalProps {
  isOpen: boolean;
  reasonText?: string;
  onClose: () => void;
  onAuthenticated: (token: string, user: CustomerUser) => void;
}

export function AuthModal({ isOpen, reasonText, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [savedEmails, setSavedEmails] = useState<string[]>([]);
  const [useCustomEmail, setUseCustomEmail] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const list = getDeviceSavedEmails();
    setSavedEmails(list);
    setErrorMsg(null);
    setPassword('');
    if (list.length > 0 && mode === 'login') {
      setEmail(list[0]);
      setUseCustomEmail(false);
    } else {
      setUseCustomEmail(true);
    }
  }, [isOpen, mode]);

  // Support native browser Credential Management API account picker if available on the phone
  useEffect(() => {
    if (!isOpen || mode !== 'login') return;
    const nav = navigator as Navigator & {
      credentials?: {
        get?: (opts: { password?: boolean; mediation?: 'optional' | 'required' | 'silent' }) => Promise<{
          id?: string;
          password?: string;
        } | null>;
      };
    };
    if (nav.credentials?.get) {
      nav.credentials
        .get({ password: true, mediation: 'optional' })
        .then((cred) => {
          if (cred && cred.id) {
            setEmail(cred.id);
            if (cred.password) setPassword(cred.password);
          }
        })
        .catch(() => {});
    }
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const handleSelectSavedEmail = (selected: string) => {
    setEmail(selected);
    setUseCustomEmail(false);
    setErrorMsg(null);
    window.setTimeout(() => passwordInputRef.current?.focus(), 50);
  };

  const handleRemoveSavedEmail = (target: string) => {
    const updated = forgetDeviceEmail(target);
    setSavedEmails(updated);
    if (email === target) {
      setEmail(updated[0] || '');
      if (updated.length === 0) setUseCustomEmail(true);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Masukkan format email yang valid.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password minimal 6 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: CustomerUser;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Gagal memproses akun.');
        return;
      }

      // Save email label locally on device for one-tap email picker next login
      rememberDeviceEmail(data.user.email);

      // Save to browser Credential Manager so mobile autofill recognizes it natively
      const win = window as Window & {
        PasswordCredential?: new (data: { id: string; password: string; name?: string }) => Credential;
      };
      if (win.PasswordCredential && navigator.credentials?.store) {
        try {
          const cred = new win.PasswordCredential({
            id: data.user.email,
            password,
            name: data.user.email,
          });
          await navigator.credentials.store(cred);
        } catch {
          // Ignore if blocked by browser policy
        }
      }

      onAuthenticated(data.token, data.user);
      onClose();
    } catch {
      setErrorMsg('Koneksi bermasalah. Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-extrabold text-[#166534]">
              {mode === 'login' ? 'Masuk Akun Penyetan Jukut' : 'Daftar Akun Baru'}
            </h2>
            <p className="text-xs text-[#4B5563]">
              {mode === 'login'
                ? 'Pilih email yang terdaftar di HP Anda untuk masuk'
                : 'Cukup masukkan email dan password saja'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-10 h-10 rounded-full bg-gray-100 text-[#1F2937] flex items-center justify-center hover:bg-gray-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {reasonText && (
          <div className="mx-5 mt-4 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
            {reasonText}
          </div>
        )}

        {/* Mode Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1.5 bg-[#F3F4F6] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#16A34A] text-white shadow-xs'
                  : 'text-[#4B5563] hover:text-[#1F2937]'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#16A34A] text-white shadow-xs'
                  : 'text-[#4B5563] hover:text-[#1F2937]'
              }`}
            >
              Daftar (Email &amp; Password)
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Device Registered Email Picker (Login Mode) */}
          {mode === 'login' && savedEmails.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#166534] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5" />
                  Pilih Email Terdaftar di Perangkat Ini
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setUseCustomEmail((v) => !v);
                    if (!useCustomEmail) setEmail('');
                  }}
                  className="text-xs font-bold text-[#16A34A] hover:underline cursor-pointer"
                >
                  {useCustomEmail ? 'Pilih dari daftar' : 'Pakai email lain'}
                </button>
              </div>

              {!useCustomEmail && (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {savedEmails.map((saved) => {
                    const selected = email === saved;
                    return (
                      <div
                        key={saved}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-all ${
                          selected
                            ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                            : 'bg-[#F9FAFB] border-gray-200 text-[#1F2937]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectSavedEmail(saved)}
                          className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                              selected
                                ? 'bg-[#16A34A] text-white'
                                : 'bg-white border border-gray-300'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3" strokeWidth={3} />}
                          </span>
                          <span className="text-sm font-bold truncate">{saved}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus ${saved} dari perangkat`}
                          onClick={() => handleRemoveSavedEmail(saved)}
                          className="p-1 text-gray-400 hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Email input (Always visible on Register, or when choosing/typing email on Login) */}
          {(mode === 'register' || useCustomEmail || savedEmails.length === 0) && (
            <div>
              <label htmlFor="auth-email" className="block text-xs font-bold text-[#4B5563] mb-1">
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete={mode === 'login' ? 'username email' : 'email'}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl bg-[#F9FAFB] border border-gray-200 text-sm text-[#1F2937] focus:outline-none focus:border-[#16A34A] focus:bg-white"
                />
              </div>
              {mode === 'login' && (
                <p className="text-[11px] text-[#4B5563] mt-1">
                  Ketuk kolom email untuk memunculkan saran email tersimpan di HP Anda.
                </p>
              )}
            </div>
          )}

          {/* Password input */}
          <div>
            <label htmlFor="auth-password" className="block text-xs font-bold text-[#4B5563] mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={passwordInputRef}
                id="auth-password"
                name="password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl bg-[#F9FAFB] border border-gray-200 text-sm text-[#1F2937] focus:outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs font-semibold text-[#EF4444]" role="alert">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:bg-gray-300 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {mode === 'register' && <UserPlus className="w-4 h-4" />}
            <span>
              {submitting
                ? 'Memproses...'
                : mode === 'register'
                  ? 'Daftar Sekarang'
                  : 'Masuk'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
