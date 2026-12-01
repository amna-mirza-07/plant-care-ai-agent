import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, Check, Menu, Search, Sparkles } from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';

export default function Header({ onOpenMenu }) {
  const {
    alerts,
    stats,
    searchQuery,
    setSearchQuery,
    runAiDiagnostic,
    resolveAlertItem,
  } = usePlantCare();
  const [showAlerts, setShowAlerts] = useState(false);
  const alertsRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setShowAlerts(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target)) {
        setShowAlerts(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowAlerts(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const openAlerts = alerts.filter((a) => !a.is_resolved);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    navigate('/plants');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-emerald-100/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex flex-1 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open garden menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-100 bg-white text-forest-900 transition hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <form
            onSubmit={handleSearchSubmit}
            className="relative w-full max-w-md"
          >
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Search your plants"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by plant name, room, or how it's doing..."
              className="w-full rounded-xl border border-emerald-100 bg-[#f7faf8] py-2 pl-10 pr-4 text-sm text-slate-800 placeholder:text-slate-400 transition focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </form>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative" ref={alertsRef}>
            <button
              type="button"
              onClick={() => setShowAlerts((prev) => !prev)}
              aria-label="Open plant reminders"
              aria-expanded={showAlerts}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-100 bg-white text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            >
              <Bell className="h-[18px] w-[18px]" />
              {openAlerts.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[11px] font-bold text-white shadow-sm">
                  {openAlerts.length}
                </span>
              )}
            </button>

            {showAlerts && (
              <div
                role="region"
                aria-label="Plants needing attention"
                className="absolute right-0 mt-2 w-80 rounded-2xl border border-emerald-100 bg-white p-3 shadow-xl"
              >
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-slate-800">
                    Your plants need attention
                  </span>
                  <span className="text-[11px] font-medium text-emerald-700">
                    {openAlerts.length} to check
                  </span>
                </div>
                {openAlerts.length === 0 ? (
                  <p className="rounded-xl bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
                    All of your plants look happy right now.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {openAlerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="rounded-xl border border-amber-100 bg-amber-50/40 p-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowAlerts(false);
                              navigate(`/plants/${alert.plant_id}`);
                            }}
                            className="text-left focus:outline-none"
                          >
                            <p className="text-xs font-semibold text-slate-800 hover:text-emerald-700">
                              {alert.plant_name || `Plant #${alert.plant_id}`}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                              {alert.message}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => resolveAlertItem(alert.id)}
                            title="Mark as handled"
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                          >
                            <Check className="h-3 w-3" />
                            Done
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={runAiDiagnostic}
            disabled={stats.total === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-forest-800 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-700 active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-emerald-300" />
            <span className="hidden sm:inline">Check My Plant</span>
          </button>

          <div
            aria-hidden="true"
            className="hidden h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-sm font-bold text-forest-900 sm:flex"
          >
            🌱
          </div>
        </div>
      </div>
    </header>
  );
}
