import { useState, type FormEvent } from 'react';
import { Bell, Check, Copy, Link2, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { FamilyAlertRecord, FamilyLinkRecord } from '../shared/types';

interface FamilyShieldPanelProps {
  user: User | null;
  links: FamilyLinkRecord[];
  alerts: FamilyAlertRecord[];
  onSignIn: () => void;
  onCreateInvite: () => Promise<string>;
  onAcceptInvite: (code: string) => Promise<void>;
  onRevokeLink: (linkId: string) => Promise<void>;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
}

export function FamilyShieldPanel({
  user,
  links,
  alerts,
  onSignIn,
  onCreateInvite,
  onAcceptInvite,
  onRevokeLink,
  onAcknowledgeAlert,
}: FamilyShieldPanelProps) {
  const [inviteInput, setInviteInput] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  if (!user) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-8 max-w-2xl mx-auto text-center">
        <ShieldCheck className="w-10 h-10 text-amber-600 mx-auto mb-3" />
        <h2 className="text-2xl font-bold text-slate-900 mb-2">Family Shield</h2>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          Link an elderly parent or family member with a trusted guardian. When Kavach detects a scam, the member can notify their guardian in one tap.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="min-h-[48px] px-6 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Sign in with Google to use Family Shield
        </button>
      </section>
    );
  }

  const memberLinks = links.filter((l) => l.memberUid === user.uid && l.status !== 'revoked');
  const guardingLinks = links.filter((l) => l.guardianUid === user.uid && l.status === 'active');

  async function handleGenerateCode() {
    setBusyAction(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const code = await onCreateInvite();
      setStatusMessage(`Invite code ${code} created. Share it with your family guardian.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create invite code.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleAcceptSubmit(e: FormEvent) {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    setBusyAction(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onAcceptInvite(inviteInput);
      setInviteInput('');
      setStatusMessage('Connected as a Family Guardian.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not join invite code.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      setStatusMessage(`Share invite code: ${code}`);
    }
  }

  async function handleRevoke(linkId: string) {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onRevokeLink(linkId);
      setStatusMessage('Family link removed.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not remove family link.');
    }
  }

  async function handleAcknowledge(alertId: string) {
    setErrorMessage(null);
    try {
      await onAcknowledgeAlert(alertId);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not update alert status.');
    }
  }

  return (
    <div className="space-y-6">
      {(statusMessage || errorMessage) && (
        <div
          role={errorMessage ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-sm font-medium border ${
            errorMessage
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {errorMessage || statusMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Get Protected by Family</h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Create a one-time invite code for a trusted child or relative.
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleGenerateCode()}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Create code</span>
            </button>
          </div>

          {memberLinks.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 border-t border-slate-100">
              No invite codes or active guardians yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {memberLinks.map((link) => (
                <div key={link.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {link.status === 'active'
                        ? link.guardianName
                        : 'Waiting for guardian to join'}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      Code: {link.inviteCode} · {link.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {link.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(link.inviteCode)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {copiedCode === link.inviteCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleRevoke(link.id)}
                      className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 transition-colors cursor-pointer"
                      title="Remove family link"
                      aria-label="Remove family link"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-bold text-slate-900">Become a Family Guardian</h2>
          <p className="text-sm text-slate-600 mt-0.5 mb-4">
            Enter an 8-character invite code shared by your parent or relative.
          </p>

          <form onSubmit={(e) => void handleAcceptSubmit(e)} className="flex gap-2.5 mb-5">
            <input
              type="text"
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
              placeholder="e.g. KAV8X2M9"
              maxLength={12}
              className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 font-mono text-sm uppercase tracking-wider text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
            <button
              type="submit"
              disabled={busyAction || !inviteInput.trim()}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span>Connect</span>
            </button>
          </form>

          {guardingLinks.length > 0 && (
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {guardingLinks.map((link) => (
                <div key={link.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Protecting {link.memberName}
                    </p>
                    <p className="text-xs text-slate-500 font-mono">
                      Link {link.inviteCode} · active
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevoke(link.id)}
                    className="text-xs font-semibold text-slate-500 hover:text-red-700 cursor-pointer"
                  >
                    Disconnect
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-amber-700 shrink-0" />
            <h2 className="text-lg font-bold text-slate-900">Incoming Family Alerts</h2>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {alerts.filter((a) => !a.acknowledged).length} unread
          </span>
        </div>

        {alerts.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 border-t border-slate-100">
            No scam alerts received from connected family members yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-semibold text-red-700">
                    {alert.verdict} · {alert.scamCategory} · From {alert.memberName}
                  </p>
                  <p className="text-base font-bold text-slate-900 mt-0.5">{alert.headline}</p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {new Date(alert.createdAtMs).toLocaleString('en-IN')}
                  </p>
                </div>

                {alert.acknowledged ? (
                  <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
                    Reviewed
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleAcknowledge(alert.id)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Mark reviewed</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
