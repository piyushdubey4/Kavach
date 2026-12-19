import { Shield, History, Users, BookOpen, FileText, LogIn, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';

export type ActiveTab = 'checker' | 'samples' | 'history' | 'family' | 'deck';

interface TopNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  user: User | null;
  authLoading: boolean;
  unreadAlerts: number;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopNav({
  activeTab,
  onSelectTab,
  user,
  authLoading,
  unreadAlerts,
  onSignIn,
  onSignOut,
}: TopNavProps) {
  const navItems: { id: ActiveTab; label: string; icon: typeof Shield }[] = [
    { id: 'checker', label: 'Checker', icon: Shield },
    { id: 'samples', label: 'Samples', icon: BookOpen },
    { id: 'history', label: 'History', icon: History },
    { id: 'family', label: unreadAlerts > 0 ? `Family (${unreadAlerts})` : 'Family Shield', icon: Users },
    { id: 'deck', label: 'Deck & PDF', icon: FileText },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onSelectTab('checker')}
            className="text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Kavach
          </button>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`text-sm font-semibold whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-slate-900 border-amber-600'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {authLoading ? (
              <span className="text-sm text-slate-500 whitespace-nowrap">Checking account...</span>
            ) : user ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title={`Signed in as ${user.displayName || user.email || 'Member'}`}
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sign out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 h-16"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-semibold transition-colors cursor-pointer ${
                isActive ? 'text-amber-700' : 'text-slate-600'
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5 shrink-0" />
              <span className="truncate max-w-[68px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
