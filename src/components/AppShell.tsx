import { useState } from 'react';
import {
  Archive,
  BookOpenText,
  CheckSquare,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { Member, NavTab } from '../types/ledger';

interface AppShellProps {
  hostelName: string;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeMember: Member;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSwitchWorkspace: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard & P&L', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'ledger', label: 'Cash Ledger', shortLabel: 'Ledger', icon: BookOpenText },
  { id: 'vault', label: 'Bill Vault', shortLabel: 'Bills', icon: Receipt },
  { id: 'students', label: 'Students & Fees', shortLabel: 'Students', icon: Users },
  { id: 'partners', label: 'Partner Settlements', shortLabel: 'Partners', icon: Handshake },
  { id: 'tasks', label: 'Task Board', shortLabel: 'Tasks', icon: CheckSquare },
  { id: 'backup', label: 'Backup & Export', shortLabel: 'Backup', icon: Archive },
  { id: 'settings', label: 'Settings & Audit', shortLabel: 'Settings', icon: Settings },
];

const MOBILE_PRIMARY_IDS: NavTab[] = ['dashboard', 'ledger', 'vault', 'students'];

export function AppShell({
  hostelName,
  activeTab,
  onSelectTab,
  activeMember,
  theme,
  onToggleTheme,
  onSwitchWorkspace,
  onSignOut,
  children,
}: AppShellProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.id === 'dashboard' && !activeMember.canViewPnL && activeMember.role !== 'admin') {
      return true; // Still render dashboard with polite P&L access note
    }
    return true;
  });

  const activeLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'HostelLedger';

  const handleNavClick = (tab: NavTab) => {
    onSelectTab(tab);
    setMoreOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            HostelLedger
          </span>
        </div>

        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800/80">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {hostelName}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
            Live cloud sync · INR
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full min-h-[40px] flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
          <div className="px-2.5 py-2">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {activeMember.name}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {activeMember.role} · {activeMember.email}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={onSwitchWorkspace}
              className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
            >
              <span>Hostels</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Mobile compact top bar (56px) */}
        <header className="no-print lg:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
          <div className="min-w-0">
            <div className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {hostelName}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Desktop slim contextual header */}
        <header className="no-print hidden lg:flex sticky top-0 z-20 h-16 px-8 items-center justify-between gap-8 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            {activeLabel}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Live sync · {activeMember.name} ({activeMember.role})
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-24 lg:pb-10 max-w-7xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (64px) */}
      <nav
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 pb-safe grid grid-cols-5 items-center border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md"
        aria-label="Mobile bottom navigation"
      >
        {MOBILE_PRIMARY_IDS.map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = item.icon;
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavClick(id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px] font-medium leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
            !MOBILE_PRIMARY_IDS.includes(activeTab)
              ? 'text-teal-700 dark:text-teal-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="h-5 w-5" />
          <span className="text-[11px] font-medium leading-none">More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {moreOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-5 pb-8 max-h-[82vh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-4" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {hostelName}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {activeMember.name} · {activeMember.role}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full min-h-[48px] flex items-center gap-3 px-4 rounded-xl text-sm font-medium transition-colors ${
                      active
                        ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSwitchWorkspace();
                }}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span>Switch hostel</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSignOut();
                }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-sm font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
