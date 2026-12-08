import { addTempData } from './addTempData';
import { clientData } from './clientData';

export const postCreateViewModeData = {
  temp: {
    urls: {
      list: addTempData.urls.tempList,
      create: addTempData.urls.addTemp,
      detailPattern: (id: number | string) => new RegExp(`/temp/${id}$`),
      listPattern: /\/temp\/?$/,
    },
    headings: {
      create: addTempData.headings.addTemp,
      view: 'View Temp',
      edit: 'Edit Temp',
    },
    messages: {
      created: addTempData.messages.successCreated,
      saved: 'Temp saved successfully.',
      duplicateEmail: addTempData.messages.duplicateEmail,
    },
    editSuffixes: {
      cancelled: '_CancelledEdit',
      updated: '_Updated',
    },
    generateTemp: addTempData.generateTemp,
  },
  client: {
    urls: {
      list: clientData.urls.client,
      create: clientData.urls.clientNew,
      detailPattern: (id: number | string) => new RegExp(`/client/${id}$`),
      listPattern: /\/client\/?$/,
    },
    headings: {
      create: clientData.headings.addClient,
      view: clientData.headings.viewClient,
      edit: clientData.headings.editClient,
    },
    messages: {
      created: clientData.messages.createSuccess,
      saved: clientData.messages.saveSuccess,
      duplicateEmail: addTempData.messages.duplicateEmail,
    },
    editSuffixes: {
      cancelled: '_CancelledEdit',
      updated: '_Updated',
    },
    generateClient: clientData.generateClient,
  },
  httpStatus: {
    created: 201,
    ok: 200,
    conflict: 409,
  },
};
