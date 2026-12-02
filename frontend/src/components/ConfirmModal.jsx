import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Yes, continue',
  cancelLabel = 'Keep plant',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}) {
  const cancelBtnRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    cancelBtnRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };
  }, [open, busy, onCancel]);

  if (!open) return null;

  const confirmStyle =
    tone === 'danger'
      ? 'bg-[#A64B44] text-white hover:bg-[#8E3D37]'
      : 'bg-[#163828] text-white hover:bg-[#224F3A]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#081911]/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-desc"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-[#FFFDF9] p-6 shadow-2xl ring-1 ring-[#E2DACB]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FDF5F4] text-[#A64B44] ring-1 ring-[#F2CFCB]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="confirm-modal-title"
                className="font-display text-lg font-semibold text-[#1C2A22]"
              >
                {title}
              </h2>
              <p
                id="confirm-modal-desc"
                className="mt-1.5 text-sm leading-relaxed text-[#526056]"
              >
                {message}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="rounded-xl p-1.5 text-[#78857B] transition hover:bg-[#F3EDE1] hover:text-[#1C2A22]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-2xl bg-[#F3EDE1] px-4 py-2.5 text-xs font-semibold text-[#3E3024] transition hover:bg-[#E7DEC9] focus:outline-none focus:ring-2 focus:ring-[#397049]/40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-2xl px-4 py-2.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#A64B44]/40 disabled:opacity-60 ${confirmStyle}`}
          >
            {busy ? 'Removing...' : confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
