import path from 'node:path';
import type { CalendarBooking } from '../../../shared/calendar.js';
import { readJson, writeJson } from '../../core/json-file.js';

/** 本地预览日历：<dataDir>/local-calendar.json */
export class LocalBookingStore {
  private readonly filePath: string;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'local-calendar.json');
  }

  load(): CalendarBooking[] {
    const items = readJson<CalendarBooking[]>(this.filePath, []);
    return Array.isArray(items) ? items : [];
  }

  save(items: CalendarBooking[]): void {
    writeJson(this.filePath, items);
  }
}
