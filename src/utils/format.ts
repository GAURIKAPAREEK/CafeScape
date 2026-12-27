import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatDateShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const IST_WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

interface RawDaySchedule {
  open?: string;
  close?: string;
  closed?: boolean;
}

/**
 * Derive open/closed status and closing time in IST (Asia/Kolkata) from weekly opening_hours JSONB.
 */
export function deriveOpenStatusIST(
  openingHours: Record<string, unknown> | null | undefined
): { openUntil: string; isOpenNow: boolean } {
  if (!openingHours || typeof openingHours !== 'object') {
    return { openUntil: 'Hours unavailable', isOpenNow: false };
  }

  const now = new Date();
  const istParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const weekdayShort = istParts.find((p) => p.type === 'weekday')?.value.toLowerCase() ?? '';
  const hour = istParts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = istParts.find((p) => p.type === 'minute')?.value ?? '00';
  const nowHHMM = `${hour === '24' ? '00' : hour}:${minute}`;
  const dayKey = IST_WEEKDAYS.find((d) => d.startsWith(weekdayShort.slice(0, 3))) ?? 'monday';

  const dayCfg = openingHours[dayKey] as RawDaySchedule | undefined;
  if (!dayCfg || typeof dayCfg !== 'object') {
    const legacyCloses = typeof openingHours.closes === 'string' ? openingHours.closes.trim() : '';
    return legacyCloses
      ? { openUntil: legacyCloses, isOpenNow: true }
      : { openUntil: 'Hours unavailable', isOpenNow: false };
  }

  if (dayCfg.closed) {
    return { openUntil: 'Closed today', isOpenNow: false };
  }

  const openS = typeof dayCfg.open === 'string' ? dayCfg.open.trim() : '';
  const closeS = typeof dayCfg.close === 'string' ? dayCfg.close.trim() : '';
  if (!openS || !closeS) {
    return { openUntil: 'Hours unavailable', isOpenNow: false };
  }

  const isOpenNow =
    closeS >= openS ? nowHHMM >= openS && nowHHMM < closeS : nowHHMM >= openS || nowHHMM < closeS;
  return { openUntil: closeS, isOpenNow };
}
