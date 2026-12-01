import { useMemo, useState } from 'react';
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
import PlantCard from '../components/PlantCard';
import { usePlantCare } from '../hooks/usePlantCare';

const statusFilters = ['All', 'Healthy', 'Needs Water', 'Attention'];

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
  const [form, setForm] = useState({
    name: '',
    scientificName: '',
    plantType: 'Tropical',
    location: 'Living Room • Window',
    moisture: 58,
    targetMoistureMin: 40,
    targetMoistureMax: 70,
  });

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
        plantType: 'Tropical',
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
            Browse, filter, and manage watering across all {plants.length}{' '}
            monitored plants.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-forest-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-700"
        >
          <Plus className="h-4 w-4 text-emerald-300" />
          Add New Plant
        </button>
      </motion.div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-sm text-rose-800">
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
            Retry
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Filter className="h-3.5 w-3.5 text-emerald-600" />
            Status:
          </span>
          {statusFilters.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === status
                  ? 'bg-forest-800 text-white'
                  : 'bg-[#f5f8f6] text-slate-600 hover:bg-emerald-50 hover:text-forest-900'
              }`}
            >
              {status}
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
          Loading plants...
        </div>
      ) : filteredPlants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-emerald-200 bg-white p-10 text-center">
          <Leaf className="mx-auto h-8 w-8 text-emerald-500" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No matching plants found
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {plants.length === 0
              ? 'Register your first plant using the button above.'
              : 'Try resetting your status filter or search query.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredPlants.map((plant, idx) => (
            <PlantCard
              key={plant.id}
              plant={plant}
              onWater={waterPlant}
              onDelete={removePlant}
              busy={Boolean(busyPlantIds[plant.id])}
              index={idx}
            />
          ))}
        </div>
      )}

      {/* Add Plant Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-forest-950/50 p-4 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md rounded-2xl border border-emerald-100 bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Register New Plant
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Plant Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., Rubber Fig"
                  className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Scientific Name
                </label>
                <input
                  type="text"
                  value={form.scientificName}
                  onChange={(e) =>
                    setForm({ ...form, scientificName: e.target.value })
                  }
                  placeholder="e.g., Ficus elastica"
                  className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Location *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Initial Moisture (%) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    required
                    value={form.moisture}
                    onChange={(e) =>
                      setForm({ ...form, moisture: e.target.value })
                    }
                    className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Target Min (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={form.targetMoistureMin}
                    onChange={(e) =>
                      setForm({ ...form, targetMoistureMin: e.target.value })
                    }
                    className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Target Max (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={form.targetMoistureMax}
                    onChange={(e) =>
                      setForm({ ...form, targetMoistureMax: e.target.value })
                    }
                    className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-forest-800 px-4 py-2 text-xs font-semibold text-white hover:bg-forest-700 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {submitting ? 'Saving...' : 'Add Plant'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
