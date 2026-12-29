export interface RateCellSet {
  regPayWeekDayShift1: string;
  regBillWeekDayShift1: string;
  regPayWeekDayShift3: string;
  regBillWeekDayShift3: string;
  regPayWeekEndShift1: string;
  regBillWeekEndShift1: string;
  regPayWeekEndShift3: string;
  regBillWeekEndShift3: string;
}

export interface WeekendPeriodConfig {
  weekendStartDay: 'Friday' | 'Saturday' | 'Sunday';
  weekendStartShift: '1' | '2' | '3';
  weekendEndDay: 'Friday' | 'Saturday' | 'Sunday';
  weekendEndShift: '1' | '2' | '3';
}

export const rateGroupPublishingData = {
  routes: {
    rateGroupsList: '/accounting/rate-groups',
    rateGroupsNew: '/accounting/rate-groups/new',
    timecards: '/accounting/timecards',
  },
  labels: {
    publishButton: 'Publish this rate card',
    notPublishedBadge: 'Not Published',
    unpublishedChangesBadge: 'Unpublished changes',
    draftOnlyNotice:
      'Draft only — saving updates this rate card, but Orders/Timecards will not use these rates until you click Publish this rate card.',
    notPublishedTimecardNotice: '(Rate Group not published — 0.00)',
  },
  messages: {
    publishSuccess: (version: number) => `Rate card published successfully (Version v${version}).`,
    notFoundError: 'Rate Group was not found.',
  },
  api: {
    matchSourceNotPublished: 'NotPublished',
    matchSourceExact: 'Exact',
    nonExistentRateGroupId: 999999999,
  },
  orders: {
    weekdayDate: '2026-12-30', // Wednesday
    saturdayDate: '2027-01-02', // Saturday (WeekEnd under v1 Friday S3->Sunday S2; WeekDay under v2 Sunday S1->Sunday S3)
    startTime: '07:00',
    endTime: '15:00',
    expectedHoursSummary: '8.00 | 8.00',
    expectedZeroAmountsSummary: '0.00 | 0.00',
  },
  v1: {
    description: 'CTMQ-146 Initial v1 Draft',
    weekend: {
      weekendStartDay: 'Friday',
      weekendStartShift: '3',
      weekendEndDay: 'Sunday',
      weekendEndShift: '2',
    } as WeekendPeriodConfig,
    rates: {
      regPayWeekDayShift1: '45',
      regBillWeekDayShift1: '75',
      regPayWeekDayShift3: '52',
      regBillWeekDayShift3: '82',
      regPayWeekEndShift1: '55',
      regBillWeekEndShift1: '90',
      regPayWeekEndShift3: '62',
      regBillWeekEndShift3: '97',
    } as RateCellSet,
    expectedWeekday: {
      shift1Pay: 45,
      shift1Bill: 75,
      shift3Pay: 52,
      shift3Bill: 82,
      amountsSummary: '367.00 | 607.00', // 1h*52 + 7h*45 = 367; 1h*82 + 7h*75 = 607
    },
    expectedSaturday: {
      dayType: 'WeekEnd',
      shift1Pay: 55,
      shift1Bill: 90,
      shift3Pay: 62,
      shift3Bill: 97,
      amountsSummary: '447.00 | 727.00', // 1h*62 + 7h*55 = 447; 1h*97 + 7h*90 = 727
    },
  },
  v2: {
    description: 'CTMQ-146 Draft v2 Update',
    weekend: {
      weekendStartDay: 'Sunday',
      weekendStartShift: '1',
      weekendEndDay: 'Sunday',
      weekendEndShift: '3',
    } as WeekendPeriodConfig,
    rates: {
      regPayWeekDayShift1: '60',
      regBillWeekDayShift1: '95',
      regPayWeekDayShift3: '65',
      regBillWeekDayShift3: '100',
      regPayWeekEndShift1: '70',
      regBillWeekEndShift1: '110',
      regPayWeekEndShift3: '75',
      regBillWeekEndShift3: '115',
    } as RateCellSet,
    expectedWeekdayAndSaturday: {
      dayType: 'WeekDay',
      shift1Pay: 60,
      shift1Bill: 95,
      shift3Pay: 65,
      shift3Bill: 100,
      amountsSummary: '485.00 | 765.00', // 1h*65 + 7h*60 = 485; 1h*100 + 7h*95 = 765
    },
  },
  buildUniqueRateGroupName: (prefix: string): string => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    return `${prefix}_${suffix}`;
  },
} as const;
