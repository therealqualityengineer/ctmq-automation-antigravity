import { reportsNavData } from './reportsNavData';
import { tempProfileReportData } from './tempProfileReportData';

export const accountingNavData = {
  tabs: {
    ...reportsNavData.tabs,
    accounting: 'Accounting',
  },
  subTabs: {
    timecard: 'Timecard',
    invoicing: 'Invoicing',
    expectedOrder: ['Timecard', 'Invoicing'],
  },
  urls: {
    ...reportsNavData.urls,
    accounting: '/accounting',
    accountingPattern: /\/accounting\/?$/,
    timecards: '/accounting/timecards',
    timecardsPattern: /\/accounting\/timecards\/?$/,
    invoicing: '/accounting/invoicing',
    invoicingPattern: /\/accounting\/invoicing\/?$/,
  },
  cards: {
    timecardsHeaderPattern: /^TIMECARDS/i,
    timecardsSubsectionHeading: 'Timecards',
    timecardsLinkText: 'View/Edit Time Cards',
    invoicingHeaderText: 'INVOICING',
    invoicingSubsectionHeading: 'Invoicing',
    invoicingLinkText: 'View/Print Invoices',
  },
  childPages: {
    backLinkText: '← Back to Accounting',
    invoicingHeading: 'View/Print Invoices',
    invoicingPlaceholderBody: 'View/Print Invoices coming soon.',
  },
  reloadRoutes: [
    { path: '/accounting', urlPattern: /\/accounting\/?$/, activeSubTab: null as 'timecard' | 'invoicing' | null },
    {
      path: '/accounting/timecards',
      urlPattern: /\/accounting\/timecards\/?$/,
      activeSubTab: 'timecard' as 'timecard' | 'invoicing' | null,
    },
    {
      path: '/accounting/invoicing',
      urlPattern: /\/accounting\/invoicing\/?$/,
      activeSubTab: 'invoicing' as 'timecard' | 'invoicing' | null,
    },
  ],
  protectedRoutes: ['/accounting', '/accounting/timecards', '/accounting/invoicing'],
  styles: {
    ...tempProfileReportData.styles,
    shellSelectNoneClass: 'select-none',
    primaryTabActivePattern: /border-blue-900/,
    subTabActivePattern: /bg-blue-900/,
    subTabActiveClassTokens: ['bg-blue-900', 'text-white'],
    subTabInactiveClassTokens: ['text-slate-600'],
    gridClassTokens: ['grid', 'grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3'],
  },
  computedStyleProps: reportsNavData.computedStyleProps,
};
