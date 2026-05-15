import React, { useState } from 'react';
import { cn } from '@/lib/utils';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { CalendarIcon, X } from 'lucide-react';

/**
 * MultiDatePicker 元件 Props
 */
export interface MultiDatePickerProps {
  /** 已選擇的日期陣列（格式：YYYY-MM-DD） */
  value?: string[];

  /** 值變更回呼，回傳已排序的日期陣列 */
  onChange?: (dates: string[]) => void;

  /** 輸入框標籤 */
  label?: string;

  /** 未選擇時的提示文字 */
  placeholder?: string;

  /** 是否禁用 */
  disabled?: boolean;

  /** 自訂樣式 */
  className?: string;
}

// 將 "YYYY-MM-DD" 字串轉為 Date 物件（使用本地時間，避免時區偏移）
function parseLocalDate(str: string): Date | undefined {
  if (!str) return undefined;
  const parts = str.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return undefined;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

// 將 Date 物件轉為 "YYYY-MM-DD" 字串
function formatDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 多日期選擇器元件
 *
 * 支援透過日曆介面一次選取多個日期，並以標籤形式顯示已選日期。
 *
 * @example
 * ```tsx
 * const [dates, setDates] = useState<string[]>([]);
 *
 * <MultiDatePicker
 *   value={dates}
 *   onChange={setDates}
 *   label="選擇日期"
 *   placeholder="請選擇一或多個日期..."
 * />
 * ```
 */
export function MultiDatePicker({
  value = [],
  onChange,
  label,
  placeholder = '請選擇日期...',
  disabled = false,
  className,
}: Readonly<MultiDatePickerProps>) {
  const [open, setOpen] = useState(false);

  // 將 string[] 轉換為 Date[] 供 Calendar 使用
  const selectedDates: Date[] = value
    .map(parseLocalDate)
    .filter((d): d is Date => d !== undefined);

  // 日曆選取變更
  const handleSelect = (dates: Date[] | undefined) => {
    if (!dates) {
      onChange?.([]);
      return;
    }
    const formatted = dates.map(formatDateStr).sort();
    onChange?.(formatted);
  };

  // 移除單一日期
  const removeDate = (dateStr: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange?.(value.filter(d => d !== dateStr));
  };

  // 清除全部
  const clearAll = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    onChange?.([]);
  };

  const sortedDates = [...value].sort();
  const triggerLabel = value.length === 0 ? placeholder : `已選 ${value.length} 個日期`;

  return (
    <div className={cn('space-y-2', className)}>
      {label && (
        <Label className="text-sm font-medium">{label}</Label>
      )}

      <div className="flex items-center gap-2">
        {/* 日曆觸發按鈕 */}
        <Popover open={open} onOpenChange={disabled ? undefined : setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                'h-9 min-w-[180px] justify-start text-sm font-normal',
                value.length === 0 && 'text-muted-foreground'
              )}
              disabled={disabled}
            >
              <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
              {triggerLabel}
            </Button>
          </PopoverTrigger>

          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="multiple"
              selected={selectedDates}
              onSelect={handleSelect}
              initialFocus
            />
            {/* 底部工具列 */}
            <div className="flex items-center justify-between px-3 pb-3 pt-2 border-t">
              <span className="text-xs text-muted-foreground">
                已選 <strong>{value.length}</strong> 個日期
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-red-500 hover:text-red-700 hover:bg-red-50"
                onClick={clearAll}
                disabled={value.length === 0}
              >
                清除全部
              </Button>
            </div>
          </PopoverContent>
        </Popover>

        {/* 快速清除全部按鈕 */}
        {value.length > 0 && !disabled && (
          <Button
            variant="ghost"
            size="sm"
            className="h-9 w-9 p-0 text-muted-foreground hover:text-red-500"
            onClick={clearAll}
            title="清除所有日期"
          >
            <X className="w-4 h-4" />
          </Button>
        )}
      </div>

      {/* 已選日期標籤列表 */}
      {sortedDates.length > 0 && (
        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto rounded-md border bg-muted/20 p-2">
          {sortedDates.map(dateStr => (
            <Badge
              key={dateStr}
              variant="secondary"
              className="text-xs gap-1 pr-1 cursor-default select-none"
            >
              {dateStr}
              {!disabled && (
                <button
                  type="button"
                  className="ml-0.5 rounded-full p-0.5 hover:bg-muted-foreground/25 transition-colors"
                  onClick={(e) => removeDate(dateStr, e)}
                  aria-label={`移除 ${dateStr}`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

export default MultiDatePicker;
