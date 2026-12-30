import { Cloud, Users, LogOut, ShieldCheck } from 'lucide-react';

export function Navbar({ user, tenant, onOpenInvite, onLogout }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 glass-panel">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-500 flex items-center justify-center text-white shadow-sm shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 tracking-tight text-base">CampusDrive</span>
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                <ShieldCheck className="w-3 h-3" />
                Tenant Isolated
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">{tenant?.name || 'Workspace'}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={onOpenInvite}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors"
          >
            <Users className="w-4 h-4 text-slate-500" />
            <span className="hidden sm:inline">Team & Invite</span>
          </button>

          <div className="hidden md:flex items-center gap-2 rounded-lg bg-slate-100/80 border border-slate-200/70 px-3 py-1.5">
            <div className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center">
              {(user?.name || '?')[0].toUpperCase()}
            </div>
            <div className="text-xs leading-tight">
              <div className="font-semibold text-slate-800">{user?.name}</div>
              <div className="text-slate-500 uppercase text-[10px] tracking-wider font-semibold">
                {user?.role}
              </div>
            </div>
          </div>

          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
