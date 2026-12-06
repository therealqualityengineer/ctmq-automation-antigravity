import { TempPayload } from './addTempData';

export const tempMandatoryFieldsData = {
  mandatoryLabels: [
    'First Name',
    'Last Name',
    'Cell Phone',
    'Email',
    'Address',
    'City',
    'State',
    'ZIP',
    'Certification',
    'Specialty',
  ] as const,

  nonMarkedLabels: [
    'County',
    'Status',
    'Date of Birth',
    'Gender',
    'Marital Status',
  ] as const,

  messages: {
    tempCreated: 'Temp created successfully.',
    tempUpdated: 'Temp updated successfully.',
    requiredErrorPattern: /required|must be|missing|select|cannot be empty|invalid/i,
    certOrSpecialtyErrorPattern: /certification|specialty|required|mapped/i,
  },

  invalidValues: {
    empty: '',
    whitespace: '   ',
    unmappedFallbackSpecialty: 'NonExistent_Unmapped_Specialty_CTMQ78',
  },

  apiInvalidPostCases: [
    { label: 'missing Certification', field: 'certification' as const, value: '' },
    { label: 'missing Specialty', field: 'specialty' as const, value: '' },
    { label: 'whitespace-only FirstName', field: 'firstName' as const, value: '   ' },
  ],

  apiInvalidPutCases: [
    { label: 'empty Certification', field: 'certification' as const, value: '' },
    { label: 'whitespace Specialty', field: 'specialty' as const, value: '   ' },
    { label: 'empty LastName', field: 'lastName' as const, value: '' },
  ],

  generateUniqueEmail: (tag: string): string =>
    `ctmq78_${tag}_${Date.now()}_${Math.floor(Math.random() * 1000)}@example.com`,

  generateValidTemp: (tag: string, certification: string, specialty: string): TempPayload => {
    const unique = `${tag}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    return {
      firstName: `MandFirst_${tag}`,
      lastName: `MandLast_${tag}`,
      cellPhone: '555-345-6789',
      email: `ctmq78_${unique}@example.com`,
      address: '789 Mandatory Way',
      city: 'Agawam',
      state: 'MA',
      zip: '01001',
      county: 'Hampden County',
      status: 'Active',
      certification,
      specialty,
      dateOfBirth: '1991-04-12',
      gender: 'Female',
      maritalStatus: 'Single',
    };
  },
};
