import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Leaf,
  Loader2,
  Lock,
  Mail,
  Sprout,
  User,
} from 'lucide-react';
import PlantImage from '../components/PlantImage';
import { usePlantCare } from '../hooks/usePlantCare';
import { fetchCsrfToken, getApiErrorMessage } from '../services/api';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthPage({ mode = 'login' }) {
  const isRegister = mode === 'register';
  const navigate = useNavigate();
  const location = useLocation();
  const {
    isAuthenticated,
    user,
    authLoading,
    sessionExpired,
    setSessionExpired,
    login,
    register,
  } = usePlantCare();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [tempUnit, setTempUnit] = useState('C');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      fetchCsrfToken().catch(() => null);
    }
  }, [authLoading, isAuthenticated, mode]);

  if (!authLoading && isAuthenticated) {
    if (!user?.onboarding_completed) {
      return <Navigate to="/onboarding" replace />;
    }
    const target = location.state?.from?.pathname || '/';
    return <Navigate to={target === '/login' || target === '/register' ? '/' : target} replace />;
  }

  const validate = () => {
    const cleanEmail = email.trim().toLowerCase();
    if (isRegister && !name.trim()) {
      return 'Please enter your name.';
    }
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      return 'Please enter a valid email address.';
    }
    if (!password) {
      return 'Please enter your password.';
    }
    if (isRegister) {
      if (password.length < 8) {
        return 'Your password needs to be at least 8 characters long.';
      }
      if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
        return 'Please include at least one letter and one number in your password.';
      }
      if (password !== confirmPassword) {
        return 'Your passwords do not match.';
      }
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const validationMsg = validate();
    if (validationMsg) {
      setFormError(validationMsg);
      return;
    }

    setFormError('');
    setSessionExpired(false);
    setSubmitting(true);

    try {
      if (isRegister) {
        await register({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          temp_unit: tempUnit,
        });
        toast.success('Your account is ready! Let’s set up your garden.');
        navigate('/onboarding', { replace: true });
      } else {
        const loggedInUser = await login({
          email: email.trim().toLowerCase(),
          password,
        });
        toast.success(`Welcome back, ${loggedInUser.name}!`);
        if (!loggedInUser.onboarding_completed) {
          navigate('/onboarding', { replace: true });
        } else {
          const from = location.state?.from?.pathname;
          const dest =
            from && from !== '/login' && from !== '/register' ? from : '/';
          navigate(dest, { replace: true });
        }
      }
    } catch (err) {
      setFormError(
        getApiErrorMessage(
          err,
          isRegister
            ? "We couldn't create your account right now."
            : 'Invalid email or password.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F0] px-4 py-10 sm:px-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="grid w-full max-w-4xl overflow-hidden rounded-3xl bg-[#FFFDF9] shadow-card ring-1 ring-[#E7DEC9] lg:grid-cols-12"
      >
        {/* Botanical Photo Panel */}
        <div className="relative hidden flex-col justify-between bg-[#163828] p-8 text-[#FAF7F0] lg:col-span-5 lg:flex">
          <div className="relative z-10">
            <Link
              to="/explore"
              className="inline-flex items-center gap-2.5 rounded-2xl bg-[#24533C] px-3.5 py-2 text-sm font-semibold text-[#FFFDF9]"
            >
              <Sprout className="h-4 w-4 text-[#E8C5BF]" />
              PlantCare
            </Link>
            <h2 className="mt-8 font-display text-3xl font-semibold leading-snug text-[#FFFDF9]">
              A calm home for your growing space.
            </h2>
            <p className="mt-3 text-xs leading-relaxed text-[#C9DACB]">
              Keep photo timelines, log watering and soil checks, and receive
              thoughtful reminders tailored to your garden.
            </p>
          </div>

          <div className="relative z-10 mt-6">
            <PlantImage
              src={
                isRegister
                  ? '/images/plants/peace-lily.jpg'
                  : '/images/plants/monstera.jpg'
              }
              alt="Healthy botanical plant"
              lazy={false}
              className="aspect-[4/3] w-full rounded-2xl ring-1 ring-white/15"
            />
            <Link
              to="/explore"
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#CFE4D3] hover:text-white"
            >
              <Leaf className="h-3.5 w-3.5" />
              Explore Plants before signing up
            </Link>
          </div>
        </div>

        {/* Form Panel */}
        <div className="p-6 sm:p-10 lg:col-span-7">
          <div className="mb-6 lg:hidden">
            <Link
              to="/explore"
              className="inline-flex items-center gap-2 rounded-2xl bg-[#163828] px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Sprout className="h-4 w-4 text-[#E8C5BF]" />
              PlantCare
            </Link>
          </div>

          <h1 className="font-display text-2xl font-semibold text-[#163828] sm:text-3xl">
            {isRegister ? 'Create your garden account' : 'Welcome back'}
          </h1>
          <p className="mt-1.5 text-sm text-[#526056]">
            {isRegister
              ? 'Save your own plants, upload photos, and track care moments.'
              : 'Sign in to check on your personal plants and soil reminders.'}
          </p>

          <div className="mt-6">
            {sessionExpired && !isRegister && (
              <div
                role="status"
                className="mb-4 flex items-start gap-2.5 rounded-2xl bg-[#FDF5F4] px-4 py-3 text-xs font-medium text-[#9B4F49] ring-1 ring-[#F2CFCB]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Your session expired. Please sign in again to visit your garden.</span>
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-2xl bg-[#FDF5F4] px-4 py-3 text-xs font-medium text-[#9B4F49] ring-1 ring-[#F2CFCB]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {isRegister && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="mb-1 block text-xs font-medium text-[#526056]"
                  >
                    Your name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78857B]" />
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g., Maya Lin"
                      className="botanical-input pl-11"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1 block text-xs font-medium text-[#526056]"
                >
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78857B]" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="botanical-input pl-11"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1 block text-xs font-medium text-[#526056]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78857B]" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      isRegister
                        ? 'At least 8 characters with a letter & number'
                        : 'Enter your password'
                    }
                    className="botanical-input pl-11 pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-xl p-1 text-[#78857B] hover:text-[#163828]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {isRegister && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="auth-confirm-password"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Confirm password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Type password again"
                      className="botanical-input"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="auth-temp-unit"
                      className="mb-1 block text-xs font-medium text-[#526056]"
                    >
                      Temperature unit
                    </label>
                    <select
                      id="auth-temp-unit"
                      value={tempUnit}
                      onChange={(e) => setTempUnit(e.target.value)}
                      className="botanical-input"
                    >
                      <option value="C">Celsius (°C)</option>
                      <option value="F">Fahrenheit (°F)</option>
                    </select>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#163828] px-5 py-3 text-sm font-semibold text-[#FFFDF9] shadow-soft transition hover:bg-[#224F3A] disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {isRegister ? 'Creating account...' : 'Signing in...'}
                  </>
                ) : (
                  <>
                    {isRegister ? 'Create My Account' : 'Sign In'}
                    <ArrowRight className="h-4 w-4 text-[#B5D6BC]" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE2D3] pt-5 text-xs text-[#526056]">
              {isRegister ? (
                <span>
                  Already have an account?{' '}
                  <Link
                    to="/login"
                    className="font-semibold text-[#275837] hover:underline"
                  >
                    Sign in here
                  </Link>
                </span>
              ) : (
                <span>
                  New to PlantCare?{' '}
                  <Link
                    to="/register"
                    className="font-semibold text-[#275837] hover:underline"
                  >
                    Create a free account
                  </Link>
                </span>
              )}
              <Link
                to="/explore"
                className="font-medium text-[#785F47] hover:underline lg:hidden"
              >
                Explore Plants
              </Link>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
