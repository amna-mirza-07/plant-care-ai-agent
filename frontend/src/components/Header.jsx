import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  Compass,
  LogIn,
  LogOut,
  Menu,
  Search,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';

export default function Header({ onOpenMenu }) {
  const {
    isAuthenticated,
    user,
    alerts,
    stats,
    searchQuery,
    setSearchQuery,
    runAiDiagnostic,
    resolveAlertItem,
    logout,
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
    if (isAuthenticated) {
      navigate('/plants');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#EAE2D3]/80 bg-[#FAF7F0]/88 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 px-4 py-3.5 sm:px-7 lg:px-10">
        <div className="flex flex-1 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open garden menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFFDF9] text-[#163828] shadow-soft ring-1 ring-[#E2DACB] transition hover:bg-[#F3EDE1] focus:outline-none focus:ring-2 focus:ring-[#397049]/40 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          {isAuthenticated ? (
            <form
              onSubmit={handleSearchSubmit}
              className="relative w-full max-w-md"
            >
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A8A7E]" />
              <input
                type="text"
                aria-label="Search your plants"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search plants, rooms, or care notes..."
                className="w-full rounded-2xl bg-[#FFFDF9] py-2.5 pl-11 pr-4 text-sm text-[#1C2A22] placeholder:text-[#8A968D] shadow-soft ring-1 ring-[#E6DFD1] transition focus:outline-none focus:ring-2 focus:ring-[#397049]/30"
              />
            </form>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-full bg-[#EEF3EC] px-3.5 py-1.5 text-xs font-semibold text-[#1E4731]">
              <Compass className="h-3.5 w-3.5 text-[#397049]" />
              <span>Explore Plants • Botanical Library</span>
            </div>
          )}
        </div>

        {isAuthenticated ? (
          <div className="flex items-center gap-2.5">
            <div className="relative" ref={alertsRef}>
              <button
                type="button"
                onClick={() => setShowAlerts((prev) => !prev)}
                aria-label="Open garden reminders"
                aria-expanded={showAlerts}
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFFDF9] text-[#33463B] shadow-soft ring-1 ring-[#E6DFD1] transition hover:bg-[#F3EDE1] focus:outline-none focus:ring-2 focus:ring-[#397049]/40"
              >
                <Bell className="h-[18px] w-[18px]" />
                {openAlerts.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#C5756E] px-1 text-[11px] font-bold text-white shadow-sm">
                    {openAlerts.length}
                  </span>
                )}
              </button>

              {showAlerts && (
                <div
                  role="region"
                  aria-label="Plants needing attention"
                  className="absolute right-0 mt-2.5 w-80 rounded-3xl bg-[#FFFDF9] p-4 shadow-xl ring-1 ring-[#E2DACB]"
                >
                  <div className="mb-3 flex items-center justify-between px-1">
                    <span className="font-display text-sm font-semibold text-[#1C2A22]">
                      Gentle Reminders
                    </span>
                    <span className="rounded-full bg-[#EEF3EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#275837]">
                      {openAlerts.length} open
                    </span>
                  </div>
                  {openAlerts.length === 0 ? (
                    <p className="rounded-2xl bg-[#EEF3EC] px-3.5 py-3 text-xs text-[#275837]">
                      Your garden feels balanced and calm today.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2.5 overflow-y-auto">
                      {openAlerts.map((alert) => (
                        <div
                          key={alert.id}
                          className="rounded-2xl bg-[#FDF5F4] p-3 ring-1 ring-[#F2CFCB]/60"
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
                              <p className="text-xs font-semibold text-[#1C2A22] hover:text-[#275837]">
                                {alert.plant_name || `Plant #${alert.plant_id}`}
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-[#5D534B]">
                                {alert.message}
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={() => resolveAlertItem(alert.id)}
                              title="Mark as handled"
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#FFFDF9] px-2.5 py-1 text-[10px] font-semibold text-[#275837] ring-1 ring-[#D8E2D3] transition hover:bg-[#EEF3EC]"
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
              className="inline-flex items-center gap-2 rounded-2xl bg-[#163828] px-4 py-2.5 text-xs font-semibold text-[#FFFDF9] shadow-soft transition hover:bg-[#224F3A] active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-[#397049]/50 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#E8C5BF]" />
              <span className="hidden sm:inline">Quick Plant Check</span>
            </button>

            <span className="hidden rounded-2xl bg-[#EEF3EC] px-3.5 py-2 text-xs font-semibold text-[#163828] sm:inline-flex">
              {user?.name}
            </span>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFFDF9] text-[#5B675E] shadow-soft ring-1 ring-[#E6DFD1] transition hover:bg-[#FDF5F4] hover:text-[#9B4F49] focus:outline-none focus:ring-2 focus:ring-[#C5756E]/40"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-[#163828] shadow-soft ring-1 ring-[#DFD6C5] transition hover:bg-[#F3EDE1]"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-[#FFFDF9] shadow-soft transition hover:bg-[#224F3A]"
            >
              <UserPlus className="h-3.5 w-3.5 text-[#E8C5BF]" />
              Create Garden
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
