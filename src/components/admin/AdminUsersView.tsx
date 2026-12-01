import { useMemo, useState } from 'react';
import { doc, runTransaction } from 'firebase/firestore';
import { Search, Plus, Minus, Shield, Users as UsersIcon, Loader2 } from 'lucide-react';
import type { UserProfile } from '../../types/smm';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { formatTimestamp, formatUsdCompact } from '../../lib/platforms';

interface AdminUsersViewProps {
  currentAdmin: UserProfile;
  users: UserProfile[];
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function AdminUsersView({ currentAdmin, users, onToast }: AdminUsersViewProps) {
  const [search, setSearch] = useState('');
  const [adjustAmounts, setAdjustAmounts] = useState<Record<string, string>>({});
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, search]);

  const handleAdjustBalance = async (target: UserProfile, direction: 1 | -1) => {
    const raw = Number(adjustAmounts[target.uid]);
    if (!Number.isFinite(raw) || raw <= 0) {
      onToast('warning', 'Enter an amount', 'Enter a positive USD amount to add or deduct.');
      return;
    }

    setBusyUid(target.uid);
    const userRef = doc(db, 'users', target.uid);
    try {
      let nextBal = 0;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(userRef);
        if (!snap.exists()) throw new Error('User not found.');
        const current = Number(snap.data().balanceUsd) || 0;
        nextBal = Math.max(0, Number((current + direction * raw).toFixed(6)));
        tx.update(userRef, {
          balanceUsd: nextBal,
          updatedAt: new Date().toISOString(),
        });
      });

      setAdjustAmounts((prev) => ({ ...prev, [target.uid]: '' }));
      onToast(
        'success',
        'Wallet updated',
        `${target.email} new balance: ${formatUsdCompact(nextBal)} USD`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleAdminRole = async (target: UserProfile) => {
    if (target.uid === currentAdmin.uid) {
      onToast('warning', 'Action blocked', 'You cannot remove your own Administrator role.');
      return;
    }

    setBusyUid(target.uid);
    const nextRole = target.role === 'admin' ? 'user' : 'admin';
    const userRef = doc(db, 'users', target.uid);
    const adminRef = doc(db, 'admins', target.uid);

    try {
      await runTransaction(db, async (tx) => {
        tx.update(userRef, {
          role: nextRole,
          updatedAt: new Date().toISOString(),
        });
        if (nextRole === 'admin') {
          tx.set(adminRef, {
            uid: target.uid,
            email: target.email,
            createdAt: new Date().toISOString(),
          });
        } else {
          tx.delete(adminRef);
        }
      });

      onToast(
        'success',
        'Role updated',
        `${target.email} is now ${nextRole === 'admin' ? 'an Administrator' : 'a standard User'}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${target.uid}`);
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            {users.length.toLocaleString()} registered accounts · Adjust USD balances or manage
            admin roles
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Users & Wallets
          </h1>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email or name..."
            className="w-full rounded-xl bg-slate-900/90 border border-slate-800 pl-10 pr-4 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      <div className="glass-surface rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <UsersIcon className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">No users found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4 text-right">Balance (USD)</th>
                  <th className="py-3 px-4 text-right">Total Spent</th>
                  <th className="py-3 px-6 text-right">Manual Balance Adjustment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {filtered.map((user) => {
                  const isBusy = busyUid === user.uid;
                  const isSelf = user.uid === currentAdmin.uid;
                  return (
                    <tr key={user.uid} className="hover:bg-slate-800/30">
                      <td className="py-3.5 px-6">
                        <p className="text-slate-100 font-medium">{user.displayName || 'User'}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">{user.email}</p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Joined {formatTimestamp(user.createdAt)} · {user.totalOrders} orders
                        </p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-medium capitalize ${
                              user.role === 'admin' ? 'text-indigo-400' : 'text-slate-400'
                            }`}
                          >
                            {user.role}
                          </span>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleAdminRole(user)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-400 hover:text-white transition-colors cursor-pointer"
                              title={user.role === 'admin' ? 'Demote to User' : 'Promote to Admin'}
                            >
                              <Shield className="w-3 h-3" />
                              {user.role === 'admin' ? 'Demote' : 'Make Admin'}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-white tabular-nums whitespace-nowrap">
                        {formatUsdCompact(user.balanceUsd)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-slate-400 tabular-nums whitespace-nowrap">
                        {formatUsdCompact(user.totalSpentUsd)}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={adjustAmounts[user.uid] || ''}
                            onChange={(e) =>
                              setAdjustAmounts((prev) => ({
                                ...prev,
                                [user.uid]: e.target.value,
                              }))
                            }
                            placeholder="USD"
                            className="w-20 rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-600 tabular-nums focus:outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAdjustBalance(user, 1)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 text-xs font-medium transition-colors cursor-pointer"
                            title="Add USD"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Plus className="w-3.5 h-3.5" />
                            )}
                            Add
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAdjustBalance(user, -1)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-medium transition-colors cursor-pointer"
                            title="Deduct USD"
                          >
                            <Minus className="w-3.5 h-3.5" />
                            Deduct
                          </button>
                        </div>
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
