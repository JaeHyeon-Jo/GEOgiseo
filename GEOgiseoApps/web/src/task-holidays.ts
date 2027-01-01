/// <reference types="vite/client" />
import type { HolidayCalendar } from '@geogiseo/core';
import holidayData from './data/korean-holidays.json?raw';

const data = JSON.parse(holidayData) as { years: Record<string, { days: Record<string, string> }> };
export const taskHolidays: HolidayCalendar = Object.fromEntries(Object.entries(data.years).map(([year, entry]) => [year, entry.days]));
