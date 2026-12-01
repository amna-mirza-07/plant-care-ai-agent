import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Bot,
  FileSearch,
  LayoutDashboard,
  Leaf,
  Settings,
  Sprout,
  X,
} from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';

const navItems = [
  { to: '/', label: 'My Garden', icon: LayoutDashboard, end: true },
  { to: '/plants', label: 'My Plants', icon: Leaf },
  { to: '/plant-details', label: 'Plant Checkup', icon: FileSearch },
  { to: '/analytics', label: "Garden's Progress", icon: BarChart3 },
  { to: '/assistant', label: 'Ask Plant Helper', icon: Bot },
  { to: '/settings', label: 'Reminders & Settings', icon: Settings },
];

function SidebarContent({ onClose }) {
  const { stats } = usePlantCare();

  return (
    <div className="flex h-full flex-col justify-between bg-gradient-to-b from-forest-900 via-forest-900 to-forest-950 px-4 py-6 text-white">
      <div>
        <div className="mb-8 flex items-center justify-between px-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
              <Sprout className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-semibold tracking-tight text-white">
                PlantCare
              </p>
              <p className="text-[11px] font-medium tracking-wide text-emerald-300/85">
                Your Friendly Plant Guide
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="rounded-lg p-1.5 text-emerald-100/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-400 lg:hidden"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-emerald-200/50">
          Garden Menu
        </p>

        <nav aria-label="Primary garden navigation" className="space-y-1.5">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                `group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-emerald-400/60 ${
                  isActive
                    ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30 shadow-sm'
                    : 'text-emerald-100/75 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-4 w-4 transition-colors ${
                        isActive
                          ? 'text-emerald-300'
                          : 'text-emerald-200/60 group-hover:text-emerald-200'
                      }`}
                    />
                    {label}
                  </span>
                  {label === 'My Plants' && (
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                      {stats.total}
                    </span>
                  )}
                  {label === 'Ask Plant Helper' && (
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="rounded-2xl border border-emerald-400/20 bg-white/5 p-4 backdrop-blur-sm">
        <div className="mb-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            Plant Helper Ready
          </span>
        </div>
        <p className="text-xs leading-relaxed text-emerald-100/80">
          Looking after {stats.total} {stats.total === 1 ? 'plant' : 'plants'} •{' '}
          {stats.alerts === 0
            ? 'everyone looks happy.'
            : `${stats.alerts} ${stats.alerts === 1 ? 'needs' : 'need'} a quick check.`}
        </p>
        <NavLink
          to="/assistant"
          onClick={onClose}
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-forest-950 transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-300"
        >
          <Bot className="h-3.5 w-3.5" />
          Ask Plant Helper
        </NavLink>
      </div>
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
      <aside className="hidden w-64 shrink-0 lg:block">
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
              className="fixed inset-0 bg-forest-950/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="relative z-10 h-full w-64 shadow-2xl"
            >
              <SidebarContent onClose={onClose} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
