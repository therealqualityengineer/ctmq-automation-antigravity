import { reportsNavData } from './reportsNavData';

export const tempProfileReportData = {
  urls: {
    ...reportsNavData.urls,
    tempProfile: '/reports/temp-profile',
    tempProfilePattern: /\/reports\/temp-profile$/,
  },
  card: {
    headerText: 'TEMP REPORTS',
    subsectionHeading: 'Temp',
    tempProfileLinkText: 'Temp Profile',
    expectedLinkTexts: ['Temp Profile'],
  },
  placeholder: {
    heading: 'Temp Profile',
    bodyText: 'Temp Profile report coming soon.',
    backLinkText: '← Back to Reports',
  },
  styles: {
    ...reportsNavData.styles,
    cardClassTokens: ['rounded-lg', 'border', 'border-slate-300', 'bg-white', 'shadow-xs'],
    headerClassTokens: ['uppercase', 'bg-slate-200', 'text-xs', 'font-bold'],
    linkClassTokens: ['text-sm', 'text-blue-600', 'hover:text-blue-800', 'hover:underline'],
    cardParityProps: ['border-radius', 'border-top-color', 'background-color'],
    headerParityProps: ['background-color', 'text-transform', 'font-weight', 'font-size'],
    linkParityProps: ['color', 'font-size'],
  },
  tabs: reportsNavData.tabs,
};
