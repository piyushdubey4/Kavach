import { useState } from 'react';
import { History, Trash2, Volume2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { SavedScamCheck, VerdictType } from '../shared/types';

interface HistoryPanelProps {
  user: User | null;
  checks: SavedScamCheck[];
  onSignIn: () => void;
  onSelectCheck: (check: SavedScamCheck) => void;
  onDeleteCheck: (checkId: string) => Promise<void>;
}

export function HistoryPanel({
  user,
  checks,
  onSignIn,
  onSelectCheck,
  onDeleteCheck,
}: HistoryPanelProps) {
  const [filter, setFilter] = useState<'All' | VerdictType>('All');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete(checkId: string) {
    setDeleteError(null);
    try {
      await onDeleteCheck(checkId);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete check.');
    }
  }

  if (!user) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-8 max-w-2xl mx-auto text-center">
        <History className="w-10 h-10 text-amber-600 mx-auto mb-3" />
        <h2 className="text-2xl font-bold text-slate-900 mb-2">Saved Check History</h2>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          Sign in with Google to save redacted scam verdicts across visits. Raw bank screenshots and call audio are never stored.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="min-h-[48px] px-6 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Sign in with Google
        </button>
      </section>
    );
  }

  const filtered =
    filter === 'All' ? checks : checks.filter((item) => item.verdict === filter);

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Your Recent Checks</h2>
          <p className="text-sm text-slate-600">
            Redacted summaries only · sensitive numbers and media are never stored
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
          {(['All', 'Scam', 'Suspicious', 'Looks safe'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFilter(option)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                filter === option
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {deleteError && (
        <p role="alert" className="mb-4 text-xs font-medium text-red-700">
          {deleteError}
        </p>
      )}

      {filtered.length === 0 ? (
        <p className="text-sm text-slate-500 py-8 text-center border-t border-slate-100">
          No saved checks match this filter yet.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {filtered.map((item) => {
            const verdictColor =
              item.verdict === 'Scam'
                ? 'text-red-700'
                : item.verdict === 'Suspicious'
                  ? 'text-amber-700'
                  : 'text-emerald-700';

            return (
              <div
                key={item.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className={verdictColor}>{item.verdict}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-slate-600">{item.scamCategory}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      Risk {item.riskScore}/100
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-slate-500 tabular-nums">
                      {new Date(item.createdAtMs).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                  <p className="text-base font-bold text-slate-900 mt-1">{item.headline}</p>
                  <p className="text-sm text-slate-600 truncate mt-0.5">{item.redactedSnippet}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectCheck(item)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4 shrink-0" />
                    <span>Open & listen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 transition-colors cursor-pointer"
                    aria-label="Delete check"
                    title="Delete check"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
