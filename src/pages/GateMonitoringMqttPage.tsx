import { useState, useEffect, useRef, useCallback } from 'react';
import * as signalR from '@microsoft/signalr';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

import { Badge } from '@/components/ui/badge';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  HardDriveDownload,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Minus,
  AlertTriangle,
  ArrowRightCircle,
  ArrowLeftCircle,
  WifiOff,
  FileSpreadsheet,
  Printer,
  ShieldAlert,
  Radio,
  RadioTower,
  Wifi,
  WifiOff as WifiOffIcon,
  RefreshCw,
} from 'lucide-react';
import AdvancedDateTimeInput from '@/components/AdvancedDateTimeInput';
import { useToast } from '@/hooks/use-toast';

/**
 * 閘門監視控制系統（SignalR 即時版）
 * 路徑：/gate-monitoring/realtime
 *
 * 資料來源：透過 SignalR WebSocket 連接後端 Hub，
 *           後端再透過 MQTT 訂閱閘門設備，轉送給前端。
 *           憑證、TLS、重連皆由後端處理，前端只需連後端 Hub。
 *
 * Hub 方法（前端呼叫後端）：
 *   SubscribeStation(stationCode)   → 訂閱指定車站
 *   UnsubscribeStation(stationCode) → 取消訂閱
 *   SendControlCommand(cmd)         → 發送閘門遙控指令
 *
 * 後端推播給前端（Hub → 前端）：
 *   DeviceStatusUpdated(data)   → 設備狀態更新
 *   EventReceived(data)         → 事件通知
 *   ConnectionStateChanged(msg) → 後端 MQTT 連線狀態變化
 *
 * 環境變數（.env）：
 *   VITE_SIGNALR_HUB_URL=  ← SignalR Hub 完整 URL（預設 /hubs/gate）
 */

// ====== SignalR Hub 連線設定（從環境變數讀取） ======
const SIGNALR_HUB_URL = import.meta.env.VITE_SIGNALR_HUB_URL || '/hubs/gate';

// SignalR 連線狀態（語意與原 MQTT 狀態一致，UI 不需改動）
type MqttConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

interface GateDevice {
  id: string;
  station: string;
  type: 'GATE' | 'PAG';
  status: string;
  direction?: 'in' | 'out' | 'bi' | 'none';
  isFault?: boolean;
  statusClass?: string;
  icon?: string;
}

interface EventRecord {
  time: string;
  deviceId: string;
  content: string;
  severity: '高' | '中' | '低';
}

// SignalR Hub 推播的設備狀態格式（對應後端 GateDeviceDto）
interface GateDeviceDto {
  deviceId: string;
  stationCode: string;
  stationType: 'GATE' | 'PAG';
  status: string;
  direction?: 'in' | 'out' | 'bi' | 'none';
  isFault?: boolean;
  statusClass?: string;
  icon?: string;
  timestamp?: string;
}

// SignalR Hub 推播的事件格式（對應後端 GateEventDto）
interface GateEventDto {
  deviceId: string;
  content: string;
  severity: '高' | '中' | '低';
  timestamp: string;
}

// SignalR Hub 推播的 MQTT 原始訊息格式（用於 PersonalProfile）
interface MqttTopicMessageDto {
  topic: string;
  payload?: unknown;
  timestamp?: string;
  topicName?: string;
  message?: {
    topic?: string;
    topicName?: string;
    payload?: unknown;
  };
}

interface MqttStatusDto {
  status?: string;
  reason?: string;
  timestamp?: string;
}

interface MqttDeviceIdsDto {
  deviceIds?: string[];
  joined?: string;
  count?: number;
  timestamp?: string;
}

interface GateMonitoringMqttPageProps {
  activeTab?: 'status' | 'events';
}

