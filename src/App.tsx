import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import AG_MGNT200 from './pages/AG_MGNT200';
import GateMonitoringMqttPage from './pages/GateMonitoringMqttPage';

const queryClient = new QueryClient();

type TabId = 'ag' | 'status' | 'events';

const TABS: { id: TabId; label: string }[] = [
  { id: 'ag',     label: '自強號時間帶設定' },
  { id: 'status', label: '設備監控狀態' },
  { id: 'events', label: '事件查詢' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('ag');

  return (
    <QueryClientProvider client={queryClient}>
      <Toaster />
      <div className="min-h-screen bg-gray-50">
        {/* ── 頂部 Tab 列 ── */}
        <div className="sticky top-0 z-20 bg-white border-b shadow-sm">
          <div className="container mx-auto px-4">
            <div className="flex">
              {TABS.map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'border-blue-600 text-blue-600 bg-blue-50'
                      : 'border-transparent text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── 頁面內容 ── */}
        <div className="container mx-auto px-4 py-6">
          {/* Tab 1：自強號時間帶設定 */}
          <div className={activeTab !== 'ag' ? 'hidden' : ''}>
            <AG_MGNT200 />
          </div>

          {/* Tab 2 & 3：設備監控狀態 / 事件查詢（共用同一個 SignalR 連線元件，避免重複建立連線） */}
          <div className={activeTab === 'ag' ? 'hidden' : ''}>
            <GateMonitoringMqttPage activeTab={activeTab as 'status' | 'events'} />
          </div>
        </div>
      </div>
    </QueryClientProvider>
  );
}