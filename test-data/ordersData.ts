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

export interface OrdersListApiBoundaryCase {
  name: string;
  query: string;
  expectedStatus: number;
  expectedPage: number;
  expectedPageSizeMin: number;
  expectedPageSizeMax: number;
  expectedExactPageSize?: number;
}

export interface OrderSeedOptions {
  /** Seed a fresh Tier 2 Active Client (default: true). */
  seedActiveClient?: boolean;
  /** Seed an Inactive Client for negative/active-only filter tests (default: false). */
  seedInactiveClient?: boolean;
  /** Seed a fresh Tier 2 Active Temp using canonical defaults (default: true). */
  seedActiveTemp?: boolean;
  /** Seed an Inactive Temp for negative/active-only filter tests (default: false). */
  seedInactiveTemp?: boolean;
  /** Seed a secondary Active Cert + mapped Specialty pair for cascade/unmapped tests (default: false). */
  seedAltCertSpec?: boolean;
  /** Seed an Inactive Cert for active-only exclusion / 400 validation tests (default: false). */
  seedInactiveCert?: boolean;
  /** Seed a non-default Active PerDiem Order Type (default: false). */
  seedAltPerDiemType?: boolean;
  /** Seed a Hidden PerDiem Order Type for exclusion / 400 validation tests (default: false). */
  seedHiddenPerDiemType?: boolean;
  /** Seed a non-default Active LongTerm Order Type (default: false). */
  seedAltLongTermType?: boolean;
  /** Seed a Hidden LongTerm Order Type for exclusion / 400 validation tests (default: false). */
  seedHiddenLongTermType?: boolean;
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
  defaultLongTermOrderTypeId: number;
  defaultLongTermOrderTypeName: string;
  hiddenLongTermOrderTypeId: number;
  hiddenLongTermOrderTypeName: string;
}

