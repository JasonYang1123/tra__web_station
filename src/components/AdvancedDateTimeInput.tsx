import React, { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Calendar } from '@/components/ui/calendar';
import { CalendarIcon, ChevronUp, ChevronDown } from 'lucide-react';

/**
 * 元件模式
 */
export type DateTimeMode = 'date' | 'time' | 'datetime';

/**
 * 時間格式類型
 */
export type TimeFormat = '12' | '24';

/**
 * 日期快速選擇預設值類型
 */
export type DateQuickSelectType =
'today' // 今天
| 'yesterday' // 昨天
| 'tomorrow' // 明天
| 'week-ago' // 一週前
| 'month-ago' // 一個月前
| 'year-start' // 今年第一天
| 'year-end' // 今年最後一天
| 'custom'; // 自訂日期

/**
 * 時間快速選擇預設值類型
 */
export type TimeQuickSelectType =
'midnight' // 00:00
| 'now' // 現在的時間
| 'now-hour' // 現在整點
| 'before-15' // 15分鐘前
| 'before-30' // 30分鐘前
| 'before-60' // 1小時前
| 'custom'; // 自訂時間

/**
 * 日期時間快速選擇預設值類型
 */
export type DateTimeQuickSelectType =
'midnight-today' // 今天 00:00
| 'now' // 現在的日期時間
| 'now-hour' // 現在整點
| 'before-15' // 15分鐘前
| 'before-30' // 30分鐘前
| 'before-60' // 1小時前
| 'yesterday' // 1天前（相同時間）
| 'yesterday-midnight' // 昨天 00:00
| 'custom'; // 自訂日期時間

/**
 * AdvancedDateTimeInput 元件 Props
 */
export interface AdvancedDateTimeInputProps {
  /** 元件模式：date (僅日期), time (僅時間), datetime (日期時間組合) */
  mode?: DateTimeMode;

  /** 目前選中的值 (格式依 mode 而定: date='YYYY-MM-DD', time='HH:MM', datetime='YYYY-MM-DDTHH:MM') */
  value?: string;

  /** 值變更回呼 */
  onChange?: (value: string) => void;

  /** 輸入框標籤 */
  label?: string;

  /** 是否禁用 */
  disabled?: boolean;

  /** 預設時間格式 (12/24小時制) - 僅適用於 time 和 datetime 模式 */
  defaultFormat?: TimeFormat;

  /** 是否顯示快速選擇選項 */
  showQuickSelect?: boolean;

  /** 預設快速選擇類型 (依 mode 而定) */
  defaultQuickSelect?: DateQuickSelectType | TimeQuickSelectType | DateTimeQuickSelectType;

  /** 最小日期 (YYYY-MM-DD) - 僅適用於 date 和 datetime 模式 */
  minDate?: string;

  /** 最大日期 (YYYY-MM-DD) - 僅適用於 date 和 datetime 模式 */
  maxDate?: string;

  /** 最小日期時間 (YYYY-MM-DDTHH:MM) - 僅適用於 datetime 模式 */
  minDateTime?: string;

  /** 最大日期時間 (YYYY-MM-DDTHH:MM) - 僅適用於 datetime 模式 */
  maxDateTime?: string;

  /** 自訂樣式 */
  className?: string;
}

/**
 * 進階日期時間輸入元件
 * 
 * 功能特色：
 * - 支援三種模式：date (僅日期)、time (僅時間)、datetime (日期時間組合)
 * - 整合日期選擇器和時間選擇器
 * - 支援 12/24 小時制切換
 * - 快速預設選項（依模式提供不同選項）
 * - 上午/下午快速切換（12小時制）
 * - 日期使用 Calendar 元件
 * - 時間使用下拉選單和微調按鈕
 * 
 * @example
 * ```tsx
 * // 僅日期
 * <AdvancedDateTimeInput
 *   mode="date"
 *   value={startDate}
 *   onChange={setStartDate}
 *   label="日期(起)"
 *   showQuickSelect
 * />
 * 
 * // 僅時間
 * <AdvancedDateTimeInput
 *   mode="time"
 *   value={startTime}
 *   onChange={setStartTime}
 *   label="時間(起)"
 *   showQuickSelect
 *   defaultFormat="24"
 * />
 * 
 * // 日期時間組合
 * <AdvancedDateTimeInput
 *   mode="datetime"
 *   value={startDateTime}
 *   onChange={setStartDateTime}
 *   label="日期時間(起)"
 *   showQuickSelect
 *   defaultFormat="24"
 * />
 * ```
 */
