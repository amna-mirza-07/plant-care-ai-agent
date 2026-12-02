import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  AlertCircle,
  CheckCircle2,
  Leaf,
  Loader2,
  PlusCircle,
  Sprout,
} from 'lucide-react';
import PlantImage from '../components/PlantImage';
import { usePlantCare } from '../hooks/usePlantCare';
import { getApiErrorMessage } from '../services/api';

export default function OnboardingPage() {
  const { user, authLoading, completeOnboarding } = usePlantCare();
  const navigate = useNavigate();
  const [selectedChoice, setSelectedChoice] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!authLoading && user?.onboarding_completed) {
    return <Navigate to="/" replace />;
  }

  const handleChoose = async (choice) => {
    if (submitting || user?.onboarding_completed) return;
    setSelectedChoice(choice);
    setErrorMsg('');
    setSubmitting(true);

    try {
      const res = await completeOnboarding(choice);
      toast.success(
        choice === 'starter'
          ? `Added ${res.count || 6} starter plants to your personal garden!`
          : 'Your empty garden is ready — add your first plant whenever you like.'
      );
      navigate('/', { replace: true });
    } catch (err) {
      setErrorMsg(
        getApiErrorMessage(err, "We couldn't finish setting up your garden right now.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#FAF7F0] px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8 text-center"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3EC] px-3.5 py-1 text-xs font-semibold text-[#275837]">
            <Sprout className="h-3.5 w-3.5" />
            Welcome, {user?.name || 'Gardener'}
          </span>
          <h1 className="mt-4 font-display text-3xl font-semibold text-[#163828]">
            How would you like to begin?
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm text-[#526056]">
            Choose your starting space below. Both options keep your garden private and
            let you add, edit, or remove plants anytime.
          </p>
        </motion.div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2.5 rounded-2xl bg-[#FDF5F4] px-4 py-3 text-sm text-[#9B4F49] ring-1 ring-[#F2CFCB]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleChoose('empty')}
            className="botanical-card group flex flex-col justify-between p-6 text-left hover:-translate-y-1 hover:shadow-card-hover focus:outline-none focus:ring-2 focus:ring-[#397049] disabled:opacity-60"
          >
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4EFE4] text-[#5E4B3B]">
                <PlusCircle className="h-6 w-6" />
              </div>
              <h2 className="mt-5 font-display text-xl font-semibold text-[#163828]">
                Start with an empty garden
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#526056]">
                Begin with a blank sanctuary and add your own real houseplants, balcony
                herbs, or outdoor beds whenever you&apos;re ready.
              </p>
            </div>

            <div className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-[#F4EFE4]/80 px-4 py-2.5 text-xs font-semibold text-[#163828] group-hover:bg-[#EAE2D3]">
              {submitting && selectedChoice === 'empty' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Setting up your space...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#275837]" />
                  Choose Empty Garden
                </>
              )}
            </div>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => handleChoose('starter')}
            className="botanical-card group flex flex-col justify-between overflow-hidden p-6 text-left hover:-translate-y-1 hover:shadow-card-hover focus:outline-none focus:ring-2 focus:ring-[#397049] disabled:opacity-60"
          >
            <div>
              <PlantImage
                src="/images/plants/golden-pothos.jpg"
                alt="Starter plant collection preview"
                lazy={false}
                className="mb-4 aspect-[16/9] w-full rounded-2xl"
              />
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#163828] text-[#B5D6BC]">
                  <Leaf className="h-4 w-4" />
                </span>
                <span className="rounded-full bg-[#FDF5F4] px-2.5 py-0.5 text-[11px] font-semibold text-[#9B4F49]">
                  6 starter plants
                </span>
              </div>
              <h2 className="mt-3 font-display text-xl font-semibold text-[#163828]">
                Explore with six starter plants
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#526056]">
                Add independent copies of Monstera, Peace Lily, Golden Pothos, Snake Plant,
                Calathea, and Fiddle Leaf Fig to your private garden.
              </p>
            </div>

            <div className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-[#163828] px-4 py-2.5 text-xs font-semibold text-[#FFFDF9] group-hover:bg-[#224F3A]">
              {submitting && selectedChoice === 'starter' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Adding starter plants...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#B5D6BC]" />
                  Add 6 Starter Plants
                </>
              )}
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
