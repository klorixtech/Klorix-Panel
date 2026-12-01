import React, { useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Copy, Check, Loader2, ArrowRightLeft, Wallet } from 'lucide-react';
import type {
  DepositRequest,
  PaymentMethod,
  PricingSettings,
  UserProfile,
} from '../types/smm';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  bdtToUsd,
  formatBdt,
  formatTimestamp,
  formatUsd,
  formatUsdCompact,
  getStatusStyle,
  usdToBdt,
} from '../lib/platforms';

interface AddFundsViewProps {
  profile: UserProfile;
  pricing: PricingSettings;
  deposits: DepositRequest[];
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function AddFundsView({ profile, pricing, deposits, onToast }: AddFundsViewProps) {
  const [method, setMethod] = useState<PaymentMethod>('bkash');
  const [usdInput, setUsdInput] = useState<string>('5');
  const [bdtInput, setBdtInput] = useState<string>(String(usdToBdt(5, pricing.usdToBdtRate)));
  const [senderNumber, setSenderNumber] = useState('');
  const [trxId, setTrxId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const activeNumber = method === 'bkash' ? pricing.bkashNumber : pricing.nagadNumber;
  const activeType = method === 'bkash' ? pricing.bkashType : pricing.nagadType;

  const handleUsdChange = (val: string) => {
    setUsdInput(val);
    const num = Number(val);
    if (Number.isFinite(num) && num >= 0) {
      setBdtInput(String(usdToBdt(num, pricing.usdToBdtRate)));
    } else {
      setBdtInput('');
    }
  };

  const handleBdtChange = (val: string) => {
    setBdtInput(val);
    const num = Number(val);
    if (Number.isFinite(num) && num >= 0) {
      setUsdInput(String(bdtToUsd(num, pricing.usdToBdtRate)));
    } else {
      setUsdInput('');
    }
  };

  const copyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedField(method);
      setTimeout(() => setCopiedField(null), 2000);
      onToast('info', 'Number copied', `${method === 'bkash' ? 'bKash' : 'Nagad'} number copied.`);
    } catch {
      onToast('error', 'Copy failed', 'Please select and copy the number manually.');
    }
  };

  const numericBdt = Number(bdtInput) || 0;
  const calculatedUsd = bdtToUsd(numericBdt, pricing.usdToBdtRate);

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (calculatedUsd < pricing.minDepositUsd) {
      onToast(
        'error',
        'Below minimum deposit',
        `Minimum top-up is ${formatUsd(pricing.minDepositUsd, 2)} (${formatBdt(
          usdToBdt(pricing.minDepositUsd, pricing.usdToBdtRate)
        )}).`
      );
      return;
    }

    const cleanSender = senderNumber.trim();
    const cleanTrx = trxId.trim().toUpperCase();

    if (cleanSender.length < 6) {
      onToast('error', 'Invalid sender number', 'Enter the bKash or Nagad phone number you paid from.');
      return;
    }

    if (cleanTrx.length < 4) {
      onToast('error', 'Invalid Transaction ID', 'Enter the exact TrxID from your payment confirmation SMS.');
      return;
    }

    setSubmitting(true);
    const now = Date.now();
    const depositId = `dep_${now}_${Math.random().toString(36).slice(2, 7)}`;

    const payload: DepositRequest = {
      depositId,
      userId: profile.uid,
      userEmail: profile.email,
      method,
      senderNumber: cleanSender.slice(0, 40),
      trxId: cleanTrx.slice(0, 80),
      amountBdt: Number(numericBdt.toFixed(2)),
      exchangeRateUsed: pricing.usdToBdtRate,
      amountUsd: calculatedUsd,
      status: 'pending',
      adminNote: '',
      createdAt: now,
    };

    try {
      await setDoc(doc(db, 'deposits', depositId), payload);
      setSenderNumber('');
      setTrxId('');
      onToast(
        'success',
        'Deposit submitted for verification',
        `Once approved, ${formatUsd(calculatedUsd, 2)} USD will be added to your wallet.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `deposits/${depositId}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            Live Exchange Rate: <span className="font-mono text-indigo-300 tabular-nums">$1.00 USD = {formatBdt(pricing.usdToBdtRate)}</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Add Funds (bKash & Nagad)
          </h1>
        </div>

        <div className="glass-surface-subtle rounded-xl px-4 py-2.5 text-right">
          <p className="text-[11px] text-slate-400">Current Wallet Balance</p>
          <p className="font-mono text-lg font-semibold text-white tabular-nums">
            {formatUsdCompact(profile.balanceUsd)} USD
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Deposit Form */}
        <form
          onSubmit={handleSubmitDeposit}
          className="lg:col-span-7 glass-surface rounded-2xl p-6 space-y-6"
        >
          {/* Method Selector */}
          <div>
            <p className="text-xs font-medium text-slate-300 mb-2">1. Select Payment Method</p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMethod('bkash')}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  method === 'bkash'
                    ? 'bg-[#E2136E]/12 border-[#E2136E]/60 text-white'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <p className="font-display font-bold text-base">bKash</p>
                <p className="text-xs text-slate-400 mt-0.5">{pricing.bkashType}</p>
              </button>
              <button
                type="button"
                onClick={() => setMethod('nagad')}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  method === 'nagad'
                    ? 'bg-[#F15A24]/12 border-[#F15A24]/60 text-white'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <p className="font-display font-bold text-base">Nagad</p>
                <p className="text-xs text-slate-400 mt-0.5">{pricing.nagadType}</p>
              </button>
            </div>
          </div>

