import { useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  Users,
  PackagePlus,
  Grid3X3,
  ScanFace,
  Smartphone,
  PackageCheck,
  History,
  BarChart3,
  UserCog,
  Settings,
  LogOut,
  Menu,
  X,
  ClipboardList,
  Shield,
} from 'lucide-react';
import type { AuthUser, PageId } from '../types';

interface AppShellProps {
  user: AuthUser;
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  onLogout: () => void;
  children: ReactNode;
  peakMode?: boolean;
  rushMode?: boolean;
}

interface NavItem {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Overview',
    items: [
      { id: 'admin-dashboard', label: 'Admin Dashboard', icon: LayoutDashboard, adminOnly: true },
      { id: 'staff-dashboard', label: 'Staff Dashboard', icon: ClipboardList },
    ],
  },
  {
    title: 'Operations',
    items: [
      { id: 'visitors', label: 'Visitor Registration', icon: Users },
      { id: 'deposit', label: 'Luggage Deposit', icon: PackagePlus },
      { id: 'lockers', label: 'Locker Management', icon: Grid3X3 },
      { id: 'history', label: 'Booking History', icon: History },
    ],
  },
  {
    title: 'Retrieval Gate',
    items: [
      { id: 'verify-face', label: 'Face Identification', icon: ScanFace },
      { id: 'verify-mobile', label: 'Mobile Verification', icon: Smartphone },
      { id: 'retrieval', label: 'Luggage Retrieval', icon: PackageCheck },
    ],
  },
  {
    title: 'Governance',
    items: [
      { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
      { id: 'users', label: 'User Management', icon: UserCog, adminOnly: true },
      { id: 'settings', label: 'System Settings', icon: Settings, adminOnly: true },
    ],
  },
];

const PAGE_LABELS: Record<PageId, string> = {
  landing: 'VaultFlow',
  login: 'Sign In',
  'admin-dashboard': 'Admin Dashboard',
  'staff-dashboard': 'Staff Dashboard',
  visitors: 'Visitor Registration',
  deposit: 'Luggage Deposit',
  lockers: 'Locker Management',
  'verify-face': 'Face Identification',
  'verify-mobile': 'Mobile Verification',
  retrieval: 'Luggage Retrieval',
  history: 'Booking History',
  reports: 'Reports & Analytics',
  users: 'User Management',
  settings: 'System Settings',
};

export function AppShell({ user, currentPage, onNavigate, onLogout, children, peakMode, rushMode }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleSelect = (page: PageId) => {
    onNavigate(page);
    setDrawerOpen(false);
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#091122] border-r border-slate-800/80 w-64 shrink-0">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
        <button
          type="button"
          onClick={() => handleSelect(user.role === 'admin' ? 'admin-dashboard' : 'staff-dashboard')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <Shield className="w-5 h-5 text-blue-500" />
          <span className="font-display text-lg font-bold tracking-tight text-white">VaultFlow</span>
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => !item.adminOnly || user.role === 'admin');
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.title} className="space-y-1">
              <p className="px-3 text-xs font-medium text-slate-500 mb-1.5">{group.title}</p>
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = currentPage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap text-left ${
                      active
                        ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-400' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 space-y-3">
        <div className="px-1">
          <p className="text-sm font-medium text-slate-100 truncate">{user.fullName}</p>
          <p className="text-xs text-slate-400 truncate">
            {user.role === 'admin' ? 'Administrator' : 'Counter Staff'} · {user.email}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#060B16] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex no-print">{SidebarContent}</aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div className="fixed inset-0 bg-black/70" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 flex h-full">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/80 bg-[#080F1E]/95 backdrop-blur-sm flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-slate-800 transition-colors shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">Operations</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-white truncate">{PAGE_LABELS[currentPage]}</h1>
              {peakMode && (
                <span className="hidden md:inline text-xs text-amber-400 whitespace-nowrap shrink-0">
                  · Peak Mode Active
                </span>
              )}
              {rushMode && (
                <span className="hidden md:inline text-xs text-cyan-400 whitespace-nowrap shrink-0">
                  · Rush Mode (OTP + Visual)
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('deposit')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              New Deposit
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
