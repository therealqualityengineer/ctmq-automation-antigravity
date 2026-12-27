import { test, expect } from '../../fixtures/customFixtures';
import { ordersData } from '../../test-data/ordersData';

test.describe('CTMQ-86 - Orders New Order Popup Modal & Create Order Functionality', { tag: ['@regression', '@CTMQ-86', '@module:orders', '@critical'] }, () => {
  test('TC-01/TC-08/TC-09 - Verify modal shell, single top action bar, mandatory asterisks, exclusions, validation recovery & Reset Form', async ({
    authenticatedOrdersPage,
  }) => {
    await expect(authenticatedOrdersPage.heading).toHaveText(ordersData.headings.page);
    await expect(authenticatedOrdersPage.newButton).toBeVisible();

    await authenticatedOrdersPage.openNewOrderModal();
    await expect(authenticatedOrdersPage.modalTitle).toHaveText(ordersData.headings.modal);
    await expect(authenticatedOrdersPage.modalCloseButton).toBeVisible();

    // Verify all 4 action buttons exist once in the single top action bar (CTMQ-97 removed bottom bar)
    for (const label of ordersData.buttons.toolbarActions) {
      const layout = await authenticatedOrdersPage.getToolbarActionLayout(label);
      expect(layout.count, `${label} should appear once in the top action bar`).toBe(1);
    }

    // Verify 8 mandatory labels carry red asterisk (*) and Temp Name does not
    for (const field of ordersData.fieldIndicators) {
      const state = await authenticatedOrdersPage.getFieldLabelAsteriskState(field.htmlFor);
      expect(state.text, `Label for ${field.htmlFor} should contain ${field.labelText}`).toContain(
        field.labelText
      );
      expect(
        state.hasRedAsterisk,
        `Mandatory asterisk mismatch for ${field.labelText}`
      ).toBe(field.required);
    }

    // Verify none of the excluded legacy fields are rendered
    const excludedFound = await authenticatedOrdersPage.findExcludedLegacyTerms(
      ordersData.excludedLegacyTerms
    );
    expect(excludedFound).toEqual([]);

    // Trigger empty submit -> verify FeedbackBanner + inline errors + buttons never stuck
    await authenticatedOrdersPage.clickSaveAction('Save & Done');
    await expect(authenticatedOrdersPage.modalFeedbackBanner).toContainText(
      ordersData.messages.emptySubmitAlert
    );
    const inlineErrors = await authenticatedOrdersPage.getInlineValidationErrors();
    for (const expectedError of ordersData.messages.expectedInlineRequiredErrors) {
      expect(inlineErrors).toContain(expectedError);
    }
    expect(await authenticatedOrdersPage.areSaveButtonsEnabled()).toBe(true);

    // Dirty fields + click Reset Form -> zero POST requests, modal stays open, fields & errors cleared
    await authenticatedOrdersPage.fillJobDate(ordersData.sampleDates.dynamicCheck);
    const defaultTypeBefore = await authenticatedOrdersPage.getSelectedOrderTypeText();
    const postCount = await authenticatedOrdersPage.countOrderPostsDuring(async () => {
      await authenticatedOrdersPage.clickResetForm();
    });
    expect(postCount).toBe(0);
    await expect(authenticatedOrdersPage.modalDialog).toBeVisible();
    await expect(authenticatedOrdersPage.modalFeedbackBanner).toBeHidden();
    await expect(authenticatedOrdersPage.clientInput).toHaveValue('');
    await expect(authenticatedOrdersPage.tempInput).toHaveValue('');
    await expect(authenticatedOrdersPage.jobDateInput).toHaveValue('');
    await expect(authenticatedOrdersPage.shiftSelect).toHaveValue('');
    await expect(authenticatedOrdersPage.startTimeInput).toHaveValue('');
    await expect(authenticatedOrdersPage.endTimeInput).toHaveValue('');
    await expect(authenticatedOrdersPage.specialtyTrigger).toBeDisabled();
    expect(await authenticatedOrdersPage.getSelectedOrderTypeText()).toBe(defaultTypeBefore);
  });

  test('TC-02/TC-03 - Verify Active-only Client & Temp lookups (Browse, Search, Enter, Select, Clear & No matches)', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('Lkp'),
      cleanup,
      { seedInactiveClient: true, seedInactiveTemp: true }
    );
    await authenticatedOrdersPage.openNewOrderModal();

    // Client Browse excludes Inactive client and includes Active client
    await authenticatedOrdersPage.browseClients();
    await expect(authenticatedOrdersPage.getClientMatchOption(seed.activeClientName)).toBeVisible();
    await expect(authenticatedOrdersPage.getClientMatchOption(seed.inactiveClientName)).toBeHidden();
    await authenticatedOrdersPage.clearClient();

    // Client Search via Search button + Select + Clear
    await authenticatedOrdersPage.searchClient(seed.activeClientName, false);
    await authenticatedOrdersPage.selectClientMatch(seed.activeClientName);
    await expect(authenticatedOrdersPage.clientInput).toHaveValue(seed.activeClientName);
    await authenticatedOrdersPage.clearClient();
    await expect(authenticatedOrdersPage.clientInput).toHaveValue('');

    // Client Search via Enter key
    await authenticatedOrdersPage.searchClient(seed.activeClientName, true);
    await expect(authenticatedOrdersPage.getClientMatchOption(seed.activeClientName)).toBeVisible();
    await authenticatedOrdersPage.clearClient();

    // Searching Inactive Client shows No matches found
    await authenticatedOrdersPage.searchClient(seed.inactiveClientName, false);
    await expect(authenticatedOrdersPage.getClientMatchOption(seed.inactiveClientName)).toBeHidden();
    await expect(authenticatedOrdersPage.modalDialog).toContainText(ordersData.messages.noMatches);
    await authenticatedOrdersPage.clearClient();

    // Temp Browse excludes Inactive temp and includes Active temp
    await authenticatedOrdersPage.browseTemps();
    await expect(authenticatedOrdersPage.getTempMatchOption(seed.activeTempFirstName)).toBeVisible();
    await expect(authenticatedOrdersPage.getTempMatchOption(seed.inactiveTempFirstName)).toBeHidden();
    await authenticatedOrdersPage.clearTemp();

    // Temp Search via Enter + Select + Clear
    await authenticatedOrdersPage.searchTemp(seed.activeTempFirstName, true);
    await authenticatedOrdersPage.selectTempMatch(seed.activeTempFirstName);
    await expect(authenticatedOrdersPage.tempInput).toHaveValue(seed.activeTempFullName);
    await authenticatedOrdersPage.clearTemp();
    await expect(authenticatedOrdersPage.tempInput).toHaveValue('');

    // Searching Inactive Temp via Search button shows No matches found
    await authenticatedOrdersPage.searchTemp(seed.inactiveTempFirstName, false);
    await expect(authenticatedOrdersPage.getTempMatchOption(seed.inactiveTempFirstName)).toBeHidden();
    await expect(authenticatedOrdersPage.modalDialog).toContainText(ordersData.messages.noMatches);
  });

  test('TC-04 - Verify dynamic master integrations (PerDiem default & filter, Shift time auto-fill, Cert -> Specialty cascade)', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('Dyn'),
      cleanup,
      {
        seedActiveClient: false,
        seedActiveTemp: false,
        seedAltCertSpec: true,
        seedInactiveCert: true,
        seedAltPerDiemType: true,
        seedHiddenPerDiemType: true,
      }
    );
    await authenticatedOrdersPage.openNewOrderModal();

    // Order Type defaults to isDefault Active PerDiem and excludes Hidden & LongTerm
    expect(await authenticatedOrdersPage.getSelectedOrderTypeText()).toBe(seed.defaultOrderTypeName);
    const typeOptions = await authenticatedOrdersPage.getOrderTypeOptionTexts();
    expect(typeOptions).toContain(seed.defaultOrderTypeName);
    expect(typeOptions).toContain(seed.altOrderTypeName);
    expect(typeOptions).not.toContain(seed.hiddenOrderTypeName);
    expect(typeOptions).not.toContain(seed.defaultLongTermOrderTypeName);

    // Job Date direct keyboard entry
    await authenticatedOrdersPage.fillJobDate(ordersData.sampleDates.dynamicCheck);
    await expect(authenticatedOrdersPage.jobDateInput).toHaveValue(ordersData.sampleDates.dynamicCheck);

    // Shift selection auto-populates Start and End times
    await authenticatedOrdersPage.selectShiftByLabel(seed.shiftName);
    await expect(authenticatedOrdersPage.startTimeInput).toHaveValue(seed.shiftStart24h);
    await expect(authenticatedOrdersPage.endTimeInput).toHaveValue(seed.shiftEnd24h);

    // Certification lists Active only (excludes Inactive)
    const certOptions = await authenticatedOrdersPage.getCertificationDropdownOptions();
    expect(certOptions).toContain(seed.baseCertName);
    expect(certOptions).toContain(seed.altCertName);
    expect(certOptions).not.toContain(seed.inactiveCertName);

    // Selecting baseCert filters Specialty to mapped baseSpec only
    await expect(authenticatedOrdersPage.specialtyTrigger).toBeDisabled();
    await authenticatedOrdersPage.selectCertification(seed.baseCertName);
    await expect(authenticatedOrdersPage.specialtyTrigger).toBeEnabled();
    const baseSpecOptions = await authenticatedOrdersPage.getSpecialtyDropdownOptions();
    expect(baseSpecOptions).toContain(seed.baseSpecName);
    expect(baseSpecOptions).not.toContain(seed.altSpecName);
    await authenticatedOrdersPage.selectSpecialty(seed.baseSpecName);
    await expect(authenticatedOrdersPage.specialtyTrigger).toContainText(seed.baseSpecName);

    // Switching Certification to altCert clears previous unmapped Specialty & updates Specialty list
    await authenticatedOrdersPage.selectCertification(seed.altCertName);
    await expect(authenticatedOrdersPage.specialtyTrigger).toContainText(
      ordersData.messages.specialtyEnabledPlaceholder
    );
    const altSpecOptions = await authenticatedOrdersPage.getSpecialtyDropdownOptions();
    expect(altSpecOptions).toContain(seed.altSpecName);
    expect(altSpecOptions).not.toContain(seed.baseSpecName);
  });

  test('TC-05/TC-11 - Verify Save & Done (filled & open/unfilled), Start/End override, Close dismissal & Neon DB persistence', { tag: '@smoke' }, async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    cleanup.trackCreated('order');
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('Done'),
      cleanup
    );
    const baselineIds = await authenticatedOrdersPage.getCoreTableBaselineIdsFromDb();

    // 1. Filled order (with Active Temp) via top Save & Done
    await authenticatedOrdersPage.openNewOrderModal();
    await authenticatedOrdersPage.fillOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      tempSearchTerm: seed.activeTempFirstName,
      tempFullName: seed.activeTempFirstName,
      jobDate: ordersData.sampleDates.filledOrder,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });
    const filledResult = await authenticatedOrdersPage.submitAndCaptureOrderResponse('Save & Done');
    expect(filledResult.status).toBe(201);
    cleanup.trackOrder(filledResult.body?.id);
    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();
    await expect(authenticatedOrdersPage.pageFeedbackBanner).toContainText(
      ordersData.messages.createdOnPage
    );

    const filledRow = await authenticatedOrdersPage.getOrderFromDb(filledResult.body.id);
    expect(filledRow).not.toBeNull();
    expect(Number(filledRow!.client_id)).toBe(seed.activeClientId);
    expect(Number(filledRow!.temp_id)).toBe(seed.activeTempId);
    expect(filledRow!.certification).toBe(seed.baseCertName);
    expect(filledRow!.specialty).toBe(seed.baseSpecName);

    // 2. Open/unfilled order (no Temp) + editable Start/End override via top Save & Done
    await authenticatedOrdersPage.openNewOrderModal();
    await authenticatedOrdersPage.fillOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      jobDate: ordersData.sampleDates.timeOverride,
      shiftLabel: seed.shiftName,
      overrideStartTime: ordersData.customTimes.overrideStart,
      overrideEndTime: ordersData.customTimes.overrideEnd,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });
    const openResult = await authenticatedOrdersPage.submitAndCaptureOrderResponse('Save & Done');
    expect(openResult.status).toBe(201);
    cleanup.trackOrder(openResult.body?.id);
    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();

    const openRow = await authenticatedOrdersPage.getOrderFromDb(openResult.body.id);
    expect(openRow).not.toBeNull();
    expect(openRow!.temp_id).toBeNull();
    expect(String(openRow!.start_time)).toContain(ordersData.customTimes.overrideStart);
    expect(String(openRow!.end_time)).toContain(ordersData.customTimes.overrideEnd);

    // 3. Close control dismisses modal without saving
    await authenticatedOrdersPage.openNewOrderModal();
    await authenticatedOrdersPage.fillJobDate(ordersData.sampleDates.dismissCheck);
    const closePosts = await authenticatedOrdersPage.countOrderPostsDuring(async () => {
      await authenticatedOrdersPage.closeModal();
    });
    expect(closePosts).toBe(0);

    // 4. Core tables & permanent baseline records intact (parallel-safe, zero data loss)
    const postCounts = await authenticatedOrdersPage.getCoreTableCountsFromDb();
    for (const [tableName, count] of Object.entries(postCounts)) {
      expect(count, `Core table ${tableName} is unexpectedly empty`).toBeGreaterThan(0);
    }
    const baselinePresent = await authenticatedOrdersPage.verifyCoreTableBaselineIdsInDb(baselineIds);
    for (const [tableName, stillExists] of Object.entries(baselinePresent)) {
      expect(stillExists, `Baseline record #${baselineIds[tableName]} missing from core table ${tableName}`).toBe(true);
    }
  });

  test('TC-06/TC-07 - Verify Save & New resets to defaults and Save & Clone retains values for rapid second order', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    cleanup.trackCreated('order');
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('Rapid'),
      cleanup,
      { seedAltPerDiemType: true }
    );
    await authenticatedOrdersPage.openNewOrderModal();

    // 1. Save & New (using non-default Order Type to prove isDefault restoration)
    await authenticatedOrdersPage.fillOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      tempSearchTerm: seed.activeTempFirstName,
      tempFullName: seed.activeTempFirstName,
      jobDate: ordersData.sampleDates.saveAndNew,
      orderTypeLabel: seed.altOrderTypeName,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });
    const saveNewResult = await authenticatedOrdersPage.submitAndCaptureOrderResponse('Save & New');
    expect(saveNewResult.status).toBe(201);
    cleanup.trackOrder(saveNewResult.body?.id);
    authenticatedOrdersPage.registerOrderResetToDefaultsOnCleanup(cleanup, saveNewResult.body?.id, seed);

    await expect(authenticatedOrdersPage.modalDialog).toBeVisible();
    await expect(authenticatedOrdersPage.modalFeedbackBanner).toContainText(
      ordersData.messages.createdSaveNew
    );
    await expect(authenticatedOrdersPage.clientInput).toHaveValue('');
    await expect(authenticatedOrdersPage.tempInput).toHaveValue('');
    await expect(authenticatedOrdersPage.jobDateInput).toHaveValue('');
    await expect(authenticatedOrdersPage.shiftSelect).toHaveValue('');
    await expect(authenticatedOrdersPage.specialtyTrigger).toBeDisabled();
    expect(await authenticatedOrdersPage.getSelectedOrderTypeText()).toBe(seed.defaultOrderTypeName);

    // 2. Save & Clone (retains all entered fields including non-default Order Type, allows editing & saving clone)
    await authenticatedOrdersPage.fillOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      tempSearchTerm: seed.activeTempFirstName,
      tempFullName: seed.activeTempFirstName,
      jobDate: ordersData.sampleDates.saveAndCloneInitial,
      orderTypeLabel: seed.altOrderTypeName,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });
    const clone1Result = await authenticatedOrdersPage.submitAndCaptureOrderResponse('Save & Clone');
    expect(clone1Result.status).toBe(201);
    cleanup.trackOrder(clone1Result.body?.id);
    authenticatedOrdersPage.registerOrderResetToDefaultsOnCleanup(cleanup, clone1Result.body?.id, seed);

    await expect(authenticatedOrdersPage.modalDialog).toBeVisible();
    await expect(authenticatedOrdersPage.modalFeedbackBanner).toContainText(
      ordersData.messages.createdSaveClone
    );
    await expect(authenticatedOrdersPage.clientInput).toHaveValue(seed.activeClientName);
    await expect(authenticatedOrdersPage.tempInput).toHaveValue(seed.activeTempFullName);
    await expect(authenticatedOrdersPage.jobDateInput).toHaveValue(
      ordersData.sampleDates.saveAndCloneInitial
    );
    await expect(authenticatedOrdersPage.startTimeInput).toHaveValue(seed.shiftStart24h);
    await expect(authenticatedOrdersPage.endTimeInput).toHaveValue(seed.shiftEnd24h);
    await expect(authenticatedOrdersPage.certificationTrigger).toContainText(seed.baseCertName);
    await expect(authenticatedOrdersPage.specialtyTrigger).toContainText(seed.baseSpecName);
    expect(await authenticatedOrdersPage.getSelectedOrderTypeText()).toBe(seed.altOrderTypeName);

    // Adjust Job Date and save 2nd distinct cloned order
    await authenticatedOrdersPage.fillJobDate(ordersData.sampleDates.saveAndCloneModified);
    const clone2Result = await authenticatedOrdersPage.submitAndCaptureOrderResponse('Save & Done');
    expect(clone2Result.status).toBe(201);
    cleanup.trackOrder(clone2Result.body?.id);
    authenticatedOrdersPage.registerOrderResetToDefaultsOnCleanup(cleanup, clone2Result.body?.id, seed);
    expect(clone2Result.body.id).not.toBe(clone1Result.body.id);
    expect(clone2Result.body.jobDate).toBe(ordersData.sampleDates.saveAndCloneModified);
    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();
  });

  test('TC-10 - Verify POST /api/orders 401 auth guard, 400 validation matrix (loop-driven) & active-only API filters', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('Api'),
      cleanup,
      {
        seedInactiveClient: true,
        seedInactiveTemp: true,
        seedAltCertSpec: true,
        seedInactiveCert: true,
        seedHiddenPerDiemType: true,
      }
    );

    // 1. Unauthenticated POST /api/orders returns 401
    const unauthStatus = await authenticatedOrdersPage.createOrderUnauthenticatedViaApi({
      clientId: seed.activeClientId,
      jobDate: ordersData.sampleDates.apiValidation,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    });
    expect(unauthStatus).toBe(401);

    // 2. Parameterized loop across all 10 invalid authenticated payloads -> clean 400 JSON
    const negativeCases = ordersData.buildNegativeApiCases(seed);
    for (const negCase of negativeCases) {
      const res = await authenticatedOrdersPage.createOrderViaApi(negCase.payload);
      if (res.status === 201 && res.data?.id) {
        cleanup.trackOrder(res.data.id);
      }
      expect(res.status, `Expected 400 for "${negCase.name}"`).toBe(negCase.expectedStatus);
      const message = String(res.data?.message || res.data?.error || JSON.stringify(res.data));
      expect(message, `Unexpected error text for "${negCase.name}"`).toMatch(
        negCase.expectedMessagePattern
      );
    }

    // 3. Active-only query parameters on GET /api/clients and GET /api/temps exclude Inactive records
    const activeClients = await authenticatedOrdersPage.getActiveClientsViaApi();
    expect(activeClients.some((c) => c.id === seed.activeClientId)).toBe(true);
    expect(activeClients.some((c) => c.id === seed.inactiveClientId)).toBe(false);

    const activeTemps = await authenticatedOrdersPage.getActiveTempsViaApi();
    expect(activeTemps.some((t) => t.id === seed.activeTempId)).toBe(true);
    expect(activeTemps.some((t) => t.id === seed.inactiveTempId)).toBe(false);
  });
});
