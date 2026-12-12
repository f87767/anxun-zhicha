import React from 'react';
import { BookOpen, Camera, ClipboardList, User } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { MobileHomeScreen } from './MobileHomeScreen';
import { MobileAnalysisScreen } from './MobileAnalysisScreen';
import { MobileSubmitScreen } from './MobileSubmitScreen';
import { MobileSuccessScreen } from './MobileSuccessScreen';
import { MobileLedgerScreen, MobileRecheckScreen } from './MobileLedgerAndRecheck';
import { MobileKnowledgeScreen, MobileProfileScreen } from './MobileKnowledgeAndProfile';
import { MobileRoute } from '../types';

const TAB_ROUTES: MobileRoute[] = ['home', 'ledger', 'knowledge', 'profile'];

export const MobileShell: React.FC = () => {
  const { mobileRoute, setMobileRoute, offlineDrafts, reports } = useApp();

  const showBottomNav = TAB_ROUTES.includes(mobileRoute);
  const pendingCount = reports.filter(
    (r) => r.status === 'pending_recheck' || r.status === 'overdue',
  ).length;

  const renderScreen = () => {
    switch (mobileRoute) {
      case 'home':
        return <MobileHomeScreen />;
      case 'analysis':
        return <MobileAnalysisScreen />;
      case 'submit':
        return <MobileSubmitScreen />;
      case 'success':
        return <MobileSuccessScreen />;
      case 'ledger':
        return <MobileLedgerScreen />;
      case 'recheck':
        return <MobileRecheckScreen />;
      case 'knowledge':
        return <MobileKnowledgeScreen />;
      case 'profile':
        return <MobileProfileScreen />;
    }
  };

  return (
    <div className="flex flex-col items-center justify-center py-5 px-3 min-h-[calc(100vh-48px)] bg-[#EFEFED]">
      {/* Architectural 390x844 Mobile Viewport Frame */}
      <div className="w-full max-w-[390px] h-[820px] max-h-[calc(100vh-88px)] bg-[#F7F7F5] rounded-[28px] border border-[#D4D4D2] overflow-hidden flex flex-col relative">
        {/* Scrollable Screen Container */}
        <div className="flex-1 overflow-y-auto no-scrollbar relative">{renderScreen()}</div>

        {/* Sticky 4-Tab Bottom Navigation Bar */}
        {showBottomNav && (
          <nav className="shrink-0 bg-white border-t border-[#E5E5E3] px-2 py-1.5 grid grid-cols-4 gap-1 z-30">
            {[
              { key: 'home' as MobileRoute, label: '随手查', icon: Camera, badge: 0 },
              { key: 'ledger' as MobileRoute, label: '上报台账', icon: ClipboardList, badge: pendingCount },
              { key: 'knowledge' as MobileRoute, label: '法规库', icon: BookOpen, badge: 0 },
              { key: 'profile' as MobileRoute, label: '我的', icon: User, badge: offlineDrafts.length },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = mobileRoute === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setMobileRoute(tab.key)}
                  className={`relative flex flex-col items-center justify-center py-1.5 rounded-[10px] transition-colors cursor-pointer ${
                    active ? 'bg-[#FFF4F0] text-[#DF5A2B]' : 'text-[#71717A] hover:text-[#18181B]'
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-5 h-5" />
                    {tab.badge > 0 && (
                      <span className="absolute -top-1 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-[#DF5A2B] text-white text-[9.5px] font-semibold flex items-center justify-center tabular-nums">
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-medium mt-0.5">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Quick Mobile Screen Switcher Pill Strip for Fast Design Review */}
      <div className="mt-3 flex items-center flex-wrap justify-center gap-1.5 max-w-[720px]">
        {(
          [
            ['home', '1. 随手查首页'],
            ['analysis', '2. 识别与法规表'],
            ['submit', '3. 确认上报单'],
            ['success', '4. 上报签收'],
            ['ledger', '5. 移动台账'],
            ['recheck', '6. 复查核销'],
            ['knowledge', '7. 法规库'],
            ['profile', '8. 我的/离线'],
          ] as [MobileRoute, string][]
        ).map(([route, label]) => (
          <button
            key={route}
            type="button"
            onClick={() => setMobileRoute(route)}
            className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
              mobileRoute === route
                ? 'bg-[#18181B] text-white'
                : 'bg-white border border-[#E5E5E3] text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
};
