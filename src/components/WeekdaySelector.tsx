import React, { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

/**
 * WeekdaySelector 元件 Props
 */
export interface WeekdaySelectorProps {
  /** 目前選中的星期陣列（1-7，1代表星期一，7代表星期日） */
  value?: number[];

  /** 值變更回呼 */
  onChange?: (values: number[]) => void;

  /** 輸入框標籤 */
  label?: string;

  /** 是否禁用 */
  disabled?: boolean;

  /** 自訂樣式 */
  className?: string;
}

/**
 * 星期別選擇元件
 * 
 * 提供星期選擇功能
 * - 支援多選
 * - 全選/取消全選按鈕
 * - 預設全選
 * 
 * @example
 * ```tsx
 * <WeekdaySelector
 *   value={selectedWeekdays}
 *   onChange={setSelectedWeekdays}
 *   label="星期別"
 * />
 * ```
 */
export function WeekdaySelector({
  value = [1, 2, 3, 4, 5, 6, 7],
  onChange,
  label,
  disabled = false,
  className
}: Readonly<WeekdaySelectorProps>) {
  const [selectedDays, setSelectedDays] = useState<Set<number>>(new Set(value));

  // 同步外部 value
  useEffect(() => {
    setSelectedDays(new Set(value));
  }, [value]);

  // 星期名稱對應
  const dayNames: Record<number, string> = {
    1: '一',
    2: '二',
    3: '三',
    4: '四',
    5: '五',
    6: '六',
    7: '日'
  };

  // 切換單個星期
  const toggleDay = (day: number) => {
    const newSelected = new Set(selectedDays);
    if (newSelected.has(day)) {
      newSelected.delete(day);
    } else {
      newSelected.add(day);
    }
    setSelectedDays(newSelected);
    onChange?.(Array.from(newSelected).sort((a, b) => a - b));
  };

  // 全選/取消全選
  const toggleAll = () => {
    if (selectedDays.size === 7) {
      setSelectedDays(new Set());
      onChange?.([]);
    } else {
      const allDays = [1, 2, 3, 4, 5, 6, 7];
      setSelectedDays(new Set(allDays));
      onChange?.(allDays);
    }
  };

  // 取得顯示文字
  const getDisplayText = () => {
    if (selectedDays.size === 0) return '尚未選擇';
    return Array.from(selectedDays).
    sort((a, b) => a - b).
    map((day) => dayNames[day]).
    join(', ');
  };

  const allSelected = selectedDays.size === 7;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {/* 星期按鈕群組 */}
      <div className="flex flex-wrap gap-2">
        {[1, 2, 3, 4, 5, 6, 7].map((day) =>
        <Button
          key={day}
          type="button"
          variant={selectedDays.has(day) ? 'default' : 'outline'}
          size="sm"
          onClick={() => toggleDay(day)}
          disabled={disabled}
          className={cn(
            'min-w-[36px] h-9 text-sm',
            selectedDays.has(day) && 'bg-blue-600 hover:bg-blue-700 text-white'
          )}>

            {dayNames[day]}
          </Button>
        )}
      </div>
      
      {/* 顯示選擇結果 */}
      {/* <div className="text-xs text-gray-500">
          選擇結果：{getDisplayText()}
         </div> */}
    </div>);

}

export default WeekdaySelector;