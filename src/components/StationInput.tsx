import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { List, Check, ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Popover,
  PopoverContent,
  PopoverTrigger } from
'@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useStationData } from '@/hooks/useStationData';

/**
 * 車站資料介面
 */
export interface Station {
  code: string; // 車站代碼 (例: "1000")
  name: string; // 車站名稱 (例: "臺北")
  label: string; // 完整標籤 (例: "1000-臺北")
  city?: string; // 縣市 (例: "臺北市")
  lat?: number; // 緯度 (從 tra-station-data 新增)
  lng?: number; // 經度 (從 tra-station-data 新增)
}

/**
 * ⚠️ 已移除：舊的硬編碼支線車站資料
 * 
 * 支線車站資料現已改用 tra-station-data JSON 檔案載入 (透過 useStationData hook)
 * 支線對照表定義在 src/hooks/useStationData.ts 的 branchLineStationIds
 * 
 * @deprecated 請使用 useStationData() hook 載入 BRANCH_STATIONS
 */

/**
 * StationInput 元件 Props
 */
export interface StationInputProps {
  /** 目前選中的車站代碼 */
  value?: string;

  /** 值變更回呼 (回傳 code-name 格式) */
  onChange?: (value: string) => void;

  /** 車站選擇回呼 (回傳完整 Station 物件) */
  onPick?: (station: Station) => void;

  /** 多選模式：選中的車站代碼陣列 */
  multiValue?: string[];

  /** 多選模式：值變更回呼 (回傳車站代碼陣列) */
  onMultiChange?: (values: string[]) => void;

  /** 多選模式：車站選擇回呼 (回傳完整 Station 物件陣列) */
  onMultiPick?: (stations: Station[]) => void;

  /** 是否啟用多選模式 */
  multiple?: boolean;

  /** 車站資料陣列 (若未提供則使用內建資料) */
  stations?: Station[];

  /** 輸入框標籤 */
  label?: string;

  /** Placeholder 文字 */
  placeholder?: string;

  /** 是否顯示文字查詢按鈕 (縣市選擇) */
  showTextButton?: boolean;

  /** 自動完成最小字元數 */
  minLength?: number;

  /** 自動完成延遲 (毫秒) */
  delay?: number;

  /** 是否禁用 */
  disabled?: boolean;

  /** 自訂樣式 */
  className?: string;

  /** Input 自訂樣式 */
  inputClassName?: string;
}

/**
 * 車站輸入元件
 * 
 * 基於台鐵官網的車站選擇器重構，提供：
 * - 自動完成功能 (依車站代碼或名稱搜尋)
 * - 縣市分類選擇彈窗
 * - 鍵盤導航支援
 * - ARIA 無障礙標籤
 * 
 * @example
 * ```tsx
 * <StationInput
 *   value="1000-臺北"
 *   onChange={(val) => console.log(val)}
 *   onPick={(station) => console.log(station)}
 *   label="出發站"
 *   placeholder="請輸入車站名稱"
 *   showTextButton
 * />
 * ```
 */