export default function GateMonitoringMqttPage({ activeTab = 'status' }: GateMonitoringMqttPageProps) {
  const { toast } = useToast();
  const [currentTime, setCurrentTime] = useState('');
  const [controlModalOpen, setControlModalOpen] = useState(false);
  const [selectedDevice, setSelectedDevice] = useState<GateDevice | null>(null);
  const [newDirection, setNewDirection] = useState<'in' | 'out' | 'bi'>('bi');
  const [operatorPassword, setOperatorPassword] = useState('');
  const [gateError, setGateError] = useState<{ deviceId: string; type: string } | null>(null);

  // 設備資料（由 SignalR Hub 推播更新）
  const [allDevices, setAllDevices] = useState<GateDevice[]>([]);
  // 事件資料（由 SignalR Hub 推播累積）
  const [eventData, setEventData] = useState<EventRecord[]>([]);

  // SignalR 連線狀態（沿用 MqttConnectionStatus 命名，UI 不變）
  const [mqttStatus, setMqttStatus] = useState<MqttConnectionStatus>('disconnected');
  const [lastMessageTime, setLastMessageTime] = useState('');
  const [messageCount, setMessageCount] = useState(0);
  const [personalProfileCount, setPersonalProfileCount] = useState(0);
  const hubConnectionRef = useRef<signalR.HubConnection | null>(null);

  // 閃燈動畫狀態：key=設備ID, value=顏色類型
  const [flashingDevices, setFlashingDevices] = useState<Record<string, 'purple' | 'orange' | 'green'>>({});
  // 透過 MQTT event topic 自動發現並加入的設備 ID（斷線時需清除）
  const mqttDiscoveredIdsRef = useRef<Set<string>>(new Set());

  // 事件篩選條件（本地端篩選）
  const [eventFilter, setEventFilter] = useState({
    deviceId: '',
    severity: 'all',
    keyword: '',
  });

  // ========== SignalR 連線管理 ==========

  /** 處理設備狀態推播（DeviceStatusUpdated） */
  const handleDeviceStatus = useCallback((data: GateDeviceDto) => {
    const now = new Date();
    const timeStr = `${now.getFullYear()}/${String(now.getMonth()+1).padStart(2,'0')}/${String(now.getDate()).padStart(2,'0')} ` +
                    `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;

    setAllDevices(prev => {
      const existingIndex = prev.findIndex(d => d.id === data.deviceId);
      const updatedDevice: GateDevice = {
        id: data.deviceId,
        station: data.stationCode,
        type: data.stationType,
        status: data.status,
        direction: data.direction,
        isFault: data.isFault,
        statusClass: data.statusClass,
        icon: data.icon,
      };
      if (existingIndex !== -1) {
        const updated = [...prev];
        updated[existingIndex] = updatedDevice;
        return updated;
      }
      return [...prev, updatedDevice];
    });

    setLastMessageTime(timeStr);
    setMessageCount(prev => prev + 1);
  }, []);

  /** 處理事件推播（EventReceived） */
  const handleEventReceived = useCallback((data: GateEventDto) => {
    const now = new Date();
    const timeStr = `${now.getFullYear()}/${String(now.getMonth()+1).padStart(2,'0')}/${String(now.getDate()).padStart(2,'0')} ` +
                    `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;

    const newEvent: EventRecord = {
      time: data.timestamp || timeStr,
      deviceId: data.deviceId,
      content: data.content,
      severity: data.severity,
    };

    setEventData(prev => [newEvent, ...prev].slice(0, 200));
    setLastMessageTime(timeStr);
    setMessageCount(prev => prev + 1);

    // 高嚴重度事件觸發 Toast 警示
    if (data.severity === '高') {
      toast({
        title: `⚠️ 高嚴重度事件`,
        description: `${data.deviceId}：${data.content}`,
        variant: 'destructive',
      });
    }

    // 將事件轉為閘門錯誤顯示
    const errorContentMap: Record<string, string> = {
      '餘額不足': 'balance',
      '逾時進出站': 'overtime',
      '票卡時間異常': 'time_error',
    };
    const errorType = Object.entries(errorContentMap).find(([key]) =>
      data.content.includes(key)
    )?.[1];
    if (errorType) {
      setGateError({ deviceId: data.deviceId, type: errorType });
      setTimeout(() => setGateError(null), 4000);
    }
  }, [toast]);

  /** 觸發閘門閃燈動畫（600ms 後自動清除） */
  const triggerFlash = useCallback((deviceId: string, color: 'purple' | 'orange' | 'green') => {
    setFlashingDevices(prev => ({ ...prev, [deviceId]: color }));
    setTimeout(() => {
      setFlashingDevices(prev => {
        const next = { ...prev };
        delete next[deviceId];
        return next;
      });
    }, 600);
  }, []);

  /**
   * 嘗試將 DeviceID 加入設備清單（來源可為任一 MQTT 訊息或 MqttDeviceIds 廣播）
   * 規則：第六碼 '4' => GATE、'3' => PAG，其餘忽略
   */
  const upsertDiscoveredDevice = useCallback((rawDeviceId?: string | null) => {
    const deviceId = String(rawDeviceId ?? '').trim();
    if (!deviceId || deviceId.length < 6) return;

    const sixthChar = deviceId[5];
    if (sixthChar !== '4' && sixthChar !== '3') {
      console.log(`[MQTT] 設備 ${deviceId} 第六碼為 '${sixthChar}'，不加入 GATE/PAG 清單`);
      return;
    }

    const deviceType = sixthChar === '4' ? 'GATE' : 'PAG';

    setAllDevices(prev => {
      // 已在陣列中則不重複加入
      if (prev.find(d => d.id === deviceId)) return prev;

      mqttDiscoveredIdsRef.current.add(deviceId);
      console.log(`[MQTT] 自動發現設備 ${deviceId}，類型=${deviceType}，加入顯示清單`);

      const newDevice: GateDevice = deviceType === 'GATE'
        ? { id: deviceId, station: 'mqtt', type: 'GATE', status: '服務中', direction: 'bi', isFault: false }
        : { id: deviceId, station: 'mqtt', type: 'PAG', status: '服務中', statusClass: 'status-normal', icon: 'arrow-right' };

      return [...prev, newDevice];
    });
  }, []);

  /** 處理 MQTT 原始訊息推播（event / PersonalProfile） */
  const handleMqttTopicMessage = useCallback((data: MqttTopicMessageDto) => {
    const topic =
      data?.topic ??
      data?.topicName ??
      data?.message?.topic ??
      data?.message?.topicName ??
      '';

    // 先輸出原始資料，便於確認後端是否有推播到此前端事件
    console.log('[SignalR] MqttMessageReceived 原始資料:', data);

    if (!topic) {
      console.warn('[SignalR] MqttMessageReceived 無 topic 欄位，已略過');
      return;
    }

    const normalizedTopic = topic.trim().toLowerCase();
    const topicParts = topic.split('/');
    const deviceIdFromTopic = topicParts.length >= 2 ? topicParts[1] : '';

    // 連線後只要收到 MQTT 訊息就嘗試從 topic 抽取 DeviceID（不限定 event topic）
    upsertDiscoveredDevice(deviceIdFromTopic);

    const isPersonalProfile =
      normalizedTopic.endsWith('/personalprofile') ||
      normalizedTopic.endsWith('personalprofile');
    const isEvent =
      normalizedTopic.endsWith('/event') ||
      normalizedTopic.endsWith('event');

    const now = new Date();
    const timeStr = `${now.getFullYear()}/${String(now.getMonth()+1).padStart(2,'0')}/${String(now.getDate()).padStart(2,'0')} ` +
                    `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;

    // ── 1. 處理 event topic（設備發現已改為在所有 MQTT 訊息統一處理）──
    if (isEvent) {
      setLastMessageTime(timeStr);
      setMessageCount(prev => prev + 1);
      return;
    }

    // ── 2. 處理 PersonalProfile topic：解析 IssuerID/PersonalProfile 觸發閃燈 ──
    if (!isPersonalProfile) {
      console.log('[SignalR] 非 event/PersonalProfile topic，已略過:', topic);
      return;
    }

    setLastMessageTime(timeStr);
    setMessageCount(prev => prev + 1);
    setPersonalProfileCount(prev => prev + 1);

    const payload = data.payload ?? data.message?.payload;
    const payloadPreview = typeof payload === 'string'
      ? payload
      : JSON.stringify(payload ?? {});

    console.log('[SignalR] 收到 PersonalProfile 訊息:', { topic, payload, timestamp: data.timestamp });

    // 解析 payload（可能是字串或已解析物件）
    let parsed: Record<string, unknown> = {};
    try {
      parsed = typeof payload === 'string' ? JSON.parse(payload) : (payload as Record<string, unknown>) ?? {};
    } catch {
      console.warn('[MQTT] PersonalProfile payload 解析失敗:', payload);
    }

    const issuerId  = String(parsed?.IssuerID ?? '').toUpperCase();
    const profile   = Number(parsed?.PersonalProfile);
    const deviceId  = String(parsed?.DeviceID ?? '');

    // 顏色對應規則
    let flashColor: 'purple' | 'orange' | 'green' = 'green'; // 預設綠色
    if      (issuerId === '02' && (profile === 1 || profile === 2)) flashColor = 'purple';
    else if (issuerId === '02' && profile === 8)                    flashColor = 'purple';
    else if (issuerId === '09' && profile === 1)                    flashColor = 'orange';
    else if (issuerId === '09' && (profile === 3 || profile === 4)) flashColor = 'purple';

    if (deviceId) {
      console.log(`[MQTT] PersonalProfile 閃燈：設備=${deviceId}, IssuerID=${issuerId}, Profile=${profile}, 顏色=${flashColor}`);
      triggerFlash(deviceId, flashColor);
    }

    toast({
      title: '收到 PersonalProfile 訊息',
      description: payloadPreview.length > 60 ? `${payloadPreview.slice(0, 60)}...` : payloadPreview,
    });
  }, [toast, triggerFlash, upsertDiscoveredDevice]);  // eslint-disable-line react-hooks/exhaustive-deps

  /** 處理後端廣播的去重 DeviceID 清單（MqttDeviceIds） */
  const handleMqttDeviceIds = useCallback((msg: MqttDeviceIdsDto | string) => {
    const list = Array.isArray((msg as MqttDeviceIdsDto)?.deviceIds)
      ? ((msg as MqttDeviceIdsDto).deviceIds ?? [])
      : typeof (msg as MqttDeviceIdsDto)?.joined === 'string'
        ? ((msg as MqttDeviceIdsDto).joined ?? '').split(',').map(x => x.trim()).filter(Boolean)
        : typeof msg === 'string'
          ? msg.split(',').map(x => x.trim()).filter(Boolean)
          : [];

    list.forEach(id => upsertDiscoveredDevice(id));
    console.log('[SignalR] 收到 MqttDeviceIds:', msg);
  }, [upsertDiscoveredDevice]);

  /** 處理後端 MQTT 連線狀態（MqttStatus / ConnectionStateChanged） */
  const handleMqttStatusChanged = useCallback((msg: MqttStatusDto | string) => {
    const statusText = typeof msg === 'string' ? msg : (msg?.status ?? '').toString();
    const normalized = statusText.toLowerCase();

    if (normalized.includes('connected')) {
      setMqttStatus('connected');
    } else if (normalized.includes('disconnected')) {
      setMqttStatus('disconnected');
    } else if (normalized.includes('error') || normalized.includes('failed')) {
      setMqttStatus('error');
    }

    console.log('[SignalR] 後端 MQTT 狀態:', msg);
  }, []);

  /**
   * 建立 SignalR 連線
   * 後端負責 MQTT 憑證、TLS、訂閱，前端只連後端 Hub
   */
  const connectSignalR = useCallback(async () => {
    // 若已有連線，先停止
    if (hubConnectionRef.current) {
      await hubConnectionRef.current.stop();
      hubConnectionRef.current = null;
    }

    setMqttStatus('connecting');

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(SIGNALR_HUB_URL)
      .withAutomaticReconnect({
        // 自動重連間隔：0s, 2s, 5s, 10s, 30s, 30s...
        nextRetryDelayInMilliseconds: (retryContext) => {
          const delays = [0, 2000, 5000, 10000, 30000];
          return delays[retryContext.previousRetryCount] ?? 30000;
        }
      })
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    // 後端推播：設備狀態更新
    connection.on('DeviceStatusUpdated', handleDeviceStatus);

    // 後端推播：事件通知
    connection.on('EventReceived', handleEventReceived);

    // 後端推播：MQTT 原始訊息（連線成功後持續接收）
    // 依後端 SendAsync("MqttMessage", ...) 事件名為主，另保留舊命名相容
    connection.on('MqttMessage', handleMqttTopicMessage);
    connection.on('MqttDeviceIds', handleMqttDeviceIds);
    connection.on('MqttMessageReceived', handleMqttTopicMessage);
    connection.on('OnMessageReceivedAsync', handleMqttTopicMessage);

    // 後端推播：後端 MQTT 連線狀態變化
    // 依後端 SendAsync("MqttStatus", ...) 事件名為主，另保留舊命名相容
    connection.on('MqttStatus', handleMqttStatusChanged);
    connection.on('ConnectionStateChanged', handleMqttStatusChanged);

    // 連線狀態事件
    connection.onreconnecting(() => {
      console.log('[SignalR] 重新連線中...');
      setMqttStatus('connecting');
    });

    connection.onreconnected(() => {
      console.log('[SignalR] 重新連線成功');
      setMqttStatus('connected');
      toast({ title: 'SignalR 重新連線成功', description: '即時資料已恢復' });
    });

    connection.onclose((err) => {
      console.log('[SignalR] 連線已關閉', err);
      setMqttStatus(err ? 'error' : 'disconnected');
      // 斷線時清空由 MQTT event 自動發現的設備
      const discovered = mqttDiscoveredIdsRef.current;
      if (discovered.size > 0) {
        setAllDevices(prev => prev.filter(d => !discovered.has(d.id)));
        discovered.clear();
        console.log('[SignalR] 斷線，已清空 MQTT 自動發現設備清單');
      }
    });

    try {
      await connection.start();
      console.log('[SignalR] 連線成功:', SIGNALR_HUB_URL);
      setMqttStatus('connected');
      toast({ title: 'SignalR 連線成功', description: `已連線至後端 Hub` });
      hubConnectionRef.current = connection;
    } catch (err) {
      console.error('[SignalR] 連線失敗:', err);
      setMqttStatus('error');
      toast({
        title: 'SignalR 連線失敗',
        description: `無法連線至後端，請確認 API 服務是否啟動`,
        variant: 'destructive',
      });
    }
  }, [toast, handleDeviceStatus, handleEventReceived, handleMqttTopicMessage, handleMqttDeviceIds, handleMqttStatusChanged]);

  /**
   * 透過 SignalR 發送閘門遙控指令
   * 後端收到後透過 MQTT publish 至設備
   */
  const publishControlCommand = useCallback(async (deviceId: string, stationCode: string, direction: 'in' | 'out' | 'bi', password: string): Promise<boolean> => {
    const connection = hubConnectionRef.current;
    if (!connection || mqttStatus !== 'connected') {
      toast({ title: '無法送出指令', description: 'SignalR 未連線', variant: 'destructive' });
      return false;
    }

    const command = {
      deviceId,
      stationCode,
      direction,
      operatorPassword: password,
      timestamp: new Date().toISOString(),
    };

    try {
      await connection.invoke('SendControlCommand', command);
      console.log('[SignalR] 遙控指令已送出:', command);
      toast({ title: '指令已送出', description: `${deviceId} 遙控指令傳送成功，等待設備回應` });
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '未知錯誤';
      console.error('[SignalR] 發送指令失敗:', err);
      toast({ title: '指令發送失敗', description: message, variant: 'destructive' });
      return false;
    }
  }, [mqttStatus, toast]);

  // 元件掛載時自動建立 SignalR 連線
  useEffect(() => {
    connectSignalR();
    return () => {
      if (hubConnectionRef.current) {
        hubConnectionRef.current.stop();
        hubConnectionRef.current = null;
      }
    };
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  // ========== 時鐘 ==========

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentTime(
        `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ` +
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
      );
    };
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  // ========== 工具函式 ==========

  const getDirectionIcon = (direction?: string) => {
    switch (direction) {
      case 'in': return <ArrowUp className="w-12 h-12" />;
      case 'out': return <ArrowDown className="w-12 h-12" />;
      case 'bi': return <ArrowUpDown className="w-12 h-12" />;
      default: return <Minus className="w-12 h-12" />;
    }
  };

  const getPagIcon = (icon?: string) => {
    switch (icon) {
      case 'arrow-right': return <ArrowRightCircle className="w-8 h-8" />;
      case 'arrow-left': return <ArrowLeftCircle className="w-8 h-8" />;
      case 'wifi-off': return <WifiOff className="w-8 h-8" />;
      case 'alert': return <AlertTriangle className="w-8 h-8" />;
      default: return <ArrowUpDown className="w-8 h-8" />;
    }
  };

  const getErrorText = (type: string) => {
    switch (type) {
      case 'balance': return '餘額不足';
      case 'overtime': return '逾時進出站';
      case 'time_error': return '票卡時間異常';
      default: return '票卡讀取異常';
    }
  };

  const getSeverityBadge = (severity: string) => {
    const classMap = { '高': 'bg-red-500', '中': 'bg-yellow-500 text-black', '低': 'bg-blue-500' };
    return <Badge className={classMap[severity as keyof typeof classMap] || 'bg-gray-500'}>{severity}</Badge>;
  };

  // MQTT 連線狀態指示器
  const getMqttStatusBadge = () => {
    const config = {
      connected: { label: '已連線', className: 'bg-green-100 text-green-800 border border-green-300', icon: <Wifi className="w-3 h-3" /> },
      connecting: { label: '連線中...', className: 'bg-yellow-100 text-yellow-800 border border-yellow-300', icon: <RefreshCw className="w-3 h-3 animate-spin" /> },
      disconnected: { label: '未連線', className: 'bg-gray-100 text-gray-600 border border-gray-300', icon: <WifiOffIcon className="w-3 h-3" /> },
      error: { label: '連線異常', className: 'bg-red-100 text-red-700 border border-red-300', icon: <AlertTriangle className="w-3 h-3" /> },
    };
    const c = config[mqttStatus];
    return (
      <Badge className={`${c.className} flex items-center gap-1 ml-2`}>
        {c.icon} {c.label}
      </Badge>
    );
  };

  const handleGateClick = (device: GateDevice) => {
    if (device.isFault || gateError?.deviceId === device.id) return;
    setSelectedDevice(device);
    setNewDirection(device.direction as 'in' | 'out' | 'bi' || 'bi');
    setOperatorPassword('');
    setControlModalOpen(true);
  };

  const handleControlConfirm = async () => {
    if (!selectedDevice || !operatorPassword) return;
    const stationCode = selectedDevice.station;
    const sent = await publishControlCommand(selectedDevice.id, stationCode, newDirection, operatorPassword);
    if (sent) setControlModalOpen(false);
  };

  const gatesForStation = allDevices.filter((d) => d.type === 'GATE');
  const pagsForStation = allDevices.filter((d) => d.type === 'PAG');

  // 本地端事件篩選
  const filteredEvents = eventData.filter(e => {
    if (eventFilter.deviceId && !e.deviceId.toLowerCase().includes(eventFilter.deviceId.toLowerCase())) return false;
    if (eventFilter.severity !== 'all' && e.severity !== eventFilter.severity) return false;
    if (eventFilter.keyword && !e.content.includes(eventFilter.keyword)) return false;
    return true;
  });

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* 閘門閃燈 CSS 動畫 */}
      <style>{`
        @keyframes gate-flash-purple {
          0%, 100% { box-shadow: none; }
          50% { box-shadow: 0 0 16px 6px #6f42c1; border-color: #6f42c1 !important; }
        }
        @keyframes gate-flash-orange {
          0%, 100% { box-shadow: none; }
          50% { box-shadow: 0 0 16px 6px #fd7e14; border-color: #fd7e14 !important; }
        }
        @keyframes gate-flash-green {
          0%, 100% { box-shadow: none; }
          50% { box-shadow: 0 0 16px 6px #198754; border-color: #198754 !important; }
        }
        .gate-flash-purple { animation: gate-flash-purple 0.6s ease-in-out; }
        .gate-flash-orange { animation: gate-flash-orange 0.6s ease-in-out; }
        .gate-flash-green  { animation: gate-flash-green  0.6s ease-in-out; }
      `}</style>
      {/* 頁首：標題 + MQTT 狀態 + 時鐘 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <RadioTower className="w-8 h-8 text-green-600" />
          <h1 className="text-3xl font-bold text-gray-900">閘門監視控制系統</h1>
          <Badge className="bg-green-100 text-green-800 border border-green-300 ml-1">SignalR 即時</Badge>
          {getMqttStatusBadge()}
        </div>
        <div className="text-right">
          <div className="text-muted-foreground">{currentTime}</div>
          {lastMessageTime && (
            <div className="text-xs text-green-600 flex items-center gap-1 justify-end">
              <Radio className="w-3 h-3" />
              最後訊息：{lastMessageTime}（共 {messageCount} 則）
            </div>
          )}
          {personalProfileCount > 0 && (
            <div className="text-xs text-blue-600">PersonalProfile：{personalProfileCount} 則</div>
          )}
        </div>
      </div>

      {/* MQTT 連線狀態橫幅（異常時顯示） */}
      {mqttStatus === 'error' && (
        <div className="bg-red-50 border border-red-300 rounded-lg p-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="w-5 h-5" />
            <span className="font-medium">SignalR 連線異常，即時資料更新已中斷。</span>
          </div>
          <Button size="sm" variant="outline" className="border-red-300 text-red-700" onClick={connectSignalR}>
            <RefreshCw className="w-4 h-4 mr-1" /> 重新連線
          </Button>
        </div>
      )}
      {mqttStatus === 'disconnected' && (
        <div className="bg-yellow-50 border border-yellow-300 rounded-lg p-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-yellow-700">
            <WifiOffIcon className="w-5 h-5" />
            <span className="font-medium">尚未連線後端 Hub，即時資料不可用。</span>
          </div>
          <Button size="sm" variant="outline" className="border-yellow-300 text-yellow-700" onClick={connectSignalR}>
            <RefreshCw className="w-4 h-4 mr-1" /> 連線
          </Button>
        </div>
      )}

      <div className="w-full">

        {/* ====== 設備即時狀態 Tab ====== */}
        <div className={`space-y-6${activeTab !== 'status' ? ' hidden' : ''}`}>
          {/* GATE 設備區塊 */}
          <div>
            <h4 className="text-xl font-semibold mb-4 flex items-center gap-2">
              <HardDriveDownload className="w-5 h-5" /> 閘門 (GATE)
            </h4>
            <div className="bg-slate-100 p-8 rounded-lg overflow-x-auto">
              {mqttStatus !== 'connected' ? (
                <div className="text-center text-gray-500 flex items-center justify-center gap-2 py-4">
                  <RefreshCw className="w-4 h-4 animate-spin" /> 連線中，等待資料推播...
                </div>
              ) : gatesForStation.length === 0 ? (
                <div className="text-center text-gray-500 py-4">
                  尚未收到閘門設備資料
                </div>
              ) : (
                <div className="flex justify-center gap-5 min-w-[800px]">
                  {Array.from({ length: Math.max(6, gatesForStation.length) }).map((_, i) => {
                    const device = gatesForStation[i];
                    const hasError = gateError?.deviceId === device?.id;

                    if (!device) {
                      return (
                        <div key={i} className="w-[120px] h-[200px] border-4 border-gray-400 rounded-lg bg-white flex flex-col justify-between p-3 shadow-inner">
                          <div className="text-center font-bold text-gray-600">--</div>
                          <div className="flex justify-center text-gray-400"><Minus className="w-12 h-12" /></div>
                          <div className="text-center text-sm text-gray-500">未使用</div>
                        </div>
                      );
                    }

                    const borderColor = device.isFault ? 'border-red-500' : hasError ? 'border-yellow-500' : 'border-blue-400';
                    const bgColor = device.isFault ? 'bg-red-50' : hasError ? 'bg-yellow-50' : 'bg-white';
                    const textColor = device.isFault ? 'text-red-600' : hasError ? 'text-yellow-600' : 'text-blue-600';
                    const cursor = device.isFault || hasError ? 'cursor-not-allowed' : 'cursor-pointer';

                    const flashClass = flashingDevices[device.id] === 'purple' ? 'gate-flash-purple'
                      : flashingDevices[device.id] === 'orange' ? 'gate-flash-orange'
                      : flashingDevices[device.id] === 'green'  ? 'gate-flash-green' : '';
                    return (
                      <div
                        key={device.id}
                        className={`w-[120px] h-[200px] border-4 ${borderColor} ${bgColor} rounded-lg flex flex-col justify-between p-3 shadow-inner transition-all hover:shadow-lg hover:-translate-y-1 ${cursor} ${hasError ? 'animate-pulse' : ''} ${flashClass}`}
                        onClick={() => !device.isFault && !hasError && handleGateClick(device)}
                      >
                        <div className={`text-center font-bold ${device.isFault ? 'text-red-600' : hasError ? 'text-yellow-600' : 'text-gray-800'}`}>
                          {device.id.split('-')[1] || device.id}
                        </div>
                        <div className={`flex justify-center ${textColor}`}>
                          {device.isFault ? (
                            <AlertTriangle className="w-12 h-12" />
                          ) : hasError ? (
                            <ShieldAlert className="w-12 h-12" />
                          ) : (
                            getDirectionIcon(device.direction)
                          )}
                        </div>
                        <div className={`text-center text-sm ${device.isFault ? 'text-red-600 font-bold' : hasError ? 'text-yellow-600 font-bold' : 'text-gray-600'}`}>
                          {hasError ? getErrorText(gateError!.type) : device.status}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* PAG 設備區塊 */}
          <div>
            <h4 className="text-xl font-semibold mb-4 flex items-center gap-2">
              <HardDriveDownload className="w-5 h-5" /> 電子票證驗票機 (PAG)
            </h4>
            {mqttStatus !== 'connected' ? (
              <div className="text-center p-8 bg-gray-50 rounded-lg text-gray-500">SignalR 連線中，等待資料推播...</div>
            ) : pagsForStation.length === 0 ? (
              <div className="text-center p-8 bg-blue-50 rounded-lg text-blue-600">
                尚未收到驗票機設備資料
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
                {pagsForStation.map((device) => {
                  const borderColor = device.statusClass === 'status-offline' ? 'border-red-500' :
                    device.statusClass === 'status-abnormal' ? 'border-yellow-500' : 'border-blue-500';
                  const iconColor = device.statusClass === 'status-offline' ? 'text-red-500' :
                    device.statusClass === 'status-abnormal' ? 'text-yellow-500' : 'text-blue-500';

                  const pagFlashClass = flashingDevices[device.id] === 'purple' ? 'gate-flash-purple'
                    : flashingDevices[device.id] === 'orange' ? 'gate-flash-orange'
                    : flashingDevices[device.id] === 'green'  ? 'gate-flash-green' : '';
                  return (
                    <Card key={device.id} className={`border-l-4 ${borderColor} hover:shadow-lg transition-all cursor-pointer ${pagFlashClass}`}>
                      <CardContent className="pt-4">
                        <div className="font-bold text-lg mb-3">{device.id.split('-')[1] || device.id}</div>
                        <div className="flex justify-between items-center">
                          <div className="text-sm text-gray-700">{device.status}</div>
                          <div className={iconColor}>{getPagIcon(device.icon)}</div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ====== 事件紀錄 Tab（即時累積，本地篩選） ====== */}
        <div className={`space-y-6${activeTab !== 'events' ? ' hidden' : ''}`}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                篩選條件
                <span className="text-sm font-normal text-gray-500">（事件由 SignalR 即時累積，本地篩選）</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <Label>設備編號</Label>
                  <Input
                    placeholder="例: TPE-AG01"
                    value={eventFilter.deviceId}
                    onChange={(e) => setEventFilter(prev => ({ ...prev, deviceId: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>時間 (起)</Label>
                  <AdvancedDateTimeInput mode="datetime" value="" onChange={() => {}} />
                </div>
                <div>
                  <Label>時間 (訖)</Label>
                  <AdvancedDateTimeInput mode="datetime" value="" onChange={() => {}} />
                </div>
                <div>
                  <Label>嚴重程度</Label>
                  <Select
                    value={eventFilter.severity}
                    onValueChange={(v) => setEventFilter(prev => ({ ...prev, severity: v }))}
                  >
                    <SelectTrigger><SelectValue placeholder="全部" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">全部</SelectItem>
                      <SelectItem value="高">高</SelectItem>
                      <SelectItem value="中">中</SelectItem>
                      <SelectItem value="低">低</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="md:col-span-3">
                  <Label>事件內容</Label>
                  <Input
                    placeholder="輸入事件關鍵字..."
                    value={eventFilter.keyword}
                    onChange={(e) => setEventFilter(prev => ({ ...prev, keyword: e.target.value }))}
                  />
                </div>
                <div className="flex items-end">
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setEventFilter({ deviceId: '', severity: 'all', keyword: '' })}
                  >
                    清除篩選
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex justify-end gap-2 mb-4">
                <Button variant="default" className="bg-green-600 hover:bg-green-700">
                  <FileSpreadsheet className="w-4 h-4 mr-2" />匯出 CSV
                </Button>
                <Button variant="outline" onClick={() => globalThis.print()}>
                  <Printer className="w-4 h-4 mr-2" />列印
                </Button>
              </div>
              {filteredEvents.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  {eventData.length === 0 ? '尚未收到 SignalR 事件訊息' : '無符合篩選條件的事件'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-gray-100 border-b-2 border-gray-300">
                        <th className="px-4 py-3 text-left font-semibold">時間</th>
                        <th className="px-4 py-3 text-left font-semibold">設備編號</th>
                        <th className="px-4 py-3 text-left font-semibold">事件內容</th>
                        <th className="px-4 py-3 text-center font-semibold">嚴重程度</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEvents.map((event, idx) => (
                        <tr key={idx} className="border-b border-gray-200 hover:bg-gray-50">
                          <td className="px-4 py-3">{event.time}</td>
                          <td className="px-4 py-3">{event.deviceId}</td>
                          <td className="px-4 py-3">{event.content}</td>
                          <td className="px-4 py-3 text-center">{getSeverityBadge(event.severity)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 閘門遙控 Dialog */}
      <Dialog open={controlModalOpen} onOpenChange={setControlModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>閘門遙控</DialogTitle>
            <DialogDescription>
              您正在透過 <strong className="text-green-600">SignalR</strong> 遙控閘門：
              <strong className="text-blue-600"> {selectedDevice?.id}</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="mb-2 block">設定閘門方向：</Label>
              <RadioGroup value={newDirection} onValueChange={(v) => setNewDirection(v as 'in' | 'out' | 'bi')}>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="in" id="rt-dir-in" />
                  <Label htmlFor="rt-dir-in" className="flex items-center gap-2 cursor-pointer">
                    <ArrowUp className="w-4 h-4" /> 進站
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="out" id="rt-dir-out" />
                  <Label htmlFor="rt-dir-out" className="flex items-center gap-2 cursor-pointer">
                    <ArrowDown className="w-4 h-4" /> 出站
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="bi" id="rt-dir-bi" />
                  <Label htmlFor="rt-dir-bi" className="flex items-center gap-2 cursor-pointer">
                    <ArrowUpDown className="w-4 h-4" /> 雙向
                  </Label>
                </div>
              </RadioGroup>
            </div>
            <div>
              <Label htmlFor="rt-password">操作員密碼：</Label>
              <Input
                id="rt-password"
                type="password"
                placeholder="請輸入密碼以啟用確定按鈕"
                value={operatorPassword}
                onChange={(e) => setOperatorPassword(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setControlModalOpen(false)}>取消</Button>
            <Button onClick={handleControlConfirm} disabled={!operatorPassword}>
              <Radio className="w-4 h-4 mr-1" /> 送出 SignalR 指令
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
