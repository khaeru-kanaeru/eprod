import { Activity, BarChart3, Eye, KeyRound, Layers, LogOut, ShieldCheck } from 'lucide-react';
import { EprodWordmark } from './EprodBrand';
import { BeiSession } from '../types/bei';
import { ROLE_META } from '../utils/bei';
import { ThemeSwitcher } from './ThemeSwitcher';
import { AppTheme } from '../utils/theme';

export type ActiveAppView = 'portal' | 'monitoring' | 'dashboard';

interface BeiHeaderProps {
  session: BeiSession | null;
  activeView: ActiveAppView;
  onChangeView: (view: ActiveAppView) => void;
  onLogout: () => void;
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  badgeCount?: number;
}

export function BeiHeader({
  session,
  activeView,
  onChangeView,
  onLogout,
  theme,
  onChangeTheme,
  badgeCount = 0,
}: BeiHeaderProps) {
  const roleMeta = session ? ROLE_META[session.role] : null;
  const isManager = session?.role === 'manager';
  const isAdmin = session?.role === 'admin';
  const showPortalTab = Boolean(session && !isManager);

  return (
    <header className="glass-header-eng sticky top-0 z-40">
      <div className="h-0.5 w-full endoc-gradient-bar" />
      <div className="w-full px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        {/* Brand — EPROD wordmark */}
        <div className="flex items-center gap-2.5 min-w-0">
          <EprodWordmark className="h-7 w-auto shrink-0" />
          <span className="hidden sm:inline-block w-px h-5 bg-[#D8E2F0]" aria-hidden="true" />
          <div className="min-w-0 leading-tight hidden sm:block">
            <div className="font-display font-extrabold text-xs text-[#0B162C] tracking-tight truncate">
              Engineering Progress Drawing
            </div>
            <div className="text-[0.62rem] font-semibold text-[#64748B] truncate">
              {session ? session.workspaceName : 'Analytics Preview 2026'}
            </div>
          </div>
        </div>

        {/* Navigation Switcher */}
        <nav className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF3FA] border border-[#D8E2F0] shrink-0">
          {showPortalTab && session && (
            <button
              type="button"
              onClick={() => onChangeView('portal')}
              className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                activeView === 'portal'
                  ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
                  : 'text-[#3B4B68] hover:text-[#0B162C] border border-transparent'
              }`}
            >
              {isAdmin ? (
                <KeyRound className="w-3.5 h-3.5 text-violet-600" />
              ) : (
                <Layers className="w-3.5 h-3.5 text-[#1D6BFF]" />
              )}
              <span>{roleMeta?.shortLabel}</span>
              {!isAdmin && badgeCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-md bg-orange-500 text-white text-[0.65rem] font-extrabold font-mono-tabular">
                  {badgeCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onChangeView('monitoring')}
            className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
              activeView === 'monitoring'
                ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
                : 'text-[#3B4B68] hover:text-[#0B162C] border border-transparent'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-[#1D6BFF]" />
            <span>Monitoring</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('dashboard')}
            className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
              activeView === 'dashboard'
                ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
                : 'text-[#3B4B68] hover:text-[#0B162C] border border-transparent'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#1D6BFF]" />
            <span>Dashboard</span>
          </button>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {session && roleMeta && (
            <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD]">
              {isManager ? (
                <Eye className="w-3.5 h-3.5 text-slate-700 shrink-0" />
              ) : (
                <ShieldCheck
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isAdmin ? 'text-violet-600' : 'text-emerald-600'
                  }`}
                />
              )}
              <div className="leading-tight">
                <div className="text-[0.68rem] font-extrabold text-[#0B162C] whitespace-nowrap">
                  {session.sectionId ? `${roleMeta.label} • ${session.sectionId}` : roleMeta.label}
                </div>
                <div className="text-[0.62rem] font-medium text-[#64748B] truncate max-w-[160px]">
                  {session.displayName || `PIN ${session.code}`}
                </div>
              </div>
            </div>
          )}

          <ThemeSwitcher theme={theme} onChangeTheme={onChangeTheme} compact />

          <button
            type="button"
            onClick={onLogout}
            title={session ? 'Keluar dari sesi' : 'Kembali ke halaman login'}
            className="h-8 px-2.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-xs font-bold text-[#3B4B68] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{session ? 'Keluar' : 'Login'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