          {/* Live BDT <-> USD Converter */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-300">2. Enter Amount to Purchase</p>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Min ${pricing.minDepositUsd.toFixed(2)} USD
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-center">
              <div className="sm:col-span-5">
                <label htmlFor="deposit-usd" className="block text-[11px] text-slate-400 mb-1">
                  You Receive (USD)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-indigo-400">
                    $
                  </span>
                  <input
                    id="deposit-usd"
                    type="number"
                    step="0.01"
                    min="0"
                    value={usdInput}
                    onChange={(e) => handleUsdChange(e.target.value)}
                    className="w-full rounded-xl bg-slate-950/70 border border-slate-800 pl-8 pr-3.5 py-2.5 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="sm:col-span-1 flex justify-center pt-4 text-slate-500">
                <ArrowRightLeft className="w-4 h-4" />
              </div>

              <div className="sm:col-span-5">
                <label htmlFor="deposit-bdt" className="block text-[11px] text-slate-400 mb-1">
                  You Send (BDT)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400">
                    ৳
                  </span>
                  <input
                    id="deposit-bdt"
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={bdtInput}
                    onChange={(e) => handleBdtChange(e.target.value)}
                    className="w-full rounded-xl bg-slate-950/70 border border-slate-800 pl-8 pr-3.5 py-2.5 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Quick USD Preset Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {[1, 5, 10, 25, 50].map((presetUsd) => (
                <button
                  key={presetUsd}
                  type="button"
                  onClick={() => handleUsdChange(String(presetUsd))}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-slate-300 hover:text-white transition-colors tabular-nums cursor-pointer"
                >
                  ${presetUsd} ({formatBdt(usdToBdt(presetUsd, pricing.usdToBdtRate))})
                </button>
              ))}
            </div>
          </div>

          {/* Sender Number & TrxID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sender-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                Sender {method === 'bkash' ? 'bKash' : 'Nagad'} Number
              </label>
              <input
                id="sender-phone"
                type="tel"
                required
                value={senderNumber}
                onChange={(e) => setSenderNumber(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="trx-id" className="block text-xs font-medium text-slate-300 mb-1.5">
                Transaction ID (TrxID)
              </label>
              <input
                id="trx-id"
                type="text"
                required
                value={trxId}
                onChange={(e) => setTrxId(e.target.value)}
                placeholder="e.g. BL98X4K21M"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm font-mono uppercase text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400">Credited to Wallet (USD)</p>
              <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums mt-0.5">
                {formatUsd(calculatedUsd, 2)} USD
              </p>
            </div>
            <button
              type="submit"
              disabled={submitting || calculatedUsd < pricing.minDepositUsd}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Wallet className="w-4 h-4" />
                  Submit Deposit
                </>
              )}
            </button>
          </div>
        </form>

        {/* Payment Instructions Card */}
        <div className="lg:col-span-5 glass-surface rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              {method === 'bkash' ? 'bKash' : 'Nagad'} Payment Instructions
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Send the exact BDT amount below, then enter your sender number and TrxID.
            </p>
          </div>

          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{method === 'bkash' ? 'bKash' : 'Nagad'} Number</span>
              <span>{activeType}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-xl font-bold text-white tracking-wide tabular-nums">
                {activeNumber}
              </span>
              <button
                type="button"
                onClick={() => copyNumber(activeNumber)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                {copiedField === method ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <ol className="space-y-2.5 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
            <li>
              Open your {method === 'bkash' ? 'bKash' : 'Nagad'} app and select{' '}
              <strong className="text-white">{activeType}</strong>.
            </li>
            <li>
              Send{' '}
              <strong className="font-mono text-white">
                {formatBdt(numericBdt)}
              </strong>{' '}
              to <strong className="font-mono text-white">{activeNumber}</strong>.
            </li>
            <li>
              Copy the <strong className="text-white">Transaction ID (TrxID)</strong> from the
              confirmation receipt and submit it in the form.
            </li>
            <li>
              After admin verification,{' '}
              <strong className="font-mono text-emerald-400">
                {formatUsd(calculatedUsd, 2)} USD
              </strong>{' '}
              is credited directly to your account in USD dollars.
            </li>
          </ol>

          <p className="text-xs text-slate-500 pt-2 border-t border-slate-800/80">
            All account balances and SMM order pricing are displayed exclusively in USD ($).
            Exchange rate: $1.00 = {formatBdt(pricing.usdToBdtRate)}.
          </p>
        </div>
      </div>

      {/* User Deposit History */}
      <section className="glass-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80">
          <h2 className="font-display text-base font-semibold text-white">
            Deposit History
          </h2>
        </div>
        {deposits.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No deposit requests submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">Date</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Sender / TrxID</th>
                  <th className="py-3 px-4 text-right">Paid (BDT)</th>
                  <th className="py-3 px-4 text-right">Rate</th>
                  <th className="py-3 px-4 text-right">Credit (USD)</th>
                  <th className="py-3 px-6 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
                {deposits.map((dep) => {
                  const st = getStatusStyle(dep.status);
                  return (
                    <tr key={dep.depositId} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-6 text-xs text-slate-400 whitespace-nowrap tabular-nums">
                        {formatTimestamp(dep.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-200 capitalize">
                        {dep.method === 'bkash' ? 'bKash' : 'Nagad'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-300">
                        <div>{dep.trxId}</div>
                        <div className="text-[11px] text-slate-500">{dep.senderNumber}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-200 tabular-nums">
                        {formatBdt(dep.amountBdt)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-400 tabular-nums">
                        ৳{dep.exchangeRateUsed}/$1
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-emerald-400 tabular-nums">
                        +{formatUsd(dep.amountUsd, 2)}
                      </td>
                      <td className={`py-3.5 px-6 text-right text-xs font-medium capitalize ${st.textClass}`}>
                        <div>{st.label}</div>
                        {dep.adminNote && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{dep.adminNote}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