export function StationInput({
  value = '',
  onChange,
  onPick,
  multiValue = [],
  onMultiChange,
  onMultiPick,
  multiple = false,
  stations,
  label,
  placeholder = '請輸入車站',
  showTextButton = true,
  minLength = 1,
  delay = 300,
  disabled = false,
  className,
  inputClassName
}: Readonly<StationInputProps>) {
  // 載入 tra-station-data 資料
  const {
    CITY_STATIONS: CITY_STATIONS_DATA,
    BRANCH_STATIONS: BRANCH_STATIONS_DATA,
    MAINLINE_STATIONS: MAINLINE_STATIONS_DATA,
    REGION_STATIONS: REGION_STATIONS_DATA,
    GRADE_STATIONS: GRADE_STATIONS_DATA,
    AXIS_STATIONS: AXIS_STATIONS_DATA
  } = useStationData();

  const [inputValue, setInputValue] = useState(value);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [isComposing, setIsComposing] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [tabMode, setTabMode] = useState<'city' | 'branch' | 'mainline' | 'region' | 'grade' | 'axis'>('city');
  const [selectedStations, setSelectedStations] = useState<Set<string>>(new Set(multiValue));

  const inputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout>>();

  // 使用內建或外部提供的車站資料
  const allStations = useMemo(() => {
    if (stations && stations.length > 0) {
      return stations;
    }
    // 將 CITY_STATIONS_DATA 展開為一維陣列
    return Object.values(CITY_STATIONS_DATA).flat();
  }, [stations, CITY_STATIONS_DATA]);

  // 同步外部 value（不要把 inputValue 加入依賴，避免無限循環）
  // 且只在真正需要同步時才更新，避免在自動完成顯示時觸發
  useEffect(() => {
    if (value !== undefined && value !== inputValue && !showSuggestions) {
      setInputValue(value);
    }
  }, [value, showSuggestions]);

  // 同步外部 multiValue（只在多選模式且內容真的改變時才更新）
  useEffect(() => {
    if (!multiple || multiValue === undefined) return;

    // 比較陣列內容是否真的改變（深度比較）
    const currentCodes = Array.from(selectedStations).sort();
    const newCodes = [...multiValue].sort();

    const hasChanged =
    currentCodes.length !== newCodes.length ||
    currentCodes.some((code, index) => code !== newCodes[index]);

    if (hasChanged) {
      setSelectedStations(new Set(multiValue));
    }
  }, [multiple, multiValue, selectedStations]);

  /**
   * 過濾建議清單
   * 依據輸入值搜尋車站代碼或名稱
   */
  const filteredStations = useMemo(() => {
    if (!inputValue || inputValue.length < minLength) return [];

    const searchTerm = inputValue.toLowerCase().trim();

    return allStations.filter((station) =>
    station.label.toLowerCase().includes(searchTerm) ||
    station.code.includes(searchTerm) ||
    station.name.includes(searchTerm)
    );
  }, [inputValue, allStations, minLength]);

  /**
   * 處理輸入變更 (含 debounce)
   */
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setInputValue(newValue);
    setSelectedIndex(-1);

    // 清除舊的 debounce timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // 延遲顯示建議
    debounceTimerRef.current = setTimeout(() => {
      if (newValue.length >= minLength && !isComposing) {
        setShowSuggestions(true);
      } else {
        setShowSuggestions(false);
      }
    }, delay);
  };

  /**
   * 選擇車站
   */
  const selectStation = (station: Station) => {
    if (multiple) {
      // 多選模式：切換選擇狀態
      const newSelected = new Set(selectedStations);
      if (newSelected.has(station.code)) {
        newSelected.delete(station.code);
      } else {
        newSelected.add(station.code);
      }
      setSelectedStations(newSelected);

      const codes = Array.from(newSelected);
      onMultiChange?.(codes);

      // 回傳完整 Station 物件陣列
      const stations = codes.
      map((code) => allStations.find((s) => s.code === code)).
      filter((s): s is Station => s !== undefined);
      onMultiPick?.(stations);
    } else {
      // 單選模式：原有邏輯
      setInputValue(station.label);
      setShowSuggestions(false);
      setSelectedIndex(-1);
      setPopoverOpen(false);
      onChange?.(station.label);
      onPick?.(station);
      inputRef.current?.blur();
    }
  };

  /**
   * 切換整個分類的選擇狀態（例如整個縣市）
   */
  const toggleCategorySelection = (categoryStations: Station[]) => {
    if (!multiple) return;

    const categoryCodes = new Set(categoryStations.map((s) => s.code));
    const allSelected = categoryStations.every((s) => selectedStations.has(s.code));

    const newSelected = new Set(selectedStations);

    if (allSelected) {
      // 全部取消選擇
      categoryCodes.forEach((code) => newSelected.delete(code));
    } else {
      // 全部選擇
      categoryCodes.forEach((code) => newSelected.add(code));
    }

    setSelectedStations(newSelected);

    const codes = Array.from(newSelected);
    onMultiChange?.(codes);

    const stations = codes.
    map((code) => allStations.find((s) => s.code === code)).
    filter((s): s is Station => s !== undefined);
    onMultiPick?.(stations);
  };

  /**
   * 清空所有選擇
   */
  const clearAllSelections = () => {
    if (!multiple) return;
    setSelectedStations(new Set());
    onMultiChange?.([]);
    onMultiPick?.([]);
  };

  /**
   * 檢查車站是否被選中
   */
  const isStationSelected = (code: string) => {
    return multiple ? selectedStations.has(code) : false;
  };

  /**
   * 處理鍵盤導航
   */
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions || filteredStations.length === 0) {
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setSelectedIndex((prev) =>
        prev < filteredStations.length - 1 ? prev + 1 : 0
        );
        break;

      case 'ArrowUp':
        e.preventDefault();
        setSelectedIndex((prev) =>
        prev > 0 ? prev - 1 : filteredStations.length - 1
        );
        break;

      case 'Enter':
        e.preventDefault();
        if (selectedIndex >= 0 && selectedIndex < filteredStations.length) {
          selectStation(filteredStations[selectedIndex]);
        } else if (filteredStations.length === 1) {
          // 自動選擇唯一結果
          selectStation(filteredStations[0]);
        }
        break;

      case 'Escape':
        e.preventDefault();
        setShowSuggestions(false);
        setSelectedIndex(-1);
        break;
    }
  };

  /**
   * 處理輸入框失焦
   */
  const handleBlur = () => {
    // 延遲關閉以允許點擊建議項目
    setTimeout(() => {
      setShowSuggestions(false);

      // 自動完成：若有唯一結果則自動填入
      if (filteredStations.length === 1 && inputValue) {
        selectStation(filteredStations[0]);
      } else if (filteredStations.length === 0 && inputValue) {
        // 無結果則清空
        setInputValue('');
        onChange?.('');
      }
    }, 200);
  };

  /**
   * 處理中文輸入法
   */
  const handleCompositionStart = () => {
    setIsComposing(true);
  };

  const handleCompositionEnd = () => {
    setIsComposing(false);
  };

  /**
   * 高亮搜尋關鍵字
   */
  const highlightMatch = (text: string, query: string) => {
    if (!query) return text;

    const regex = new RegExp(`(${query})`, 'gi');
    const parts = text.split(regex);

    return parts.map((part, index) =>
    regex.test(part) ?
    <mark key={`${text}-${index}-${part}`} className="bg-yellow-200 font-semibold">
          {part}
        </mark> :

    <span key={`${text}-${index}-${part}`}>{part}</span>

    );
  };

  /**
   * 檢查某個分類是否全部被選中
   */
  const checkCategorySelection = useCallback((
  categoryStations: Station[],
  categoryName: string,
  categoryType: string,
  tags: Array<{type: string;name: string;stations: Station[];}>,
  remainingStations: Set<string>) =>
  {
    const categoryCodes = new Set(categoryStations.map((s) => s.code));
    const allSelected = categoryStations.every((s) => selectedStations.has(s.code));
    if (allSelected && categoryStations.length > 0) {
      tags.push({ type: categoryType, name: categoryName, stations: categoryStations });
      for (const code of categoryCodes) {
        remainingStations.delete(code);
      }
    }
  }, [selectedStations]);

  /**
   * 計算已選車站對應的分類標籤（縣市/支線/主線/分區/等級/東西線）
   * 如果選中了某個分類的所有車站，就顯示該分類名稱而不是個別車站
   */
  const getSelectedCategoryTags = useMemo(() => {
    if (!multiple || selectedStations.size === 0) return null;

    const tags: Array<{type: string;name: string;stations: Station[];}> = [];
    const remainingStations = new Set(selectedStations);

    // 檢查各種分類
    for (const [city, stations] of Object.entries(CITY_STATIONS_DATA)) {
      checkCategorySelection(stations, city, 'city', tags, remainingStations);
    }

    for (const [branch, stations] of Object.entries(BRANCH_STATIONS_DATA)) {
      checkCategorySelection(stations, branch, 'branch', tags, remainingStations);
    }

    for (const [line, stations] of Object.entries(MAINLINE_STATIONS_DATA)) {
      checkCategorySelection(stations, line, 'mainline', tags, remainingStations);
    }

    for (const [region, stations] of Object.entries(REGION_STATIONS_DATA)) {
      checkCategorySelection(stations, region, 'region', tags, remainingStations);
    }

    for (const [grade, stations] of Object.entries(GRADE_STATIONS_DATA)) {
      checkCategorySelection(stations, grade, 'grade', tags, remainingStations);
    }

    for (const [axis, stations] of Object.entries(AXIS_STATIONS_DATA)) {
      checkCategorySelection(stations, axis, 'axis', tags, remainingStations);
    }

    // 剩餘的個別車站
    const individualStations = Array.from(remainingStations).
    map((code) => allStations.find((s) => s.code === code)).
    filter((s): s is Station => s !== undefined);

    return { categoryTags: tags, individualStations };
  }, [
  selectedStations,
  multiple,
  CITY_STATIONS_DATA,
  BRANCH_STATIONS_DATA,
  MAINLINE_STATIONS_DATA,
  REGION_STATIONS_DATA,
  GRADE_STATIONS_DATA,
  AXIS_STATIONS_DATA,
  allStations,
  checkCategorySelection]
  );

  // 清理 debounce timer
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  return (
    <div className={cn('relative flex flex-col gap-1', className)}>
      {/* 標籤 */}
      {label &&
      <label
        htmlFor={`station-input-${label}`}
        className="text-sm font-medium text-gray-700">

          {label}
        </label>
      }
      
      {/* 輸入框 + 按鈕群組 */}
      <div className="flex items-center gap-1">
        {/* 輸入框容器 */}
        <div className="relative flex-1">
          <Input
            ref={inputRef}
            id={`station-input-${label}`}
            type="text"
            value={inputValue}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onBlur={handleBlur}
            onFocus={() => {
              // 單選模式且已有值時，不顯示建議清單
              if (!multiple && inputValue) {
                return;
              }
              if (inputValue.length >= minLength) {
                setShowSuggestions(true);
              }
            }}
            onClick={() => {
              // 單選模式：如果已有選擇，提示用戶先清除
              if (!multiple && inputValue && showTextButton) {
                alert('如需選擇其他車站，請先點擊右側的 X 按鈕清除目前的選擇');
                return;
              }

              // 當點擊輸入框時，如果有顯示文字按鈕，則開啟 Popover（但不要重複開啟）
              if (showTextButton && !popoverOpen) {
                setPopoverOpen(true);
              } else if (!showTextButton && inputValue.length >= minLength) {
                setShowSuggestions(true);
              }
            }}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
            placeholder={placeholder}
            disabled={disabled}
            autoComplete="off"
            aria-label={label || '車站輸入'}
            aria-autocomplete="list"
            aria-controls="station-suggestions"
            aria-expanded={showSuggestions}
            className={cn(
              'h-9 text-sm',
              showTextButton && 'cursor-pointer',
              !multiple && inputValue && 'bg-gray-50 cursor-not-allowed',
              inputClassName
            )} />

          
          {/* 建議清單 */}
          {showSuggestions && filteredStations.length > 0 &&
          <div
            ref={suggestionsRef}
            id="station-suggestions"
            className={cn(
              'absolute z-50 mt-1 w-full max-h-60 overflow-y-auto',
              'bg-white border border-gray-300 rounded-md shadow-lg',
              'py-1'
            )}>

              {filteredStations.map((station, stationIndex) =>
            <button
              key={station.code}
              type="button"
              data-value={station.label}
              className={cn(
                'w-full px-3 py-2 text-sm text-left',
                'hover:bg-blue-50 transition-colors',
                stationIndex === selectedIndex && 'bg-blue-100'
              )}
              onMouseDown={(e) => {
                e.preventDefault(); // 防止 input blur
                selectStation(station);
              }}
              onMouseEnter={() => setSelectedIndex(stationIndex)}
              tabIndex={-1}>

                  {highlightMatch(station.label, inputValue)}
                </button>
            )}
            </div>
          }
        </div>
        
        {/* 縣市選擇按鈕 */}
        {showTextButton &&
        <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
            <PopoverTrigger asChild>
              <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={disabled}
              title="依縣市選擇車站"
              aria-label="依縣市選擇車站"
              className="h-9 w-9 shrink-0">

                <List className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="w-[500px] p-0 overflow-y-auto"
              align="start"
              collisionPadding={16}
              style={{ maxHeight: 'var(--radix-popover-content-available-height)' }}>

              <div className="p-4">
                {/* Tab 切換：縣市 / 主線 / 支線 /分區 / 等級 / 東西線 */}
                <div className="flex gap-1 mb-4 border-b overflow-x-auto">
                  <button
                  type="button"
                  onClick={() => {
                    setTabMode('city');
                    setSelectedCity(null);
                  }}
                  className={cn(
                    'px-3 py-2 text-xs font-medium transition-colors relative whitespace-nowrap',
                    tabMode === 'city' ?
                    'text-primary' :
                    'text-muted-foreground hover:text-foreground'
                  )}>

                    縣市
                    {tabMode === 'city' &&
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                  }
                  </button>
                  <button
                  type="button"
                  onClick={() => {
                    setTabMode('mainline');
                    setSelectedCity(null);
                  }}
                  className={cn(
                    'px-3 py-2 text-xs font-medium transition-colors relative whitespace-nowrap',
                    tabMode === 'mainline' ?
                    'text-primary' :
                    'text-muted-foreground hover:text-foreground'
                  )}>

                    主線
                    {tabMode === 'mainline' &&
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                  }
                  </button>
                  <button
                  type="button"
                  onClick={() => {
                    setTabMode('branch');
                    setSelectedCity(null);
                  }}
                  className={cn(
                    'px-3 py-2 text-xs font-medium transition-colors relative whitespace-nowrap',
                    tabMode === 'branch' ?
                    'text-primary' :
                    'text-muted-foreground hover:text-foreground'
                  )}>

                    支線
                    {tabMode === 'branch' &&
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                  }
                  </button>
                  <button
                  type="button"
                  onClick={() => {
                    setTabMode('region');
                    setSelectedCity(null);
                  }}
                  className={cn(
                    'px-3 py-2 text-xs font-medium transition-colors relative whitespace-nowrap',
                    tabMode === 'region' ?
                    'text-primary' :
                    'text-muted-foreground hover:text-foreground'
                  )}>

                    分區
                    {tabMode === 'region' &&
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                  }
                  </button>
                  <button
                  type="button"
                  onClick={() => {
                    setTabMode('grade');
                    setSelectedCity(null);
                  }}
                  className={cn(
                    'px-3 py-2 text-xs font-medium transition-colors relative whitespace-nowrap',
                    tabMode === 'grade' ?
                    'text-primary' :
                    'text-muted-foreground hover:text-foreground'
                  )}>

                    等級
                    {tabMode === 'grade' &&
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                  }
                  </button>
                  <button
                  type="button"
                  onClick={() => {
                    setTabMode('axis');
                    setSelectedCity(null);
                  }}
                  className={cn(
                    'px-3 py-2 text-xs font-medium transition-colors relative whitespace-nowrap',
                    tabMode === 'axis' ?
                    'text-primary' :
                    'text-muted-foreground hover:text-foreground'
                  )}>

                    東西線
                    {tabMode === 'axis' &&
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                  }
                  </button>
                </div>

                {/* 縣市選擇模式 */}
                {tabMode === 'city' &&
              <>
                    <div className="mb-4">
                      <h4 className="mb-3 text-sm font-semibold text-muted-foreground">
                        選擇縣市
                      </h4>
                      <div className="grid grid-cols-4 gap-2">
                        {Object.keys(CITY_STATIONS_DATA).map((city) =>
                    <Button
                      key={city}
                      variant={selectedCity === city ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedCity(city)}
                      className="justify-center text-xs"
                      type="button">

                            {city}
                          </Button>
                    )}
                      </div>
                    </div>

                    {/* 車站選擇區 */}
                    {selectedCity &&
                <ScrollArea className="h-[300px]">
                        <div>
                          <div className="mb-3 flex items-center gap-2">
                            <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedCity(null)}
                        className="text-xs p-1 h-7 hover:bg-gray-100"
                        type="button">

                              <ChevronLeft className="h-4 w-4 mr-1" />
                              返回
                            </Button>
                            <h4 className="text-sm font-semibold text-primary">
                              {selectedCity} 的車站
                            </h4>
                          </div>
                          {multiple &&
                    <div className="mb-3 flex gap-2">
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={clearAllSelections}
                        className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                        type="button">

                                取消全選
                              </Button>
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleCategorySelection(CITY_STATIONS_DATA[selectedCity])}
                        className="text-xs"
                        type="button">

                                {CITY_STATIONS_DATA[selectedCity].every((s) => isStationSelected(s.code)) ?
                        '取消全部' :
                        '全選'}
                              </Button>
                            </div>
                    }
                          <div className="grid grid-cols-3 gap-2">
                            {CITY_STATIONS_DATA[selectedCity].map((station) => {
                        const selected = isStationSelected(station.code);
                        return (
                          <Button
                            key={station.code}
                            variant={selected ? "default" : "outline"}
                            size="sm"
                            onClick={() => selectStation(station)}
                            className={cn(
                              "justify-start rounded-full px-3 h-8",
                              selected ? "text-xs bg-green-600 hover:bg-green-700 border-green-600" : "text-sm"
                            )}
                            type="button">

                                  <span className="flex items-center gap-1 truncate">
                                    {selected && <Check className="h-2.5 w-2.5 flex-shrink-0" />}
                                    <span className={selected ? "" : "font-medium"}>{station.name}</span>
                                    <span className={cn(
                                selected ? "text-[10px] text-green-100" : "text-xs text-gray-400"
                              )}>
                                      {station.code}
                                    </span>
                                  </span>
                                </Button>);

                      })}
                          </div>
                        </div>
                      </ScrollArea>
                }
                  </>
              }

                {/* 支線選擇模式 */}
                {tabMode === 'branch' &&
              <>
                    <div className="mb-4">
                      <h4 className="mb-3 text-sm font-semibold text-muted-foreground">
                        選擇支線
                      </h4>
                      <div className="grid grid-cols-3 gap-2">
                        {Object.keys(BRANCH_STATIONS_DATA).map((branch) =>
                    <Button
                      key={branch}
                      variant={selectedCity === branch ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedCity(branch)}
                      className="justify-center text-xs"
                      type="button">

                            {branch}
                          </Button>
                    )}
                      </div>
                    </div>

                    {/* 支線車站選擇區 */}
                    {selectedCity && BRANCH_STATIONS_DATA[selectedCity] &&
                <ScrollArea className="h-[300px]">
                        <div>
                          <div className="mb-3 flex items-center gap-2">
                            <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedCity(null)}
                        className="text-xs p-1 h-7 hover:bg-gray-100"
                        type="button">

                              <ChevronLeft className="h-4 w-4 mr-1" />
                              返回
                            </Button>
                            <h4 className="text-sm font-semibold text-primary">
                              {selectedCity} 的車站
                            </h4>
                          </div>
                          {multiple &&
                    <div className="mb-3 flex gap-2">
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={clearAllSelections}
                        className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                        type="button">

                                取消全選
                              </Button>
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleCategorySelection(BRANCH_STATIONS_DATA[selectedCity])}
                        className="text-xs"
                        type="button">

                                {BRANCH_STATIONS_DATA[selectedCity].every((s) => isStationSelected(s.code)) ?
                        '取消全部' :
                        '全選'}
                              </Button>
                            </div>
                    }
                          <div className="grid grid-cols-3 gap-2">
                            {BRANCH_STATIONS_DATA[selectedCity].map((station) => {
                        const selected = isStationSelected(station.code);
                        return (
                          <Button
                            key={station.code}
                            variant={selected ? "default" : "outline"}
                            size="sm"
                            onClick={() => selectStation(station)}
                            className={cn(
                              "justify-start rounded-full px-3 h-8",
                              selected ? "text-xs bg-green-600 hover:bg-green-700 border-green-600" : "text-sm"
                            )}
                            type="button">

                                  <span className="flex items-center gap-1 truncate">
                                    {selected && <Check className="h-2.5 w-2.5 flex-shrink-0" />}
                                    <span className={selected ? "" : "font-medium"}>{station.name}</span>
                                    <span className={cn(
                                selected ? "text-[10px] text-green-100" : "text-xs text-gray-400"
                              )}>
                                      {station.code}
                                    </span>
                                  </span>
                                </Button>);

                      })}
                          </div>
                        </div>
                      </ScrollArea>
                }
                  </>
              }

                {/* 主線選擇模式 */}
                {tabMode === 'mainline' &&
              <>
                    <div className="mb-4">
                      <h4 className="mb-3 text-sm font-semibold text-muted-foreground">
                        選擇主線
                      </h4>
                      <div className="grid grid-cols-3 gap-2">
                        {Object.keys(MAINLINE_STATIONS_DATA).map((line) =>
                    <Button
                      key={line}
                      variant={selectedCity === line ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedCity(line)}
                      className="justify-center text-xs"
                      type="button">

                            {line}
                          </Button>
                    )}
                      </div>
                    </div>

                    {/* 主線車站選擇區 */}
                    {selectedCity && MAINLINE_STATIONS_DATA[selectedCity] &&
                <ScrollArea className="h-[300px]">
                        <div>
                          <div className="mb-3 flex items-center gap-2">
                            <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedCity(null)}
                        className="text-xs p-1 h-7 hover:bg-gray-100"
                        type="button">

                              <ChevronLeft className="h-4 w-4 mr-1" />
                              返回
                            </Button>
                            <h4 className="text-sm font-semibold text-primary">
                              {selectedCity} 的車站
                            </h4>
                          </div>
                          {multiple &&
                    <div className="mb-3 flex gap-2">
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={clearAllSelections}
                        className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                        type="button">

                                取消全選
                              </Button>
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleCategorySelection(MAINLINE_STATIONS_DATA[selectedCity])}
                        className="text-xs"
                        type="button">

                                {MAINLINE_STATIONS_DATA[selectedCity].every((s) => isStationSelected(s.code)) ?
                        '取消全部' :
                        '全選'}
                              </Button>
                            </div>
                    }
                          <div className="grid grid-cols-3 gap-2">
                            {MAINLINE_STATIONS_DATA[selectedCity].map((station) => {
                        const selected = isStationSelected(station.code);
                        return (
                          <Button
                            key={station.code}
                            variant={selected ? "default" : "outline"}
                            size="sm"
                            onClick={() => selectStation(station)}
                            className={cn(
                              "justify-start rounded-full px-3 h-8",
                              selected ? "text-xs bg-green-600 hover:bg-green-700 border-green-600" : "text-sm"
                            )}
                            type="button">

                                  <span className="flex items-center gap-1 truncate">
                                    {selected && <Check className="h-2.5 w-2.5 flex-shrink-0" />}
                                    <span className={selected ? "" : "font-medium"}>{station.name}</span>
                                    <span className={cn(
                                selected ? "text-[10px] text-green-100" : "text-xs text-gray-400"
                              )}>
                                      {station.code}
                                    </span>
                                  </span>
                                </Button>);

                      })}
                          </div>
                        </div>
                      </ScrollArea>
                }
                  </>
              }

                {/* 分區選擇模式 */}
                {tabMode === 'region' &&
              <>
                    <div className="mb-4">
                      <h4 className="mb-3 text-sm font-semibold text-muted-foreground">
                        選擇分區
                      </h4>
                      <div className="grid grid-cols-4 gap-2">
                        {Object.keys(REGION_STATIONS_DATA).map((region) =>
                    <Button
                      key={region}
                      variant={selectedCity === region ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedCity(region)}
                      className="justify-center text-xs"
                      type="button">

                            {region}
                          </Button>
                    )}
                      </div>
                    </div>

                    {/* 分區車站選擇區 */}
                    {selectedCity && REGION_STATIONS_DATA[selectedCity] &&
                <ScrollArea className="h-[300px]">
                        <div>
                          <div className="mb-3 flex items-center gap-2">
                            <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedCity(null)}
                        className="text-xs p-1 h-7 hover:bg-gray-100"
                        type="button">

                              <ChevronLeft className="h-4 w-4 mr-1" />
                              返回
                            </Button>
                            <h4 className="text-sm font-semibold text-primary">
                              {selectedCity} 的車站
                            </h4>
                          </div>
                          {multiple &&
                    <div className="mb-3 flex gap-2">
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={clearAllSelections}
                        className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                        type="button">

                                取消全選
                              </Button>
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleCategorySelection(REGION_STATIONS_DATA[selectedCity])}
                        className="text-xs"
                        type="button">

                                {REGION_STATIONS_DATA[selectedCity].every((s) => isStationSelected(s.code)) ?
                        '取消全部' :
                        '全選'}
                              </Button>
                            </div>
                    }
                          <div className="grid grid-cols-3 gap-2">
                            {REGION_STATIONS_DATA[selectedCity].map((station) => {
                        const selected = isStationSelected(station.code);
                        return (
                          <Button
                            key={station.code}
                            variant={selected ? "default" : "outline"}
                            size="sm"
                            onClick={() => selectStation(station)}
                            className={cn(
                              "justify-start rounded-full px-3 h-8",
                              selected ? "text-xs bg-green-600 hover:bg-green-700 border-green-600" : "text-sm"
                            )}
                            type="button">

                                  <span className="flex items-center gap-1 truncate">
                                    {selected && <Check className="h-2.5 w-2.5 flex-shrink-0" />}
                                    <span className={selected ? "" : "font-medium"}>{station.name}</span>
                                    <span className={cn(
                                selected ? "text-[10px] text-green-100" : "text-xs text-gray-400"
                              )}>
                                      {station.code}
                                    </span>
                                  </span>
                                </Button>);

                      })}
                          </div>
                        </div>
                      </ScrollArea>
                }
                  </>
              }

                {/* 等級選擇模式 */}
                {tabMode === 'grade' &&
              <>
                    <div className="mb-4">
                      <h4 className="mb-3 text-sm font-semibold text-muted-foreground">
                        選擇等級
                      </h4>
                      <div className="grid grid-cols-3 gap-2">
                        {Object.keys(GRADE_STATIONS_DATA).map((grade) =>
                    <Button
                      key={grade}
                      variant={selectedCity === grade ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedCity(grade)}
                      className="justify-center text-xs"
                      type="button">

                            {grade}
                          </Button>
                    )}
                      </div>
                    </div>

                    {/* 等級車站選擇區 */}
                    {selectedCity && GRADE_STATIONS_DATA[selectedCity] &&
                <ScrollArea className="h-[300px]">
                        <div>
                          <div className="mb-3 flex items-center gap-2">
                            <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedCity(null)}
                        className="text-xs p-1 h-7 hover:bg-gray-100"
                        type="button">

                              <ChevronLeft className="h-4 w-4 mr-1" />
                              返回
                            </Button>
                            <h4 className="text-sm font-semibold text-primary">
                              {selectedCity} 的車站
                            </h4>
                          </div>
                          {multiple &&
                    <div className="mb-3 flex gap-2">
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={clearAllSelections}
                        className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                        type="button">

                                取消全選
                              </Button>
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleCategorySelection(GRADE_STATIONS_DATA[selectedCity])}
                        className="text-xs"
                        type="button">

                                {GRADE_STATIONS_DATA[selectedCity].every((s) => isStationSelected(s.code)) ?
                        '取消全部' :
                        '全選'}
                              </Button>
                            </div>
                    }
                          <div className="grid grid-cols-3 gap-2">
                            {GRADE_STATIONS_DATA[selectedCity].map((station) => {
                        const selected = isStationSelected(station.code);
                        return (
                          <Button
                            key={station.code}
                            variant={selected ? "default" : "outline"}
                            size="sm"
                            onClick={() => selectStation(station)}
                            className={cn(
                              "justify-start rounded-full px-3 h-8",
                              selected ? "text-xs bg-green-600 hover:bg-green-700 border-green-600" : "text-sm"
                            )}
                            type="button">

                                  <span className="flex items-center gap-1 truncate">
                                    {selected && <Check className="h-2.5 w-2.5 flex-shrink-0" />}
                                    <span className={selected ? "" : "font-medium"}>{station.name}</span>
                                    <span className={cn(
                                selected ? "text-[10px] text-green-100" : "text-xs text-gray-400"
                              )}>
                                      {station.code}
                                    </span>
                                  </span>
                                </Button>);

                      })}
                          </div>
                        </div>
                      </ScrollArea>
                }
                  </>
              }

                {/* 東西線選擇模式 */}
                {tabMode === 'axis' &&
              <>
                    <div className="mb-4">
                      <h4 className="mb-3 text-sm font-semibold text-muted-foreground">
                        選擇東西線
                      </h4>
                      <div className="grid grid-cols-2 gap-2">
                        {Object.keys(AXIS_STATIONS_DATA).map((axis) =>
                    <Button
                      key={axis}
                      variant={selectedCity === axis ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedCity(axis)}
                      className="justify-center text-xs"
                      type="button">

                            {axis}
                          </Button>
                    )}
                      </div>
                    </div>

                    {/* 東西線車站選擇區 */}
                    {selectedCity && AXIS_STATIONS_DATA[selectedCity] &&
                <ScrollArea className="h-[300px]">
                        <div>
                          <div className="mb-3 flex items-center gap-2">
                            <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedCity(null)}
                        className="text-xs p-1 h-7 hover:bg-gray-100"
                        type="button">

                              <ChevronLeft className="h-4 w-4 mr-1" />
                              返回
                            </Button>
                            <h4 className="text-sm font-semibold text-primary">
                              {selectedCity} 的車站
                            </h4>
                          </div>
                          {multiple &&
                    <div className="mb-3 flex gap-2">
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={clearAllSelections}
                        className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                        type="button">

                                取消全選
                              </Button>
                              <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleCategorySelection(AXIS_STATIONS_DATA[selectedCity])}
                        className="text-xs"
                        type="button">

                                {AXIS_STATIONS_DATA[selectedCity].every((s) => isStationSelected(s.code)) ?
                        '取消全部' :
                        '全選'}
                              </Button>
                            </div>
                    }
                          <div className="grid grid-cols-3 gap-2">
                            {AXIS_STATIONS_DATA[selectedCity].map((station) => {
                        const selected = isStationSelected(station.code);
                        return (
                          <Button
                            key={station.code}
                            variant={selected ? "default" : "outline"}
                            size="sm"
                            onClick={() => selectStation(station)}
                            className={cn(
                              "justify-start rounded-full px-3 h-8",
                              selected ? "text-xs bg-green-600 hover:bg-green-700 border-green-600" : "text-sm"
                            )}
                            type="button">

                                  <span className="flex items-center gap-1 truncate">
                                    {selected && <Check className="h-2.5 w-2.5 flex-shrink-0" />}
                                    <span className={selected ? "" : "font-medium"}>{station.name}</span>
                                    <span className={cn(
                                selected ? "text-[10px] text-green-100" : "text-xs text-gray-400"
                              )}>
                                      {station.code}
                                    </span>
                                  </span>
                                </Button>);

                      })}
                          </div>
                        </div>
                      </ScrollArea>
                }
                  </>
              }
              </div>
            </PopoverContent>
          </Popover>
        }
      </div>
      
      {/* 多選模式：顯示已選車站（智能合併為分類標籤） */}
      {multiple && selectedStations.size > 0 && getSelectedCategoryTags &&
      <div className="flex flex-col gap-2 p-3 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg border border-blue-200 shadow-sm">
          {/* 標題列 */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-blue-900">已選車站</span>
              <span className="inline-flex items-center px-2 py-0.5 bg-blue-600 text-white text-xs font-medium rounded-full">
                {selectedStations.size}
              </span>
            </div>
            <button
            type="button"
            onClick={clearAllSelections}
            className="text-xs text-blue-600 hover:text-blue-800 hover:underline font-medium transition-colors"
            aria-label="清空所有選擇">

              清空全部
            </button>
          </div>
          
          {/* 標籤區域 */}
          <div className="flex flex-wrap gap-1.5">
            {/* 顯示分類標籤（縣市/支線/主線/分區/等級/東西線） */}
            {getSelectedCategoryTags.categoryTags.map((tag) =>
          <span
            key={`${tag.type}-${tag.name}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-blue-600 to-blue-700 text-white text-xs font-medium rounded-full shadow-sm hover:shadow-md transition-all">

                <span className="flex items-center gap-1">
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M10 3.5a1.5 1.5 0 013 0V4a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-.5a1.5 1.5 0 000 3h.5a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-.5a1.5 1.5 0 00-3 0v.5a1 1 0 01-1 1H6a1 1 0 01-1-1v-3a1 1 0 00-1-1h-.5a1.5 1.5 0 010-3H4a1 1 0 001-1V6a1 1 0 011-1h3a1 1 0 001-1v-.5z" />
                  </svg>
                  {tag.name}
                </span>
                <button
              type="button"
              onClick={() => toggleCategorySelection(tag.stations)}
              className="flex items-center justify-center w-4 h-4 hover:bg-blue-800 rounded-full transition-colors"
              aria-label={`移除 ${tag.name}`}>

                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </span>
          )}
            
            {/* 顯示個別車站 */}
            {getSelectedCategoryTags.individualStations.map((station) =>
          <span
            key={station.code}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white text-xs font-medium rounded-full shadow-sm hover:shadow-md transition-all">

                <span className="flex items-center gap-1">
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                  </svg>
                  {station.name}
                  <span className="opacity-75 text-[10px]">{station.code}</span>
                </span>
                <button
              type="button"
              onClick={() => selectStation(station)}
              className="flex items-center justify-center w-4 h-4 hover:bg-emerald-800 rounded-full transition-colors"
              aria-label={`移除 ${station.name}`}>

                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </span>
          )}
          </div>
        </div>
      }
      
      {/* 單選模式：顯示已選車站 */}
      {!multiple && inputValue &&
      <div className="flex flex-col gap-2 p-3 bg-gradient-to-r from-emerald-50 to-teal-50 rounded-lg border border-emerald-200 shadow-sm">
          {/* 標題列 */}
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-emerald-900">已選車站</span>
          </div>
          
          {/* 車站標籤 */}
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white text-xs font-medium rounded-full shadow-sm hover:shadow-md transition-all">
              <span className="flex items-center gap-1">
                <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                </svg>
                <span className="font-medium">{inputValue.split('-')[1] || inputValue}</span>
                <span className="opacity-75 text-[10px]">{inputValue.split('-')[0]}</span>
              </span>
              <button
              type="button"
              onClick={() => {
                setInputValue('');
                onChange?.('');
                onPick?.(null as any);
              }}
              className="flex items-center justify-center w-4 h-4 hover:bg-emerald-800 rounded-full transition-colors"
              aria-label="清除選擇">

                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </span>
          </div>
        </div>
      }
      
      {/* 無結果提示 */}
      {showSuggestions && filteredStations.length === 0 && inputValue.length >= minLength &&
      <div className="text-xs text-gray-500 mt-1">
          查無符合的車站
        </div>
      }
    </div>);

}

export default StationInput;