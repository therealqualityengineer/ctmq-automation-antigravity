export interface OrderFieldIndicatorSpec {
  htmlFor: string;
  labelText: string;
  required: boolean;
}

export interface NegativeOrderApiCase {
  name: string;
  payload: Record<string, unknown>;
  expectedStatus: number;
  expectedMessagePattern: RegExp;
}

export interface OrderSeedContext {
  activeClientId: number;
  activeClientName: string;
  inactiveClientId: number;
  inactiveClientName: string;
  activeTempId: number;
  activeTempFirstName: string;
  activeTempFullName: string;
  inactiveTempId: number;
  inactiveTempFirstName: string;
  shiftId: number;
  shiftName: string;
  shiftStart24h: string;
  shiftEnd24h: string;
  baseCertName: string;
  baseSpecName: string;
  altCertName: string;
  altSpecName: string;
  inactiveCertName: string;
  defaultOrderTypeId: number;
  defaultOrderTypeName: string;
  altOrderTypeId: number;
  altOrderTypeName: string;
  hiddenOrderTypeId: number;
  hiddenOrderTypeName: string;
  longTermOrderTypeId: number;
  longTermOrderTypeName: string;
}

export const ordersData = {
  route: '/orders',
  longTermRoute: '/long-term',
  headings: {
    page: 'Orders',
    modal: 'New Order',
    editOrderModalPrefix: 'Edit Order #',
    longTermPage: 'Long Term',
    longTermModal: 'New Long Term Order',
  },
  constrainedViewport: {
    width: 1280,
    height: 550,
  },
  buttons: {
    newOrder: 'New',
    toolbarActions: ['Save & Done', 'Save & New', 'Save & Clone', 'Reset Form'] as const,
    close: 'Close',
    search: 'Search',
    browse: 'Browse',
    clear: 'Clear',
  },
  fieldIndicators: [
    { htmlFor: 'order-client', labelText: 'Client', required: true },
    { htmlFor: 'order-temp', labelText: 'Temp Name', required: false },
    { htmlFor: 'order-job-date', labelText: 'Job Date', required: true },
    { htmlFor: 'order-type', labelText: 'Type', required: true },
    { htmlFor: 'order-shift', labelText: 'Shift', required: true },
    { htmlFor: 'order-start-time', labelText: 'Start', required: true },
    { htmlFor: 'order-end-time', labelText: 'End', required: true },
    { htmlFor: 'order-certification', labelText: 'Certification', required: true },
    { htmlFor: 'order-specialty', labelText: 'Specialty', required: true },
  ] as OrderFieldIndicatorSpec[],
  excludedLegacyTerms: [
    'Save & Query',
    'Send Shift Match',
    'IVR',
    'Check Credentials',
    'Booking Region',
    'Order Account Manager',
    'Bill Cert',
    'Order Notes',
    'Subject ID',
    'Shift Type',
    'OnCall',
    'Contact Information',
    'PO Number',
    'Cost Center',
    'Overage Order',
    'Consecutive Days',
    'Default Shifts',
    'All Statuses',
    'View All',
  ],
  messages: {
    createdOnPage: 'Order created successfully.',
    createdSaveNew: 'Order created successfully. Ready for next order.',
    createdSaveClone: 'Order created successfully. Form values retained for cloning.',
    longTermCreatedOnPage: 'Long term order created successfully.',
    orderUpdatedOnPage: (orderId: number | string) => `Order #${orderId} updated successfully.`,
    savingIndicator: 'Saving...',
    noMatches: 'No matches found.',
    emptySubmitAlert: 'Client is required.',
    expectedInlineRequiredErrors: [
      'Client is required.',
      'Job Date is required.',
      'Shift is required.',
      'Start Time is required.',
      'End Time is required.',
      'Certification is required.',
      'Specialty is required.',
    ],
    certPlaceholder: 'Select Certification',
    specialtyDisabledPlaceholder: 'Select Certification first',
    specialtyEnabledPlaceholder: 'Select Specialty',
  },
  sampleDates: {
    dynamicCheck: '2026-12-15',
    filledOrder: '2026-12-16',
    openOrder: '2026-12-17',
    saveAndNew: '2026-12-18',
    saveAndCloneInitial: '2026-12-19',
    saveAndCloneModified: '2026-12-20',
    timeOverride: '2026-12-21',
    dismissCheck: '2026-12-22',
    apiValidation: '2026-12-25',
    editOrderUpdated: '2026-12-26',
    longTermStart: '2026-12-27',
    longTermEnd: '2026-12-31',
  },
  customTimes: {
    overrideStart: '08:30',
    overrideEnd: '16:45',
  },
  nonexistentSearchQuery: 'NonExistent_CTMQ86_XYZ_99999',
  generateRunTag(prefix: string = 'OrdQA'): string {
    const unique = `${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 89)}`;
    return `${prefix}_${unique}`;
  },
  buildNegativeApiCases(seed: OrderSeedContext): NegativeOrderApiCase[] {
    const validBase = {
      clientId: seed.activeClientId,
      tempId: seed.activeTempId,
      jobDate: ordersData.sampleDates.apiValidation,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    };

    return [
      {
        name: 'Missing mandatory fields',
        payload: {},
        expectedStatus: 400,
        expectedMessagePattern: /client is required/i,
      },
      {
        name: 'Inactive Client reference',
        payload: { ...validBase, clientId: seed.inactiveClientId },
        expectedStatus: 400,
        expectedMessagePattern: /client is not active/i,
      },
      {
        name: 'Nonexistent Client reference',
        payload: { ...validBase, clientId: 999999 },
        expectedStatus: 400,
        expectedMessagePattern: /client was not found/i,
      },
      {
        name: 'Inactive Temp reference',
        payload: { ...validBase, tempId: seed.inactiveTempId },
        expectedStatus: 400,
        expectedMessagePattern: /temp is not active/i,
      },
      {
        name: 'Unmapped Certification and Specialty pair',
        payload: { ...validBase, certification: seed.baseCertName, specialty: seed.altSpecName },
        expectedStatus: 400,
        expectedMessagePattern: /not mapped to certification/i,
      },
      {
        name: 'Inactive Certification reference',
        payload: { ...validBase, certification: seed.inactiveCertName, specialty: seed.baseSpecName },
        expectedStatus: 400,
        expectedMessagePattern: /certification .* is not active/i,
      },
      {
        name: 'Hidden PerDiem Order Type',
        payload: { ...validBase, orderTypeId: seed.hiddenOrderTypeId },
        expectedStatus: 400,
        expectedMessagePattern: /active per diem order type/i,
      },
      {
        name: 'LongTerm Order Type',
        payload: { ...validBase, orderTypeId: seed.longTermOrderTypeId },
        expectedStatus: 400,
        expectedMessagePattern: /active per diem order type/i,
      },
      {
        name: 'Nonexistent Shift reference',
        payload: { ...validBase, shiftOptionId: 999999 },
        expectedStatus: 400,
        expectedMessagePattern: /shift was not found/i,
      },
      {
        name: 'Invalid Start Time format',
        payload: { ...validBase, startTime: 'not-a-time' },
        expectedStatus: 400,
        expectedMessagePattern: /start time .* valid time/i,
      },
    ];
  },
};
