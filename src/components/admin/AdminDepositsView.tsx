import { useMemo, useState } from 'react';
import { doc, runTransaction, updateDoc } from 'firebase/firestore';
import { Check, X, Loader2, CreditCard } from 'lucide-react';
import type { DepositRequest, DepositStatus, UserProfile } from '../../types/smm';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  formatBdt,
  formatTimestamp,
  formatUsd,
  getStatusStyle,
} from '../../lib/platforms';

interface AdminDepositsViewProps {
  profile: UserProfile;
  deposits: DepositRequest[];
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function AdminDepositsView({ profile, deposits, onToast }: AdminDepositsViewProps) {
  const [filter, setFilter] = useState<'all' | DepositStatus>('pending');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

  const filtered = useMemo(() => {
    if (filter === 'all') return deposits;
    return deposits.filter((d) => d.status === filter);
  }, [deposits, filter]);

  const pendingCount = useMemo(
    () => deposits.filter((d) => d.status === 'pending').length,
    [deposits]
  );

  const handleApprove = async (dep: DepositRequest) => {
    setProcessingId(dep.depositId);
    const depositRef = doc(db, 'deposits', dep.depositId);
    const userRef = doc(db, 'users', dep.userId);
    const now = Date.now();

    try {
      await runTransaction(db, async (tx) => {
        const [depSnap, userSnap] = await Promise.all([tx.get(depositRef), tx.get(userRef)]);
        if (!depSnap.exists()) throw new Error('Deposit record no longer exists.');
        const currentDep = depSnap.data() as DepositRequest;
        if (currentDep.status !== 'pending') {
          throw new Error('This deposit has already been processed.');
        }
        if (!userSnap.exists()) throw new Error('Target user profile not found.');

        const currentBalance = Number(userSnap.data().balanceUsd) || 0;
        const nextBalance = Number((currentBalance + currentDep.amountUsd).toFixed(6));

        tx.update(userRef, {
          balanceUsd: nextBalance,
          updatedAt: new Date(now).toISOString(),
        });

        tx.update(depositRef, {
          status: 'approved',
          adminNote: 'Verified & credited in USD',
          processedAt: now,
          processedBy: profile.email,
        });
      });

      onToast(
        'success',
        'Deposit approved',
        `Credited ${formatUsd(dep.amountUsd, 2)} USD to ${dep.userEmail}.`
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes('already been processed')) {
        onToast('warning', 'Already processed', err.message);
      } else {
        handleFirestoreError(err, OperationType.WRITE, `deposits/${dep.depositId}`);
      }
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (dep: DepositRequest) => {
    setProcessingId(dep.depositId);
    const note = (rejectNotes[dep.depositId] || '').trim() || 'Transaction ID could not be verified';
    try {
      await updateDoc(doc(db, 'deposits', dep.depositId), {
        status: 'rejected',
        adminNote: note.slice(0, 250),
        processedAt: Date.now(),
        processedBy: profile.email,
      });
      onToast('info', 'Deposit rejected', `Marked TrxID ${dep.trxId} as rejected.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `deposits/${dep.depositId}`);
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-slate-400">
          {pendingCount} pending verification · Approving credits USD atomically to user wallets
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
          bKash & Nagad Deposits
        </h1>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-900/90 border border-slate-800/90 w-fit">
        {(['pending', 'approved', 'rejected', 'all'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
              filter === tab
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {tab === 'pending' ? `Pending (${pendingCount})` : tab}
          </button>
        ))}
      </div>

      <div className="glass-surface rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <CreditCard className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">No {filter} deposits</p>
            <p className="text-xs text-slate-500">
              Customer bKash and Nagad deposit submissions will appear here for verification.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">User & Time</th>
                  <th className="py-3 px-4">Method & TrxID</th>
                  <th className="py-3 px-4 text-right">Paid (BDT)</th>
                  <th className="py-3 px-4 text-right">Credit (USD)</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
                {filtered.map((dep) => {
                  const st = getStatusStyle(dep.status);
                  const isBusy = processingId === dep.depositId;
                  return (
                    <tr key={dep.depositId} className="hover:bg-slate-800/30">
                      <td className="py-3.5 px-6">
                        <p className="text-slate-100 font-medium text-xs">{dep.userEmail}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {formatTimestamp(dep.createdAt)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-mono text-xs text-white font-semibold">
                          {dep.method === 'bkash' ? 'bKash' : 'Nagad'} · {dep.trxId}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                          From: {dep.senderNumber}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-200 tabular-nums whitespace-nowrap">
                        <div>{formatBdt(dep.amountBdt)}</div>
                        <div className="text-[11px] text-slate-500">@ ৳{dep.exchangeRateUsed}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                        +{formatUsd(dep.amountUsd, 2)} USD
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-medium capitalize ${st.textClass}`}>
                        <div>{st.label}</div>
                        {dep.adminNote && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{dep.adminNote}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        {dep.status === 'pending' ? (
                          <div className="flex flex-col sm:flex-row items-end sm:items-center justify-end gap-2">
                            <input
                              type="text"
                              value={rejectNotes[dep.depositId] || ''}
                              onChange={(e) =>
                                setRejectNotes((prev) => ({
                                  ...prev,
                                  [dep.depositId]: e.target.value,
                                }))
                              }
                              placeholder="Optional note"
                              className="w-32 rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
                            />
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleApprove(dep)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleReject(dep)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 disabled:opacity-50 text-xs font-medium text-rose-300 transition-colors cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500">
                            {dep.processedBy ? `By ${dep.processedBy.split('@')[0]}` : 'Done'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
