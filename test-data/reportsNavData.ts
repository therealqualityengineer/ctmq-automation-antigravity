import { ordersNavData } from './ordersNavData';

export const reportsNavData = {
  tabs: {
    ...ordersNavData.tabs,
    reports: 'Reports',
  },
  expectedOrder: [
    ordersNavData.tabs.home,
    ordersNavData.tabs.orders,
    ordersNavData.tabs.longTerm,
    ordersNavData.tabs.temp,
    ordersNavData.tabs.client,
    'Reports',
    ordersNavData.tabs.admin,
  ],
  urls: {
    ...ordersNavData.urls,
    client: '/client',
    clientPattern: /\/client$/,
    reports: '/reports',
    reportsPattern: /\/reports$/,
    adminPattern: /\/admin/,
  },
  styles: ordersNavData.styles,
  computedStyleProps: ['fontSize', 'fontWeight', 'paddingLeft', 'paddingRight', 'borderBottomWidth'],
};
