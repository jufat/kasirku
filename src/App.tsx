import React, { useEffect } from 'react';
import { POSProvider, usePOS } from './context/POSContext';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { KasirView } from './components/views/KasirView';
import { AtmMiniView } from './components/views/AtmMiniView';
import { PPOBView } from './components/views/PPOBView';
import { ServiceHPView } from './components/views/ServiceHPView';
import { PercetakanView } from './components/views/PercetakanView';
import { DashboardView } from './components/views/DashboardView';
import { KasHarianView } from './components/views/KasHarianView';
import { StokKategoriView } from './components/views/StokKategoriView';
import { HutangReturView } from './components/views/HutangReturView';
import { PengaturanShiftView } from './components/views/PengaturanShiftView';
import { ThermalReceiptModal } from './components/modals/ThermalReceiptModal';
import { ShiftClosingModal } from './components/modals/ShiftClosingModal';
import { CashMutationModal } from './components/modals/CashMutationModal';
import { DataSyncModal } from './components/modals/DataSyncModal';
import { MasterCartModal } from './components/modals/MasterCartModal';
import { AutoCaptureModal } from './components/modals/AutoCaptureModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Zap, X } from 'lucide-react';

const AppContent: React.FC = () => {
  const {
    activeTab,
    isBottomNavVisible,
    autoCaptureBannerMessage,
    clearAutoCaptureBanner,
    setIsAutoCaptureModalOpen,
  } = usePOS();

  useEffect(() => {
    if (!autoCaptureBannerMessage) return;
    const timer = setTimeout(() => {
      clearAutoCaptureBanner();
    }, 7000);
    return () => clearTimeout(timer);
  }, [autoCaptureBannerMessage, clearAutoCaptureBanner]);

  const renderActiveView = () => {
    switch (activeTab) {
      case 'kasir':
        return <KasirView />;
      case 'atm_mini':
      case 'transfer':
        return <AtmMiniView />;
      case 'ppob':
        return <PPOBView />;
      case 'service':
        return <ServiceHPView />;
      case 'percetakan':
        return <PercetakanView />;
      case 'dashboard':
        return <DashboardView />;
      case 'kas_harian':
        return <KasHarianView />;
      case 'stok':
        return <StokKategoriView />;
      case 'hutang_retur':
        return <HutangReturView />;
      case 'pengaturan':
        return <PengaturanShiftView />;
      default:
        return <KasirView />;
    }
  };

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[#f8fafc] text-slate-800 antialiased font-sans">
      {/* Persistent Navigation Sidebar (Desktop & Mobile Drawer) */}
      <Sidebar />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
        {/* Top Header Navigation */}
        <TopHeader />

        {/* Dynamic Viewport with clean mobile bottom bar clearance */}
        <main
          className={`flex-1 flex flex-col overflow-hidden relative transition-all duration-200 ${
            isBottomNavVisible ? 'pb-16 md:pb-0' : 'pb-12 md:pb-0'
          }`}
        >
          {renderActiveView()}
        </main>
      </div>

      {/* Smartphone Bottom Navigation Bar: Hilang & Timbul di setiap menu */}
      <MobileBottomNav />

      {/* Global Interactive Modals */}
      <ThermalReceiptModal />
      <ShiftClosingModal />
      <CashMutationModal />
      <DataSyncModal />
      <MasterCartModal />
      <AutoCaptureModal />

      {/* Non-blocking Auto-Captured Notification Toast */}
      {autoCaptureBannerMessage && (
        <div className="fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-40 max-w-sm bg-slate-900 text-white border border-emerald-500/40 rounded-2xl shadow-xl px-3.5 py-2.5 flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4" />
          </div>
          <p className="text-xs font-bold leading-snug flex-1 min-w-0">
            {autoCaptureBannerMessage}
          </p>
          <button
            type="button"
            onClick={() => {
              clearAutoCaptureBanner();
              setIsAutoCaptureModalOpen(true);
            }}
            className="px-2 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-extrabold cursor-pointer shrink-0 whitespace-nowrap"
          >
            Lihat
          </button>
          <button
            type="button"
            onClick={clearAutoCaptureBanner}
            className="p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <POSProvider>
      <AppContent />
    </POSProvider>
  );
}
