import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { addDays, dateKey, monthCalendarCells, sameDay, startOfDay, startOfMonth, startOfWeek, toDateInputValue } from '../lib/date';
import { readError } from '../lib/todos';
import { backend } from '../lib/wails';
import type { CalendarView, Locale } from '../appTypes';
import type { Todo } from '../types';

type UseDesktopModeArgs = {
  todos: Todo[];
  locale: Locale;
  beforeChange: () => Promise<boolean>;
  afterChange: () => void;
  setError: (value: string) => void;
  unknownErrorText: string;
};

export function useDesktopMode({ todos, locale, beforeChange, afterChange, setError, unknownErrorText }: UseDesktopModeArgs) {
  const [isDesktopMode, setIsDesktopMode] = useState(false);
  const [isAlwaysOnTop, setIsAlwaysOnTop] = useState(false);
  const [isWindowChanging, setIsWindowChanging] = useState(false);
  const changingRef = useRef(false);
  const [calendarView, setCalendarView] = useState<CalendarView>('month');
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));

  useLayoutEffect(() => {
    document.body.classList.toggle('desktop-mode', isDesktopMode);
    return () => document.body.classList.remove('desktop-mode');
  }, [isDesktopMode]);

  const todosByDate = useMemo(() => {
    const grouped = new Map<string, Todo[]>();
    for (const todo of todos) {
      if (todo.isArchived || todo.isTrashed || !todo.dueDate) continue;
      const key = toDateInputValue(todo.dueDate);
      if (!key) continue;
      const items = grouped.get(key) ?? [];
      items.push(todo);
      grouped.set(key, items);
    }
    return grouped;
  }, [todos]);
  const selectedDateKey = dateKey(selectedDate);
  const dateTodos = [...(todosByDate.get(selectedDateKey) ?? [])]
    .sort((left, right) => Number(left.isCompleted) - Number(right.isCompleted));
  const fullDate = useMemo(() => new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }), [locale]);
  const calendarCells = useMemo(() => {
    const days = calendarView === 'week'
      ? Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(cursor), index))
      : monthCalendarCells(cursor);
    return days.map((day, index) => day ? {
      key: dateKey(day), day: day.getDate(), label: fullDate.format(day),
      isSelected: sameDay(day, selectedDate), isToday: sameDay(day, new Date()),
      pendingCount: (todosByDate.get(dateKey(day)) ?? []).filter((todo) => !todo.isCompleted).length,
    } : { key: `blank-${index}`, day: null, label: '', isSelected: false, isToday: false, pendingCount: 0 });
  }, [calendarView, cursor, selectedDate, todosByDate, fullDate]);
  const weekStart = startOfWeek(cursor);
  const weekdayLabels = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(addDays(weekStart, index)));

  async function changeMode(enabled: boolean) {
    if (changingRef.current) return;
    changingRef.current = true;
    setIsWindowChanging(true);
    try {
      if (!(await beforeChange())) return;
      await backend.setDesktopMode(enabled);
      setIsDesktopMode(enabled);
      setIsAlwaysOnTop(false);
      if (enabled) {
        const today = startOfDay(new Date());
        setSelectedDate(today);
        setCursor(today);
      }
      setError('');
    } catch (error) {
      setError(readError(error, unknownErrorText));
    } finally {
      afterChange();
      changingRef.current = false;
      setIsWindowChanging(false);
    }
  }

  async function toggleAlwaysOnTop() {
    if (changingRef.current) return;
    changingRef.current = true;
    setIsWindowChanging(true);
    try {
      await backend.setWindowAlwaysOnTop(!isAlwaysOnTop);
      setIsAlwaysOnTop(!isAlwaysOnTop);
      setError('');
    } catch (error) {
      setError(readError(error, unknownErrorText));
    } finally {
      changingRef.current = false;
      setIsWindowChanging(false);
    }
  }

  function selectDate(date: Date) {
    const normalized = startOfDay(date);
    setSelectedDate(normalized);
    setCursor(normalized);
  }

  function changeCalendarView(nextView: CalendarView) {
    setCalendarView(nextView);
    setCursor(selectedDate);
  }

  function shiftPeriod(offset: number) {
    setCursor((current) =>
      calendarView === 'week'
        ? addDays(current, offset * 7)
        : startOfMonth(new Date(current.getFullYear(), current.getMonth() + offset, 1)),
    );
  }

  return {
    isDesktopMode, isAlwaysOnTop, isWindowChanging, changeMode, toggleAlwaysOnTop,
    calendarView, setCalendarView: changeCalendarView,
    selectedDateKey, selectDate, dateTodos, calendarCells, weekdayLabels,
    selectedDateTitle: fullDate.format(selectedDate),
    monthLabel: new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(cursor),
    shiftMonth: shiftPeriod,
  };
}
