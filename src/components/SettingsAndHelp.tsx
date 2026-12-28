import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, LogOut } from 'lucide-react';
import { authFetch, logOut } from '../lib/firebase';
import { formatRelativeDate } from '../lib/constants';
import type { SupportTicket, UserProfile } from '../lib/types';

interface SettingsAndHelpProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}

export function SettingsAndHelp({ user, onUserUpdated }: SettingsAndHelpProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sendingTicket, setSendingTicket] = useState(false);
  const [ticketMsg, setTicketMsg] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  useEffect(() => {
    setDisplayName(user.displayName);
  }, [user.displayName]);

  useEffect(() => {
    async function load() {
      try {
        const res = await authFetch('/api/support/tickets');
        if (!res.ok) return;
        const data = (await res.json()) as { tickets: SupportTicket[] };
        setTickets(data.tickets ?? []);
      } catch {
        // silent
      }
    }
    void load();
  }, []);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileMsg('');
    setSaving(true);
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      const data = (await res.json()) as { user?: UserProfile; error?: string };
      if (!res.ok || !data.user) throw new Error(data.error || 'Update failed.');
      onUserUpdated(data.user);
      setProfileMsg('Profile saved.');
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitTicket(e: FormEvent) {
    e.preventDefault();
    setTicketMsg('');
    setSendingTicket(true);
    try {
      const res = await authFetch('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({ subject: subject.trim(), message: message.trim() }),
      });
      const data = (await res.json()) as { ticket?: SupportTicket; error?: string };
      if (!res.ok || !data.ticket) throw new Error(data.error || 'Could not submit request.');
      setTickets((prev) => [data.ticket!, ...prev]);
      setSubject('');
      setMessage('');
      setTicketMsg('Support request submitted. Our team will review it shortly.');
    } catch (err) {
      setTicketMsg(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSendingTicket(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          Settings & Help
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage your account profile, sign-in session, and reach studio support.
        </p>
      </div>

      {/* Account Profile */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-6 space-y-4"
      >
        <h2 className="font-display text-base font-semibold text-white">Account Profile</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Email Address
            </label>
            <input
              type="text"
              disabled
              value={user.email}
              className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm text-slate-400"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-lg accent-btn text-xs font-medium text-white inline-flex items-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save Profile</span>
            </button>
            {profileMsg && <span className="text-xs text-slate-300">{profileMsg}</span>}
          </div>
          <button
            type="button"
            onClick={() => void logOut()}
            className="h-9 px-4 rounded-lg border border-[#2A2F42] text-xs font-medium text-slate-300 hover:text-white hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </form>

      {/* Support Request */}
      <form
        onSubmit={handleSubmitTicket}
        className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-6 space-y-4"
      >
        <h2 className="font-display text-base font-semibold text-white">Help & Support</h2>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Subject</label>
          <input
            type="text"
            required
            minLength={3}
            maxLength={140}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Question about credits or video output"
            className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm text-white placeholder:text-slate-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Message</label>
          <textarea
            rows={4}
            required
            minLength={10}
            maxLength={2000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Describe how we can help..."
            className="w-full rounded-lg bg-[#07080B] border border-[#1E212B] p-3 text-sm text-white placeholder:text-slate-500 resize-y"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={sendingTicket}
            className="h-9 px-4 rounded-lg border border-[#2C3142] bg-[#141720] text-xs font-medium text-white hover:bg-[#1E2331] inline-flex items-center gap-2 cursor-pointer"
          >
            {sendingTicket && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Submit Request</span>
          </button>
          {ticketMsg && <span className="text-xs text-slate-300">{ticketMsg}</span>}
        </div>

        {tickets.length > 0 && (
          <div className="pt-4 border-t border-[#1E212B] space-y-3">
            <h3 className="text-xs font-medium text-slate-400">Your Recent Requests</h3>
            {tickets.map((t) => (
              <div key={t.id} className="text-xs flex items-center justify-between gap-2">
                <span className="text-slate-200 truncate">{t.subject}</span>
                <span className="text-slate-400 capitalize whitespace-nowrap">
                  {t.status.replace('_', ' ')} · {formatRelativeDate(t.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </form>

      {/* Setup & Provider Reference */}
      <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-6 space-y-3 text-xs text-slate-400 leading-relaxed">
        <h2 className="font-display text-base font-semibold text-white">
          Studio Mode
        </h2>
        <p>
          SMK AI Studio is currently running in full Free Mode with zero credit deductions.
          All AI requests execute securely on the backend server. External video and image
          rendering integrations remain paused until you choose to enable them later.
        </p>
      </div>
    </div>
  );
}
