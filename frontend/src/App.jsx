import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { PlantCareProvider } from './hooks/usePlantCare';
import MainLayout from './layouts/MainLayout';
import Dashboard from './pages/Dashboard';
import MyPlants from './pages/MyPlants';
import PlantDetails from './pages/PlantDetails';
import Analytics from './pages/Analytics';
import AIAssistant from './pages/AIAssistant';
import Settings from './pages/Settings';

export default function App() {
  return (
    <BrowserRouter>
      <PlantCareProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              borderRadius: '12px',
              background: '#0b2e21',
              color: '#fff',
              fontSize: '13px',
            },
          }}
        />
        <MainLayout>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/plants" element={<MyPlants />} />
            <Route path="/plant-details" element={<PlantDetails />} />
            <Route path="/plants/:plantId" element={<PlantDetails />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/assistant" element={<AIAssistant />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </MainLayout>
      </PlantCareProvider>
    </BrowserRouter>
  );
}
