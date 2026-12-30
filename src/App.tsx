/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { AuthUser, PageId, ReceiptData } from './types';
import { apiFetch, setAuthToken } from './lib/api';
import { AppShell } from './components/AppShell';
import { ReceiptModal } from './components/ReceiptModal';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { AdminDashboard } from './pages/AdminDashboard';
import { StaffDashboard } from './pages/StaffDashboard';
import { VisitorRegistration } from './pages/VisitorRegistration';
import { LuggageDeposit } from './pages/LuggageDeposit';
import { LockerManagement } from './pages/LockerManagement';
import { FaceIdentification } from './pages/FaceIdentification';
import { MobileVerification } from './pages/MobileVerification';
import { LuggageRetrieval } from './pages/LuggageRetrieval';
import { BookingHistory } from './pages/BookingHistory';
import { ReportsAnalytics } from './pages/ReportsAnalytics';
import { UserManagement } from './pages/UserManagement';
import { SystemSettings } from './pages/SystemSettings';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [page, setPage] = useState<PageId>('landing');
  const [activeBookingCode, setActiveBookingCode] = useState('');
  const [depositPrefill, setDepositPrefill] = useState<{ fullName: string; mobile: string } | null>(null);
  const [receiptModal, setReceiptModal] = useState<ReceiptData | null>(null);
  const [peakMode, setPeakMode] = useState(false);
  const [rushMode, setRushMode] = useState(false);

  const refreshModes = () => {
    apiFetch<{ peakMode: boolean; rushMode?: boolean }>('/api/dashboard/summary')
      .then((res) => {
        setPeakMode(Boolean(res.peakMode));
        setRushMode(Boolean(res.rushMode));
      })
      .catch(() => undefined);
  };

  const handleLoginSuccess = (authenticatedUser: AuthUser) => {
    setUser(authenticatedUser);
    setPage(authenticatedUser.role === 'admin' ? 'admin-dashboard' : 'staff-dashboard');
    refreshModes();
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local session regardless
    }
    setAuthToken(null);
    setUser(null);
    setActiveBookingCode('');
    setDepositPrefill(null);
    setPage('landing');
  };

  const navigateSafe = (target: PageId) => {
    if (!user && target !== 'landing' && target !== 'login') {
      setPage('login');
      return;
    }
    if (user && user.role !== 'admin' && (target === 'admin-dashboard' || target === 'users' || target === 'settings')) {
      setPage('staff-dashboard');
      return;
    }
    if (target !== 'deposit') {
      setDepositPrefill(null);
    }
    setPage(target);
  };

  const startRetrievalFlow = async (bookingCode: string) => {
    setActiveBookingCode(bookingCode);
    if (rushMode) {
      try {
        const res = await apiFetch<{ booking: { is_valuable: number; rush_mode_active?: boolean } }>(
          `/api/bookings/${encodeURIComponent(bookingCode)}`
        );
        if (res.booking.rush_mode_active && !res.booking.is_valuable) {
          setPage('verify-mobile');
          return;
        }
      } catch {
        // fallback to face verification gate on any error
      }
    }
    setPage('verify-face');
  };

  if (!user) {
    if (page === 'login') {
      return <LoginPage onSuccess={handleLoginSuccess} onBack={() => setPage('landing')} />;
    }
    return <LandingPage onEnterLogin={() => setPage('login')} />;
  }

  return (
    <AppShell
      user={user}
      currentPage={page}
      onNavigate={navigateSafe}
      onLogout={handleLogout}
      peakMode={peakMode}
      rushMode={rushMode}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={page}
          initial={{ opacity: 0.92, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0.92, y: -4 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {page === 'admin-dashboard' && user.role === 'admin' && (
            <AdminDashboard onNavigate={navigateSafe} onStartRetrieval={startRetrievalFlow} />
          )}
          {page === 'staff-dashboard' && (
            <StaffDashboard onNavigate={navigateSafe} onStartRetrieval={startRetrievalFlow} />
          )}
          {page === 'visitors' && (
            <VisitorRegistration
              onStartDeposit={(prefill) => {
                setDepositPrefill(prefill);
                setPage('deposit');
              }}
            />
          )}
          {page === 'deposit' && (
            <LuggageDeposit
              prefill={depositPrefill}
              onShowReceipt={setReceiptModal}
              onOpenRetrieval={startRetrievalFlow}
            />
          )}
          {page === 'lockers' && (
            <LockerManagement user={user} onStartRetrieval={startRetrievalFlow} />
          )}
          {page === 'verify-face' && (
            <FaceIdentification
              activeBookingCode={activeBookingCode}
              onSelectBookingCode={setActiveBookingCode}
              onProceedToMobile={(code) => {
                setActiveBookingCode(code);
                setPage('verify-mobile');
              }}
            />
          )}
          {page === 'verify-mobile' && (
            <MobileVerification
              activeBookingCode={activeBookingCode}
              onSelectBookingCode={setActiveBookingCode}
              onProceedToRetrieval={(code) => {
                setActiveBookingCode(code);
                setPage('retrieval');
              }}
            />
          )}
          {page === 'retrieval' && (
            <LuggageRetrieval
              activeBookingCode={activeBookingCode}
              onSelectBookingCode={setActiveBookingCode}
              onNavigateVerifyFace={(code) => {
                setActiveBookingCode(code);
                setPage('verify-face');
              }}
              onNavigateVerifyMobile={(code) => {
                setActiveBookingCode(code);
                setPage('verify-mobile');
              }}
              onShowReceipt={setReceiptModal}
            />
          )}
          {page === 'history' && (
            <BookingHistory onShowReceipt={setReceiptModal} onStartRetrieval={startRetrievalFlow} />
          )}
          {page === 'reports' && <ReportsAnalytics />}
          {page === 'users' && user.role === 'admin' && <UserManagement />}
          {page === 'settings' && user.role === 'admin' && (
            <SystemSettings onSettingsChanged={refreshModes} />
          )}
        </motion.div>
      </AnimatePresence>

      <ReceiptModal receipt={receiptModal} onClose={() => setReceiptModal(null)} />
    </AppShell>
  );
}
