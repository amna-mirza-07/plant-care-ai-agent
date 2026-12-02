import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import { PlantCareProvider, usePlantCare } from './hooks/usePlantCare';
import MainLayout from './layouts/MainLayout';
import Dashboard from './pages/Dashboard';
import MyPlants from './pages/MyPlants';
import PlantDetails from './pages/PlantDetails';
import CareReminders from './pages/CareReminders';
import GardenHistory from './pages/GardenHistory';
import Analytics from './pages/Analytics';
import AIAssistant from './pages/AIAssistant';
import Settings from './pages/Settings';
import AuthPage from './pages/AuthPage';
import OnboardingPage from './pages/OnboardingPage';
import ExplorePlants from './pages/ExplorePlants';

function RequireAuth({ children }) {
  const { isAuthenticated, user, authLoading } = usePlantCare();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#FAF7F0] text-[#526056]">
        <Loader2 className="h-8 w-8 animate-spin text-[#275837]" />
        <p className="text-sm font-medium">Opening your garden...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!user?.onboarding_completed && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  return children;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route
        path="/onboarding"
        element={
          <RequireAuth>
            <OnboardingPage />
          </RequireAuth>
        }
      />

      {/* DISCOVER — Public Explore Plants library */}
      <Route
        path="/explore"
        element={
          <MainLayout>
            <ExplorePlants />
          </MainLayout>
        }
      />
      <Route
        path="/explore/:plantSlug"
        element={
          <MainLayout>
            <ExplorePlants />
          </MainLayout>
        }
      />
      <Route path="/example" element={<Navigate to="/explore" replace />} />
      <Route
        path="/example/plants/:plantSlug"
        element={
          <MainLayout>
            <ExplorePlants />
          </MainLayout>
        }
      />

      {/* YOUR GARDEN — Authenticated personal sanctuary */}
      <Route
        path="/"
        element={
          <RequireAuth>
            <MainLayout>
              <Dashboard />
            </MainLayout>
          </RequireAuth>
        }
      />
      <Route
        path="/plants"
        element={
          <RequireAuth>
            <MainLayout>
              <MyPlants />
            </MainLayout>
          </RequireAuth>
        }
      />
      <Route path="/plant-details" element={<Navigate to="/plants" replace />} />
      <Route
        path="/plants/:plantId"
        element={
          <RequireAuth>
            <MainLayout>
              <PlantDetails />
            </MainLayout>
          </RequireAuth>
        }
      />
      <Route
        path="/reminders"
        element={
          <RequireAuth>
            <MainLayout>
              <CareReminders />
            </MainLayout>
          </RequireAuth>
        }
      />
      <Route
        path="/history"
        element={
          <RequireAuth>
            <MainLayout>
              <GardenHistory />
            </MainLayout>
          </RequireAuth>
        }
      />
      <Route
        path="/analytics"
        element={
          <RequireAuth>
            <MainLayout>
              <Analytics />
            </MainLayout>
          </RequireAuth>
        }
      />
      <Route
        path="/assistant"
        element={
          <RequireAuth>
            <MainLayout>
              <AIAssistant />
            </MainLayout>
          </RequireAuth>
        }
      />
      <Route
        path="/growing-setup"
        element={
          <RequireAuth>
            <MainLayout>
              <Settings section="setup" />
            </MainLayout>
          </RequireAuth>
        }
      />
      <Route
        path="/settings"
        element={
          <RequireAuth>
            <MainLayout>
              <Settings section="preferences" />
            </MainLayout>
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <PlantCareProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              borderRadius: '16px',
              background: '#132F22',
              color: '#FAF7F0',
              fontSize: '13px',
              border: '1px solid rgba(181, 214, 188, 0.2)',
            },
          }}
        />
        <AppRoutes />
      </PlantCareProvider>
    </BrowserRouter>
  );
}
