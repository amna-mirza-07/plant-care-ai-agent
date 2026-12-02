import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Leaf,
  Loader2,
  Plus,
  RefreshCw,
  Sprout,
  X,
} from 'lucide-react';
import ConfirmModal from '../components/ConfirmModal';
import PlantCard from '../components/PlantCard';
import { usePlantCare } from '../hooks/usePlantCare';

const filterOptions = [
  { value: 'all', label: 'All plants' },
  { value: 'indoor', label: 'Indoor' },
  { value: 'outdoor_all', label: 'Balcony & Outdoor' },
  { value: 'Healthy', label: 'Healthy' },
  { value: 'Needs Water', label: 'Check watering' },
  { value: 'Attention', label: 'Needs a look' },
];

export default function MyPlants() {
  const {
    plants,
    gardenMonitoring,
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
  const [activeFilter, setActiveFilter] = useState('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingDeletePlant, setPendingDeletePlant] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const nameInputRef = useRef(null);

  const defaultForm = {
    name: '',
    scientificName: '',
    plantType: 'Houseplant',
    environment: 'indoor',
    location: 'Living Room • Window',
    potOrArea: '',
    soilType: '',
    soilCondition: 'not_checked',
    sunlightExposure: 'bright_indirect',
    temperature: '',
    plantCondition: 'healthy',
    wateringFrequency: 5,
    careNotes: '',
  };

  const [form, setForm] = useState(defaultForm);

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

  const monitoringByPlant = useMemo(() => {
    const map = {};
    for (const item of gardenMonitoring?.plants || []) {
      map[item.plant_id] = item;
    }
    return map;
  }, [gardenMonitoring]);

  const filteredPlants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plants.filter((plant) => {
      let matchesFilter = true;
      if (activeFilter === 'indoor') {
        matchesFilter = plant.environment === 'indoor';
      } else if (activeFilter === 'outdoor_all') {
        matchesFilter = ['balcony', 'rooftop', 'outdoor', 'farm'].includes(
          plant.environment
        );
      } else if (activeFilter !== 'all') {
        matchesFilter = plant.status === activeFilter;
      }

      const matchesSearch =
        !q ||
        plant.name.toLowerCase().includes(q) ||
        plant.location.toLowerCase().includes(q) ||
        plant.scientificName.toLowerCase().includes(q) ||
        plant.environment.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [plants, activeFilter, searchQuery]);

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await addPlant(form);
      setForm(defaultForm);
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
    <div className="space-y-7">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3EC] px-3 py-1 text-[11px] font-semibold text-[#275837]">
            <Sprout className="h-3.5 w-3.5" />
            Personal Collection
          </span>
          <h1 className="mt-2 font-display text-2xl font-semibold text-[#163828] sm:text-3xl">
            My Garden
          </h1>
          <p className="mt-1 text-sm text-[#526056]">
            Care for what you actually grow • {plants.length}{' '}
            {plants.length === 1 ? 'plant' : 'plants'} in your garden.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-2 rounded-2xl bg-[#163828] px-5 py-3 text-xs font-semibold text-[#FFFDF9] shadow-card transition hover:bg-[#224F3A] focus:outline-none focus:ring-2 focus:ring-[#397049]/50"
        >
          <Plus className="h-4 w-4 text-[#E8C5BF]" />
          Add New Plant
        </button>
      </motion.div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FDF5F4] px-5 py-3.5 text-sm text-[#9B4F49] ring-1 ring-[#F2CFCB]"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => refreshAll()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFDF9] px-3 py-1.5 text-xs font-semibold text-[#9B4F49] ring-1 ring-[#F2CFCB]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-[#FFFDF9] p-3.5 shadow-soft ring-1 ring-[#EAE2D3]/80">
        <div
          role="group"
          aria-label="Filter plants"
          className="flex flex-wrap items-center gap-1.5"
        >
          {filterOptions.map((filter) => (
            <button
              key={filter.value}
              type="button"
              aria-pressed={activeFilter === filter.value}
              onClick={() => setActiveFilter(filter.value)}
              className={`rounded-2xl px-3.5 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#397049]/30 ${
                activeFilter === filter.value
                  ? 'bg-[#163828] text-[#FFFDF9]'
                  : 'bg-[#F4EFE4]/60 text-[#526056] hover:bg-[#EEF3EC] hover:text-[#163828]'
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
            className="rounded-xl bg-[#FDF5F4] px-3 py-1.5 text-xs font-semibold text-[#9B4F49] hover:bg-[#FAE8E6]"
          >
            Clear search &ldquo;{searchQuery}&rdquo;
          </button>
        )}
      </div>

      {loading && plants.length === 0 ? (
        <div className="flex min-h-[260px] items-center justify-center gap-2 text-sm text-[#627B67]">
          <Loader2 className="h-5 w-5 animate-spin text-[#275837]" />
          Gathering your plants...
        </div>
      ) : filteredPlants.length === 0 ? (
        <div className="botanical-card p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF3EC] text-[#275837]">
            <Leaf className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-display text-lg font-semibold text-[#163828]">
            No plants match that filter
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-[#526056]">
            {plants.length === 0
              ? 'Use the Add New Plant button above to create your first plant profile.'
              : 'Try selecting All plants or clearing your search box.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {filteredPlants.map((plant, idx) => (
            <PlantCard
              key={plant.id}
              plant={plant}
              monitoring={monitoringByPlant[plant.id] || null}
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#081911]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-plant-modal-title"
          onClick={() => {
            if (!submitting) setShowAddModal(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-[#FFFDF9] p-6 shadow-2xl ring-1 ring-[#E2DACB] sm:p-7"
          >
            <div className="mb-5 flex items-start justify-between gap-3 border-b border-[#EAE2D3] pb-4">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF3EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#275837]">
                  New Plant Profile
                </span>
                <h2
                  id="add-plant-modal-title"
                  className="mt-1.5 font-display text-xl font-semibold text-[#163828]"
                >
                  Add a plant to your garden
                </h2>
                <p className="mt-0.5 text-xs text-[#627B67]">
                  Share what you know right now. Leave optional details blank if you aren&apos;t sure.
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowAddModal(false)}
                aria-label="Close add plant dialog"
                className="rounded-xl p-1.5 text-[#78857B] hover:bg-[#F3EDE1] hover:text-[#163828]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-6">
              <div className="space-y-3 rounded-2xl bg-[#F4EFE4]/55 p-4">
                <p className="text-xs font-semibold text-[#163828]">
                  1. Plant identity
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="plant-name-input"
                      className="mb-1 block text-xs font-medium text-[#526056]"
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
                      className="botanical-input"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="plant-species-input"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Species or variety (optional)
                    </label>
                    <input
                      id="plant-species-input"
                      type="text"
                      value={form.scientificName}
                      onChange={(e) =>
                        setForm({ ...form, scientificName: e.target.value })
                      }
                      placeholder="e.g., Ficus elastica"
                      className="botanical-input"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl bg-[#F4EFE4]/55 p-4">
                <p className="text-xs font-semibold text-[#163828]">
                  2. Spot, pot &amp; light
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="plant-environment-select"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Environment *
                    </label>
                    <select
                      id="plant-environment-select"
                      value={form.environment}
                      onChange={(e) =>
                        setForm({ ...form, environment: e.target.value })
                      }
                      className="botanical-input"
                    >
                      <option value="indoor">Indoor</option>
                      <option value="balcony">Balcony</option>
                      <option value="rooftop">Rooftop</option>
                      <option value="outdoor">Outdoor yard</option>
                      <option value="farm">Farm / plot</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="plant-location-input"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Room or growing spot *
                    </label>
                    <input
                      id="plant-location-input"
                      type="text"
                      required
                      value={form.location}
                      onChange={(e) =>
                        setForm({ ...form, location: e.target.value })
                      }
                      placeholder="e.g., Sunny south window"
                      className="botanical-input"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="plant-type-input"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Plant group
                    </label>
                    <input
                      id="plant-type-input"
                      type="text"
                      value={form.plantType}
                      onChange={(e) =>
                        setForm({ ...form, plantType: e.target.value })
                      }
                      placeholder="Houseplant, Herb, Crop"
                      className="botanical-input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="plant-pot-input"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Pot or growing area (optional)
                    </label>
                    <input
                      id="plant-pot-input"
                      type="text"
                      value={form.potOrArea}
                      onChange={(e) =>
                        setForm({ ...form, potOrArea: e.target.value })
                      }
                      placeholder="e.g., 20 cm terracotta pot or Raised bed"
                      className="botanical-input"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="plant-sunlight-select"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Sunlight in this spot
                    </label>
                    <select
                      id="plant-sunlight-select"
                      value={form.sunlightExposure}
                      onChange={(e) =>
                        setForm({ ...form, sunlightExposure: e.target.value })
                      }
                      className="botanical-input"
                    >
                      <option value="low_shade">Mostly shade / low light</option>
                      <option value="partial_sun">Part sun &amp; part shade</option>
                      <option value="bright_indirect">Bright indirect light</option>
                      <option value="full_sun">Full direct sun</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl bg-[#EEF3EC]/65 p-4">
                <p className="text-xs font-semibold text-[#163828]">
                  3. Soil, health &amp; care schedule
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="plant-soil-type-input"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Soil type (optional)
                    </label>
                    <input
                      id="plant-soil-type-input"
                      type="text"
                      value={form.soilType}
                      onChange={(e) =>
                        setForm({ ...form, soilType: e.target.value })
                      }
                      placeholder="e.g., Well-draining potting mix"
                      className="botanical-input"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="plant-soil-condition-select"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      How does the soil feel today?
                    </label>
                    <select
                      id="plant-soil-condition-select"
                      value={form.soilCondition}
                      onChange={(e) =>
                        setForm({ ...form, soilCondition: e.target.value })
                      }
                      className="botanical-input"
                    >
                      <option value="not_checked">I have not checked yet</option>
                      <option value="wet">Soil is wet</option>
                      <option value="slightly_moist">Soil is slightly moist</option>
                      <option value="dry">Soil is dry</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="plant-condition-select"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Current plant condition
                    </label>
                    <select
                      id="plant-condition-select"
                      value={form.plantCondition}
                      onChange={(e) =>
                        setForm({ ...form, plantCondition: e.target.value })
                      }
                      className="botanical-input"
                    >
                      <option value="healthy">Looking healthy</option>
                      <option value="new_growth">Showing new growth</option>
                      <option value="drooping">Leaves drooping</option>
                      <option value="yellowing_leaves">Yellowing leaves</option>
                      <option value="brown_tips">Brown leaf tips</option>
                      <option value="pest_signs">Possible pest signs</option>
                      <option value="recovering">Recovering</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="plant-temp-input"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Temperature (°C, optional)
                    </label>
                    <input
                      id="plant-temp-input"
                      type="number"
                      step="0.5"
                      min="-20"
                      max="60"
                      value={form.temperature}
                      onChange={(e) =>
                        setForm({ ...form, temperature: e.target.value })
                      }
                      placeholder="Blank if unknown"
                      className="botanical-input"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="plant-frequency-input"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Check soil every (days)
                    </label>
                    <input
                      id="plant-frequency-input"
                      type="number"
                      min="1"
                      max="90"
                      value={form.wateringFrequency}
                      onChange={(e) =>
                        setForm({ ...form, wateringFrequency: e.target.value })
                      }
                      className="botanical-input"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="plant-notes-input"
                    className="mb-1 block text-xs font-medium text-[#526056]"
                  >
                    Care preferences &amp; notes (optional)
                  </label>
                  <textarea
                    id="plant-notes-input"
                    rows={2}
                    value={form.careNotes}
                    onChange={(e) =>
                      setForm({ ...form, careNotes: e.target.value })
                    }
                    placeholder="e.g., Prefers rainwater and morning sun."
                    className="botanical-input"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowAddModal(false)}
                  className="rounded-2xl bg-[#F3EDE1] px-4 py-2.5 text-xs font-semibold text-[#3E3024] hover:bg-[#E7DEC9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-5 py-2.5 text-xs font-semibold text-[#FFFDF9] hover:bg-[#224F3A] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {submitting ? 'Adding...' : 'Add to My Garden'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDeletePlant)}
        title={`Remove ${pendingDeletePlant?.name || 'this plant'}?`}
        message="This will remove the plant, its photos, and its care history from your garden. You can always add a new plant later."
        confirmLabel="Yes, remove plant"
        cancelLabel="Keep plant"
        busy={deleting}
        onCancel={() => setPendingDeletePlant(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
