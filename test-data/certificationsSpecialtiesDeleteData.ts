export interface CertSpecDeleteViewConfig {
  key: 'certifications' | 'specialties';
  label: string;
  route: string;
  apiEndpoint: string;
  expectedHeaders: string[];
  expectedColCount: number;
  deleteModalTitle: string;
  emptyStateText: string;
}

export interface CertSpecBidirectionalDeleteCase {
  id: 'TC-03' | 'TC-04';
  deleteTarget: 'certification' | 'specialty';
  deleteApiEndpoint: string;
  reciprocalApiEndpoint: string;
  dbTable: 'certifications' | 'specialties';
  reciprocalDbTable: 'certifications' | 'specialties';
  expectedSuccessMessage: string;
  buildNames: (tag: string) => { certName: string; specName: string };
}

export interface CertSpecLinkProtectionCase {
  id: 'TC-05' | 'TC-06';
  entityKey: 'certifications' | 'specialties';
  entityLabel: 'Certification' | 'Specialty';
  apiEndpoint: string;
  dbTable: 'certifications' | 'specialties';
}

export interface CertSpecErrorEndpointCase {
  key: 'certifications' | 'specialties';
  apiEndpoint: string;
  notFoundMessage: string;
  simulated500Message: string;
}

export const certificationsSpecialtiesDeleteData = {
  uiViews: [
    {
      key: 'certifications',
      label: 'Certifications',
      route: '/admin/certifications',
      apiEndpoint: '/api/admin/certifications',
      expectedHeaders: ['Certification Name', 'Mapped Specialties', 'Status', 'Actions'],
      expectedColCount: 4,
      deleteModalTitle: 'Delete Certification',
      emptyStateText: 'No certifications found.',
    },
    {
      key: 'specialties',
      label: 'Specialties',
      route: '/admin/specialties',
      apiEndpoint: '/api/admin/specialties',
      expectedHeaders: ['Specialty Name', 'Certification Mapping', 'Status', 'Actions'],
      expectedColCount: 4,
      deleteModalTitle: 'Delete Specialty',
      emptyStateText: 'No specialties found.',
    },
  ] as CertSpecDeleteViewConfig[],

  confirmModal: {
    expectedPrompt: (name: string) =>
      `Are you sure you want to delete "${name}"? This can't be undone.`,
    loadingButtonPattern: /Deleting/i,
    fallbackMappingPlaceholder: '-',
  },

  unmatchedSearchQuery: (tag: string) => `__NO_MATCH_CTMQ92_${tag}__`,

  buildInFlightCertPayload: (tag: string) => ({
    name: `QA_Cert_Modal_${tag}`,
    status: 'Active',
    mappedSpecialties: '',
  }),

  bidirectionalDeleteCases: [
    {
      id: 'TC-03',
      deleteTarget: 'certification',
      deleteApiEndpoint: '/api/admin/certifications',
      reciprocalApiEndpoint: '/api/admin/specialties',
      dbTable: 'certifications',
      reciprocalDbTable: 'specialties',
      expectedSuccessMessage: 'Certification deleted successfully.',
      buildNames: (tag: string) => ({
        certName: `QA_Cert_Del_${tag}`,
        specName: `QA_Spec_Keep_${tag}`,
      }),
    },
    {
      id: 'TC-04',
      deleteTarget: 'specialty',
      deleteApiEndpoint: '/api/admin/specialties',
      reciprocalApiEndpoint: '/api/admin/certifications',
      dbTable: 'specialties',
      reciprocalDbTable: 'certifications',
      expectedSuccessMessage: 'Specialty deleted successfully.',
      buildNames: (tag: string) => ({
        certName: `QA_Cert_Keep_${tag}`,
        specName: `QA_Spec_Del_${tag}`,
      }),
    },
  ] as CertSpecBidirectionalDeleteCase[],

  linkProtectionCases: [
    {
      id: 'TC-05',
      entityKey: 'certifications',
      entityLabel: 'Certification',
      apiEndpoint: '/api/admin/certifications',
      dbTable: 'certifications',
    },
    {
      id: 'TC-06',
      entityKey: 'specialties',
      entityLabel: 'Specialty',
      apiEndpoint: '/api/admin/specialties',
      dbTable: 'specialties',
    },
  ] as CertSpecLinkProtectionCase[],

  errorHandling: {
    nonExistentId: 999999999,
    simulated401Body: { message: 'Unauthorized' },
    endpoints: [
      {
        key: 'certifications',
        apiEndpoint: '/api/admin/certifications',
        notFoundMessage: 'Certification not found.',
        simulated500Message: 'Simulated server error deleting certification.',
      },
      {
        key: 'specialties',
        apiEndpoint: '/api/admin/specialties',
        notFoundMessage: 'Specialty not found.',
        simulated500Message: 'Simulated server error deleting specialty.',
      },
    ] as CertSpecErrorEndpointCase[],
  },

  paginationStepBack: {
    route: '/admin/certifications',
    apiPattern: '**/api/admin/certifications**',
    mockPage2Id: 880099,
    mockPage2Name: 'QA_Cert_Page2_LastItem',
    successMessage: 'Certification deleted successfully.',
    buildMockItem: (id: number, name: string) => ({
      id,
      name,
      mappedSpecialties: null,
      status: 'Active',
    }),
  },
};
