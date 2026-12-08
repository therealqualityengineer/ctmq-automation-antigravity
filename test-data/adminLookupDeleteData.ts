export type LookupViewKey =
  | 'shifts'
  | 'orderTypes_PerDiem'
  | 'orderTypes_LongTerm'
  | 'statusOptions_Client'
  | 'statusOptions_Temp';

export const adminLookupDeleteData = {
  uiViews: [
    {
      key: 'shifts' as LookupViewKey,
      label: 'Shifts',
      expectedHeaders: ['#', 'Shift Name', 'Start Time', 'End Time', 'Default Shift', 'Actions'],
      expectedColCount: 6,
      deleteModalTitle: 'Delete Shift',
      emptyStateText: 'No shift options found.',
    },
    {
      key: 'orderTypes_PerDiem' as LookupViewKey,
      label: 'Order Types (Per Diem)',
      expectedHeaders: ['#', 'Order Type Name', 'Status', 'Order Form Default', 'Actions'],
      expectedColCount: 5,
      deleteModalTitle: 'Delete Order Type',
      emptyStateText: 'No order types found.',
    },
    {
      key: 'orderTypes_LongTerm' as LookupViewKey,
      label: 'Order Types (Long Term)',
      expectedHeaders: [
        '#',
        'Order Type Name',
        'Shift Order Type Default',
        'Status',
        'LT Order Form Default',
        'Actions',
      ],
      expectedColCount: 6,
      deleteModalTitle: 'Delete Order Type',
      emptyStateText: 'No order types found.',
    },
    {
      key: 'statusOptions_Client' as LookupViewKey,
      label: 'Status Options (Client)',
      expectedHeaders: ['#', 'Status Name', 'Status Description', 'Currently Active', 'Actions'],
      expectedColCount: 5,
      deleteModalTitle: 'Delete Status Option',
      emptyStateText: 'No status options found.',
    },
    {
      key: 'statusOptions_Temp' as LookupViewKey,
      label: 'Status Options (Temp)',
      expectedHeaders: ['#', 'Status Name', 'Status Description', 'Currently Active', 'Actions'],
      expectedColCount: 5,
      deleteModalTitle: 'Delete Status Option',
      emptyStateText: 'No status options found.',
    },
  ],

  unmatchedSearchQuery: (tag: string) => `ZZZ_NO_MATCH_${tag}`,

  confirmModal: {
    expectedPrompt: (name: string) =>
      `Are you sure you want to delete "${name}"? This can't be undone.`,
    deletingButtonPattern: /deleting/i,
    cancelButtonText: 'Cancel',
    deleteButtonText: 'Delete',
  },

  happyPathCases: [
    {
      key: 'shifts' as LookupViewKey,
      label: 'Unlinked Shift',
      apiEndpoint: '/api/admin/shifts',
      dbTable: 'shift_options' as const,
      expectedSuccessMessage: 'Shift deleted successfully.',
      buildPayload: (tag: string) => ({
        name: `AutoDel_Shift_${tag}`,
        startTime: '08:00',
        endTime: '16:00',
        isActive: true,
        isDefault: false,
      }),
    },
    {
      key: 'orderTypes_PerDiem' as LookupViewKey,
      label: 'Unlinked Per Diem Order Type',
      apiEndpoint: '/api/admin/order-types',
      dbTable: 'order_types' as const,
      expectedSuccessMessage: 'Order type deleted successfully.',
      buildPayload: (tag: string) => ({
        name: `AutoDel_OT_PD_${tag}`,
        category: 'PerDiem',
        description: 'Ephemeral Per Diem Order Type for delete test',
        isActive: true,
        isDefault: false,
      }),
    },
    {
      key: 'orderTypes_LongTerm' as LookupViewKey,
      label: 'Unlinked Long Term Order Type',
      apiEndpoint: '/api/admin/order-types',
      dbTable: 'order_types' as const,
      expectedSuccessMessage: 'Order type deleted successfully.',
      buildPayload: (tag: string) => ({
        name: `AutoDel_OT_LT_${tag}`,
        category: 'LongTerm',
        description: 'Ephemeral Long Term Order Type for delete test',
        isActive: true,
        isDefault: false,
      }),
    },
    {
      key: 'statusOptions_Client' as LookupViewKey,
      label: 'Unlinked Client Status Option',
      apiEndpoint: '/api/admin/status-options',
      dbTable: 'status_options' as const,
      expectedSuccessMessage: 'Status option deleted successfully.',
      buildPayload: (tag: string) => ({
        entityType: 'Client',
        name: `AD_SC_${tag}`,
        description: 'Ephemeral Client Status Option for delete test',
        isActive: true,
        displayOrder: 99,
      }),
    },
    {
      key: 'statusOptions_Temp' as LookupViewKey,
      label: 'Unlinked Temp Status Option',
      apiEndpoint: '/api/admin/status-options',
      dbTable: 'status_options' as const,
      expectedSuccessMessage: 'Status option deleted successfully.',
      buildPayload: (tag: string) => ({
        entityType: 'Temp',
        name: `AD_ST_${tag}`,
        description: 'Ephemeral Temp Status Option for delete test',
        isActive: true,
        displayOrder: 99,
      }),
    },
  ],

  linkProtectionCases: [
    {
      key: 'shifts' as LookupViewKey,
      label: 'Linked Shift (Orders / Long Term Orders)',
      apiEndpoint: '/api/admin/shifts',
      dbTable: 'shift_options' as const,
      expectedEntityPrefix: 'Shift',
      expectedLinkedKeywordPattern: /Orders|Long Term Orders/i,
    },
    {
      key: 'orderTypes_PerDiem' as LookupViewKey,
      label: 'Linked Per Diem Order Type (Orders)',
      apiEndpoint: '/api/admin/order-types',
      dbTable: 'order_types' as const,
      expectedEntityPrefix: 'Order Type',
      expectedLinkedKeywordPattern: /Orders/i,
    },
    {
      key: 'orderTypes_LongTerm' as LookupViewKey,
      label: 'Linked Long Term Order Type (Long Term Orders)',
      apiEndpoint: '/api/admin/order-types',
      dbTable: 'order_types' as const,
      expectedEntityPrefix: 'Order Type',
      expectedLinkedKeywordPattern: /Long Term Orders/i,
    },
    {
      key: 'statusOptions_Client' as LookupViewKey,
      label: 'Linked Client Status Option (Clients)',
      apiEndpoint: '/api/admin/status-options',
      dbTable: 'status_options' as const,
      expectedEntityPrefix: 'Status Option',
      expectedLinkedKeywordPattern: /existing Clients/i,
    },
    {
      key: 'statusOptions_Temp' as LookupViewKey,
      label: 'Linked Temp Status Option (Temps)',
      apiEndpoint: '/api/admin/status-options',
      dbTable: 'status_options' as const,
      expectedEntityPrefix: 'Status Option',
      expectedLinkedKeywordPattern: /existing Temps/i,
    },
  ],

  crossEntityStatusIsolation: {
    // Max length for clients.status is 16 chars
    buildStatusName: (tag: string) => `XISO_${tag.slice(-6)}`,
    buildClientName: (tag: string) => `AutoDel_Client_${tag}`,
    buildClientEmail: (tag: string) => `autodel_${tag}@example.com`,
    phone: '555-123-4567',
    expectedClient409Message: (statusName: string) =>
      `Status Option '${statusName}' is already linked to existing Clients and cannot be deleted.`,
    expectedDeleteSuccess: 'Status option deleted successfully.',
  },

  errorHandling: {
    nonExistentId: 999999999,
    endpoints: [
      {
        label: 'Shifts',
        path: '/api/admin/shifts/999999999',
        expected404Message: 'Shift option not found.',
      },
      {
        label: 'Order Types',
        path: '/api/admin/order-types/999999999',
        expected404Message: 'Order type not found.',
      },
      {
        label: 'Status Options',
        path: '/api/admin/status-options/999999999',
        expected404Message: 'Status option not found.',
      },
    ],
    ui500Pattern: '**/api/admin/shifts/*',
    ui500Message: 'Simulated server failure deleting shift.',
    ui401Message: 'Unauthorized',
    loginUrlPattern: /\/login/,
  },

  paginationStepBack: {
    apiPattern: '**/api/admin/shifts**',
    route: '/admin/shifts',
    mockPage2Id: 888888,
    mockPage2Name: 'Mock Page 2 Last Shift',
    successMessage: 'Shift deleted successfully.',
    expectedPage1IndicatorPattern: /Page 1 of 1/i,
  },
};
