import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Train, Upload, Clock, Send, ArrowDownRight, ArrowUpLeft, Plus, Trash2, AlertTriangle, Search, Database, Pencil, FileDown } from 'lucide-react';
import WeekdaySelector from '@/components/WeekdaySelector';
import AdvancedDateTimeInput from '@/components/AdvancedDateTimeInput';
import StationInput from '@/components/StationInput';
import MultiDatePicker from '@/components/MultiDatePicker';

// API 回應的時間帶資料
interface ApiTimeSlot {
  trainNo: string;
  trainDirection: string; // "1" = 逆行, "2" = 順行
  timeSlotStartTime: string; // "1200"
  timeSlotEndTime: string;   // "2200"
  timeSlotMode: string;      // "W" = 週期, "D"/"d" = 日期
  timeSlotValue: string;
  effectiveStatus: string;   // "0" = 停用, "1" = 啟用
  modified: string | null;
}

// API 回應的完整資料
interface SavedApiData {
  status: string | null;        // "0" = 不啟用, "1" = 站務處理, "2" = 里程計費, null = 尚未設定
  paramValue: string;           // 里程上限
  scheduleMode: string | null;  // "0" = 動態時刻, "1" = 固定時刻, null = 無
  timeSlots: ApiTimeSlot[];
}

// 匯入 API 回傳結果
interface ImportApiResult {
  message: string;
  data: {
    totalRecords: number;
    successRecords: number;
    failedRecords: number;
    details: Array<{
      rowNumber: number;
      stationCode: string;
      trainNo: string | null;
      status: string;
      action: string | null;
      message: string;
    }>;
  };
}

// 固定時刻清單項目型別
interface FixedScheduleItem {
  id: number;
  trainNo: string;
  direction: '順行' | '逆行';
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  mode: 'weekday' | 'date';
  weekdays: number[];
  dates: string[];
  enabled: boolean;
  source: 'saved' | 'local'; // 區分資料來源：saved=資料庫, local=當次新增
  markedForDelete?: boolean; // 僅適用於 source='saved'：標記待刪除，送出時帶 effectiveStatus='2'
  modified: string | null;   // 來自 API 的修改時間戳記，送出時帶入；null 則送 ""
}