export function AdvancedDateTimeInput({
  mode = 'datetime',
  value = '',
  onChange,
  label,
  disabled = false,
  defaultFormat = '24',
  showQuickSelect = true,
  defaultQuickSelect = 'custom',
  minDate,
  maxDate,
  minDateTime,
  maxDateTime,
  className
}: Readonly<AdvancedDateTimeInputProps>) {
  const [isOpen, setIsOpen] = useState(false);
  const [timeFormat, setTimeFormat] = useState<TimeFormat>(defaultFormat);
  const [quickSelect, setQuickSelect] = useState<DateQuickSelectType | TimeQuickSelectType | DateTimeQuickSelectType>(defaultQuickSelect as any);

  // 解析值（根據 mode 解析不同格式）
  const parseValue = (valueStr: string): {date: Date;hour: number;minute: number;} => {
    const now = new Date();

    if (!valueStr) {
      // 當值為空時，初始化分鐘為 0（確保在選項列表中）
      return {
        date: now,
        hour: mode === 'date' ? 0 : now.getHours(),
        minute: 0 // 修改：無論哪種模式，初始分鐘都設為 00
      };
    }

    if (mode === 'date') {
      // 日期模式：YYYY-MM-DD
      const date = new Date(valueStr + 'T00:00:00');
      return { date, hour: 0, minute: 0 };
    } else if (mode === 'time') {
      // 時間模式：HH:MM
      const [hourStr, minuteStr] = valueStr.split(':');
      return {
        date: now,
        hour: Number.parseInt(hourStr, 10) || 0,
        minute: Number.parseInt(minuteStr, 10) || 0
      };
    } else {
      // 日期時間模式：YYYY-MM-DDTHH:MM
      const dateTime = new Date(valueStr);
      return {
        date: dateTime,
        hour: dateTime.getHours(),
        minute: dateTime.getMinutes()
      };
    }
  };

  const { date: currentDate, hour: currentHour, minute: currentMinute } = parseValue(value);
  const [selectedDate, setSelectedDate] = useState<Date>(currentDate);
  const [selectedHour, setSelectedHour] = useState(currentHour);
  const [selectedMinute, setSelectedMinute] = useState(currentMinute);
  const [period, setPeriod] = useState<'AM' | 'PM'>(currentHour < 12 ? 'AM' : 'PM');

  // 同步外部 value
  useEffect(() => {
    const { date, hour, minute } = parseValue(value);
    setSelectedDate(date);
    setSelectedHour(hour);
    setSelectedMinute(minute);
    setPeriod(hour < 12 ? 'AM' : 'PM');
  }, [value, mode]);

  // 套用快速選擇（根據 mode 處理不同類型）
  const applyQuickSelect = (type: string) => {
    setQuickSelect(type as any);
    const now = new Date();
    let targetDate = new Date();
    let hour = selectedHour;
    let minute = selectedMinute;

    if (mode === 'date') {
      // 日期模式的快速選擇
      switch (type as DateQuickSelectType) {
        case 'today':
          targetDate = new Date();
          break;
        case 'yesterday':
          targetDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
          break;
        case 'tomorrow':
          targetDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);
          break;
        case 'week-ago':
          targetDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          break;
        case 'month-ago':
          targetDate = new Date(now);
          targetDate.setMonth(targetDate.getMonth() - 1);
          break;
        case 'year-start':
          targetDate = new Date(now.getFullYear(), 0, 1);
          break;
        case 'year-end':
          targetDate = new Date(now.getFullYear(), 11, 31);
          break;
        case 'custom':
        default:
          return;
      }
    } else if (mode === 'time') {
      // 時間模式的快速選擇
      switch (type as TimeQuickSelectType) {
        case 'midnight':
          hour = 0;
          minute = 0;
          break;
        case 'now':
          hour = now.getHours();
          minute = now.getMinutes();
          break;
        case 'now-hour':
          hour = now.getHours();
          minute = 0;
          break;
        case 'before-15':
          {
            const before = new Date(now.getTime() - 15 * 60 * 1000);
            hour = before.getHours();
            minute = before.getMinutes();
          }
          break;
        case 'before-30':
          {
            const before = new Date(now.getTime() - 30 * 60 * 1000);
            hour = before.getHours();
            minute = before.getMinutes();
          }
          break;
        case 'before-60':
          {
            const before = new Date(now.getTime() - 60 * 60 * 1000);
            hour = before.getHours();
            minute = before.getMinutes();
          }
          break;
        case 'custom':
        default:
          return;
      }
    } else {
      // 日期時間模式的快速選擇
      switch (type as DateTimeQuickSelectType) {
        case 'midnight-today':
          targetDate = new Date();
          targetDate.setHours(0, 0, 0, 0);
          hour = 0;
          minute = 0;
          break;
        case 'now':
          targetDate = now;
          hour = now.getHours();
          minute = now.getMinutes();
          break;
        case 'now-hour':
          targetDate = now;
          hour = now.getHours();
          minute = 0;
          break;
        case 'before-15':
          targetDate = new Date(now.getTime() - 15 * 60 * 1000);
          hour = targetDate.getHours();
          minute = targetDate.getMinutes();
          break;
        case 'before-30':
          targetDate = new Date(now.getTime() - 30 * 60 * 1000);
          hour = targetDate.getHours();
          minute = targetDate.getMinutes();
          break;
        case 'before-60':
          targetDate = new Date(now.getTime() - 60 * 60 * 1000);
          hour = targetDate.getHours();
          minute = targetDate.getMinutes();
          break;
        case 'yesterday':
          targetDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
          hour = now.getHours();
          minute = now.getMinutes();
          break;
        case 'yesterday-midnight':
          targetDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
          targetDate.setHours(0, 0, 0, 0);
          hour = 0;
          minute = 0;
          break;
        case 'custom':
        default:
          return;
      }
    }

    setSelectedDate(targetDate);
    setSelectedHour(hour);
    setSelectedMinute(minute);
    setPeriod(hour < 12 ? 'AM' : 'PM');
    updateValue(targetDate, hour, minute);
  };

  // 更新值（根據 mode 格式化輸出）
  const updateValue = (date: Date, hour: number, minute: number) => {
    if (mode === 'date') {
      // 日期模式：YYYY-MM-DD
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const formattedDate = `${year}-${month}-${day}`;
      onChange?.(formattedDate);
    } else if (mode === 'time') {
      // 時間模式：HH:MM
      const hourStr = String(hour).padStart(2, '0');
      const minuteStr = String(minute).padStart(2, '0');
      const formattedTime = `${hourStr}:${minuteStr}`;
      onChange?.(formattedTime);
    } else {
      // 日期時間模式：YYYY-MM-DDTHH:MM
      const newDate = new Date(date);
      newDate.setHours(hour, minute, 0, 0);

      const year = newDate.getFullYear();
      const month = String(newDate.getMonth() + 1).padStart(2, '0');
      const day = String(newDate.getDate()).padStart(2, '0');
      const hourStr = String(hour).padStart(2, '0');
      const minuteStr = String(minute).padStart(2, '0');

      const formattedDateTime = `${year}-${month}-${day}T${hourStr}:${minuteStr}`;
      onChange?.(formattedDateTime);
    }
  };

  // 處理日期變更
  const handleDateChange = (date: Date | undefined) => {
    if (!date) return;
    setSelectedDate(date);
    setQuickSelect('custom');
    updateValue(date, selectedHour, selectedMinute);
  };

  // 處理小時變更
  const handleHourChange = (hourStr: string) => {
    let hour = Number.parseInt(hourStr, 10);

    // 12小時制轉24小時制
    if (timeFormat === '12') {
      if (period === 'PM' && hour !== 12) {
        hour += 12;
      } else if (period === 'AM' && hour === 12) {
        hour = 0;
      }
    }

    setSelectedHour(hour);
    setQuickSelect('custom');
    updateValue(selectedDate, hour, selectedMinute);
  };

  // 處理分鐘變更
  const handleMinuteChange = (minuteStr: string) => {
    const minute = Number.parseInt(minuteStr, 10);
    setSelectedMinute(minute);
    setQuickSelect('custom');
    updateValue(selectedDate, selectedHour, minute);
  };

  // 處理上午/下午切換
  const handlePeriodChange = (newPeriod: 'AM' | 'PM') => {
    setPeriod(newPeriod);
    let newHour = selectedHour;

    if (newPeriod === 'PM' && selectedHour < 12) {
      newHour = selectedHour + 12;
    } else if (newPeriod === 'AM' && selectedHour >= 12) {
      newHour = selectedHour - 12;
    }

    setSelectedHour(newHour);
    setQuickSelect('custom');
    updateValue(selectedDate, newHour, selectedMinute);
  };

  // 格式化顯示（根據 mode 顯示不同格式）
  const getDisplayValue = () => {
    if (mode === 'date') {
      // 日期模式：YYYY-MM-DD
      return `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`;
    } else if (mode === 'time') {
      // 時間模式：HH:MM (12小時制需轉換)
      if (timeFormat === '12') {
        const display12Hour = selectedHour % 12 || 12;
        const periodStr = selectedHour < 12 ? 'AM' : 'PM';
        return `${String(display12Hour).padStart(2, '0')}:${String(selectedMinute).padStart(2, '0')} ${periodStr}`;
      }
      return `${String(selectedHour).padStart(2, '0')}:${String(selectedMinute).padStart(2, '0')}`;
    } else {
      // 日期時間模式：YYYY-MM-DD HH:MM
      const dateStr = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`;

      if (timeFormat === '12') {
        const display12Hour = selectedHour % 12 || 12;
        const periodStr = selectedHour < 12 ? 'AM' : 'PM';
        return `${dateStr} ${String(display12Hour).padStart(2, '0')}:${String(selectedMinute).padStart(2, '0')} ${periodStr}`;
      }
      return `${dateStr} ${String(selectedHour).padStart(2, '0')}:${String(selectedMinute).padStart(2, '0')}`;
    }
  };

  // 生成小時選項
  const getHourOptions = () => {
    if (timeFormat === '12') {
      return Array.from({ length: 12 }, (_, i) => i + 1);
    }
    return Array.from({ length: 24 }, (_, i) => i);
  };

  // 生成分鐘選項（每5分鐘）
  const getMinuteOptions = () => {
    return Array.from({ length: 12 }, (_, i) => i * 5);
  };

  // 獲取當前顯示的小時（12小時制需轉換）
  const getDisplayHour = () => {
    if (timeFormat === '12') {
      return selectedHour % 12 || 12;
    }
    return selectedHour;
  };

  // 增減小時
  const adjustHour = (delta: number) => {
    let newHour = (selectedHour + delta + 24) % 24;
    setSelectedHour(newHour);
    setPeriod(newHour < 12 ? 'AM' : 'PM');
    setQuickSelect('custom');
    updateValue(selectedDate, newHour, selectedMinute);
  };

  // 增減分鐘
  const adjustMinute = (delta: number) => {
    let newMinute = (selectedMinute + delta + 60) % 60;
    setSelectedMinute(newMinute);
    setQuickSelect('custom');
    updateValue(selectedDate, selectedHour, newMinute);
  };

  // 獲取佔位符文字
  const getPlaceholder = () => {
    if (mode === 'date') return '選擇日期';
    if (mode === 'time') return '選擇時間';
    return '選擇日期時間';
  };

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {/* 標籤 */}
      {label &&
      <Label className="text-sm font-medium text-gray-700">
          {label}
        </Label>
      }
      
      <div className="flex gap-2">
        {/* 日期時間選擇器 */}
        <Popover open={isOpen} onOpenChange={setIsOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                'w-full justify-start text-left font-normal',
                !value && 'text-muted-foreground'
              )}
              disabled={disabled}>

              <CalendarIcon className="mr-2 h-4 w-4" />
              {value ? getDisplayValue() : getPlaceholder()}
            </Button>
          </PopoverTrigger>
          
          <PopoverContent className="w-auto p-0" align="start">
            {mode === 'date' ?
            // 僅日期模式
            <div className="flex flex-col">
                <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={handleDateChange}
                initialFocus />

                {showQuickSelect &&
              <div className="p-4 pt-0 space-y-2 border-t">
                    <Label className="text-sm font-medium">快速選擇</Label>
                    <Select value={quickSelect as string} onValueChange={applyQuickSelect}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="today">今天</SelectItem>
                        <SelectItem value="yesterday">昨天</SelectItem>
                        <SelectItem value="tomorrow">明天</SelectItem>
                        <SelectItem value="week-ago">一週前</SelectItem>
                        <SelectItem value="month-ago">一個月前</SelectItem>
                        <SelectItem value="year-start">今年第一天</SelectItem>
                        <SelectItem value="year-end">今年最後一天</SelectItem>
                        <SelectItem value="custom">自訂日期</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
              }
              </div> :
            mode === 'time' ?
            // 僅時間模式
            <div className="p-4 space-y-4 w-80">
                {/* 時間格式切換 */}
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium">時間格式</Label>
                  <Tabs value={timeFormat} onValueChange={(v) => setTimeFormat(v as TimeFormat)}>
                    <TabsList className="grid w-full grid-cols-2">
                      <TabsTrigger value="12">12小時</TabsTrigger>
                      <TabsTrigger value="24">24小時</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>

                {/* 快速選擇 */}
                {showQuickSelect &&
              <div className="space-y-2">
                    <Label className="text-sm font-medium">快速選擇</Label>
                    <Select value={quickSelect as string} onValueChange={applyQuickSelect}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="midnight">00:00</SelectItem>
                        <SelectItem value="now">現在的時間</SelectItem>
                        <SelectItem value="now-hour">現在整點</SelectItem>
                        <SelectItem value="before-15">15分鐘前</SelectItem>
                        <SelectItem value="before-30">30分鐘前</SelectItem>
                        <SelectItem value="before-60">1小時前</SelectItem>
                        <SelectItem value="custom">自訂時間</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
              }

                {/* 時間調整器 */}
                <div className="space-y-3">
                  <Label className="text-sm font-medium">自訂時間</Label>
                  
                  <div className="flex items-center gap-2">
                    {/* 小時 */}
                    <div className="flex-1 flex flex-col items-center gap-1">
                      <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-full"
                      onClick={() => adjustHour(1)}>

                        <ChevronUp className="h-4 w-4" />
                      </Button>
                      <Select
                      value={String(getDisplayHour())}
                      onValueChange={handleHourChange}>

                        <SelectTrigger className="h-12 text-2xl font-bold">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {getHourOptions().map((h) =>
                        <SelectItem key={h} value={String(h)}>
                              {String(h).padStart(2, '0')}
                            </SelectItem>
                        )}
                        </SelectContent>
                      </Select>
                      <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-full"
                      onClick={() => adjustHour(-1)}>

                        <ChevronDown className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="text-2xl font-bold">:</div>

                    {/* 分鐘 */}
                    <div className="flex-1 flex flex-col items-center gap-1">
                      <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-full"
                      onClick={() => adjustMinute(5)}>

                        <ChevronUp className="h-4 w-4" />
                      </Button>
                      <Select
                      value={String(selectedMinute)}
                      onValueChange={handleMinuteChange}>

                        <SelectTrigger className="h-12 text-2xl font-bold">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {getMinuteOptions().map((m) =>
                        <SelectItem key={m} value={String(m)}>
                              {String(m).padStart(2, '0')}
                            </SelectItem>
                        )}
                        </SelectContent>
                      </Select>
                      <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-full"
                      onClick={() => adjustMinute(-5)}>

                        <ChevronDown className="h-4 w-4" />
                      </Button>
                    </div>

                    {/* 上午/下午（僅12小時制） */}
                    {timeFormat === '12' &&
                  <div className="flex flex-col gap-1">
                        <Button
                      size="sm"
                      variant={period === 'AM' ? 'default' : 'outline'}
                      className="h-[52px] w-16"
                      onClick={() => handlePeriodChange('AM')}>

                          上午
                        </Button>
                        <Button
                      size="sm"
                      variant={period === 'PM' ? 'default' : 'outline'}
                      className="h-[52px] w-16"
                      onClick={() => handlePeriodChange('PM')}>

                          下午
                        </Button>
                      </div>
                  }
                  </div>
                </div>

                {/* 確認按鈕 */}
                <Button
                className="w-full"
                onClick={() => setIsOpen(false)}>

                  確認
                </Button>
              </div> :

            // 日期時間組合模式
            <div className="flex">
                {/* 左側：日期選擇器 */}
                <div className="border-r">
                  <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={handleDateChange}
                  initialFocus />

                </div>
                
                {/* 右側：時間選擇器 */}
                <div className="p-4 space-y-4 w-80">
                  {/* 時間格式切換 */}
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">時間格式</Label>
                    <Tabs value={timeFormat} onValueChange={(v) => setTimeFormat(v as TimeFormat)}>
                      <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="12">12小時</TabsTrigger>
                        <TabsTrigger value="24">24小時</TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>

                  {/* 快速選擇 */}
                  {showQuickSelect &&
                <div className="space-y-2">
                      <Label className="text-sm font-medium">快速選擇</Label>
                      <Select value={quickSelect as string} onValueChange={applyQuickSelect}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="midnight-today">今天 00:00</SelectItem>
                          <SelectItem value="now">現在的日期時間</SelectItem>
                          <SelectItem value="now-hour">現在整點</SelectItem>
                          <SelectItem value="before-15">15分鐘前</SelectItem>
                          <SelectItem value="before-30">30分鐘前</SelectItem>
                          <SelectItem value="before-60">1小時前</SelectItem>
                          <SelectItem value="yesterday">1天前（相同時間）</SelectItem>
                          <SelectItem value="yesterday-midnight">昨天 00:00</SelectItem>
                          <SelectItem value="custom">自訂日期時間</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                }

                  {/* 時間調整器 */}
                  <div className="space-y-3">
                    <Label className="text-sm font-medium">自訂時間</Label>
                    
                    <div className="flex items-center gap-2">
                      {/* 小時 */}
                      <div className="flex-1 flex flex-col items-center gap-1">
                        <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-full"
                        onClick={() => adjustHour(1)}>

                          <ChevronUp className="h-4 w-4" />
                        </Button>
                        <Select
                        value={String(getDisplayHour())}
                        onValueChange={handleHourChange}>

                          <SelectTrigger className="h-12 text-2xl font-bold">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {getHourOptions().map((h) =>
                          <SelectItem key={h} value={String(h)}>
                                {String(h).padStart(2, '0')}
                              </SelectItem>
                          )}
                          </SelectContent>
                        </Select>
                        <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-full"
                        onClick={() => adjustHour(-1)}>

                          <ChevronDown className="h-4 w-4" />
                        </Button>
                      </div>

                      <div className="text-2xl font-bold">:</div>

                      {/* 分鐘 */}
                      <div className="flex-1 flex flex-col items-center gap-1">
                        <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-full"
                        onClick={() => adjustMinute(5)}>

                          <ChevronUp className="h-4 w-4" />
                        </Button>
                        <Select
                        value={String(selectedMinute)}
                        onValueChange={handleMinuteChange}>

                          <SelectTrigger className="h-12 text-2xl font-bold">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {getMinuteOptions().map((m) =>
                          <SelectItem key={m} value={String(m)}>
                                {String(m).padStart(2, '0')}
                              </SelectItem>
                          )}
                          </SelectContent>
                        </Select>
                        <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-full"
                        onClick={() => adjustMinute(-5)}>

                          <ChevronDown className="h-4 w-4" />
                        </Button>
                      </div>

                      {/* 上午/下午（僅12小時制） */}
                      {timeFormat === '12' &&
                    <div className="flex flex-col gap-1">
                          <Button
                        size="sm"
                        variant={period === 'AM' ? 'default' : 'outline'}
                        className="h-[52px] w-16"
                        onClick={() => handlePeriodChange('AM')}>

                            上午
                          </Button>
                          <Button
                        size="sm"
                        variant={period === 'PM' ? 'default' : 'outline'}
                        className="h-[52px] w-16"
                        onClick={() => handlePeriodChange('PM')}>

                            下午
                          </Button>
                        </div>
                    }
                    </div>
                  </div>

                  {/* 確認按鈕 */}
                  <Button
                  className="w-full"
                  onClick={() => setIsOpen(false)}>

                    確認
                  </Button>
                </div>
              </div>
            }
          </PopoverContent>
        </Popover>
      </div>

      {/* 顯示選擇結果 */}
      {/* {value && (
          <div className="text-xs text-gray-500">
            選擇結果：{getDisplayValue()} ({value})
          </div>
         )} */}
    </div>);

}

export default AdvancedDateTimeInput;