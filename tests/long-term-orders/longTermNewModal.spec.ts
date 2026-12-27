import { test, expect } from '../../fixtures/customFixtures';
import { defaultEntities } from '../../test-data/defaultEntities';
import { ordersData } from '../../test-data/ordersData';

test.describe('CTMQ-87 - Long Term New Long Term Order Popup Modal & Create Functionality', () => {
  test('TC-01/TC-06 - Verify modal shell, 9 mandatory red asterisks, Start/End Dates, excluded legacy terms, empty & End Date < Start Date validation & Close dismissal', { tag: ['@smoke', '@module:long-term', '@critical'] }, async ({
    authenticatedLongTermPage,
    cleanup,
  }) => {
    const seed = await authenticatedLongTermPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('LTVal'),
      cleanup,
      { seedActiveTemp: false }
    );

    await expect(authenticatedLongTermPage.newButton).toBeVisible();
    await authenticatedLongTermPage.openNewLongTermOrderModal();
    await expect(authenticatedLongTermPage.modalTitle).toHaveText(ordersData.headings.longTermModal);
    await expect(authenticatedLongTermPage.modalCloseButton).toBeVisible();

    // Single top action bar (per completed CTMQ-97) with zero duplicate bottom footer
    const layout = await authenticatedLongTermPage.getModalCardLayout(ordersData.buttons.toolbarActions);
    expect(layout.directChildCount).toBe(3);
    expect(layout.hasTrailingSiblingAfterBody).toBe(false);
    for (const actionLabel of ordersData.buttons.toolbarActions) {
      expect(layout.buttonCounts[actionLabel], `Expected 1 "${actionLabel}" button`).toBe(1);
    }

    // Start Date & End Date replace single Job Date
    await expect(authenticatedLongTermPage.startDateInput).toBeVisible();
    await expect(authenticatedLongTermPage.startDateInput).toHaveAttribute('type', 'date');
    await expect(authenticatedLongTermPage.endDateInput).toBeVisible();
    await expect(authenticatedLongTermPage.endDateInput).toHaveAttribute('type', 'date');
    await expect(authenticatedLongTermPage.jobDateInput).toBeHidden();

    // Loop over all 9 mandatory labels (red asterisk) + optional Temp Name (no asterisk)
    for (const field of ordersData.longTermFieldIndicators) {
      const state = await authenticatedLongTermPage.getFieldLabelAsteriskState(field.htmlFor);
      expect(state.text, `Label for #${field.htmlFor} should contain ${field.labelText}`).toContain(
        field.labelText
      );
      expect(state.hasRedAsterisk, `Red asterisk mismatch for ${field.labelText}`).toBe(field.required);
    }

    // Excluded legacy controls (including Job Date & Quantity) must not render
    const foundExcluded = await authenticatedLongTermPage.findExcludedLegacyTerms(
      ordersData.longTermExcludedLegacyTerms
    );
    expect(foundExcluded).toEqual([]);

    // Empty submit triggers FeedbackBanner + 8 inline errors, sends 0 POSTs & keeps buttons enabled
    const emptyPosts = await authenticatedLongTermPage.countLongTermOrderPostsDuring(async () => {
      await authenticatedLongTermPage.clickSaveAction('Save & Done');
      await expect(authenticatedLongTermPage.modalFeedbackBanner).toContainText(
        ordersData.messages.emptySubmitAlert
      );
    });
    expect(emptyPosts).toBe(0);
    const inlineErrors = await authenticatedLongTermPage.getInlineValidationErrors();
    for (const expectedErr of ordersData.messages.longTermExpectedInlineRequiredErrors) {
      expect(inlineErrors).toContain(expectedErr);
    }
    expect(await authenticatedLongTermPage.areSaveButtonsEnabled()).toBe(true);

    // End Date earlier than Start Date is blocked client-side with clear validation error & 0 POSTs
    await authenticatedLongTermPage.fillLongTermOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      startDate: ordersData.longTermSampleDates.invalidRangeStart,
      endDate: ordersData.longTermSampleDates.invalidRangeEnd,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });
    const invalidDatePosts = await authenticatedLongTermPage.countLongTermOrderPostsDuring(async () => {
      await authenticatedLongTermPage.clickSaveAction('Save & Done');
      await expect(authenticatedLongTermPage.modalFeedbackBanner).toContainText(
        ordersData.messages.longTermDateRangeError
      );
    });
    expect(invalidDatePosts).toBe(0);
    expect(await authenticatedLongTermPage.getInlineValidationErrors()).toContain(
      ordersData.messages.longTermDateRangeError
    );
    await expect(authenticatedLongTermPage.modalDialog).toBeVisible();
    expect(await authenticatedLongTermPage.areSaveButtonsEnabled()).toBe(true);

    // Close control dismisses modal cleanly without sending POST
    const closePosts = await authenticatedLongTermPage.countLongTermOrderPostsDuring(async () => {
      await authenticatedLongTermPage.closeModal();
    });
    expect(closePosts).toBe(0);
    await expect(authenticatedLongTermPage.modalDialog).toBeHidden();
  });

  test('TC-02 - Verify Active-only Client & Temp Name lookups (Browse, Search, Enter, Select, Clear, No matches)', async ({
    authenticatedLongTermPage,
    cleanup,
  }) => {
    const seed = await authenticatedLongTermPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('LTLkp'),
      cleanup,
      { seedInactiveClient: true, seedInactiveTemp: true }
    );

    await authenticatedLongTermPage.openNewLongTermOrderModal();

    // --- Client Lookup ---
    await authenticatedLongTermPage.browseClients();
    await expect(authenticatedLongTermPage.getClientMatchOption(seed.activeClientName)).toBeVisible();
    expect(await authenticatedLongTermPage.getModalText()).not.toContain(seed.inactiveClientName);

    // Partial search via Enter + select + Clear
    await authenticatedLongTermPage.searchClient(seed.activeClientName.slice(0, 12), true);
    await authenticatedLongTermPage.selectClientMatch(seed.activeClientName);
    await expect(authenticatedLongTermPage.clientInput).toHaveValue(seed.activeClientName);

    await authenticatedLongTermPage.clearClient();
    await expect(authenticatedLongTermPage.clientInput).toHaveValue('');

    // Inactive Client & nonexistent search -> No matches
    await authenticatedLongTermPage.searchClient(seed.inactiveClientName, false);
    expect(await authenticatedLongTermPage.getModalText()).toContain(ordersData.messages.noMatches);
    await authenticatedLongTermPage.clearClient();

    await authenticatedLongTermPage.searchClient(ordersData.nonexistentSearchQuery, false);
    expect(await authenticatedLongTermPage.getModalText()).toContain(ordersData.messages.noMatches);
    await authenticatedLongTermPage.clearClient();

    // --- Temp Name Lookup ---
    await authenticatedLongTermPage.browseTemps();
    await expect(authenticatedLongTermPage.getTempMatchOption(seed.activeTempFirstName)).toBeVisible();
    expect(await authenticatedLongTermPage.getModalText()).not.toContain(seed.inactiveTempFirstName);

    // Partial search via Enter + select + Clear
    await authenticatedLongTermPage.searchTemp(seed.activeTempFirstName, true);
    await authenticatedLongTermPage.selectTempMatch(seed.activeTempFirstName);
    await expect(authenticatedLongTermPage.tempInput).toHaveValue(seed.activeTempFullName);

    await authenticatedLongTermPage.clearTemp();
    await expect(authenticatedLongTermPage.tempInput).toHaveValue('');

    // Inactive Temp & nonexistent search -> No matches
    await authenticatedLongTermPage.searchTemp(seed.inactiveTempFirstName, false);
    expect(await authenticatedLongTermPage.getModalText()).toContain(ordersData.messages.noMatches);
    await authenticatedLongTermPage.clearTemp();

    await authenticatedLongTermPage.searchTemp(ordersData.nonexistentSearchQuery, false);
    expect(await authenticatedLongTermPage.getModalText()).toContain(ordersData.messages.noMatches);
  });

  test('TC-03 - Verify dynamic master integrations (LongTerm Type default & filter, Shift auto-fill, Cert -> Specialty cascade)', async ({
    authenticatedLongTermPage,
    cleanup,
  }) => {
    const seed = await authenticatedLongTermPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('LTDyn'),
      cleanup,
      {
        seedActiveClient: false,
        seedActiveTemp: false,
        seedAltCertSpec: true,
        seedInactiveCert: true,
        seedAltLongTermType: true,
        seedHiddenLongTermType: true,
        seedHiddenPerDiemType: true,
      }
    );

    await authenticatedLongTermPage.openNewLongTermOrderModal();

    // 1. Order Type dropdown: Active LongTerm only (excludes PerDiem & Hidden) and pre-selects isDefault
    const selectedType = await authenticatedLongTermPage.getSelectedOrderTypeText();
    expect(selectedType).toBe(seed.defaultLongTermOrderTypeName);

    const typeOptions = await authenticatedLongTermPage.getOrderTypeOptionTexts();
    expect(typeOptions).toContain(seed.defaultLongTermOrderTypeName);
    expect(typeOptions).toContain(defaultEntities.orderTypes.longTerm);
    expect(typeOptions).toContain(seed.longTermOrderTypeName);
    expect(typeOptions).not.toContain(seed.hiddenLongTermOrderTypeName);
    expect(typeOptions).not.toContain(seed.defaultOrderTypeName);
    expect(typeOptions).not.toContain(seed.hiddenOrderTypeName);

    // 2. Start Date & End Date accept valid dates
    await authenticatedLongTermPage.startDateInput.fill(ordersData.longTermSampleDates.filledStart);
    await authenticatedLongTermPage.endDateInput.fill(ordersData.longTermSampleDates.filledEnd);
    await expect(authenticatedLongTermPage.startDateInput).toHaveValue(ordersData.longTermSampleDates.filledStart);
    await expect(authenticatedLongTermPage.endDateInput).toHaveValue(ordersData.longTermSampleDates.filledEnd);

    // 3. Selecting a Shift auto-populates Start & End times from Admin Shift configuration
    await authenticatedLongTermPage.selectShiftByLabel(seed.shiftName);
    await expect(authenticatedLongTermPage.startTimeInput).toHaveValue(seed.shiftStart24h);
    await expect(authenticatedLongTermPage.endTimeInput).toHaveValue(seed.shiftEnd24h);

    // 4. Certification dropdown lists Active certifications only (excludes Inactive)
    const certOptions = await authenticatedLongTermPage.getCertificationDropdownOptions();
    expect(certOptions).toContain(seed.baseCertName);
    expect(certOptions).toContain(seed.altCertName);
    expect(certOptions).not.toContain(seed.inactiveCertName);

    // 5. Bidirectional Certification -> Specialty cascade & reset on Cert switch
    await authenticatedLongTermPage.selectCertification(seed.baseCertName);
    const specsForBase = await authenticatedLongTermPage.getSpecialtyDropdownOptions();
    expect(specsForBase).toContain(seed.baseSpecName);
    expect(specsForBase).not.toContain(seed.altSpecName);
    await authenticatedLongTermPage.selectSpecialty(seed.baseSpecName);
    await expect(authenticatedLongTermPage.specialtyTrigger).toContainText(seed.baseSpecName);

    await authenticatedLongTermPage.selectCertification(seed.altCertName);
    await expect(authenticatedLongTermPage.specialtyTrigger).not.toContainText(seed.baseSpecName);
    const specsForAlt = await authenticatedLongTermPage.getSpecialtyDropdownOptions();
    expect(specsForAlt).toContain(seed.altSpecName);
    expect(specsForAlt).not.toContain(seed.baseSpecName);
  });

  test('TC-04 - Verify Save & Done persists filled (with Temp + overridden times) & open/unfilled same-day Long Term orders in Neon DB', { tag: '@smoke' }, async ({
    authenticatedLongTermPage,
    cleanup,
  }) => {
    cleanup.trackCreated('longTermOrder');
    const seed = await authenticatedLongTermPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('LTDone'),
      cleanup
    );

    // 1. Filled Long Term Order (with Active Temp & overridden Start/End times)
    await authenticatedLongTermPage.openNewLongTermOrderModal();
    await authenticatedLongTermPage.fillLongTermOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      tempSearchTerm: seed.activeTempFirstName,
      tempFullName: seed.activeTempFirstName,
      startDate: ordersData.longTermSampleDates.filledStart,
      endDate: ordersData.longTermSampleDates.filledEnd,
      shiftLabel: seed.shiftName,
      overrideStartTime: ordersData.customTimes.overrideStart,
      overrideEndTime: ordersData.customTimes.overrideEnd,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });
    const filledResult = await authenticatedLongTermPage.submitLongTermOrderAndCaptureResponse('Save & Done');
    expect(filledResult.status).toBe(201);
    cleanup.trackLongTermOrder(filledResult.body?.id);
    await expect(authenticatedLongTermPage.modalDialog).toBeHidden();
    await expect(authenticatedLongTermPage.pageFeedbackBanner).toContainText(
      ordersData.messages.longTermCreatedOnPage
    );

    const filledRow = await authenticatedLongTermPage.getLongTermOrderFromDb(filledResult.body.id);
    expect(filledRow).not.toBeNull();
    expect(Number(filledRow!.client_id)).toBe(seed.activeClientId);
    expect(Number(filledRow!.temp_id)).toBe(seed.activeTempId);
    expect(filledRow!.start_date).toBe(ordersData.longTermSampleDates.filledStart);
    expect(filledRow!.end_date).toBe(ordersData.longTermSampleDates.filledEnd);
    expect(String(filledRow!.start_time)).toContain(ordersData.customTimes.overrideStart);
    expect(String(filledRow!.end_time)).toContain(ordersData.customTimes.overrideEnd);
    expect(filledRow!.certification).toBe(seed.baseCertName);
    expect(filledRow!.specialty).toBe(seed.baseSpecName);
    expect(Number(filledRow!.order_type_id)).toBe(seed.defaultLongTermOrderTypeId);

    // 2. Open/unfilled Long Term Order (no Temp) + same-day boundary (End Date === Start Date)
    await authenticatedLongTermPage.openNewLongTermOrderModal();
    await authenticatedLongTermPage.fillLongTermOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      startDate: ordersData.longTermSampleDates.sameDay,
      endDate: ordersData.longTermSampleDates.sameDay,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });
    const openResult = await authenticatedLongTermPage.submitLongTermOrderAndCaptureResponse('Save & Done');
    expect(openResult.status).toBe(201);
    cleanup.trackLongTermOrder(openResult.body?.id);
    await expect(authenticatedLongTermPage.modalDialog).toBeHidden();
    await expect(authenticatedLongTermPage.pageFeedbackBanner).toContainText(
      ordersData.messages.longTermCreatedOnPage
    );

    const openRow = await authenticatedLongTermPage.getLongTermOrderFromDb(openResult.body.id);
    expect(openRow).not.toBeNull();
    expect(Number(openRow!.client_id)).toBe(seed.activeClientId);
    expect(openRow!.temp_id).toBeNull();
    expect(openRow!.start_date).toBe(ordersData.longTermSampleDates.sameDay);
    expect(openRow!.end_date).toBe(ordersData.longTermSampleDates.sameDay);
  });

  test('TC-05 - Verify Save & New, Save & Clone (+ adjusted clone save), and Reset Form state transitions', async ({
    authenticatedLongTermPage,
    cleanup,
  }) => {
    cleanup.trackCreated('longTermOrder');
    const seed = await authenticatedLongTermPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('LTRapid'),
      cleanup,
      { seedAltLongTermType: true }
    );

    await authenticatedLongTermPage.openNewLongTermOrderModal();

    // 1. Save & New: persists, shows in-modal success, keeps modal open & resets to defaults (including isDefault LongTerm Type)
    await authenticatedLongTermPage.fillLongTermOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      tempSearchTerm: seed.activeTempFirstName,
      tempFullName: seed.activeTempFirstName,
      startDate: ordersData.longTermSampleDates.saveNewStart,
      endDate: ordersData.longTermSampleDates.saveNewEnd,
      orderTypeLabel: seed.longTermOrderTypeName,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });
    const saveNewResult = await authenticatedLongTermPage.submitLongTermOrderAndCaptureResponse('Save & New');
    expect(saveNewResult.status).toBe(201);
    cleanup.trackLongTermOrder(saveNewResult.body?.id);
    authenticatedLongTermPage.registerLongTermOrderResetToDefaultsOnCleanup(cleanup, saveNewResult.body?.id, seed);

    await expect(authenticatedLongTermPage.modalDialog).toBeVisible();
    await expect(authenticatedLongTermPage.modalFeedbackBanner).toContainText(
      ordersData.messages.longTermCreatedSaveNew
    );
    await expect(authenticatedLongTermPage.clientInput).toHaveValue('');
    await expect(authenticatedLongTermPage.tempInput).toHaveValue('');
    await expect(authenticatedLongTermPage.startDateInput).toHaveValue('');
    await expect(authenticatedLongTermPage.endDateInput).toHaveValue('');
    expect(await authenticatedLongTermPage.getSelectedOrderTypeText()).toBe(seed.defaultLongTermOrderTypeName);

    // 2. Save & Clone: persists, shows in-modal success, keeps modal open with all entered values pre-filled
    await authenticatedLongTermPage.fillLongTermOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      tempSearchTerm: seed.activeTempFirstName,
      tempFullName: seed.activeTempFirstName,
      startDate: ordersData.longTermSampleDates.cloneStart,
      endDate: ordersData.longTermSampleDates.cloneEnd,
      orderTypeLabel: seed.longTermOrderTypeName,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });
    const cloneFirstResult = await authenticatedLongTermPage.submitLongTermOrderAndCaptureResponse('Save & Clone');
    expect(cloneFirstResult.status).toBe(201);
    cleanup.trackLongTermOrder(cloneFirstResult.body?.id);
    authenticatedLongTermPage.registerLongTermOrderResetToDefaultsOnCleanup(cleanup, cloneFirstResult.body?.id, seed);

    await expect(authenticatedLongTermPage.modalDialog).toBeVisible();
    await expect(authenticatedLongTermPage.modalFeedbackBanner).toContainText(
      ordersData.messages.longTermCreatedSaveClone
    );
    await expect(authenticatedLongTermPage.clientInput).toHaveValue(seed.activeClientName);
    await expect(authenticatedLongTermPage.tempInput).toHaveValue(seed.activeTempFullName);
    await expect(authenticatedLongTermPage.startDateInput).toHaveValue(ordersData.longTermSampleDates.cloneStart);
    await expect(authenticatedLongTermPage.endDateInput).toHaveValue(ordersData.longTermSampleDates.cloneEnd);
    await expect(authenticatedLongTermPage.certificationTrigger).toContainText(seed.baseCertName);
    await expect(authenticatedLongTermPage.specialtyTrigger).toContainText(seed.baseSpecName);
    expect(await authenticatedLongTermPage.getSelectedOrderTypeText()).toBe(seed.longTermOrderTypeName);

    // Tweak End Date and Save & Done to persist a distinct 2nd Long Term Order
    await authenticatedLongTermPage.endDateInput.fill(ordersData.longTermSampleDates.cloneAdjustedEnd);
    const cloneSecondResult = await authenticatedLongTermPage.submitLongTermOrderAndCaptureResponse('Save & Done');
    expect(cloneSecondResult.status).toBe(201);
    cleanup.trackLongTermOrder(cloneSecondResult.body?.id);
    authenticatedLongTermPage.registerLongTermOrderResetToDefaultsOnCleanup(cleanup, cloneSecondResult.body?.id, seed);
    expect(cloneSecondResult.body.id).not.toBe(cloneFirstResult.body.id);
    await expect(authenticatedLongTermPage.modalDialog).toBeHidden();

    // 3. Reset Form: clears fields, errors & restores default LongTerm Type with 0 POSTs
    await authenticatedLongTermPage.openNewLongTermOrderModal();
    await authenticatedLongTermPage.clickSaveAction('Save & Done');
    await expect(authenticatedLongTermPage.modalFeedbackBanner).toContainText(
      ordersData.messages.emptySubmitAlert
    );
    await authenticatedLongTermPage.startDateInput.fill(ordersData.longTermSampleDates.filledStart);
    await authenticatedLongTermPage.endDateInput.fill(ordersData.longTermSampleDates.filledEnd);
    await authenticatedLongTermPage.selectOrderTypeByLabel(seed.longTermOrderTypeName);

    const resetPosts = await authenticatedLongTermPage.countLongTermOrderPostsDuring(async () => {
      await authenticatedLongTermPage.clickResetForm();
    });
    expect(resetPosts).toBe(0);
    await expect(authenticatedLongTermPage.modalDialog).toBeVisible();
    await expect(authenticatedLongTermPage.startDateInput).toHaveValue('');
    await expect(authenticatedLongTermPage.endDateInput).toHaveValue('');
    await expect(authenticatedLongTermPage.modalFeedbackBanner).toBeHidden();
    expect(await authenticatedLongTermPage.getSelectedOrderTypeText()).toBe(seed.defaultLongTermOrderTypeName);
  });

  test('TC-07 - Verify POST /api/long-term-orders 401 auth guard, 400 validation matrix & additive DB schema integrity', async ({
    authenticatedLongTermPage,
    cleanup,
  }) => {
    const seed = await authenticatedLongTermPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('LTApi'),
      cleanup,
      {
        seedInactiveClient: true,
        seedInactiveTemp: true,
        seedAltCertSpec: true,
        seedInactiveCert: true,
        seedHiddenLongTermType: true,
      }
    );
    const baselineIds = await authenticatedLongTermPage.getCoreTableBaselineIdsFromDb();

    // 1. Unauthenticated POST returns 401 Unauthorized
    const unauthStatus = await authenticatedLongTermPage.createLongTermOrderUnauthenticatedViaApi({
      clientId: seed.activeClientId,
      startDate: ordersData.longTermSampleDates.apiStart,
      endDate: ordersData.longTermSampleDates.apiEnd,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
      orderTypeId: seed.defaultLongTermOrderTypeId,
    });
    expect(unauthStatus).toBe(401);

    // 2. Parameterized 400 validation matrix (11 invalid cases)
    const negativeCases = ordersData.buildLongTermNegativeApiCases(seed);
    for (const apiCase of negativeCases) {
      const res = await authenticatedLongTermPage.createLongTermOrderViaApi(apiCase.payload);
      expect(res.status, `Case "${apiCase.name}" should return ${apiCase.expectedStatus}`).toBe(
        apiCase.expectedStatus
      );
      expect(
        String(res.data?.message || JSON.stringify(res.data)),
        `Case "${apiCase.name}" error message mismatch`
      ).toMatch(apiCase.expectedMessagePattern);
    }

    // 3. Read-only DB check: long_term_orders schema columns & core master table baseline integrity
    const columns = await authenticatedLongTermPage.getLongTermOrdersColumnsFromDb();
    for (const requiredCol of ordersData.longTermRequiredDbColumns) {
      expect(columns, `Missing column "${requiredCol}" in long_term_orders`).toContain(requiredCol);
    }
    const intactMap = await authenticatedLongTermPage.verifyCoreTableBaselineIdsInDb(baselineIds);
    for (const [tableName, preserved] of Object.entries(intactMap)) {
      expect(preserved, `Baseline record missing in ${tableName}`).toBe(true);
    }
  });
});