export default function AG_MGNT200() {
  const [selectedStation, setSelectedStation] = useState('');
  const [icCardEnabled, setIcCardEnabled] = useState(false);
  const [overLimitOption, setOverLimitOption] = useState('station');
  const [mileageLimit, setMileageLimit] = useState('50');

  // 動態時刻設定
  const [downstreamStartHr, setDownstreamStartHr] = useState('00');
  const [downstreamStartMin, setDownstreamStartMin] = useState('00');
  const [downstreamEndHr, setDownstreamEndHr] = useState('00');
  const [downstreamEndMin, setDownstreamEndMin] = useState('00');

  const [upstreamStartHr, setUpstreamStartHr] = useState('00');
  const [upstreamStartMin, setUpstreamStartMin] = useState('00');
  const [upstreamEndHr, setUpstreamEndHr] = useState('00');
  const [upstreamEndMin, setUpstreamEndMin] = useState('00');

  // 固定時刻 - 新增表單狀態
  const [fixTrainNo, setFixTrainNo] = useState('');
  const [fixMode, setFixMode] = useState<'weekday' | 'date'>('weekday');
  const [fixWeekdays, setFixWeekdays] = useState<number[]>([]);
  const [fixDatesArr, setFixDatesArr] = useState<string[]>([]);
  const [fixDsStartHr, setFixDsStartHr] = useState('00');
  const [fixDsStartMin, setFixDsStartMin] = useState('00');
  const [fixDsEndHr, setFixDsEndHr] = useState('00');
  const [fixDsEndMin, setFixDsEndMin] = useState('00');
  const [fixUsStartHr, setFixUsStartHr] = useState('00');
  const [fixUsStartMin, setFixUsStartMin] = useState('00');
  const [fixUsEndHr, setFixUsEndHr] = useState('00');
  const [fixUsEndMin, setFixUsEndMin] = useState('00');

  // 固定時刻清單
  const [fixedList, setFixedList] = useState<FixedScheduleItem[]>([]);

  // 延誤設定
  const [delayMinutes, setDelayMinutes] = useState('');
  const [delayStartHr, setDelayStartHr] = useState('00');
  const [delayStartMin, setDelayStartMin] = useState('00');
  const [delayEndHr, setDelayEndHr] = useState('00');
  const [delayEndMin, setDelayEndMin] = useState('00');
  const [delaySummary, setDelaySummary] = useState<{ minutes: string; range: string } | null>(null);

  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [importApiResult, setImportApiResult] = useState<ImportApiResult | null>(null);
  const [showDelayModal, setShowDelayModal] = useState(false);
  const [activeTimeTab, setActiveTimeTab] = useState('dynamic');

  // API 查詢相關狀態
  const [isQueryLoading, setIsQueryLoading] = useState(false);
  const [hasQueried, setHasQueried] = useState(false);
  const [savedApiData, setSavedApiData] = useState<SavedApiData | null>(null);
  // API 回傳的 paramValue（不隨啟用/不啟用切換而清空，只在重新查詢時更新）
  const [savedParamValue, setSavedParamValue] = useState<string>('50');
  // 已儲存的動態時刻（用於比對當前是否已修改）
  const [savedDynamicTimes, setSavedDynamicTimes] = useState<{
    downstreamStart: string; downstreamEnd: string;
    upstreamStart: string; upstreamEnd: string;
    downstreamModified: string | null;
    upstreamModified: string | null;
  } | null>(null);
  // 最後更新時間（來自 API 的 timestamp）
  const [lastUpdatedTimestamp, setLastUpdatedTimestamp] = useState<string>('');
  // 送出中狀態
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hours = Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, '0'));
  const minutes = Array.from({ length: 60 }, (_, i) => i.toString().padStart(2, '0'));

  // 協助函式：將 API 時間格式 "1200" 轉換為 "12:00"
  const formatApiTime = (timeStr: string): string => {
    if (!timeStr || timeStr.length !== 4) return '00:00';
    return `${timeStr.substring(0, 2)}:${timeStr.substring(2, 4)}`;
  };

  // 協助函式：將 API 日期格式 "20260331" 轉換為 "2026-03-31"
  const formatApiDate = (dateStr: string): string => {
    if (!dateStr || dateStr.length !== 8) return dateStr;
    return `${dateStr.substring(0, 4)}-${dateStr.substring(4, 6)}-${dateStr.substring(6, 8)}`;
  };

  // 查詢車站設定 API
  const handleQueryStation = async () => {
    if (!selectedStation) {
      alert('請先選擇車站');
      return;
    }

    const stationCode = selectedStation.includes('-') ? selectedStation.split('-')[0] : selectedStation;
    setIsQueryLoading(true);

    try {
      const response = await fetch('/api/Setting/GetTzeChiangTimeSlot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_token: 'f54h657',
          api_version: '1.0',
          payload: { stationCode }
        })
      });

      const result = await response.json();
      console.log('GetTzeChiangTimeSlot API 回應:', result);

      if (!response.ok) {
        alert(`查詢失敗: HTTP ${response.status} - ${result.message || '未知錯誤'}`);
        return;
      }

      if (result.code === 0 && result.status === 'Success' && result.data) {
        const data = result.data;

        // 儲存 timestamp
        if (result.timestamp) {
          setLastUpdatedTimestamp(result.timestamp);
        }

        // 儲存 API 回傳的 paramValue（跨操作保持，僅查詢時更新）
        const apiParamValue = data.paramValue || '50';
        setSavedParamValue(apiParamValue);

        // 儲存 API 原始資料
        setSavedApiData({
          status: data.status,
          paramValue: apiParamValue,
          scheduleMode: data.scheduleMode ?? null,
          timeSlots: data.timeSlots || []
        });
        setHasQueried(true);

        // 根據 status 設定啟用狀態與 radio
        // status 為 null 或非 '0'/'1'/'2' → 資料庫尚未有設定，帶入預設（不啟用）
        if (!data.status || data.status === '0') {
          setIcCardEnabled(false);
          // 不啟用時不寫入里程（保留 savedParamValue 供啟用時使用）
          setMileageLimit(apiParamValue);
        } else {
          setIcCardEnabled(true);
          setMileageLimit(apiParamValue);
          if (data.status === '1') {
            setOverLimitOption('station');
          } else if (data.status === '2') {
            setOverLimitOption('mileage');
          }
        }

        // 解析 timeSlots
        const timeSlots: ApiTimeSlot[] = data.timeSlots || [];
        const dynamicSlots = timeSlots.filter(s => s.trainNo === 'dynamic' && s.timeSlotMode === 'd');
        const fixedSlots = timeSlots.filter(s => s.trainNo !== 'dynamic');

        // 重置時間設定
        setDownstreamStartHr('00'); setDownstreamStartMin('00');
        setDownstreamEndHr('00'); setDownstreamEndMin('00');
        setUpstreamStartHr('00'); setUpstreamStartMin('00');
        setUpstreamEndHr('00'); setUpstreamEndMin('00');
        setSavedDynamicTimes(null);

        if (dynamicSlots.length > 0) {
          // 動態時刻模式
          setActiveTimeTab('dynamic');
          dynamicSlots.forEach(slot => {
            // 動態模式：僅套用 effectiveStatus='1' 的資料到時間輸入欄位
            if (slot.effectiveStatus !== '1') return;
            const startTime = formatApiTime(slot.timeSlotStartTime);
            const endTime = formatApiTime(slot.timeSlotEndTime);
            const [sh, sm] = startTime.split(':');
            const [eh, em] = endTime.split(':');

            if (slot.trainDirection === '2') {
              // 順行
              setDownstreamStartHr(sh); setDownstreamStartMin(sm);
              setDownstreamEndHr(eh); setDownstreamEndMin(em);
            } else {
              // 逆行 ("1")
              setUpstreamStartHr(sh); setUpstreamStartMin(sm);
              setUpstreamEndHr(eh); setUpstreamEndMin(em);
            }
          });
          // 儲存已儲存的動態時刻（用於比對）：僅取啟用中的項目
          const savedDs = dynamicSlots.find(s => s.trainDirection === '2' && s.effectiveStatus === '1');
          const savedUs = dynamicSlots.find(s => s.trainDirection === '1' && s.effectiveStatus === '1');
          setSavedDynamicTimes({
            downstreamStart: savedDs ? formatApiTime(savedDs.timeSlotStartTime) : '00:00',
            downstreamEnd: savedDs ? formatApiTime(savedDs.timeSlotEndTime) : '00:00',
            upstreamStart: savedUs ? formatApiTime(savedUs.timeSlotStartTime) : '00:00',
            upstreamEnd: savedUs ? formatApiTime(savedUs.timeSlotEndTime) : '00:00',
            downstreamModified: savedDs?.modified ?? null,
            upstreamModified: savedUs?.modified ?? null,
          });
        }

        if (fixedSlots.length > 0) {
          // 固定時刻模式
          if (dynamicSlots.length === 0) {
            setActiveTimeTab('fixed');
          }
          const parsedFixed: FixedScheduleItem[] = fixedSlots.map((slot, idx) => {
            const direction: '順行' | '逆行' = slot.trainDirection === '2' ? '順行' : '逆行';
            const startTime = formatApiTime(slot.timeSlotStartTime);
            const endTime = formatApiTime(slot.timeSlotEndTime);
            const isWeekday = slot.timeSlotMode === 'W';
            const weekdays = isWeekday
              ? slot.timeSlotValue.split('').map(Number).filter(n => !isNaN(n) && n >= 1 && n <= 7)
              : [];
            const dates = !isWeekday && slot.timeSlotValue
              ? [formatApiDate(slot.timeSlotValue)]
              : [];

            return {
              id: Date.now() + idx,
              trainNo: slot.trainNo,
              direction,
              startTime,
              endTime,
              mode: isWeekday ? 'weekday' as const : 'date' as const,
              weekdays,
              dates,
              enabled: slot.effectiveStatus === '1',
              source: 'saved' as const,
              modified: slot.modified,
            };
          });
          setFixedList(parsedFixed);
        } else {
          setFixedList([]);
        }
      } else {
        alert(`查詢失敗: ${result.message || '未知錯誤'}`);
      }
    } catch (error) {
      console.error('API 呼叫錯誤:', error);
      alert(`查詢失敗: ${error instanceof Error ? error.message : '網路錯誤'}`);
    } finally {
      setIsQueryLoading(false);
    }
  };

  // 判斷時間是否為「未設定」（仍為 00:00-00:00）
  const isTimeUnset = (sh: string, sm: string, eh: string, em: string) =>
    sh === '00' && sm === '00' && eh === '00' && em === '00';

  const getDownstreamTimeText = () => {
    if (isTimeUnset(downstreamStartHr, downstreamStartMin, downstreamEndHr, downstreamEndMin)) return '未設定';
    return `${downstreamStartHr}:${downstreamStartMin} - ${downstreamEndHr}:${downstreamEndMin}`;
  };

  const getUpstreamTimeText = () => {
    if (isTimeUnset(upstreamStartHr, upstreamStartMin, upstreamEndHr, upstreamEndMin)) return '未設定';
    return `${upstreamStartHr}:${upstreamStartMin} - ${upstreamEndHr}:${upstreamEndMin}`;
  };

  const handleAutoGen = (
    setSH: (v: string) => void, setSM: (v: string) => void,
    setEH: (v: string) => void, setEM: (v: string) => void
  ) => {
    const now = new Date();
    const later = new Date(now.getTime() + 30 * 60000);
    setSH(now.getHours().toString().padStart(2, '0'));
    setSM(now.getMinutes().toString().padStart(2, '0'));
    setEH(later.getHours().toString().padStart(2, '0'));
    setEM(later.getMinutes().toString().padStart(2, '0'));
  };

  const handleClear = (
    setSH: (v: string) => void, setSM: (v: string) => void,
    setEH: (v: string) => void, setEM: (v: string) => void
  ) => {
    setSH('00'); setSM('00'); setEH('00'); setEM('00');
  };

  const handleAddFixedItem = (direction: '順行' | '逆行') => {
    const sh = direction === '順行' ? fixDsStartHr : fixUsStartHr;
    const sm = direction === '順行' ? fixDsStartMin : fixUsStartMin;
    const eh = direction === '順行' ? fixDsEndHr : fixUsEndHr;
    const em = direction === '順行' ? fixDsEndMin : fixUsEndMin;

    if (!fixTrainNo.trim()) {
      alert('請輸入車次號碼');
      return;
    }
    if (fixMode === 'weekday' && fixWeekdays.length === 0) {
      alert('請至少選擇一個星期');
      return;
    }
    if (fixMode === 'date' && fixDatesArr.length === 0) {
      alert('請至少選擇一個日期');
      return;
    }

    const newItem: FixedScheduleItem = {
      id: Date.now(),
      trainNo: fixTrainNo,
      direction,
      startTime: `${sh}:${sm}`,
      endTime: `${eh}:${em}`,
      mode: fixMode,
      weekdays: fixMode === 'weekday' ? [...fixWeekdays] : [],
      dates: fixMode === 'date' ? [...fixDatesArr] : [],
      enabled: true,
      source: 'local',
      modified: null,
    };
    setFixedList(prev => [...prev, newItem]);
  };

  const handleDeleteFixedItem = (id: number) => {
    setFixedList(prev => {
      const target = prev.find(item => item.id === id);
      if (!target) return prev;
      if (target.source === 'local') {
        // 當次新增的項目：直接從畫面移除
        return prev.filter(item => item.id !== id);
      }
      // 資料庫來的項目：切換標記刪除狀態（可復原）
      return prev.map(item => item.id === id ? { ...item, markedForDelete: !item.markedForDelete } : item);
    });
  };

  const handleToggleFixedItem = (id: number) => {
    setFixedList(prev => prev.map(item => item.id === id ? { ...item, enabled: !item.enabled } : item));
  };

  const handleSaveDelay = () => {
    const min = parseInt(delayMinutes);
    const timeAllZero =
      delayStartHr === '00' && delayStartMin === '00' &&
      delayEndHr === '00' && delayEndMin === '00';

    if (!delayMinutes || !(min > 0)) {
      alert('請填寫延誤分鐘數（必填）');
      return;
    }
    if (timeAllZero) {
      alert('請設定延誤時間區間（必填），開始與結束時間不可同時為 00:00');
      return;
    }
    if (delayEndHr + delayEndMin <= delayStartHr + delayStartMin) {
      alert('延誤時間區間：結束時間必須大於開始時間');
      return;
    }

    setDelaySummary({
      minutes: delayMinutes,
      range: `${delayStartHr}:${delayStartMin} - ${delayEndHr}:${delayEndMin}`,
    });
    setShowDelayModal(false);
  };

  // 關閉匯入 Modal（統一清除狀態 + 如有成功筆數則重新查詢）
  const closeImportModal = () => {
    if (importApiResult && importApiResult.data.successRecords > 0 && hasQueried) {
      handleQueryStation();
    }
    setImportFile(null);
    setUploadProgress(0);
    setImportApiResult(null);
    setShowImportModal(false);
  };

  // 匯入設定（上傳 CSV 到後端）
  const handleUploadImport = async () => {
    if (!importFile) {
      alert('請先選擇要匯入的檔案');
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    try {
      const formData = new FormData();
      formData.append('file', importFile);
      formData.append('fileName', importFile.name);
      formData.append('type', 'Z');
      formData.append('uploadUser', 'SysAdmin');
      formData.append('session_token', 'f54h657');

      console.log('匯入設定 FormData:');
      console.log('- file:', importFile.name, '(', (importFile.size / 1024).toFixed(2), 'KB )');
      console.log('- type: Z');
      console.log('- uploadUser: SysAdmin');

      const result = await new Promise<any>((resolve, reject) => {
        const xhr = new XMLHttpRequest();

        // 監聽上傳進度
        xhr.upload.addEventListener('progress', (e) => {
          if (e.lengthComputable) {
            const percent = Math.round((e.loaded / e.total) * 100);
            setUploadProgress(percent);
          }
        });

        // 上傳完成
        xhr.addEventListener('load', () => {
          if (xhr.status === 200) {
            try {
              resolve(JSON.parse(xhr.response));
            } catch {
              reject(new Error('回應格式錯誤'));
            }
          } else {
            try {
              const errorResponse = JSON.parse(xhr.response);
              reject(new Error(errorResponse.message || `HTTP ${xhr.status}`));
            } catch {
              reject(new Error(`HTTP ${xhr.status}`));
            }
          }
        });

        // 網路錯誤 / 逾時
        xhr.addEventListener('error', () => reject(new Error('網路連線失敗')));
        xhr.addEventListener('timeout', () => reject(new Error('上傳逾時')));
        xhr.timeout = 60000;

        xhr.open('POST', '/api/Upload/UploadFile');
        xhr.send(formData);
      });

      console.log('匯入設定 API 回應:', result);

      if (result.code === 0 && result.status === 'Success') {
        // 儲存結果，在 Modal 內顯示明細
        setImportApiResult({
          message: result.message || '上傳完成',
          data: result.data ?? { totalRecords: 0, successRecords: 0, failedRecords: 0, details: [] },
        });
        setImportFile(null);
      } else {
        alert(`匯入失敗: ${result.message || '未知錯誤'}`);
      }
    } catch (error) {
      console.error('匯入設定失敗:', error);
      alert(`匯入失敗: ${error instanceof Error ? error.message : '網路錯誤'}`);
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  // 下載 CSV 範本
  const handleDownloadTemplate = () => {
    const escapeCell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const row = (cells: string[]) => cells.map(escapeCell).join(',');

    const lines = [
      row(['車站代碼（必填）', '填入車站代碼（例如：0900）']),
      row(['', '（請在此行 A 欄填入車站代碼）']),
      row(['']),
      row(['說明', '此範本僅適用於「固定時刻設定」資料的新增，不會套用當前的延誤設定。']),
      row(['', '如需延誤設定，請自行調整時間（例如：09:00→09:10 代表延誤 10 分鐘）。']),
      row(['', '方向請填入「順行」或「逆行」；模式請填入「週期」或「日期」。']),
      row(['', '若為「週期」模式，星期欄填入以逗號分隔的數字（1=週一...7=週日，例如：1,2,3）。']),
      row(['', '若為「日期」模式，日期欄填入 YYYY-MM-DD 格式（多筆以逗號分隔，例如：2026-04-01,2026-04-02）。']),
      row(['', '注意:同一份文件中，所有資料列只能使用同一種模式（全部「週期」或全部「日期」），不可同一份文件混用兩種模式。']),
      row(['']),
      row(['車次', '方向', '開始時間', '結束時間', '模式', '星期（週期模式）', '日期（日期模式）']),
      row(['160', '順行', '08:00', '09:00', '週期', '1,2', '']),
      row(['165', '逆行', '08:00', '09:00', '日期', '', '2026-04-01,2026-04-02']),
    ];

    const bom = '\uFEFF';
    const blob = new Blob([bom + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '自強號時間帶設定資料_範本.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // 協助函式：將 "HH:mm" 轉換為 API 所需 "HHmm" 格式
  const formatTimeToApi = (hr: string, min: string): string => `${hr}${min}`;

  // 協助函式：將日期格式 "YYYY-MM-DD" 轉換為 "yyyyMMdd"
  const formatDateToApi = (dateStr: string): string => dateStr.replace(/-/g, '');

  // 協助函式：取得今日 "yyyyMMdd"
  const getTodayApiFormat = (): string => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    return `${y}${m}${d}`;
  };

  const handleSubmit = async () => {
    if (!selectedStation) {
      alert('請先選擇車站');
      return;
    }

    const stationCode = selectedStation.includes('-') ? selectedStation.split('-')[0] : selectedStation;
    const isDynamic = activeTimeTab === 'dynamic';

    // 建立 tzeChiangTimeSetting 陣列
    const tzeChiangTimeSetting: object[] = [];

    if (isDynamic) {
      // 動態時刻：將順行/逆行各加一筆（有設定則加入）
      const today = getTodayApiFormat();

      const dsStart = formatTimeToApi(downstreamStartHr, downstreamStartMin);
      const dsEnd   = formatTimeToApi(downstreamEndHr, downstreamEndMin);
      const usStart = formatTimeToApi(upstreamStartHr, upstreamStartMin);
      const usEnd   = formatTimeToApi(upstreamEndHr, upstreamEndMin);

      const dsUnset = dsStart === '0000' && dsEnd === '0000';
      const usUnset = usStart === '0000' && usEnd === '0000';

      if (icCardEnabled && dsUnset && usUnset) {
        alert('請至少設定順行或逆行其中一組時間帶');
        return;
      }

      // 檢查結束時間必須大於開始時間
      if (!dsUnset && dsEnd <= dsStart) {
        alert('順行時間帶：結束時間必須大於開始時間');
        return;
      }
      if (!usUnset && usEnd <= usStart) {
        alert('逆行時間帶：結束時間必須大於開始時間');
        return;
      }

      if (!dsUnset) {
        tzeChiangTimeSetting.push({
          trainNo: 'dynamic',
          trainDirection: '2',
          timeSlotStartTime: dsStart,
          timeSlotEndTime: dsEnd,
          timeSlotMode: 'd',
          timeSlotValue: today,
          effectiveStatus: '1',
          modified: savedDynamicTimes?.downstreamModified ?? '',
          modifieduser: 'SysAdmin'
        });
      }
      if (!usUnset) {
        tzeChiangTimeSetting.push({
          trainNo: 'dynamic',
          trainDirection: '1',
          timeSlotStartTime: usStart,
          timeSlotEndTime: usEnd,
          timeSlotMode: 'd',
          timeSlotValue: today,
          effectiveStatus: '1',
          modified: savedDynamicTimes?.upstreamModified ?? '',
          modifieduser: 'SysAdmin'
        });
      }
    } else {
      // 固定時刻：啟用時需至少有一筆有效資料（排除標記刪除的）
      const activeFixedItems = fixedList.filter(item => !item.markedForDelete);
      if (icCardEnabled && activeFixedItems.length === 0) {
        alert('請至少新增一筆時間帶資料（目前固定時刻清單為空）');
        return;
      }
      // 固定時刻：包含所有項目（尾止包含未勾選的）
      for (const item of fixedList) {
        const [sh, sm] = item.startTime.split(':');
        const [eh, em] = item.endTime.split(':');
        const startTime = `${sh}${sm}`;
        const endTime   = `${eh}${em}`;

        // 標記刪除的項目：傳 effectiveStatus='2'，不需驗證時間
        if (item.markedForDelete) {
          if (item.mode === 'weekday') {
            tzeChiangTimeSetting.push({
              trainNo: item.trainNo,
              trainDirection: item.direction === '逆行' ? '1' : '2',
              timeSlotStartTime: startTime,
              timeSlotEndTime: endTime,
              timeSlotMode: 'W',
              timeSlotValue: item.weekdays.join(','),
              effectiveStatus: '2',
              modified: item.modified ?? '',
              modifieduser: 'SysAdmin'
            });
          } else {
            for (const dateStr of item.dates) {
              tzeChiangTimeSetting.push({
                trainNo: item.trainNo,
                trainDirection: item.direction === '逆行' ? '1' : '2',
                timeSlotStartTime: startTime,
                timeSlotEndTime: endTime,
                timeSlotMode: 'D',
                timeSlotValue: formatDateToApi(dateStr),
                effectiveStatus: '2',
                modified: item.modified ?? '',
                modifieduser: 'SysAdmin'
              });
            }
          }
          continue;
        }

        // 檢查結束時間必須大於開始時間
        if (endTime <= startTime) {
          alert(`車次 ${item.trainNo}（${item.direction}）：結束時間必須大於開始時間（${item.startTime} – ${item.endTime}）`);
          return;
        }

        if (item.mode === 'weekday') {
          tzeChiangTimeSetting.push({
            trainNo: item.trainNo,
            trainDirection: item.direction === '逆行' ? '1' : '2',
            timeSlotStartTime: startTime,
            timeSlotEndTime: endTime,
            timeSlotMode: 'W',
            timeSlotValue: item.weekdays.join(','),
            effectiveStatus: item.enabled ? '1' : '0',
            modified: item.modified ?? '',
            modifieduser: 'SysAdmin'
          });
        } else {
          // 日期模式：每一筆日期各為一筆
          for (const dateStr of item.dates) {
            tzeChiangTimeSetting.push({
              trainNo: item.trainNo,
              trainDirection: item.direction === '逆行' ? '1' : '2',
              timeSlotStartTime: startTime,
              timeSlotEndTime: endTime,
              timeSlotMode: 'D',
              timeSlotValue: formatDateToApi(dateStr),
              effectiveStatus: item.enabled ? '1' : '0',
              modified: item.modified ?? '',
              modifieduser: 'SysAdmin'
            });
          }
        }
      }
    }

    // 固定時刻 + 有延誤設定時，加入 tzeChiangDelaySetting
    const hasFixedItems = !isDynamic && fixedList.filter(item => !item.markedForDelete).length > 0;
    const delayPayload = (!isDynamic && hasFixedItems && delaySummary)
      ? {
          tzeChiangDelaySetting: {
            minute: delaySummary.minutes,
            delayStartTime: delaySummary.range.split(' - ')[0].replace(':', ''),
            delayEndTime: delaySummary.range.split(' - ')[1].replace(':', ''),
          }
        }
      : {};

    const requestBody = {
      session_token: 'f54h657',
      api_version: '1.0',
      payload: {
        stationCode,
        createuser: 'SysAdmin',
        tzeChiangFareSetting: icCardEnabled
          ? { status: '1', mode: isDynamic ? '0' : '1' }
          : { status: '0', Mode: '' },
        tzeChiangTimeSetting: icCardEnabled ? tzeChiangTimeSetting : [],
        ...delayPayload
      }
    };

    console.log('送出設定 Request:', JSON.stringify(requestBody, null, 2));
    setIsSubmitting(true);

    try {
      const response = await fetch('/api/Setting/InsertAndUpdateTzeChiangTimeSlot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });

      const result = await response.json();
      console.log('送出設定 API 回應:', result);

      if (!response.ok) {
        alert(`送出失敗: HTTP ${response.status} - ${result.message || '未知錯誤'}`);
        return;
      }

      if (result.code === 0 && result.status === 'Success') {
        alert('設定已成功送出');
        // 送出成功後重新查詢一次以更新畫面
        await handleQueryStation();
      } else {
        alert(`送出失敗: ${result.message || '未知錯誤'}`);
      }
    } catch (error) {
      console.error('送出設定錯誤:', error);
      alert(`送出失敗: ${error instanceof Error ? error.message : '網路錯誤'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // 固定時刻摘要（勾選中的項目）
  const enabledFixedItems = fixedList.filter(item => item.enabled);

  // 時間帶下拉選單元件（複用）
  const TimeRangeSelect = ({
    startHr, startMin, endHr, endMin,
    onStartHr, onStartMin, onEndHr, onEndMin,
    disabled = false,
  }: {
    startHr: string; startMin: string; endHr: string; endMin: string;
    onStartHr: (v: string) => void; onStartMin: (v: string) => void;
    onEndHr: (v: string) => void; onEndMin: (v: string) => void;
    disabled?: boolean;
  }) => (
    <div className="flex items-center gap-1 flex-wrap">
      <Select value={startHr} onValueChange={onStartHr} disabled={disabled}>
        <SelectTrigger className="w-[68px]"><SelectValue /></SelectTrigger>
        <SelectContent>{hours.map(h => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
      </Select>
      <span className="font-semibold">:</span>
      <Select value={startMin} onValueChange={onStartMin} disabled={disabled}>
        <SelectTrigger className="w-[68px]"><SelectValue /></SelectTrigger>
        <SelectContent>{minutes.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
      </Select>
      <span className="mx-1 text-muted-foreground">－</span>
      <Select value={endHr} onValueChange={onEndHr} disabled={disabled}>
        <SelectTrigger className="w-[68px]"><SelectValue /></SelectTrigger>
        <SelectContent>{hours.map(h => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
      </Select>
      <span className="font-semibold">:</span>
      <Select value={endMin} onValueChange={onEndMin} disabled={disabled}>
        <SelectTrigger className="w-[68px]"><SelectValue /></SelectTrigger>
        <SelectContent>{minutes.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* 頁面標題列 */}
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Train className="w-6 h-6" />
            自強號列車出站時間帶設定
          </h2>
          <p className="text-sm text-muted-foreground">設定自強號列車時刻與IC卡票證搭乘規則 (AG_MGNT200)</p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          {lastUpdatedTimestamp && (
            <span className="text-[14px] text-muted-foreground">最後更新：{lastUpdatedTimestamp}</span>
          )}
          <Button onClick={handleDownloadTemplate} variant="outline" size="sm" title="\u4e0b\u8f09\u56fa\u5b9a\u6642\u523b\u8a2d\u5b9a CSV \u7bc4\u672c">
            <FileDown className="w-4 h-4 mr-1" />
            下載範本
          </Button>
          <Button onClick={() => setShowImportModal(true)} variant="outline" size="sm">
            <Upload className="w-4 h-4 mr-1" />
            匯入設定
          </Button>
          <Button
            onClick={() => setShowDelayModal(true)}
            variant="outline"
            size="sm"
            disabled={!hasQueried || activeTimeTab === 'dynamic'}
            title={!hasQueried ? '請先查詢車站' : activeTimeTab === 'dynamic' ? '動態時刻模式下不適用延誤設定' : '延誤設定'}
          >
            <Clock className="w-4 h-4 mr-1" />
            延誤設定
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting || !hasQueried} title={!hasQueried ? '請先查詢車站' : undefined}>
            {isSubmitting ? (
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-1" />
            ) : (
              <Send className="w-4 h-4 mr-1" />
            )}
            {isSubmitting ? '送出中...' : '送出設定'}
          </Button>
        </div>
      </div>

      {/* 主體：左側車站+摘要 / 右側設定區 */}
      <div className="grid grid-cols-1 lg:grid-cols-[420px_1fr] gap-4 items-start">

        {/* ── 左側：車站選擇 + 設定摘要 ── */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">設定車站與目前狀態</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* 車站選擇 */}
              <div>
                <label className="block text-sm font-medium mb-1">請選擇車站：</label>
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <StationInput
                      value={selectedStation}
                      onChange={setSelectedStation}
                      placeholder="請輸入車站名稱或代碼"
                    />
                  </div>
                  <Button
                    size="sm"
                    onClick={handleQueryStation}
                    disabled={isQueryLoading}
                    className="h-9 w-9 p-0 shrink-0"
                    title="查詢車站設定"
                  >
                    {isQueryLoading ? (
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                  </Button>
                </div>
                {hasQueried && savedApiData && (
                  <p className="text-[14px] text-green-600 mt-1 flex items-center gap-1">
                    <Database className="w-3 h-3" />
                    已載入資料庫設定
                  </p>
                )}
              </div>

              {/* 設定結果摘要 */}
              <div className="border rounded-lg p-3 bg-muted/30 space-y-2">
                <div className="text-sm font-semibold border-b pb-2 mb-2">當前設定結果摘要</div>

                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">車站</span>
                  <Badge variant={selectedStation ? 'default' : 'secondary'} className={selectedStation ? 'bg-green-600 hover:bg-green-700' : ''}>
                    {selectedStation ? (selectedStation.includes('-') ? selectedStation.split('-')[1] : selectedStation) : '尚未選擇'}
                  </Badge>
                </div>

                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">自強號收費功能</span>
                  <Badge variant={icCardEnabled ? 'default' : 'secondary'} className={icCardEnabled ? 'bg-green-600 hover:bg-green-700' : ''}>
                    {icCardEnabled ? '啟用中' : '不啟用'}
                  </Badge>
                </div>

                {icCardEnabled && (
                  <>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">超距處理</span>
                      <Badge variant="outline" className={overLimitOption === 'station' ? 'border-orange-400 text-orange-600' : 'border-purple-400 text-purple-600'}>
                        {overLimitOption === 'station' ? '站務處理' : '里程計費'}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">里程上限</span>
                      <span className="font-semibold">{mileageLimit} 公里</span>
                    </div>
                  </>
                )}

                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">時刻模式</span>
                  {icCardEnabled ? (
                    <Badge variant="default" className={activeTimeTab === 'dynamic' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-yellow-500 hover:bg-yellow-600 text-white'}>
                      {activeTimeTab === 'dynamic' ? '動態時刻' : '固定時刻'}
                    </Badge>
                  ) : (
                    <Badge variant="secondary">無</Badge>
                  )}
                </div>

                {icCardEnabled && (
                  <div className="border-t pt-2 mt-1 space-y-1">
                    {activeTimeTab === 'dynamic' ? (
                      <>
                        <div className="text-[14px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1"><ArrowDownRight className="w-3 h-3" /> 順行時間帶：</span>
                          <span className="font-semibold text-foreground ml-1">{getDownstreamTimeText()}</span>
                        </div>
                        <div className="text-[14px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1"><ArrowUpLeft className="w-3 h-3" /> 逆行時間帶：</span>
                          <span className="font-semibold text-foreground ml-1">{getUpstreamTimeText()}</span>
                        </div>
                      </>
                    ) : (
                      <div className="text-[14px] space-y-1">
                        {enabledFixedItems.length > 0 ? (
                          enabledFixedItems.map(item => (
                            <div key={item.id} className="flex items-center gap-1">
                              <Badge variant="outline" className={item.direction === '順行' ? 'border-blue-500 text-blue-600 text-[14px] px-1 py-0' : 'border-cyan-500 text-cyan-600 text-[14px] px-1 py-0'}>
                                {item.direction}
                              </Badge>
                              <span className="text-muted-foreground">{item.startTime}-{item.endTime} {item.trainNo}次 [{item.mode === 'weekday' ? '週期' : '日期'}]</span>
                              {item.source === 'saved' && (
                                <span title="已儲存"><Database className="w-3 h-3 text-green-500 shrink-0" /></span>
                              )}
                              {item.source === 'local' && (
                                <span title="當次新增"><Pencil className="w-3 h-3 text-orange-500 shrink-0" /></span>
                              )}
                            </div>
                          ))
                        ) : (
                          <span className="text-red-500">尚未勾選車次項目</span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 延誤設定摘要 */}
                {delaySummary && (
                  <div className="flex items-start justify-between gap-2 mt-2 p-2 bg-yellow-50 border border-yellow-300 rounded text-[14px] text-yellow-800">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                      <span>延誤 {delaySummary.minutes} 分鐘 ({delaySummary.range})</span>
                    </div>
                    <button
                      onClick={() => setDelaySummary(null)}
                      className="text-yellow-600 hover:text-red-600 shrink-0 leading-none"
                      title="移除延誤設定"
                    >✕</button>
                  </div>
                )}
              </div>

              {/* 資料庫已儲存設定（API 回傳的原始資料） */}
              {hasQueried && savedApiData && (
                <div className="border rounded-lg p-3 bg-blue-50/50 border-blue-200 space-y-2">
                  <div className="text-sm font-semibold border-b border-blue-200 pb-2 mb-2 flex items-center gap-1 text-blue-700">
                    <Database className="w-4 h-4" />
                    資料庫已儲存設定
                  </div>

                  {(() => {
                    const isEnabled = savedApiData.status === '1' || savedApiData.status === '2';
                    const scheduleModeLabel =
                      savedApiData.scheduleMode === '0' ? '動態時刻' :
                      savedApiData.scheduleMode === '1' ? '固定時刻' : '無';
                    return (
                      <>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">自強號收費功能</span>
                          <Badge variant={isEnabled ? 'default' : 'secondary'}
                            className={isEnabled ? 'bg-green-600 hover:bg-green-700' : ''}>
                            {isEnabled ? '啟用中' : '不啟用'}
                          </Badge>
                        </div>

                        {isEnabled && (
                          <>
                            <div className="flex items-center justify-between text-sm">
                              <span className="text-muted-foreground">超距處理</span>
                              <Badge variant="outline" className={savedApiData.status === '1' ? 'border-orange-400 text-orange-600' : 'border-purple-400 text-purple-600'}>
                                {savedApiData.status === '1' ? '站務處理' : '里程計費'}
                              </Badge>
                            </div>
                            <div className="flex items-center justify-between text-sm">
                              <span className="text-muted-foreground">里程上限</span>
                              <span className="font-semibold">{savedApiData.paramValue} 公里</span>
                            </div>
                          </>
                        )}

                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">時刻模式</span>
                          <Badge variant="default"
                            className={
                              savedApiData.scheduleMode === '0' ? 'bg-blue-600 hover:bg-blue-700' :
                              savedApiData.scheduleMode === '1' ? 'bg-yellow-500 hover:bg-yellow-600 text-white' :
                              ''
                            }
                            {...(savedApiData.scheduleMode === null ? { variant: 'secondary' as const } : {})}
                          >
                            {scheduleModeLabel}
                          </Badge>
                        </div>
                      </>
                    );
                  })()}

                  {savedApiData.timeSlots.length > 0 && (
                    <div className="border-t border-blue-200 pt-2 mt-1 space-y-1">
                      <div className="text-[14px] font-medium text-blue-600 mb-1">已儲存時間帶：</div>
                      {savedApiData.timeSlots
                        .filter(slot => {
                          const isDynamic = slot.trainNo === 'dynamic' && slot.timeSlotMode === 'd';
                          // 動態時刻：僅顯示 effectiveStatus='1'；固定時刻：全部顯示（含未啟用）
                          return !isDynamic || slot.effectiveStatus === '1';
                        })
                        .map((slot, idx) => {
                        const isDynamic = slot.trainNo === 'dynamic' && slot.timeSlotMode === 'd';
                        const direction = slot.trainDirection === '2' ? '順行' : '逆行';
                        const startTime = formatApiTime(slot.timeSlotStartTime);
                        const endTime = formatApiTime(slot.timeSlotEndTime);
                        const modeLabel = isDynamic ? '動態時刻' : (slot.timeSlotMode === 'W' ? '週期' : '日期');
                        const isInactive = !isDynamic && slot.effectiveStatus === '0';

                        return (
                          <div key={idx} className={`text-[14px] flex items-center gap-1 ${isInactive ? 'text-blue-400 opacity-70' : 'text-blue-800'}`}>
                            <Badge variant="outline" className={direction === '順行'
                              ? 'border-blue-400 text-blue-600 text-[14px] px-1 py-0'
                              : 'border-cyan-400 text-cyan-600 text-[14px] px-1 py-0'}>
                              {direction}
                            </Badge>
                            <span>
                              {startTime}-{endTime}
                              {!isDynamic && ` ${slot.trainNo}次`}
                              {' '}[{modeLabel}]
                              {slot.timeSlotMode === 'W' && ` 星期${slot.timeSlotValue}`}
                              {slot.timeSlotMode === 'D' && ` ${formatApiDate(slot.timeSlotValue)}`}
                              {isInactive && <span className="ml-1 text-gray-400">(未啟用)</span>}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {savedApiData.timeSlots.length === 0 && (
                    <p className="text-[14px] text-blue-500">尚無已儲存的時間帶資料</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ── 右側：IC 卡設定 + 時刻設定 ── */}
        <div className={`space-y-4${!hasQueried ? ' opacity-50 pointer-events-none select-none' : ''}`}>

          {/* IC 卡票證搭乘設定 */}
          <Card>
            <CardHeader className="pb-2 bg-blue-600 text-white rounded-t-lg">
              <CardTitle className="text-base">依自強號列車收費設定</CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3">
              <div className="flex gap-2">
                <Button
                  variant={icCardEnabled ? 'default' : 'outline'}
                  className={icCardEnabled ? 'bg-green-600 hover:bg-green-700 border-green-600' : ''}
                  onClick={() => {
                    setIcCardEnabled(true);
                    // 啟用時將 API 回傳的 paramValue 寫入里程上限
                    setMileageLimit(savedParamValue);
                  }}
                  size="sm"
                >
                  啟用功能
                </Button>
                <Button
                  variant={!icCardEnabled ? 'default' : 'outline'}
                  className={!icCardEnabled ? 'bg-red-600 hover:bg-red-700 border-red-600' : ''}
                  onClick={() => setIcCardEnabled(false)}
                  size="sm"
                >
                  不啟用
                </Button>
              </div>

              {icCardEnabled && (
                <div className="p-3 rounded-lg bg-cyan-50 border border-cyan-200 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap text-sm">
                    <span>乘車超過</span>
                    <span className="inline-flex items-center justify-center w-16 h-7 rounded-md border bg-muted text-sm font-semibold text-muted-foreground select-none">
                      {mileageLimit}
                    </span>
                    <span>公里：</span>
                  </div>
                  <div className="space-y-1">
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="radio"
                        name="over-limit"
                        checked={overLimitOption === 'station'}
                        onChange={() => setOverLimitOption('station')}
                        className="accent-blue-600"
                      />
                      站務處理（普悠瑪、太魯閣、自強3000）
                    </label>
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="radio"
                        name="over-limit"
                        checked={overLimitOption === 'mileage'}
                        onChange={() => setOverLimitOption('mileage')}
                        className="accent-blue-600"
                      />
                      里程計費
                    </label>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 時刻設定區（IC 啟用時解鎖） */}
          <div className={!icCardEnabled ? 'opacity-50 pointer-events-none select-none' : ''}>
            <Card>
              <CardContent className="pt-4">
                <Tabs value={activeTimeTab} onValueChange={setActiveTimeTab}>
                  <TabsList className="mb-4">
                    <TabsTrigger value="dynamic" className="font-semibold">動態時刻設定</TabsTrigger>
                    <TabsTrigger value="fixed" className="font-semibold">固定時刻設定</TabsTrigger>
                  </TabsList>

                  {/* ── 動態時刻設定 ── */}
                  <TabsContent value="dynamic">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                      {/* 順行時間帶 */}
                      <div className="space-y-3 border-r pr-4 md:pr-4">
                        <h3 className="text-sm font-semibold flex items-center gap-1">
                          <ArrowDownRight className="w-4 h-4 text-blue-600" />
                          順行時間帶
                        </h3>
                        <TimeRangeSelect
                          startHr={downstreamStartHr} startMin={downstreamStartMin}
                          endHr={downstreamEndHr} endMin={downstreamEndMin}
                          onStartHr={setDownstreamStartHr} onStartMin={setDownstreamStartMin}
                          onEndHr={setDownstreamEndHr} onEndMin={setDownstreamEndMin}
                        />
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" className="text-green-700 border-green-400 hover:bg-green-50"
                            onClick={() => handleAutoGen(setDownstreamStartHr, setDownstreamStartMin, setDownstreamEndHr, setDownstreamEndMin)}>
                            自動產生
                          </Button>
                          <Button size="sm" variant="outline"
                            onClick={() => handleClear(setDownstreamStartHr, setDownstreamStartMin, setDownstreamEndHr, setDownstreamEndMin)}>
                            清除
                          </Button>
                        </div>
                      </div>

                      {/* 逆行時間帶 */}
                      <div className="space-y-3">
                        <h3 className="text-sm font-semibold flex items-center gap-1">
                          <ArrowUpLeft className="w-4 h-4 text-cyan-600" />
                          逆行時間帶
                        </h3>
                        <TimeRangeSelect
                          startHr={upstreamStartHr} startMin={upstreamStartMin}
                          endHr={upstreamEndHr} endMin={upstreamEndMin}
                          onStartHr={setUpstreamStartHr} onStartMin={setUpstreamStartMin}
                          onEndHr={setUpstreamEndHr} onEndMin={setUpstreamEndMin}
                        />
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" className="text-green-700 border-green-400 hover:bg-green-50"
                            onClick={() => handleAutoGen(setUpstreamStartHr, setUpstreamStartMin, setUpstreamEndHr, setUpstreamEndMin)}>
                            自動產生
                          </Button>
                          <Button size="sm" variant="outline"
                            onClick={() => handleClear(setUpstreamStartHr, setUpstreamStartMin, setUpstreamEndHr, setUpstreamEndMin)}>
                            清除
                          </Button>
                        </div>
                      </div>
                    </div>
                  </TabsContent>

                  {/* ── 固定時刻設定 ── */}
                  <TabsContent value="fixed" className="space-y-4">
                    {/* 新增表單 */}
                    <div className="border rounded-lg p-3 bg-muted/20 space-y-3">
                      {/* 車次 + 模式 */}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-semibold mb-1 block">車次</label>
                          <Input
                            value={fixTrainNo}
                            onChange={e => setFixTrainNo(e.target.value)}
                            placeholder="例如：272"
                            className="h-8 text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold mb-1 block">模式選擇</label>
                          <div className="flex gap-2">
                            <Button size="sm" variant={fixMode === 'weekday' ? 'default' : 'outline'} onClick={() => setFixMode('weekday')} className="flex-1 text-xs h-8">
                              週期模式
                            </Button>
                            <Button size="sm" variant={fixMode === 'date' ? 'default' : 'outline'} onClick={() => setFixMode('date')} className="flex-1 text-xs h-8">
                              日期模式
                            </Button>
                          </div>
                        </div>
                      </div>

                      {/* 週期模式：星期選擇 */}
                      {fixMode === 'weekday' && (
                        <div className="p-2 bg-muted/40 rounded">
                          <WeekdaySelector value={fixWeekdays} onChange={setFixWeekdays} />
                        </div>
                      )}

                      {/* 日期模式：日期選擇 */}
                      {fixMode === 'date' && (
                        <div>
                          <MultiDatePicker
                            value={fixDatesArr}
                            onChange={setFixDatesArr}
                            label="選擇日期（可複選）"
                            placeholder="點擊選擇日期..."
                          />
                        </div>
                      )}

                      {/* 順行 / 逆行時間帶設定 */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t">
                        <div className="space-y-1">
                          <div className="text-xs font-semibold flex items-center gap-1">
                            <ArrowDownRight className="w-3 h-3 text-blue-600" /> 順行時間帶設定
                          </div>
                          <TimeRangeSelect
                            startHr={fixDsStartHr} startMin={fixDsStartMin}
                            endHr={fixDsEndHr} endMin={fixDsEndMin}
                            onStartHr={setFixDsStartHr} onStartMin={setFixDsStartMin}
                            onEndHr={setFixDsEndHr} onEndMin={setFixDsEndMin}
                          />
                          <Button size="sm" className="w-full mt-1 bg-blue-600 hover:bg-blue-700 text-white text-xs h-8"
                            onClick={() => handleAddFixedItem('順行')}>
                            <Plus className="w-3 h-3 mr-1" /> 加入順行設定
                          </Button>
                        </div>
                        <div className="space-y-1">
                          <div className="text-xs font-semibold flex items-center gap-1">
                            <ArrowUpLeft className="w-3 h-3 text-cyan-600" /> 逆行時間帶設定
                          </div>
                          <TimeRangeSelect
                            startHr={fixUsStartHr} startMin={fixUsStartMin}
                            endHr={fixUsEndHr} endMin={fixUsEndMin}
                            onStartHr={setFixUsStartHr} onStartMin={setFixUsStartMin}
                            onEndHr={setFixUsEndHr} onEndMin={setFixUsEndMin}
                          />
                          <Button size="sm" className="w-full mt-1 bg-cyan-600 hover:bg-cyan-700 text-white text-xs h-8"
                            onClick={() => handleAddFixedItem('逆行')}>
                            <Plus className="w-3 h-3 mr-1" /> 加入逆行設定
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* 已設定清單 */}
                    <div>
                      <div className="text-sm font-semibold border-b pb-1 mb-2">已設定清單</div>
                      {fixedList.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-4">尚無設定項目{hasQueried ? '（資料庫無資料）' : ''}</p>
                      ) : (
                        <ul className="space-y-1">
                          {fixedList.map(item => (
                            <li key={item.id} className={`flex items-center gap-2 border rounded px-2 py-1.5 text-sm ${
                              item.markedForDelete
                                ? 'bg-red-50 border-red-300 opacity-70'
                                : item.source === 'saved' ? 'bg-blue-50/50 border-blue-200' : 'bg-white'
                            }`}>
                              <input
                                type="checkbox"
                                checked={item.enabled}
                                onChange={() => handleToggleFixedItem(item.id)}
                                className="accent-blue-600 w-4 h-4 shrink-0"
                                disabled={!!item.markedForDelete}
                              />
                              <Badge variant="outline" className={item.direction === '順行'
                                ? 'border-blue-500 text-blue-600 text-[14px] px-1.5 py-0 shrink-0'
                                : 'border-cyan-500 text-cyan-600 text-[14px] px-1.5 py-0 shrink-0'}>
                                {item.direction}
                              </Badge>
                              <span className={`text-[14px] flex-1 ${
                                item.markedForDelete ? 'line-through text-red-400' : 'text-muted-foreground'
                              }`}>
                                {item.startTime}-{item.endTime}　{item.trainNo}次　[{item.mode === 'weekday' ? '週期' : '日期'}]
                                {item.mode === 'date' && item.dates.length > 0 && (
                                  <span className="ml-1 text-gray-400">({item.dates.join(', ')})</span>
                                )}
                                {item.mode === 'weekday' && item.weekdays.length > 0 && item.weekdays.length < 7 && (
                                  <span className="ml-1 text-gray-400">(星期{item.weekdays.join(',')})</span>
                                )}
                              </span>
                              {item.markedForDelete ? (
                                <Badge variant="outline" className="text-[14px] px-1 py-0 border-red-400 text-red-500 shrink-0">
                                  待刪除
                                </Badge>
                              ) : item.source === 'saved' ? (
                                <Badge variant="outline" className="text-[14px] px-1 py-0 border-green-400 text-green-600 shrink-0">
                                  已儲存
                                </Badge>
                              ) : null}
                              <Button
                                size="sm"
                                variant="ghost"
                                className={`h-6 w-6 p-0 shrink-0 ${
                                  item.markedForDelete
                                    ? 'text-gray-400 hover:text-blue-500'
                                    : 'text-red-400 hover:text-red-600'
                                }`}
                                title={item.markedForDelete ? '復原' : '刪除'}
                                onClick={() => handleDeleteFixedItem(item.id)}>
                                {item.markedForDelete
                                  ? <Pencil className="w-3 h-3" />
                                  : <Trash2 className="w-3 h-3" />}
                              </Button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* ── 匯入設定 Modal ── */}
      <Dialog open={showImportModal} onOpenChange={(open) => {
        if (!open) closeImportModal();
        else setShowImportModal(true);
      }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>匯入設定</DialogTitle>
          </DialogHeader>

          {importApiResult ? (
            /* ── 結果畫面 ── */
            <div className="py-2 space-y-3">
              {/* 主訊息 */}
              <div className={`rounded-md px-4 py-3 text-sm font-medium ${
                importApiResult.data.failedRecords > 0 && importApiResult.data.successRecords === 0
                  ? 'bg-red-50 text-red-700 border border-red-200'
                  : importApiResult.data.failedRecords > 0
                  ? 'bg-yellow-50 text-yellow-700 border border-yellow-200'
                  : 'bg-green-50 text-green-700 border border-green-200'
              }`}>
                {importApiResult.message}
              </div>
              {/* 統計摘要 */}
              <div className="flex gap-4 text-sm">
                <span className="text-muted-foreground">共 <strong>{importApiResult.data.totalRecords}</strong> 筆</span>
                <span className="text-green-600">成功 <strong>{importApiResult.data.successRecords}</strong> 筆</span>
                <span className="text-red-600">失敗 <strong>{importApiResult.data.failedRecords}</strong> 筆</span>
              </div>
              {/* 明細列表 */}
              {importApiResult.data.details.length > 0 && (
                <div className="border rounded-md overflow-hidden">
                  <div className="bg-gray-50 px-3 py-2 text-xs font-semibold text-muted-foreground border-b">
                    錯誤明細
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y">
                    {importApiResult.data.details.map((d, i) => (
                      <div key={i} className="px-3 py-2 text-xs">
                        <div className="flex gap-3 text-muted-foreground mb-0.5">
                          <span>第 {d.rowNumber} 列</span>
                          {d.stationCode && <span>車站：{d.stationCode}</span>}
                          {d.trainNo && <span>車次：{d.trainNo}</span>}
                          <span className={d.status === 'Failed' ? 'text-red-500 font-medium' : 'text-green-600 font-medium'}>
                            {d.status === 'Failed' ? '失敗' : d.status === 'Success' ? '成功' : d.status}
                          </span>
                        </div>
                        <div className="text-gray-700">{d.message}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ── 上傳畫面 ── */
            <div className="py-4 space-y-4">
              <p className="text-sm text-muted-foreground">
                選擇 CSV 檔案匯入固定時刻設定（僅支援 .csv 格式）
              </p>
              <div className="space-y-2">
                <Input
                  type="file"
                  accept=".csv"
                  disabled={isUploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setImportFile(file);
                  }}
                />
                {importFile && (
                  <p className="text-xs text-muted-foreground">
                    已選擇：{importFile.name}（{(importFile.size / 1024).toFixed(1)} KB）
                  </p>
                )}
              </div>
              {isUploading && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>上傳中...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-blue-500 h-2 rounded-full transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            {importApiResult ? (
              <Button onClick={closeImportModal}>關閉</Button>
            ) : (
              <>
                <Button variant="outline" onClick={closeImportModal} disabled={isUploading}>取消</Button>
                <Button onClick={handleUploadImport} disabled={isUploading || !importFile}>
                  {isUploading ? (
                    <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-1" />上傳中...</>
                  ) : (
                    <>匯入儲存</>
                  )}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── 延誤設定 Modal ── */}
      <Dialog open={showDelayModal} onOpenChange={setShowDelayModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>延誤時間設定</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <Alert className="border-yellow-300 bg-yellow-50">
              <AlertTriangle className="w-4 h-4 text-yellow-600" />
              <AlertDescription className="text-xs text-yellow-800">
                注意：此延誤設定僅適用於「固定時刻設定」的時間帶，<strong>不包含動態時刻設定</strong>。
              </AlertDescription>
            </Alert>
            <div>
              <label className="block text-sm font-medium mb-1">
                全線延誤時間（分鐘）<span className="text-red-500 ml-1">*必填</span>
              </label>
              <Input
                type="number"
                value={delayMinutes}
                onChange={e => setDelayMinutes(e.target.value)}
                placeholder="請輸入分鐘數"
                className="w-32"
                min={1}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">
                延誤時間區間<span className="text-red-500 ml-1">*必填</span>
              </label>
              <TimeRangeSelect
                startHr={delayStartHr} startMin={delayStartMin}
                endHr={delayEndHr} endMin={delayEndMin}
                onStartHr={setDelayStartHr} onStartMin={setDelayStartMin}
                onEndHr={setDelayEndHr} onEndMin={setDelayEndMin}
              />
              <p className="text-xs text-muted-foreground mt-1">開始與結束時間不可同時為 00:00</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDelayModal(false)}>取消</Button>
            <Button onClick={handleSaveDelay}>儲存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}