import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Smartphone,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatRelativeDate } from '../lib/constants';
import type {
  CatalogData,
  CreditTransaction,
  OrangeMoneyConfig,
  OrangeMoneyPayment,
  SubscriptionPlan,
  UserProfile,
} from '../lib/types';

interface BillingAndPlansProps {
  user: UserProfile;
  catalog: CatalogData;
  transactions: CreditTransaction[];
}

export function BillingAndPlans({
  user,
  catalog,
  transactions,
}: BillingAndPlansProps) {
  const [omConfig, setOmConfig] = useState<OrangeMoneyConfig | null>(null);
  const [myPayments, setMyPayments] = useState<OrangeMoneyPayment[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [senderPhone, setSenderPhone] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [userNote, setUserNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadOrangeMoney = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, reqRes] = await Promise.all([
        fetch('/api/orange-money/config'),
        authFetch('/api/orange-money/requests'),
      ]);
      if (cfgRes.ok) {
        const data = (await cfgRes.json()) as { config: OrangeMoneyConfig };
        setOmConfig(data.config);
      }
      if (reqRes.ok) {
        const data = (await reqRes.json()) as { payments: OrangeMoneyPayment[] };
        setMyPayments(data.payments ?? []);
      }
    } catch {
      // handled gracefully in UI
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrangeMoney();
  }, [loadOrangeMoney]);

  async function handleCopyPhone() {
    if (!omConfig?.phoneNumber) return;
    try {
      await navigator.clipboard.writeText(omConfig.phoneNumber);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      // clipboard unavailable
    }
  }

  async function handleSubmitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlan) return;
    setError('');
    setSuccess('');

    if (senderPhone.trim().length < 6) {
      setError('Please enter the Orange Money phone number you sent the payment from.');
      return;
    }
    if (transactionRef.trim().length < 4) {
      setError('Please enter the Transaction ID from your Orange Money confirmation SMS.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch('/api/orange-money/requests', {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPlan.id,
          senderPhone: senderPhone.trim(),
          transactionRef: transactionRef.trim(),
          userNote: userNote.trim(),
        }),
      });
      const data = (await res.json()) as { payment?: OrangeMoneyPayment; error?: string };
      if (!res.ok || !data.payment) {
        throw new Error(data.error || 'Could not submit payment verification.');
      }
      setMyPayments((prev) => [data.payment!, ...prev]);
      setSenderPhone('');
      setTransactionRef('');
      setUserNote('');
      setSuccess(
        'Payment submitted! Once the administrator confirms your Orange Money transfer, your plan and credits will be activated automatically.',
      );
      setSelectedPlan(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit payment.');
    } finally {
      setSubmitting(false);
    }
  }

  const omActive = Boolean(omConfig?.isEnabled && omConfig?.phoneNumber?.trim());

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          Credits, Plans & Orange Money
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Upgrade your studio plan or add credits directly with Orange Money—no bank account or credit card required.
        </p>
      </div>

      {/* Account Summary */}
      <div className="grid sm:grid-cols-3 gap-px bg-[#1E212B] border border-[#1E212B] rounded-xl overflow-hidden">
        <div className="bg-[#0E1016] p-6">
          <p className="text-xs text-slate-400">Available Credits</p>
          <p className="mt-2 font-mono tabular-nums text-3xl font-semibold text-emerald-300">
            {user.credits.toLocaleString()}
          </p>
        </div>
        <div className="bg-[#0E1016] p-6">
          <p className="text-xs text-slate-400">Current Plan</p>
          <p className="mt-2 font-display text-2xl font-semibold text-white capitalize">
            {user.planId}
          </p>
        </div>
        <div className="bg-[#0E1016] p-6">
          <p className="text-xs text-slate-400">Orange Money</p>
          <p
            className={`mt-2 font-display text-xl font-semibold ${
              omActive ? 'text-orange-300' : 'text-slate-400'
            }`}
          >
            {loading ? 'Loading...' : omActive ? 'Available Now' : 'Setup Pending'}
          </p>
        </div>
      </div>

      {!loading && !omActive && (
        <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-5 text-xs text-orange-100 leading-relaxed flex items-start gap-3">
          <Smartphone className="h-5 w-5 text-orange-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium text-white">Orange Money receiving number not set yet</p>
            <p>
              {user.role === 'admin'
                ? 'Open Admin Console → Orange Money to add your Orange Money phone number, account name, and local plan prices so customers can start paying you directly.'
                : 'The studio owner is still configuring their Orange Money receiving number. Check back shortly.'}
            </p>
          </div>
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200 flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Plans Matrix */}
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
        {catalog.plans.map((plan) => {
          const isCurrent = user.planId === plan.id;
          const isPaidPlan = plan.id !== 'free' && plan.priceMonthlyUsd > 0;
          const localPrice = omConfig?.planPricesLocal?.[plan.id];
          const isSelected = selectedPlan?.id === plan.id;

          return (
            <div
              key={plan.id}
              className={`rounded-xl border p-6 flex flex-col justify-between transition-colors ${
                isSelected
                  ? 'border-orange-500 bg-[#14100E]'
                  : isCurrent
                    ? 'border-emerald-500/50 bg-[#0d1413]'
                    : 'border-[#1E212B] bg-[#0E1016]'
              }`}
            >
              <div>
                <p className="text-xs text-slate-400">{plan.audience}</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-white">
                  {plan.name}
                </h2>
                <div className="mt-4 space-y-0.5">
                  <div className="flex items-baseline gap-1">
                    <span className="font-mono tabular-nums text-3xl font-semibold text-white">
                      ${plan.priceMonthlyUsd}
                    </span>
                    <span className="text-xs text-slate-400">/ month</span>
                  </div>
                  {localPrice && (
                    <p className="text-xs font-mono tabular-nums text-orange-300">
                      Orange Money: {localPrice}
                    </p>
                  )}
                </div>
                <ul className="mt-5 space-y-2.5 text-xs text-slate-300 border-t border-[#1E212B] pt-5">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {isPaidPlan ? (
                <button
                  type="button"
                  disabled={!omActive}
                  onClick={() => {
                    setError('');
                    setSuccess('');
                    setSelectedPlan(plan);
                  }}
                  className={`mt-6 w-full h-10 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer ${
                    isSelected
                      ? 'bg-orange-500 text-white'
                      : 'bg-orange-500/15 border border-orange-500/40 text-orange-200 hover:bg-orange-500/25'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>{isSelected ? 'Selected Below' : 'Pay with Orange Money'}</span>
                </button>
              ) : (
                <div className="mt-6 w-full h-10 rounded-lg border border-[#2C3142] text-xs font-medium text-slate-300 inline-flex items-center justify-center">
                  {isCurrent ? 'Active Plan' : 'Starter Tier'}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Orange Money Checkout Form */}
      {selectedPlan && omActive && omConfig && (
        <form
          onSubmit={handleSubmitPayment}
          className="rounded-xl border border-orange-500/40 bg-[#0E1016] p-6 space-y-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E212B] pb-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-white">
                Complete {selectedPlan.name} Payment via Orange Money
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {selectedPlan.creditsPerMonth.toLocaleString()} credits · ${selectedPlan.priceMonthlyUsd}/mo
                {omConfig.planPricesLocal[selectedPlan.id]
                  ? ` (${omConfig.planPricesLocal[selectedPlan.id]})`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPlan(null)}
              className="h-8 px-3 rounded-lg border border-[#2A2F42] text-xs text-slate-300 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="rounded-lg border border-orange-500/30 bg-[#14110E] p-5 space-y-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-orange-300 font-medium">
                  Step 1 · Send Orange Money Transfer
                </p>
                <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                  {omConfig.instructions}
                </p>
              </div>

              <div className="rounded-lg bg-[#07080B] border border-[#2A2F42] p-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-slate-400">Orange Money Number</p>
                    <p className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-white">
                      {omConfig.phoneNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyPhone()}
                    className="h-9 px-3 rounded-lg border border-[#2A2F42] bg-[#141720] text-xs text-slate-200 hover:text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copiedPhone ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedPhone ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                {omConfig.accountName && (
                  <p className="text-xs text-slate-300">
                    Account Name: <strong className="text-white">{omConfig.accountName}</strong>
                  </p>
                )}
                <p className="text-xs text-orange-300 font-mono">
                  Amount:{' '}
                  {omConfig.planPricesLocal[selectedPlan.id] ||
                    `$${selectedPlan.priceMonthlyUsd} (${omConfig.currency})`}
                </p>
                {omConfig.exchangeNote && (
                  <p className="text-[11px] text-slate-400">{omConfig.exchangeNote}</p>
                )}
              </div>

              <p className="text-[11px] text-slate-400">
                Security note: Never enter your Orange Money PIN or password on any website. Only send your transfer from your phone and paste the confirmation Transaction ID.
              </p>
            </div>

            <div className="space-y-4">
              <p className="text-[11px] uppercase tracking-wider text-indigo-300 font-medium">
                Step 2 · Submit Confirmation Details
              </p>

              <div>
                <label htmlFor="om-sender-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Your Orange Money Phone Number
                </label>
                <input
                  id="om-sender-phone"
                  type="tel"
                  required
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                  placeholder="e.g. +232 76 000 000"
                  className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm font-mono text-white placeholder:text-slate-500 focus:border-orange-500"
                />
              </div>

              <div>
                <label htmlFor="om-tx-ref" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Orange Money Transaction ID
                </label>
                <input
                  id="om-tx-ref"
                  type="text"
                  required
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="e.g. MP261228.1430.A92104"
                  className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm font-mono text-white placeholder:text-slate-500 focus:border-orange-500"
                />
              </div>

              <div>
                <label htmlFor="om-user-note" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Note <span className="text-slate-500 font-normal">(optional)</span>
                </label>
                <input
                  id="om-user-note"
                  type="text"
                  maxLength={300}
                  value={userNote}
                  onChange={(e) => setUserNote(e.target.value)}
                  placeholder="Any helpful detail for verification"
                  className="w-full h-10 rounded-lg bg-[#07080B] border border-[#1E212B] px-3 text-sm text-white placeholder:text-slate-500 focus:border-orange-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-lg bg-orange-500 hover:bg-orange-400 text-sm font-medium text-white inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Submit Payment for Verification</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* User's Orange Money Payment History */}
      {myPayments.length > 0 && (
        <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1E212B]">
            <h2 className="font-display text-base font-semibold text-white">
              My Orange Money Payments
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#1E212B] text-xs text-slate-400 font-medium">
                  <th className="py-3 px-6">Plan</th>
                  <th className="py-3 px-6">Transaction ID</th>
                  <th className="py-3 px-6">Sender Phone</th>
                  <th className="py-3 px-6">Status</th>
                  <th className="py-3 px-6 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E212B] text-xs">
                {myPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-6 text-white">
                      {p.planName || p.planId}
                      <span className="block text-[11px] text-slate-500 font-mono">
                        +{p.creditsToGrant.toLocaleString()} credits
                      </span>
                    </td>
                    <td className="py-3 px-6 font-mono text-slate-200">{p.transactionRef}</td>
                    <td className="py-3 px-6 font-mono text-slate-300">{p.senderPhone}</td>
                    <td className="py-3 px-6 capitalize">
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
                      {p.adminNote && (
                        <span className="block text-[11px] text-slate-400 mt-0.5">
                          {p.adminNote}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-500">
                      {formatRelativeDate(p.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ledger */}
      {transactions.length > 0 && (
        <div className="rounded-xl border border-[#1E212B] bg-[#0E1016] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1E212B]">
            <h2 className="font-display text-base font-semibold text-white">
              Account History
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-[#1E212B] text-xs text-slate-400 font-medium">
                  <th className="py-3 px-6">Description</th>
                  <th className="py-3 px-6 text-right">Amount</th>
                  <th className="py-3 px-6 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E212B] text-xs">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 px-6 text-slate-200">{tx.reason}</td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-300">
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-500">
                      {formatRelativeDate(tx.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
