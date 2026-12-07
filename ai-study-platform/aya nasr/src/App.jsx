import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import UploadMaterialModal from './components/UploadMaterialModal';
import { AuthProvider, useAuth } from './context/AuthContext';
import AssessmentPage from './pages/AssessmentPage';
import AuthPage from './pages/AuthPage';
import CourseDetailPage from './pages/CourseDetailPage';
import DashboardPage from './pages/DashboardPage';
import LeaderboardPage from './pages/LeaderboardPage';
import LibraryPage from './pages/LibraryPage';
import MaterialStudyPage from './pages/MaterialStudyPage';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading...</div>;
  }
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return children;
}

function AppShell() {
  const { user } = useAuth();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadCourseId, setUploadCourseId] = useState('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  function openUpload(courseId = '') {
    setUploadCourseId(courseId);
    setUploadOpen(true);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {user && <Navbar onOpenUpload={() => openUpload('')} />}

      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage onOpenUpload={openUpload} refreshTrigger={refreshTrigger} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/library"
          element={
            <ProtectedRoute>
              <LibraryPage onOpenUpload={openUpload} refreshTrigger={refreshTrigger} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/courses/:id"
          element={
            <ProtectedRoute>
              <CourseDetailPage onOpenUpload={openUpload} refreshTrigger={refreshTrigger} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/materials/:id"
          element={
            <ProtectedRoute>
              <MaterialStudyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/assessments/:id"
          element={
            <ProtectedRoute>
              <AssessmentPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/attempts/:attemptId"
          element={
            <ProtectedRoute>
              <AssessmentPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/leaderboard"
          element={
            <ProtectedRoute>
              <LeaderboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to={user ? '/dashboard' : '/auth'} replace />} />
      </Routes>

      <UploadMaterialModal
        isOpen={uploadOpen}
        defaultCourseId={uploadCourseId}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => setRefreshTrigger((n) => n + 1)}
      />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </BrowserRouter>
  );
}
