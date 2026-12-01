import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Filter,
  Leaf,
  Loader2,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import ConfirmModal from '../components/ConfirmModal';
import PlantCard from '../components/PlantCard';
import { usePlantCare } from '../hooks/usePlantCare';

const statusFilters = [
  { value: 'All', label: 'All plants' },
  { value: 'Healthy', label: 'Doing great' },
  { value: 'Needs Water', label: 'Thirsty' },
  { value: 'Attention', label: 'Needs a look' },
];

export default function MyPlants() {
  const {
    plants,
    searchQuery,
    setSearchQuery,
    loading,
    error,
    busyPlantIds,
    refreshAll,
    waterPlant,
    addPlant,
    removePlant,
  } = usePlantCare();
  const [statusFilter, setStatusFilter] = useState('All');
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingDeletePlant, setPendingDeletePlant] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const nameInputRef = useRef(null);

  const [form, setForm] = useState({
    name: '',
    scientificName: '',
    plantType: 'Houseplant',
    location: 'Living Room • Window',
    moisture: 58,
    targetMoistureMin: 40,
    targetMoistureMax: 70,
  });

  useEffect(() => {
    if (!showAddModal) return undefined;
    const previousFocus = document.activeElement;
    nameInputRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        setShowAddModal(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };
  }, [showAddModal, submitting]);

  const filteredPlants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plants.filter((plant) => {
      const matchesStatus =
        statusFilter === 'All' || plant.status === statusFilter;
      const matchesSearch =
        !q ||
        plant.name.toLowerCase().includes(q) ||
        plant.location.toLowerCase().includes(q) ||
        plant.scientificName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [plants, statusFilter, searchQuery]);

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await addPlant(form);
      setForm({
        name: '',
        scientificName: '',
        plantType: 'Houseplant',
        location: 'Living Room • Window',
        moisture: 58,
        targetMoistureMin: 40,
        targetMoistureMax: 70,
      });
      setShowAddModal(false);
    } catch {
      // Error toast handled inside addPlant
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeletePlant || deleting) return;
    setDeleting(true);
    try {
      await removePlant(pendingDeletePlant.id);
      setPendingDeletePlant(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Plants</h1>
          <p className="mt-1 text-sm text-slate-500">
            Browse, filter, and look after all {plants.length}{' '}
            {plants.length === 1 ? 'plant' : 'plants'} in your garden.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-forest-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
        >
          <Plus className="h-4 w-4 text-emerald-300" />
          Add a Plant
        </button>
      </motion.div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-sm text-rose-800"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => refreshAll()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
        <div
          role="group"
          aria-label="Filter plants by how they are doing"
          className="flex flex-wrap items-center gap-2"
        >
          <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Filter className="h-3.5 w-3.5 text-emerald-600" />
            Show:
          </span>
          {statusFilters.map((filter) => (
            <button
              key={filter.value}
              type="button"
              aria-pressed={statusFilter === filter.value}
              onClick={() => setStatusFilter(filter.value)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                statusFilter === filter.value
                  ? 'bg-forest-800 text-white'
                  : 'bg-[#f5f8f6] text-slate-600 hover:bg-emerald-50 hover:text-forest-900'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="text-xs font-semibold text-emerald-700 hover:underline"
          >
            Clear search &ldquo;{searchQuery}&rdquo;
          </button>
        )}
      </div>

      {loading && plants.length === 0 ? (
        <div className="flex min-h-[260px] items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          Loading your plants...
        </div>
      ) : filteredPlants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-emerald-200 bg-white p-10 text-center">
          <Leaf className="mx-auto h-8 w-8 text-emerald-500" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No plants match that view
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {plants.length === 0
              ? 'Add your first plant using the button above.'
              : 'Try choosing "All plants" or clearing your search box.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredPlants.map((plant, idx) => (
            <PlantCard
              key={plant.id}
              plant={plant}
              onWater={waterPlant}
              onRequestDelete={setPendingDeletePlant}
              busy={Boolean(busyPlantIds[plant.id])}
              index={idx}
            />
          ))}
        </div>
      )}

      {/* Add Plant Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-forest-950/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-plant-modal-title"
          onClick={() => {
            if (!submitting) setShowAddModal(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-emerald-100 bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2
                id="add-plant-modal-title"
                className="text-lg font-bold text-slate-900"
              >
                Add a new plant
              </h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowAddModal(false)}
                aria-label="Close add plant dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="plant-name-input"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Plant nickname or name *
                </label>
                <input
                  ref={nameInputRef}
                  id="plant-name-input"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., Living Room Rubber Plant"
                  className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="plant-species-input"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Plant variety (optional)
                </label>
                <input
                  id="plant-species-input"
                  type="text"
                  value={form.scientificName}
                  onChange={(e) =>
                    setForm({ ...form, scientificName: e.target.value })
                  }
                  placeholder="e.g., Ficus elastica"
                  className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="plant-location-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Where do you keep it? *
                  </label>
                  <input
                    id="plant-location-input"
                    type="text"
                    required
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="plant-moisture-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Soil wetness now (%) *
                  </label>
                  <input
                    id="plant-moisture-input"
                    type="number"
                    min="0"
                    max="100"
                    required
                    value={form.moisture}
                    onChange={(e) =>
                      setForm({ ...form, moisture: e.target.value })
                    }
                    className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="plant-min-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Water when below (%)
                  </label>
                  <input
                    id="plant-min-input"
                    type="number"
                    min="0"
                    max="100"
                    value={form.targetMoistureMin}
                    onChange={(e) =>
                      setForm({ ...form, targetMoistureMin: e.target.value })
                    }
                    className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="plant-max-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Plenty of water above (%)
                  </label>
                  <input
                    id="plant-max-input"
                    type="number"
                    min="0"
                    max="100"
                    value={form.targetMoistureMax}
                    onChange={(e) =>
                      setForm({ ...form, targetMoistureMax: e.target.value })
                    }
                    className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-forest-800 px-4 py-2 text-xs font-semibold text-white hover:bg-forest-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {submitting ? 'Adding...' : 'Add to Garden'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Accessible Delete Confirmation Dialog */}
      <ConfirmModal
        open={Boolean(pendingDeletePlant)}
        title={`Remove ${pendingDeletePlant?.name || 'this plant'}?`}
        message="This will remove the plant and its saved watering history from your garden. You can always add a new plant later."
        confirmLabel="Yes, remove plant"
        cancelLabel="Keep plant"
        busy={deleting}
        onCancel={() => setPendingDeletePlant(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