export const ordersData = {
  route: '/orders',
  longTermRoute: '/long-term',
  headings: {
    page: 'Orders',
    modal: 'New Order',
    editOrderModalPrefix: 'Edit Order #',
    longTermPage: 'Long Term Orders',
    longTermModal: 'New Long Term Order',
    editLongTermOrderModalPrefix: 'Edit Long Term Order #',
  },
  constrainedViewport: {
    width: 1280,
    height: 550,
  },
  buttons: {
    newOrder: 'New',
    toolbarActions: ['Save & Done', 'Save & New', 'Save & Clone', 'Reset Form'] as const,
    saveAndDone: 'Save & Done' as const,
    saveAndNew: 'Save & New' as const,
    saveAndClone: 'Save & Clone' as const,
    resetForm: 'Reset Form' as const,
    close: 'Close',
    search: 'Search',
    browse: 'Browse',
    clear: 'Clear',
    previous: 'Previous',
    next: 'Next',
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
  longTermFieldIndicators: [
    { htmlFor: 'order-client', labelText: 'Client', required: true },
    { htmlFor: 'order-temp', labelText: 'Temp Name', required: false },
    { htmlFor: 'order-start-date', labelText: 'Start Date', required: true },
    { htmlFor: 'order-end-date', labelText: 'End Date', required: true },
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
  longTermExcludedLegacyTerms: [
    'Job Date',
    'Quantity',
    'Save & Query',
    'Order Notes',
    'IVR',
    'PO Number',
    'Cost Center',
  ],
  messages: {
    createdOnPage: 'Order created successfully.',
    createdSaveNew: 'Order created successfully. Ready for next order.',
    createdSaveClone: 'Order created successfully. Form values retained for cloning.',
    longTermCreatedOnPage: 'Long term order created successfully.',
    longTermCreatedSaveNew: 'Long term order created successfully. Ready for next order.',
    longTermCreatedSaveClone: 'Long term order created successfully. Form values retained for cloning.',
    longTermDateRangeError: 'End Date must be on or after Start Date.',
    longTermExpectedInlineRequiredErrors: [
      'Client is required.',
      'Start Date is required.',
      'End Date is required.',
      'Shift is required.',
      'Start Time is required.',
      'End Time is required.',
      'Certification is required.',
      'Specialty is required.',
    ],
    orderUpdatedOnPage: (orderId: number | string) => `Order #${orderId} updated successfully.`,
    orderUpdatedSaveClone: (orderId: number | string) =>
      `Order #${orderId} updated successfully. Form values retained for cloning.`,
    orderUpdatedSaveNew: (orderId: number | string) =>
      `Order #${orderId} updated successfully. Ready for next order.`,
    longTermOrderUpdatedOnPage: (orderId: number | string) =>
      `Long term order #${orderId} updated successfully.`,
    longTermOrderUpdatedSaveClone: (orderId: number | string) =>
      `Long term order #${orderId} updated successfully. Form values retained for cloning.`,
    longTermOrderUpdatedSaveNew: (orderId: number | string) =>
      `Long term order #${orderId} updated successfully. Ready for next order.`,
    noRecordsFound: 'No records found.',
    loadingOrders: 'Loading…',
    ordersLoadError: 'Could not load orders. Please try again.',
    longTermOrdersLoadError: 'Could not load long term orders. Please try again.',
    longTermOrderNotFound: 'Long term order not found.',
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
    editStart: '08:15',
    editEnd: '16:15',
  },
  list: {
    tableHeaders: [
      'Order ID',
      'Client',
      'Temp',
      'Job Date',
      'Shift',
      'Certification',
      'Specialty',
      'Order Type',
    ] as const,
    searchPlaceholder: 'Search by Order ID, client, temp, certification, or specialty',
    unassignedTempDisplay: '—',
    defaultPageSize: 20,
    paginationTargetTotal: 22,
    specialCharSearchQuery: "O'Connor & Co. #123",
    nonexistentListSearchQuery: 'NoSuchOrder_CTMQ96_XYZ_99999',
    editDates: {
      initial: '2026-12-20',
      resetCandidate: '2026-12-28',
      saved: '2026-12-26',
      savedDisplay: '12/26/2026',
      cancelCandidate: '2026-12-31',
      cloneSaved: '2026-12-27',
    },
    apiBoundaryCases: [
      {
        name: 'Default pagination params',
        query: '',
        expectedStatus: 200,
        expectedPage: 1,
        expectedPageSizeMin: 20,
        expectedPageSizeMax: 20,
        expectedExactPageSize: 20,
      },
      {
        name: 'Zero page clamps to 1',
        query: '?page=0',
        expectedStatus: 200,
        expectedPage: 1,
        expectedPageSizeMin: 1,
        expectedPageSizeMax: 100,
      },
      {
        name: 'Negative page clamps to 1',
        query: '?page=-5',
        expectedStatus: 200,
        expectedPage: 1,
        expectedPageSizeMin: 1,
        expectedPageSizeMax: 100,
      },
      {
        name: 'Zero pageSize clamps to 1..100',
        query: '?pageSize=0',
        expectedStatus: 200,
        expectedPage: 1,
        expectedPageSizeMin: 1,
        expectedPageSizeMax: 100,
      },
      {
        name: 'Negative pageSize clamps to 1..100',
        query: '?pageSize=-1',
        expectedStatus: 200,
        expectedPage: 1,
        expectedPageSizeMin: 1,
        expectedPageSizeMax: 100,
      },
      {
        name: 'Excessive pageSize=500 clamps to 100',
        query: '?pageSize=500',
        expectedStatus: 200,
        expectedPage: 1,
        expectedPageSizeMin: 100,
        expectedPageSizeMax: 100,
        expectedExactPageSize: 100,
      },
    ] as OrdersListApiBoundaryCase[],
  },
  longTermList: {
    requiredColumnsInOrder: [
      'Long Term Order ID',
      'Client',
      'Temp',
      'Job Start Date',
      'Job End Date',
      'Shift',
      'Certification',
      'Specialty',
      'Order Type',
    ] as const,
    expectedColumnsWithStatus: [
      'Long Term Order ID',
      'Status',
      'Client',
      'Temp',
      'Job Start Date',
      'Job End Date',
      'Shift',
      'Certification',
      'Specialty',
      'Order Type',
    ] as const,
    searchPlaceholderPattern: /Search by Long Term Order ID, client, temp, certification, (?:or )?specialty/i,
    nonexistentListSearchQuery: 'NoSuchLongTermOrder_CTMQ105_XYZ_99999',
    nonexistentOrderId: 999999999,
    editDates: {
      initialStart: '2026-12-20',
      initialEnd: '2026-12-25',
      resetCandidateEnd: '2026-12-29',
      savedEnd: '2026-12-28',
      savedEndDisplay: '12/28/2026',
      saveNewEnd: '2026-12-30',
      saveCloneEnd: '2027-01-02',
      invalidEndBeforeStart: '2026-12-18',
    },
  },
  statusColumn: {
    headerName: 'Status',
    placedAfterHeader: 'Order ID',
    longTermPlacedAfterHeader: 'Long Term Order ID',
    longTermPlacedBeforeHeader: 'Client',
    badgeTagName: 'SPAN',
    pillClass: 'rounded-full',
    canonicalStatuses: ['Open', 'Filled', 'Voided'] as const,
    badges: {
      Open: {
        code: 'O',
        tooltip: 'Open',
        bgClass: 'bg-green-100',
        textClass: 'text-green-700',
      },
      Filled: {
        code: 'F',
        tooltip: 'Filled',
        bgClass: 'bg-blue-100',
        textClass: 'text-blue-700',
      },
      Voided: {
        code: 'V',
        tooltip: 'Voided',
        bgClass: 'bg-red-100',
        textClass: 'text-red-700',
      },
    } as const,
    syntheticVoidedOrderId: 999901,
    emptySearchQuery: 'NoSuchStatusOrder_CTMQ106_XYZ_9999',
    sampleDates: {
      createOpen: '2026-12-20',
      createFilled: '2026-12-21',
      nonTempEdit: '2026-12-23',
    },
    dbColumnExpected: {
      columnName: 'status',
      dataType: 'character varying',
      maxLength: 20,
      isNullable: 'NO',
    },
  },
  orderStatusModal: {
    boxText: {
      Open: 'Status: Open',
      Filled: 'Status: Filled',
      Voided: 'Status: Voided',
    } as const,
    boxClasses: {
      Open: { border: 'border-amber-300', bg: 'bg-amber-50', text: 'text-amber-800' },
      Filled: { border: 'border-emerald-300', bg: 'bg-emerald-50', text: 'text-emerald-800' },
      Voided: { border: 'border-red-300', bg: 'bg-red-50', text: 'text-red-700' },
    } as const,
    forbiddenOpenText: 'Open Order',
    voidButtonLabel: 'Void Order',
    cancelButtonLabel: 'Cancel',
    confirmDialogTitlePattern: /Confirm Void/i,
    voidSuccessPatterns: {
      perDiem: (id: number | string) => new RegExp(`Order #${id} voided successfully`, 'i'),
      longTerm: (id: number | string) => new RegExp(`Long term order #${id} voided successfully`, 'i'),
    },
    apiErrors: {
      voidedEdit: /Voided orders cannot be edited/i,
      alreadyVoidedPerDiem: /Order is already voided/i,
      alreadyVoidedLongTerm: /Long term order is already voided/i,
      notFoundPerDiem: /Order not found/i,
      notFoundLongTerm: /Long term order not found/i,
    },
    searchStatusCases: [
      { query: 'Open', expectedStatus: 'Open' },
      { query: 'filled', expectedStatus: 'Filled' },
      { query: 'VOIDED', expectedStatus: 'Voided' },
    ] as const,
    longTermEmptySearchQuery: 'NoSuchLongTermStatus_CTMQ107_XYZ_9999',
    longTermErrorMessage: 'Could not load long term orders. Please try again.',
    nonexistentVoidId: 99999999,
    sampleDates: {
      ltOpenStart: '2026-12-20',
      ltOpenEnd: '2026-12-25',
      ltFilledStart: '2026-12-21',
      ltFilledEnd: '2026-12-26',
      pdOpenDate: '2026-12-22',
      pdFilledDate: '2026-12-23',
    },
  },
  longTermOrdersModalView: {
    ordersButtonLabel: 'Orders',
    ordersViewHeading: 'Orders',
    backButtonPrefix: '← Back to Long Term Order #',
    createShiftLinkPrefix: 'Create a Shift for LT Order #',
    modalTitleId: 'order-form-modal-title',
    orderStatusVariants: [
      { label: 'Open' as const, assignTemp: false, expectedStatusText: 'Status: Open' },
      { label: 'Filled' as const, assignTemp: true, expectedStatusText: 'Status: Filled' },
    ],
    modeTransitionActions: ['Save & New', 'Save & Clone'] as const,
  },
  longTermLinkedShifts: {
    emptyStateMessage: 'No shifts created for this long term order yet.',
    expectedLinkedColumns: [
      'Order ID',
      'Status',
      'Client',
      'Temp',
      'Job Date',
      'Shift',
      'Certification',
      'Specialty',
      'Order Type',
    ],
    sampleDates: {
      beforeStart: '2027-05-09',
      startDate: '2027-05-10',
      midDate: '2027-05-12',
      endDate: '2027-05-14',
      afterEnd: '2027-05-15',
      startDateDisplay: '05/10/2027',
      midDateDisplay: '05/12/2027',
      endDateDisplay: '05/14/2027',
    },
    overrideTimes: {
      startTime: '09:30',
      endTime: '17:30',
    },
    nonexistentLongTermOrderId: 999999999,
    messages: {
      orderCreatedSuccess: 'Order created successfully.',
      voidedLongTermOrderError: 'Cannot create a shift for a voided long term order.',
      missingLongTermOrderError: /long term order was not found/i,
      dateRangeError(startDisplay: string, endDisplay: string, ltId: number | string): string {
        return `Job Date must be between ${startDisplay} and ${endDisplay} for Long Term Order #${ltId}.`;
      },
    },
    prefillVariants: [
      { label: 'Filled' as const, assignTemp: true },
      { label: 'Open' as const, assignTemp: false },
    ],
    outOfRangeDateCases: [
      { label: 'Before Start Date', dateIso: '2027-05-09' },
      { label: 'After End Date', dateIso: '2027-05-15' },
    ],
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
        payload: { ...validBase, orderTypeId: seed.defaultLongTermOrderTypeId },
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
  longTermSampleDates: {
    filledStart: '2026-12-20',
    filledEnd: '2026-12-27',
    sameDay: '2026-12-22',
    saveNewStart: '2026-12-23',
    saveNewEnd: '2026-12-28',
    cloneStart: '2026-12-24',
    cloneEnd: '2026-12-29',
    cloneAdjustedEnd: '2026-12-31',
    invalidRangeStart: '2026-12-25',
    invalidRangeEnd: '2026-12-24',
    apiStart: '2026-12-21',
    apiEnd: '2026-12-28',
  },
  longTermRequiredDbColumns: [
    'id',
    'client_id',
    'temp_id',
    'start_date',
    'end_date',
    'shift_option_id',
    'start_time',
    'end_time',
    'certification',
    'specialty',
    'order_type_id',
    'created_at',
    'updated_at',
  ],
  buildLongTermNegativeApiCases(seed: OrderSeedContext): NegativeOrderApiCase[] {
    const validBase = {
      clientId: seed.activeClientId,
      tempId: seed.activeTempId,
      startDate: ordersData.longTermSampleDates.apiStart,
      endDate: ordersData.longTermSampleDates.apiEnd,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
      orderTypeId: seed.defaultLongTermOrderTypeId,
    };

    return [
      {
        name: 'Missing mandatory fields',
        payload: {},
        expectedStatus: 400,
        expectedMessagePattern: /client is required/i,
      },
      {
        name: 'End Date earlier than Start Date',
        payload: {
          ...validBase,
          startDate: ordersData.longTermSampleDates.invalidRangeStart,
          endDate: ordersData.longTermSampleDates.invalidRangeEnd,
        },
        expectedStatus: 400,
        expectedMessagePattern: /end date must be on or after start date/i,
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
        name: 'PerDiem Order Type rejected for Long Term',
        payload: { ...validBase, orderTypeId: seed.defaultOrderTypeId },
        expectedStatus: 400,
        expectedMessagePattern: /active long term order type/i,
      },
      {
        name: 'Hidden LongTerm Order Type rejected',
        payload: { ...validBase, orderTypeId: seed.hiddenLongTermOrderTypeId },
        expectedStatus: 400,
        expectedMessagePattern: /active long term order type/i,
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
