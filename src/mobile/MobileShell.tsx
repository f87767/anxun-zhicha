import React, { useEffect, useRef } from 'react';
import { BookOpen, ClipboardList, FilePlus2, Search, User } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { MobileRoute } from '../types';
import { QueryWorkspace } from '../components/QueryWorkspace';
import { IntakeDraftPanel } from '../components/IntakeDraftPanel';
import {
  MobileCaseDetailView,
  MobileKnowledgeView,
  MobileLedgerView,
  MobileProfileView,
} from './MobileViews';

export const MobileShell: React.FC = () => {
  const { mobileRoute, setMobileRoute, activeDraft, offlineQueue } = useApp();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [mobileRoute]);

  const renderScreen = () => {
    switch (mobileRoute) {
      case 'query':
        return <QueryWorkspace compact />;
      case 'intake':
        return <IntakeDraftPanel compact />;
      case 'ledger':
        return <MobileLedgerView />;
      case 'case_detail':
        return <MobileCaseDetailView />;
      case 'knowledge':
        return <MobileKnowledgeView />;
      case 'profile':
        return <MobileProfileView />;
    }
  };

  return (
    <div className="flex flex-col items-center justify-center py-4 px-3 min-h-[calc(100vh-56px)] bg-[#EFEFED]">
      {/* 390px Logical Mobile Viewport */}
      <div className="w-full max-w-[390px] h-[820px] max-h-[calc(100vh-92px)] bg-[#F7F7F5] rounded-[28px] border border-[#D4D4D2] overflow-hidden flex flex-col relative">
        <div ref={scrollRef} className="flex-1 overflow-y-auto no-scrollbar relative">{renderScreen()}</div>

        {mobileRoute !== 'case_detail' && (
          <nav className="shrink-0 bg-white border-t border-[#E5E5E3] px-1.5 py-1.5 grid grid-cols-5 gap-0.5 z-30">
            {(
              [
                { key: 'query', label: '查询', icon: Search, badge: 0 },
                { key: 'intake', label: '录入', icon: FilePlus2, badge: activeDraft ? 1 : 0 },
                { key: 'ledger', label: '台账', icon: ClipboardList, badge: 0 },
                { key: 'knowledge', label: '知识库', icon: BookOpen, badge: 0 },
                {
                  key: 'profile',
                  label: '我的',
                  icon: User,
                  badge: offlineQueue.filter((q) => !q.syncedCaseId).length,
                },
              ] as { key: MobileRoute; label: string; icon: React.ElementType; badge: number }[]
            ).map((tab) => {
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
                    <Icon className="w-4.5 h-4.5" />
                    {tab.badge > 0 && (
                      <span className="absolute -top-1 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#DF5A2B] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[12px] font-medium mt-0.5">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
};
