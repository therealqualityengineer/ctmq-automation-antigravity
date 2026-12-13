export interface PrimaryNavTabCase {
  name: string;
  route: string;
  urlPattern: RegExp;
  expectedHeading: string;
}

export const ordersNavData = {
  tabs: {
    home: 'Home',
    orders: 'Orders',
    longTerm: 'Long Term',
    temp: 'Temp',
    client: 'Client',
    admin: 'Admin',
  },
  urls: {
    home: '/',
    orders: '/orders',
    longTerm: '/long-term',
    admin: '/admin',
    loginPattern: /\/login/,
  },
  newTabs: [
    {
      name: 'Orders',
      route: '/orders',
      urlPattern: /\/orders$/,
      expectedHeading: 'Orders',
    },
    {
      name: 'Long Term',
      route: '/long-term',
      urlPattern: /\/long-term$/,
      expectedHeading: 'Long Term Orders',
    },
  ] as PrimaryNavTabCase[],
  styles: {
    activeClasses: ['border-b-2', 'border-blue-900', 'text-blue-900'],
    inactiveHoverClasses: ['border-b-2', 'hover:border-blue-200', 'hover:text-blue-900'],
    headingClasses: ['text-xl', 'font-semibold', 'text-slate-900'],
    selectNoneClass: 'select-none',
  },
};
