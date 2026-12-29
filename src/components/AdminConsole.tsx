import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, Smartphone, XCircle } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatRelativeDate, formatTypeLabel } from '../lib/constants';
import type {
  CatalogData,
  GenerationItem,
  OrangeMoneyConfig,
  OrangeMoneyPayment,
  SupportTicket,
  UserProfile,
} from '../lib/types';

interface AdminConsoleProps {
  catalog: CatalogData;
  onCatalogRefresh: () => Promise<void>;
}

interface AdminOverview {
  users: { totalUsers: number; totalCreditsUsed: number; suspendedUsers: number };
  jobs: {
    totalJobs: number;
    completedJobs: number;
    processingJobs: number;
    failedJobs: number;
  };
  providerBreakdown: Array<{ provider: string; count: number; credits: number }>;
}

type AdminTab = 'overview' | 'orange_money' | 'users' | 'jobs' | 'providers' | 'plans' | 'tickets';

export function AdminConsole({ catalog, onCatalogRefresh }: AdminConsoleProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [jobsList, setJobsList] = useState<GenerationItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [omConfig, setOmConfig] = useState<OrangeMoneyConfig>({
    isEnabled: false,
    phoneNumber: '',
    accountName: '',
    currency: 'SLE',
    exchangeNote: '',
    instructions:
      'Send the exact amount to our Orange Money number, then enter your sender phone number and the Transaction ID from your confirmation SMS for verification.',
    planPricesLocal: { basic: '', pro: '', premium: '' },
  });
  const [omPayments, setOmPayments] = useState<OrangeMoneyPayment[]>([]);
  const [savingOm, setSavingOm] = useState(false);
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [jobStatusFilter, setJobStatusFilter] = useState('');
  const [feedback, setFeedback] = useState('');
  const [creditInputs, setCreditInputs] = useState<Record<number, string>>({});
  const [planDrafts, setPlanDrafts] = useState<
    Record<string, { priceMonthlyUsd: string; creditsPerMonth: string; localPrice: string }>
  >({});
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setFeedback('');
    try {
      const [ovRes, uRes, jRes, tRes, omRes] = await Promise.all([
        authFetch('/api/admin/overview'),
        authFetch('/api/admin/users'),
        authFetch(
          `/api/admin/generations${jobStatusFilter ? `?status=${jobStatusFilter}` : ''}`,
        ),
        authFetch('/api/admin/tickets'),
        authFetch('/api/admin/orange-money'),
      ]);
      if (ovRes.ok) setOverview((await ovRes.json()) as AdminOverview);
      if (uRes.ok) setUsersList(((await uRes.json()) as { users: UserProfile[] }).users);
      if (jRes.ok)
        setJobsList(((await jRes.json()) as { generations: GenerationItem[] }).generations);
      if (tRes.ok) setTickets(((await tRes.json()) as { tickets: SupportTicket[] }).tickets);
      if (omRes.ok) {
        const omData = (await omRes.json()) as {
          config: OrangeMoneyConfig;
          payments: OrangeMoneyPayment[];
        };
        setOmConfig({
          ...omData.config,
          planPricesLocal: {
            basic: omData.config.planPricesLocal?.basic ?? '',
            pro: omData.config.planPricesLocal?.pro ?? '',
            premium: omData.config.planPricesLocal?.premium ?? '',
          },
        });
        setOmPayments(omData.payments ?? []);
      }
    } catch {
      setFeedback('Unable to load administrator metrics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [jobStatusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setPlanDrafts((prev) => {
      const next = { ...prev };
      for (const p of catalog.plans) {
        next[p.id] = {
          priceMonthlyUsd: String(p.priceMonthlyUsd),
          creditsPerMonth: String(p.creditsPerMonth),
          localPrice: omConfig.planPricesLocal?.[p.id] ?? '',
        };
      }
      return next;
    });
  }, [catalog.plans, omConfig.planPricesLocal]);

  async function updateUser(
    id: number,
    payload: Record<string, unknown>,
    successMsg: string,
  ) {
    setFeedback('');
    const res = await authFetch(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      setFeedback('Failed to update user account.');
      return;
    }
    setFeedback(successMsg);
    await loadAll();
  }

  async function toggleProvider(providerId: string, nextEnabled: boolean) {
    const res = await authFetch(`/api/admin/providers/${providerId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isEnabled: nextEnabled }),
    });
    if (res.ok) {
      setFeedback(`Updated provider availability for ${providerId}.`);
      await onCatalogRefresh();
    }
  }

  async function updateProviderMultiplier(providerId: string, mult: number) {
    const res = await authFetch(`/api/admin/providers/${providerId}`, {
      method: 'PATCH',
      body: JSON.stringify({ costMultiplier: mult }),
    });
    if (res.ok) {
      setFeedback(`Saved cost multiplier (${mult}%) for ${providerId}.`);
      await onCatalogRefresh();
    }
  }

  async function updateTicketStatus(ticketId: number, status: 'open' | 'in_progress' | 'resolved') {
    const res = await authFetch(`/api/admin/tickets/${ticketId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await loadAll();
    }
  }

  async function saveOrangeMoneyConfig(e: React.FormEvent) {
    e.preventDefault();
    setFeedback('');
    setSavingOm(true);
    try {
      const res = await authFetch('/api/admin/orange-money/config', {
        method: 'PATCH',
        body: JSON.stringify({
          isEnabled: omConfig.isEnabled,
          phoneNumber: omConfig.phoneNumber,
          accountName: omConfig.accountName,
          currency: omConfig.currency,
          exchangeNote: omConfig.exchangeNote,
          instructions: omConfig.instructions,
          planPricesLocal: omConfig.planPricesLocal,
        }),
      });
      const data = (await res.json()) as { config?: OrangeMoneyConfig; error?: string };
      if (!res.ok || !data.config) {
        setFeedback(data.error || 'Could not save Orange Money settings.');
        return;
      }
      setOmConfig(data.config);
      setFeedback('Orange Money payment settings saved.');
    } catch {
      setFeedback('Unable to save Orange Money settings.');
    } finally {
      setSavingOm(false);
    }
  }

  async function reviewOrangeMoneyPayment(
    paymentId: number,
    action: 'approve' | 'reject',
  ) {
    setFeedback('');
    setReviewingId(paymentId);
    try {
      const res = await authFetch(`/api/admin/orange-money/requests/${paymentId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action,
          adminNote:
            action === 'approve'
              ? 'Transfer confirmed and credits applied.'
              : 'Transfer could not be verified. Please contact support with your receipt.',
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback(data.error || 'Could not review payment.');
        return;
      }
      setFeedback(
        action === 'approve'
          ? 'Payment approved. User plan upgraded and credits added.'
          : 'Payment marked as rejected.',
      );
      await loadAll();
    } finally {
      setReviewingId(null);
    }
  }

  async function savePlan(planId: string, planName: string) {
    const draft = planDrafts[planId];
    if (!draft) return;

    const priceMonthlyUsd = Math.round(Number(draft.priceMonthlyUsd));
    const creditsPerMonth = Math.round(Number(draft.creditsPerMonth));

    if (!Number.isFinite(priceMonthlyUsd) || priceMonthlyUsd < 0 || priceMonthlyUsd > 10000) {
      setFeedback('Monthly USD price must be between 0 and 10,000.');
      return;
    }
    if (!Number.isFinite(creditsPerMonth) || creditsPerMonth < 0 || creditsPerMonth > 1000000) {
      setFeedback('Monthly credits must be between 0 and 1,000,000.');
      return;
    }

    setFeedback('');
    setSavingPlanId(planId);
    try {
      const planRes = await authFetch(`/api/admin/plans/${encodeURIComponent(planId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ priceMonthlyUsd, creditsPerMonth }),
      });
      const planData = (await planRes.json()) as { error?: string };
      if (!planRes.ok) {
        setFeedback(planData.error || `Could not update ${planName} plan.`);
        return;
      }

      if (planId !== 'free') {
        const nextLocalPrices = {
          ...omConfig.planPricesLocal,
          [planId]: draft.localPrice.trim(),
        };
        const omRes = await authFetch('/api/admin/orange-money/config', {
          method: 'PATCH',
          body: JSON.stringify({
            isEnabled: omConfig.isEnabled,
            phoneNumber: omConfig.phoneNumber,
            accountName: omConfig.accountName,
            currency: omConfig.currency,
            exchangeNote: omConfig.exchangeNote,
            instructions: omConfig.instructions,
            planPricesLocal: nextLocalPrices,
          }),
        });
        const omData = (await omRes.json()) as { config?: OrangeMoneyConfig; error?: string };
        if (omRes.ok && omData.config) {
          setOmConfig(omData.config);
        } else {
          setFeedback(
            `${planName} USD price & credits updated, but local ${omConfig.currency} price could not be saved: ${omData.error || 'Unknown error.'}`,
          );
          await onCatalogRefresh();
          return;
        }
      }

      await onCatalogRefresh();
      setFeedback(`${planName} plan saved.`);
    } catch {
      setFeedback(`Unable to update ${planName} plan.`);
    } finally {
      setSavingPlanId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Admin Console
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage accounts, monitor generation jobs, inspect provider configuration, and adjust studio plans.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="h-9 px-3.5 rounded-lg border border-[#2A2F42] text-xs font-medium text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0E1016] border border-[#1E212B]">
        {(
          [
            ['overview', 'Overview'],
            ['orange_money', 'Orange Money'],
            ['users', 'Users'],
            ['jobs', 'Jobs'],
            ['providers', 'AI Providers'],
            ['plans', 'Plans'],
            ['tickets', 'Support'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === id ? 'bg-[#1D2130] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
          {feedback}
        </div>
      )}

      {loading && !overview ? (
        <div className="py-16 flex items-center justify-center">
          <Loader2 className="h-6 w-6 text-indigo-400 animate-spin" />
        </div>
      ) : null}

      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1E212B] border border-[#1E212B] rounded-xl overflow-hidden">
            <div className="bg-[#0E1016] p-5">
              <p className="text-xs text-slate-400">Registered Users</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-white">
                {overview.users.totalUsers}
              </p>
            </div>
            <div className="bg-[#0E1016] p-5">
              <p className="text-xs text-slate-400">Total Jobs</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-white">
                {overview.jobs.totalJobs}
              </p>
            </div>
            <div className="bg-[#0E1016] p-5">
              <p className="text-xs text-slate-400">Failed Jobs</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-red-300">
                {overview.jobs.failedJobs}
              </p>
            </div>
            <div className="bg-[#0E1016] p-5">
              <p className="text-xs text-slate-400">Credits Consumed</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-white">
                {overview.users.totalCreditsUsed.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-6">
            <h2 className="font-display text-base font-semibold text-white mb-4">
              Usage by Provider
            </h2>
            {overview.providerBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500">No generation usage logged yet.</p>
            ) : (
              <div className="divide-y divide-[#1E212B] text-xs">
                {overview.providerBreakdown.map((row) => (
                  <div key={row.provider} className="py-3 flex items-center justify-between">
                    <span className="font-mono text-slate-200">{row.provider}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {row.count} jobs · {row.credits.toLocaleString()} credits
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'orange_money' && (
        <div className="space-y-6">
          <form
            onSubmit={saveOrangeMoneyConfig}
            className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E212B] pb-4">
              <div className="flex items-start gap-3">
                <Smartphone className="h-5 w-5 text-orange-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    Orange Money Receiving Account
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Add your Orange Money phone number so users can pay you directly without a bank account or card.
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={omConfig.isEnabled}
                  onChange={(e) =>
                    setOmConfig((prev) => ({ ...prev, isEnabled: e.target.checked }))
                  }
                  className="accent-orange-500"
                />
                <span>Accept Orange Money Payments</span>
              </label>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label htmlFor="admin-om-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Your Orange Money Phone Number
                </label>
                <input
                  id="admin-om-phone"
                  type="tel"
                  value={omConfig.phoneNumber}
                  onChange={(e) =>
                    setOmConfig((prev) => ({ ...prev, phoneNumber: e.target.value }))
                  }
                  placeholder="+232 76 000 000"
                  className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm font-mono text-white placeholder:text-slate-500 focus:border-orange-500"
                />
              </div>

              <div>
                <label htmlFor="admin-om-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Account Holder Name
                </label>
                <input
                  id="admin-om-name"
                  type="text"
                  value={omConfig.accountName}
                  onChange={(e) =>
                    setOmConfig((prev) => ({ ...prev, accountName: e.target.value }))
                  }
                  placeholder="Your full registered name"
                  className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm text-white placeholder:text-slate-500 focus:border-orange-500"
                />
              </div>

              <div>
                <label htmlFor="admin-om-currency" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Currency Code
                </label>
                <input
                  id="admin-om-currency"
                  type="text"
                  maxLength={12}
                  value={omConfig.currency}
                  onChange={(e) =>
                    setOmConfig((prev) => ({ ...prev, currency: e.target.value }))
                  }
                  placeholder="SLE, XOF, GNF..."
                  className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm font-mono text-white placeholder:text-slate-500 focus:border-orange-500"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              {(['basic', 'pro', 'premium'] as const).map((tier) => (
                <div key={tier}>
                  <label
                    htmlFor={`admin-om-price-${tier}`}
                    className="block text-xs font-medium text-slate-300 mb-1.5 capitalize"
                  >
                    {tier} Plan Local Price
                  </label>
                  <input
                    id={`admin-om-price-${tier}`}
                    type="text"
                    value={omConfig.planPricesLocal[tier] ?? ''}
                    onChange={(e) =>
                      setOmConfig((prev) => ({
                        ...prev,
                        planPricesLocal: { ...prev.planPricesLocal, [tier]: e.target.value },
                      }))
                    }
                    placeholder={`e.g. 250 ${omConfig.currency || 'SLE'}`}
                    className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm font-mono text-white placeholder:text-slate-500 focus:border-orange-500"
                  />
                </div>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="admin-om-note" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Optional Exchange / USSD Note
                </label>
                <input
                  id="admin-om-note"
                  type="text"
                  value={omConfig.exchangeNote}
                  onChange={(e) =>
                    setOmConfig((prev) => ({ ...prev, exchangeNote: e.target.value }))
                  }
                  placeholder="e.g. Dial #144# to transfer via Orange Money"
                  className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm text-white placeholder:text-slate-500 focus:border-orange-500"
                />
              </div>

              <div>
                <label htmlFor="admin-om-inst" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Customer Payment Instructions
                </label>
                <input
                  id="admin-om-inst"
                  type="text"
                  value={omConfig.instructions}
                  onChange={(e) =>
                    setOmConfig((prev) => ({ ...prev, instructions: e.target.value }))
                  }
                  className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm text-white placeholder:text-slate-500 focus:border-orange-500"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingOm}
                className="h-10 px-5 rounded-lg bg-orange-500 hover:bg-orange-400 text-xs font-medium text-white inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {savingOm && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Orange Money Settings</span>
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#1E212B] flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">
                Customer Payment Requests
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {omPayments.filter((p) => p.status === 'pending').length} pending
              </span>
            </div>
            {omPayments.length === 0 ? (
              <p className="px-6 py-10 text-sm text-slate-500 text-center">
                No Orange Money payments submitted yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[820px]">
                  <thead>
                    <tr className="border-b border-[#1E212B] text-xs text-slate-400 font-medium">
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Plan / Credits</th>
                      <th className="py-3 px-4">Sender Phone</th>
                      <th className="py-3 px-4">Transaction ID</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E212B] text-xs">
                    {omPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4">
                          <p className="text-white font-medium">
                            {p.userDisplayName || 'Creator'}
                          </p>
                          <p className="text-slate-400">{p.userEmail}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-200">
                          {p.planName || p.planId} (${p.amountUsd})
                          <span className="block text-[11px] font-mono text-emerald-300">
                            +{p.creditsToGrant.toLocaleString()} credits
                            {p.amountLocal ? ` · ${p.amountLocal}` : ''}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-200">{p.senderPhone}</td>
                        <td className="py-3 px-4 font-mono text-white">
                          {p.transactionRef}
                          {p.userNote && (
                            <span className="block font-sans text-[11px] text-slate-400 truncate max-w-[180px]">
                              {p.userNote}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 capitalize">
                          <span
                            className={
                              p.status === 'approved'
                                ? 'text-emerald-400'
                                : p.status === 'rejected'
                                  ? 'text-red-400'
                                  : 'text-orange-300'
                            }
                          >
                            {p.status}
                          </span>
                          <span className="block text-[11px] text-slate-500 font-mono">
                            {formatRelativeDate(p.createdAt)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {p.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={reviewingId === p.id}
                                onClick={() => void reviewOrangeMoneyPayment(p.id, 'approve')}
                                className="h-8 px-2.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-300 hover:bg-emerald-500/20 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === p.id}
                                onClick={() => void reviewOrangeMoneyPayment(p.id, 'reject')}
                                className="h-8 px-2.5 rounded border border-red-500/30 text-xs text-red-300 hover:bg-red-500/10 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-500">Reviewed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="overflow-x-auto rounded-xl border border-[#1E212B] bg-[#0E1016]">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[#1E212B] text-xs text-slate-400 font-medium">
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4 text-right">Credits</th>
                <th className="py-3 px-4">Grant / Deduct</th>
                <th className="py-3 px-4 text-right">Account</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E212B] text-xs">
              {usersList.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-4">
                    <p className="text-white font-medium">{u.displayName || 'Unnamed'}</p>
                    <p className="text-slate-400">{u.email}</p>
                  </td>
                  <td className="py-3 px-4 text-slate-300 capitalize">{u.role}</td>
                  <td className="py-3 px-4">
                    <select
                      value={u.planId}
                      onChange={(e) =>
                        void updateUser(u.id, { planId: e.target.value }, `Updated ${u.email} plan.`)
                      }
                      className="h-8 rounded bg-[#07080B] border border-[#232736] px-2 text-xs text-white"
                    >
                      <option value="free">Free</option>
                      <option value="basic">Basic</option>
                      <option value="pro">Pro</option>
                      <option value="premium">Premium</option>
                    </select>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                    {u.credits.toLocaleString()}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        placeholder="+200"
                        value={creditInputs[u.id] ?? ''}
                        onChange={(e) =>
                          setCreditInputs((prev) => ({ ...prev, [u.id]: e.target.value }))
                        }
                        className="w-20 h-8 rounded bg-[#07080B] border border-[#232736] px-2 font-mono text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const delta = Number.parseInt(creditInputs[u.id] ?? '0', 10);
                          if (!Number.isFinite(delta) || delta === 0) return;
                          void updateUser(
                            u.id,
                            { creditDelta: delta, creditReason: 'Admin balance adjustment' },
                            `Adjusted ${u.email} credits by ${delta > 0 ? `+${delta}` : delta}.`,
                          );
                          setCreditInputs((prev) => ({ ...prev, [u.id]: '' }));
                        }}
                        className="h-8 px-2.5 rounded border border-[#2A2F42] text-xs text-slate-200 hover:bg-white/5 cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        void updateUser(
                          u.id,
                          { isSuspended: !u.isSuspended },
                          u.isSuspended ? `Reactivated ${u.email}.` : `Suspended ${u.email}.`,
                        )
                      }
                      className={`h-8 px-3 rounded border text-xs cursor-pointer ${
                        u.isSuspended
                          ? 'border-emerald-500/40 text-emerald-300'
                          : 'border-red-500/30 text-red-300'
                      }`}
                    >
                      {u.isSuspended ? 'Restore' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'jobs' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <select
              value={jobStatusFilter}
              onChange={(e) => setJobStatusFilter(e.target.value)}
              className="h-9 rounded-lg bg-[#0E1016] border border-[#1E212B] px-3 text-xs text-white"
            >
              <option value="">All Statuses</option>
              <option value="processing">Processing</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[#1E212B] bg-[#0E1016]">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-[#1E212B] text-xs text-slate-400 font-medium">
                  <th className="py-3 px-4">Job</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Provider</th>
                  <th className="py-3 px-4">Status / Error</th>
                  <th className="py-3 px-4 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E212B] text-xs">
                {jobsList.map((g) => (
                  <tr key={g.id}>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-300">#{g.id}</td>
                    <td className="py-3 px-4 text-slate-300">{g.userEmail}</td>
                    <td className="py-3 px-4 text-slate-200">{formatTypeLabel(g.type)}</td>
                    <td className="py-3 px-4 font-mono text-slate-400">{g.provider}</td>
                    <td className="py-3 px-4 max-w-xs">
                      <span
                        className={`capitalize ${
                          g.status === 'completed'
                            ? 'text-emerald-400'
                            : g.status === 'failed'
                              ? 'text-red-400'
                              : 'text-indigo-300'
                        }`}
                      >
                        {g.status}
                      </span>
                      {g.errorMessage && (
                        <p className="text-[11px] text-red-300 truncate">{g.errorMessage}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400">
                      {formatRelativeDate(g.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'providers' && (
        <div className="space-y-3">
          {catalog.providers.map((provider) => (
            <div
              key={provider.id}
              className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  {provider.name}
                </h3>
                <p className="text-xs text-slate-400 mt-1">{provider.description}</p>
                <p className="mt-2 text-xs text-slate-500 font-mono">
                  Env secret: {provider.envKeyName} ·{' '}
                  <span className={provider.configured ? 'text-emerald-400' : 'text-amber-300'}>
                    {provider.configured ? 'Configured' : 'Missing on Server'}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <label className="text-xs text-slate-400 inline-flex items-center gap-2">
                  <span>Cost %</span>
                  <input
                    type="number"
                    min={50}
                    max={500}
                    defaultValue={provider.costMultiplier}
                    onBlur={(e) => {
                      const val = Number.parseInt(e.target.value, 10);
                      if (Number.isFinite(val) && val >= 50 && val <= 500) {
                        void updateProviderMultiplier(provider.id, val);
                      }
                    }}
                    className="w-16 h-8 rounded bg-[#07080B] border border-[#232736] px-2 font-mono text-xs text-white text-right"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void toggleProvider(provider.id, !provider.isEnabled)}
                  className={`h-8 px-3.5 rounded-md border text-xs font-medium cursor-pointer ${
                    provider.isEnabled
                      ? 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10'
                      : 'border-[#2A2F42] text-slate-400 hover:bg-white/5'
                  }`}
                >
                  {provider.isEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] px-5 py-4">
            <p className="text-sm font-medium text-white">Edit Subscription Prices &amp; Credits</p>
            <p className="mt-0.5 text-xs text-slate-400">
              Changes apply immediately on the Credits &amp; Plans page and for all new Orange Money requests.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {catalog.plans.map((p) => {
              const draft = planDrafts[p.id] ?? {
                priceMonthlyUsd: String(p.priceMonthlyUsd),
                creditsPerMonth: String(p.creditsPerMonth),
                localPrice: omConfig.planPricesLocal?.[p.id] ?? '',
              };
              const isSaving = savingPlanId === p.id;
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 flex flex-col gap-3"
                >
                  <div>
                    <p className="font-display text-base font-semibold text-white">{p.name}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Max {p.maxResolution} · {p.maxDurationSec}s · {p.maxVariations}× variations
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor={`plan-usd-${p.id}`}
                      className="block text-[11px] font-medium text-slate-300 mb-1"
                    >
                      Monthly Price (USD)
                    </label>
                    <input
                      id={`plan-usd-${p.id}`}
                      type="number"
                      min={0}
                      max={10000}
                      step={1}
                      value={draft.priceMonthlyUsd}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [p.id]: { ...draft, priceMonthlyUsd: e.target.value },
                        }))
                      }
                      className="w-full h-9 rounded-lg bg-[#07080B] border border-[#232736] px-3 text-sm font-mono text-white"
                    />
                  </div>

                  {p.id !== 'free' && (
                    <div>
                      <label
                        htmlFor={`plan-local-${p.id}`}
                        className="block text-[11px] font-medium text-slate-300 mb-1"
                      >
                        Orange Money Price ({omConfig.currency || 'SLE'})
                      </label>
                      <input
                        id={`plan-local-${p.id}`}
                        type="text"
                        value={draft.localPrice}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [p.id]: { ...draft, localPrice: e.target.value },
                          }))
                        }
                        placeholder="e.g. 446.50"
                        className="w-full h-9 rounded-lg bg-[#07080B] border border-[#232736] px-3 text-sm font-mono text-white"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor={`plan-credits-${p.id}`}
                      className="block text-[11px] font-medium text-slate-300 mb-1"
                    >
                      Credits per Month
                    </label>
                    <input
                      id={`plan-credits-${p.id}`}
                      type="number"
                      min={0}
                      max={1000000}
                      step={1}
                      value={draft.creditsPerMonth}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [p.id]: { ...draft, creditsPerMonth: e.target.value },
                        }))
                      }
                      className="w-full h-9 rounded-lg bg-[#07080B] border border-[#232736] px-3 text-sm font-mono text-white"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void savePlan(p.id, p.name)}
                    className="mt-auto h-9 rounded-lg accent-btn text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                  >
                    {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{isSaving ? 'Saving…' : `Save ${p.name}`}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'tickets' && (
        <div className="space-y-3">
          {tickets.length === 0 ? (
            <p className="text-sm text-slate-500">No support requests submitted yet.</p>
          ) : (
            tickets.map((t) => (
              <div key={t.id} className="rounded-xl border border-[#1E212B] bg-[#0E1016] p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-white">{t.subject}</p>
                    <p className="text-xs text-slate-400">
                      {t.userEmail} · {formatRelativeDate(t.createdAt)}
                    </p>
                  </div>
                  <select
                    value={t.status}
                    onChange={(e) =>
                      void updateTicketStatus(
                        t.id,
                        e.target.value as 'open' | 'in_progress' | 'resolved',
                      )
                    }
                    className="h-8 rounded bg-[#07080B] border border-[#232736] px-2 text-xs text-white"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{t.message}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
