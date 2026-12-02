import { useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  BellRing,
  Bot,
  Compass,
  History,
  Home,
  Leaf,
  LogIn,
  LogOut,
  MapPin,
  Settings,
  Sprout,
  UserPlus,
  X,
} from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';

function NavSection({ title, items, onClose, badges = {} }) {
  return (
    <div>
      <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8FA893]">
        {title}
      </p>
      <div className="space-y-1">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onClose}
            className={({ isActive }) =>
              `group flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-[#84B08E]/60 ${
                isActive
                  ? 'bg-[#214B36] text-[#FFFDF9] shadow-soft ring-1 ring-[#4A7D5C]/50'
                  : 'text-[#C8D7CA] hover:bg-white/5 hover:text-[#FFFDF9]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-[17px] w-[17px] transition-colors ${
                      isActive
                        ? 'text-[#B5D6BC]'
                        : 'text-[#8DA892] group-hover:text-[#D5E6D8]'
                    }`}
                  />
                  {label}
                </span>
                {badges[to] !== undefined && badges[to] > 0 && (
                  <span className="rounded-full bg-[#1C402E] px-2.5 py-0.5 text-[11px] font-semibold text-[#C9E1CE]">
                    {badges[to]}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </div>
  );
}

function SidebarContent({ onClose }) {
  const { isAuthenticated, user, stats, gardenMonitoring, logout } = usePlantCare();
  const navigate = useNavigate();

  const dueCount =
    (gardenMonitoring?.overdue_checks?.length || 0) +
    (gardenMonitoring?.upcoming_checks?.length || 0);

  const gardenItems = [
    { to: '/', label: 'Garden Home', icon: Home, end: true },
    { to: '/plants', label: 'My Garden', icon: Leaf },
    { to: '/reminders', label: 'Care Reminders', icon: BellRing },
    { to: '/history', label: 'Garden History', icon: History },
    { to: '/analytics', label: 'Garden Insights', icon: BarChart3 },
  ];

  const discoverItems = isAuthenticated
    ? [
        { to: '/explore', label: 'Explore Plants', icon: Compass },
        { to: '/assistant', label: 'Plant Helper', icon: Bot },
      ]
    : [{ to: '/explore', label: 'Explore Plants', icon: Compass }];

  const accountItems = isAuthenticated
    ? [
        { to: '/growing-setup', label: 'Growing Setup', icon: MapPin },
        { to: '/settings', label: 'Settings', icon: Settings },
      ]
    : [
        { to: '/login', label: 'Sign In', icon: LogIn },
        { to: '/register', label: 'Create Account', icon: UserPlus },
      ];

  const handleLogout = async () => {
    if (onClose) onClose();
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-full flex-col justify-between overflow-y-auto bg-[#132F22] px-4 py-6 text-[#F5F2EA]">
      <div>
        <div className="mb-7 flex items-center justify-between px-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#275837] text-[#CFE4D3] ring-1 ring-[#487D5B]/50">
              <Sprout className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-lg font-semibold tracking-tight text-[#FFFDF9]">
                PlantCare
              </p>
              <p className="text-[11px] font-medium text-[#A9C2AE]">
                Botanical Companion
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="rounded-xl p-1.5 text-[#B7CBB9] transition hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-[#84B08E] lg:hidden"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <nav aria-label="Primary garden navigation" className="space-y-6">
          {isAuthenticated && (
            <NavSection
              title="Your Garden"
              items={gardenItems}
              onClose={onClose}
              badges={{
                '/plants': stats.total,
                '/reminders': dueCount,
              }}
            />
          )}

          <NavSection
            title="Discover"
            items={discoverItems}
            onClose={onClose}
          />

          <div>
            <NavSection
              title="Account"
              items={accountItems}
              onClose={onClose}
            />
            {isAuthenticated && (
              <button
                type="button"
                onClick={handleLogout}
                className="mt-1 flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium text-[#C8D7CA] transition hover:bg-white/5 hover:text-[#FFFDF9] focus:outline-none focus:ring-2 focus:ring-[#84B08E]/60"
              >
                <LogOut className="h-[17px] w-[17px] text-[#8DA892]" />
                Sign Out
              </button>
            )}
          </div>
        </nav>
      </div>

      {isAuthenticated ? (
        <div className="mt-6 rounded-3xl bg-[#1A3D2C] p-4 ring-1 ring-[#2E5B43]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#E8E2D4]">
              <span className="h-2 w-2 rounded-full bg-[#8CC499]" />
              {user?.name || 'My Garden'}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#B9CCB9]">
            {stats.total} {stats.total === 1 ? 'plant' : 'plants'} in My Garden
            {dueCount > 0 ? ` • ${dueCount} soil ${dueCount === 1 ? 'check' : 'checks'} due` : ''}
          </p>
        </div>
      ) : (
        <div className="mt-6 rounded-3xl bg-[#1A3D2C] p-4 ring-1 ring-[#2E5B43]">
          <p className="font-display text-sm font-semibold text-[#FFFDF9]">
            Start your own garden
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#B9CCB9]">
            Save plants from Explore Plants, log waterings, and build photo timelines.
          </p>
          <NavLink
            to="/register"
            onClick={onClose}
            className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#FAF7F0] px-3 py-2 text-xs font-semibold text-[#132F22] transition hover:bg-[#EFE7D8]"
          >
            <UserPlus className="h-3.5 w-3.5 text-[#275837]" />
            Create Free Account
          </NavLink>
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ mobileOpen, onClose }) {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onClose]);

  return (
    <>
      <aside className="hidden w-[264px] shrink-0 lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Garden navigation menu"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-[#081911]/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="relative z-10 h-full w-[264px] shadow-2xl"
            >
              <SidebarContent onClose={onClose} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
