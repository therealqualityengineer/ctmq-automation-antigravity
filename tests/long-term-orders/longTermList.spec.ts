import { test, expect } from '../../fixtures/customFixtures';
import { ordersData } from '../../test-data/ordersData';

test.describe('CTMQ-105 - Long Term Orders Paginated List, Descending ID, Search & Edit Modal', { tag: ['@module:long-term'] }, () => {
  test.describe.configure({ mode: 'serial' });

  test('TC-01/TC-02 - Verify Long Term list layout, 9 columns, MM/DD/YYYY dates, unassigned Temp, blue ID links DESC & auto-refresh on create', async ({
    authenticatedLongTermPage,
  }) => {
    const master = await authenticatedLongTermPage.getReusableActiveLongTermMasterData();

    // Seed 1 unassigned & 1 assigned Long Term order via API for deterministic format verification
    const unassignedRes = await authenticatedLongTermPage.createLongTermOrderViaApi({
      clientId: master.clientId,
      tempId: null,
      startDate: ordersData.longTermList.editDates.initialStart,
      endDate: ordersData.longTermList.editDates.initialEnd,
      shiftOptionId: master.shiftId,
      startTime: master.shiftStart24h,
      endTime: master.shiftEnd24h,
      certification: master.certName,
      specialty: master.specName,
      orderTypeId: master.defaultLongTermOrderTypeId,
    });
    expect(unassignedRes.status).toBe(201);
    const unassignedOrderId = Number(unassignedRes.data.id);

    const assignedRes = await authenticatedLongTermPage.createLongTermOrderViaApi({
      clientId: master.clientId,
      tempId: master.tempId,
      startDate: ordersData.longTermList.editDates.initialStart,
      endDate: ordersData.longTermList.editDates.initialEnd,
      shiftOptionId: master.shiftId,
      startTime: master.shiftStart24h,
      endTime: master.shiftEnd24h,
      certification: master.certName,
      specialty: master.specName,
      orderTypeId: master.defaultLongTermOrderTypeId,
    });
    expect(assignedRes.status).toBe(201);
    const assignedOrderId = Number(assignedRes.data.id);

    await authenticatedLongTermPage.gotoLongTermAndWaitForList();

    // Full-width layout, heading, New button, Search placeholder, pagination footer
    await expect(authenticatedLongTermPage.heading).toHaveText(ordersData.headings.longTermPage);
    await expect(authenticatedLongTermPage.newButton).toBeVisible();
    await expect(authenticatedLongTermPage.searchInput).toHaveAttribute(
      'placeholder',
      ordersData.longTermList.searchPlaceholderPattern
    );
    await expect(authenticatedLongTermPage.listSearchButton).toBeVisible();

    const layout = await authenticatedLongTermPage.getOrdersListLayoutSnapshot();
    expect(layout.asideCount).toBe(0);
    expect(layout.tableWrapperHasOverflowXAuto).toBe(true);
    expect(layout.paginationText).toMatch(/^Page 1 of \d+ \(\d+ total\)$/);

    // Verify all 9 CTMQ-105 required column headers appear in exact relative order
    let lastHeaderIdx = -1;
    for (const requiredCol of ordersData.longTermList.requiredColumnsInOrder) {
      const idx = layout.headers.indexOf(requiredCol);
      expect(idx, `Column "${requiredCol}" should be present in table headers`).toBeGreaterThan(lastHeaderIdx);
      lastHeaderIdx = idx;
    }

    // Blue clickable Long Term Order ID button & strict descending sort order
    expect(layout.firstOrderIdLink).not.toBeNull();
    expect(layout.firstOrderIdLink!.tag).toBe('BUTTON');
    expect(layout.firstOrderIdLink!.className).toContain('text-blue-600');
    expect(layout.firstOrderIdLink!.cursor).toBe('pointer');
    expect(layout.rowIds.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < layout.rowIds.length; i++) {
      expect(layout.rowIds[i - 1]).toBeGreaterThan(layout.rowIds[i]);
    }

    // Verify MM/DD/YYYY date formatting, Shift format, assigned Temp & unassigned em-dash
    const assignedRow = await authenticatedLongTermPage.getRowByOrderIdAsMap(assignedOrderId);
    expect(assignedRow['Client']).toBe(master.clientFullName);
    expect(assignedRow['Temp']).toBe(master.tempFullName);
    expect(assignedRow['Job Start Date']).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(assignedRow['Job End Date']).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(assignedRow['Shift']).toBe(master.shiftDisplayLabel);
    expect(assignedRow['Certification']).toBe(master.certName);
    expect(assignedRow['Specialty']).toBe(master.specName);
    expect(assignedRow['Order Type']).toBe(master.defaultLongTermOrderTypeName);

    const unassignedRow = await authenticatedLongTermPage.getRowByOrderIdAsMap(unassignedOrderId);
    expect(unassignedRow['Temp']).toBe(ordersData.list.unassignedTempDisplay);

    // TC-02: Auto-refresh & Page 1 reset after creating orders via + New (Save & Done, Save & New, Save & Clone)
    if (await authenticatedLongTermPage.nextPageButton.isEnabled()) {
      await authenticatedLongTermPage.goToNextLongTermPage();
      expect(await authenticatedLongTermPage.getPaginationFooterText()).toMatch(/^Page 2 of /);
    }

    await authenticatedLongTermPage.openNewLongTermOrderModal();
    await authenticatedLongTermPage.fillLongTermOrderForm({
      clientSearchTerm: master.clientFullName,
      clientFullName: master.clientFullName,
      tempSearchTerm: master.tempFirstName,
      tempFullName: master.tempFullName,
      startDate: ordersData.longTermList.editDates.initialStart,
      endDate: ordersData.longTermList.editDates.initialEnd,
      shiftLabel: master.shiftName,
      certification: master.certName,
      specialty: master.specName,
    });
    const saveDoneRes = await authenticatedLongTermPage.submitLongTermOrderAndCaptureResponse('Save & Done');
    expect(saveDoneRes.status).toBe(201);
    const saveDoneId = Number(saveDoneRes.body.id);

    await expect(authenticatedLongTermPage.modalDialog).toBeHidden();
    await expect(authenticatedLongTermPage.pageFeedbackBanner).toContainText(
      ordersData.messages.longTermCreatedOnPage
    );
    await authenticatedLongTermPage.waitForOrdersTableLoaded();
    expect(await authenticatedLongTermPage.getPaginationFooterText()).toMatch(/^Page 1 of /);
    const idsAfterSaveDone = await authenticatedLongTermPage.getVisibleOrderIds();
    expect(idsAfterSaveDone[0]).toBe(saveDoneId);

    // Create Order A via Save & New and Order B via Save & Clone, then Close -> verify top 3 descending
    await authenticatedLongTermPage.openNewLongTermOrderModal();
    await authenticatedLongTermPage.fillLongTermOrderForm({
      clientSearchTerm: master.clientFullName,
      clientFullName: master.clientFullName,
      startDate: ordersData.longTermList.editDates.initialStart,
      endDate: ordersData.longTermList.editDates.initialEnd,
      shiftLabel: master.shiftName,
      certification: master.certName,
      specialty: master.specName,
    });
    const saveNewRes = await authenticatedLongTermPage.submitLongTermOrderAndCaptureResponse('Save & New');
    expect(saveNewRes.status).toBe(201);
    const orderAId = Number(saveNewRes.body.id);

    await authenticatedLongTermPage.fillLongTermOrderForm({
      clientSearchTerm: master.clientFullName,
      clientFullName: master.clientFullName,
      startDate: ordersData.longTermList.editDates.initialStart,
      endDate: ordersData.longTermList.editDates.savedEnd,
      shiftLabel: master.shiftName,
      certification: master.certName,
      specialty: master.specName,
    });
    const saveCloneRes = await authenticatedLongTermPage.submitLongTermOrderAndCaptureResponse('Save & Clone');
    expect(saveCloneRes.status).toBe(201);
    const orderBId = Number(saveCloneRes.body.id);

    await authenticatedLongTermPage.closeModal();
    await authenticatedLongTermPage.waitForOrdersTableLoaded();
    const topIds = await authenticatedLongTermPage.getVisibleOrderIds();
    expect(topIds.slice(0, 3)).toEqual([orderBId, orderAId, saveDoneId]);
  });

  test('TC-03 - Verify clickable blue Long Term Order ID opens pre-filled Edit modal with Reset Form, Save & Done, Save & New & Save & Clone', async ({
    authenticatedLongTermPage,
  }) => {
    const master = await authenticatedLongTermPage.getReusableActiveLongTermMasterData();

    const seedRes = await authenticatedLongTermPage.createLongTermOrderViaApi({
      clientId: master.clientId,
      tempId: null,
      startDate: ordersData.longTermList.editDates.initialStart,
      endDate: ordersData.longTermList.editDates.initialEnd,
      shiftOptionId: master.shiftId,
      startTime: master.shiftStart24h,
      endTime: master.shiftEnd24h,
      certification: master.certName,
      specialty: master.specName,
      orderTypeId: master.defaultLongTermOrderTypeId,
    });
    expect(seedRes.status).toBe(201);
    const targetId = Number(seedRes.data.id);

    await authenticatedLongTermPage.gotoLongTermAndWaitForList();

    // Open Edit Long Term Order #<id> and verify GET /api/long-term-orders/{id} + pre-population
    const getRes = await authenticatedLongTermPage.openEditLongTermOrderModalById(targetId);
    expect(getRes.status).toBe(200);
    await expect(authenticatedLongTermPage.modalTitle).toHaveText(
      `${ordersData.headings.editLongTermOrderModalPrefix}${targetId}`
    );

    // Single top action bar controls present once each
    for (const label of ordersData.buttons.toolbarActions) {
      await expect(authenticatedLongTermPage.getToolbarButton(label)).toBeVisible();
    }

    const prefilled = await authenticatedLongTermPage.getLongTermEditFormValuesSnapshot();
    expect(prefilled.allFieldsEditable).toBe(true);
    expect(prefilled.client).toBe(master.clientFullName);
    expect(prefilled.temp).toBe('');
    expect(prefilled.startDate).toBe(ordersData.longTermList.editDates.initialStart);
    expect(prefilled.endDate).toBe(ordersData.longTermList.editDates.initialEnd);
    expect(prefilled.shiftValue).toBe(String(master.shiftId));
    expect(prefilled.certificationText).toBe(master.certName);
    expect(prefilled.specialtyText).toBe(master.specName);
    expect(prefilled.orderTypeValue).toBe(String(master.defaultLongTermOrderTypeId));

    // Reset Form reverts unsaved edits back to original loaded values
    await authenticatedLongTermPage.fillLongTermEndDate(ordersData.longTermList.editDates.resetCandidateEnd);
    await authenticatedLongTermPage.clickResetForm();
    const afterReset = await authenticatedLongTermPage.getLongTermEditFormValuesSnapshot();
    expect(afterReset.endDate).toBe(ordersData.longTermList.editDates.initialEnd);

    // Save & Done updates in-place (PUT 200), closes modal, shows FeedbackBanner & refreshes row
    await authenticatedLongTermPage.fillLongTermEndDate(ordersData.longTermList.editDates.savedEnd);
    const saveDonePut = await authenticatedLongTermPage.submitEditLongTermActionAndCaptureResponse('Save & Done');
    expect(saveDonePut.status).toBe(200);
    expect(saveDonePut.method).toBe('PUT');
    expect(Number(saveDonePut.body.id)).toBe(targetId);

    await expect(authenticatedLongTermPage.modalDialog).toBeHidden();
    await expect(authenticatedLongTermPage.pageFeedbackBanner).toContainText(
      ordersData.messages.longTermOrderUpdatedOnPage(targetId)
    );
    await authenticatedLongTermPage.waitForOrdersTableLoaded();

    // Parallel-safe in-place check: exact ID appears once (no duplicate created by PUT)
    const idSearchAfterEdit = await authenticatedLongTermPage.listLongTermOrdersViaApi(
      `?search=${encodeURIComponent(String(targetId))}&page=1&pageSize=20`
    );
    const matchingTargetRows = (idSearchAfterEdit.data.items as Array<{ id: number }>).filter(
      (item) => Number(item.id) === targetId
    );
    expect(matchingTargetRows).toHaveLength(1);
    const updatedRow = await authenticatedLongTermPage.getRowByOrderIdAsMap(targetId);
    expect(updatedRow['Job End Date']).toBe(ordersData.longTermList.editDates.savedEndDisplay);
    const dbAfterSaveDone = await authenticatedLongTermPage.getLongTermOrderFromDb(targetId);
    expect(dbAfterSaveDone?.end_date).toBe(ordersData.longTermList.editDates.savedEnd);

    // Save & New from edit mode updates in-place, transitions to New Long Term Order with cleared form & default type
    await authenticatedLongTermPage.openEditLongTermOrderModalById(targetId);
    await authenticatedLongTermPage.fillLongTermEndDate(ordersData.longTermList.editDates.saveNewEnd);
    const saveNewPut = await authenticatedLongTermPage.submitEditLongTermActionAndCaptureResponse('Save & New');
    expect(saveNewPut.status).toBe(200);
    await expect(authenticatedLongTermPage.modalTitle).toHaveText(ordersData.headings.longTermModal);
    await expect(authenticatedLongTermPage.modalFeedbackBanner).toContainText(
      ordersData.messages.longTermOrderUpdatedSaveNew(targetId)
    );
    const afterSaveNew = await authenticatedLongTermPage.getLongTermEditFormValuesSnapshot();
    expect(afterSaveNew.client).toBe('');
    expect(afterSaveNew.startDate).toBe('');
    expect(afterSaveNew.orderTypeValue).toBe(String(master.defaultLongTermOrderTypeId));
    await authenticatedLongTermPage.closeModal();
    await authenticatedLongTermPage.waitForOrdersTableLoaded();

    // Save & Clone from edit mode updates in-place, transitions to New Long Term Order retaining values
    await authenticatedLongTermPage.openEditLongTermOrderModalById(targetId);
    const preCloneSnap = await authenticatedLongTermPage.getLongTermEditFormValuesSnapshot();
    expect(preCloneSnap.endDate).toBe(ordersData.longTermList.editDates.saveNewEnd);
    await authenticatedLongTermPage.fillLongTermEndDate(ordersData.longTermList.editDates.saveCloneEnd);
    const saveClonePut = await authenticatedLongTermPage.submitEditLongTermActionAndCaptureResponse('Save & Clone');
    expect(saveClonePut.status).toBe(200);
    await expect(authenticatedLongTermPage.modalTitle).toHaveText(ordersData.headings.longTermModal);
    await expect(authenticatedLongTermPage.modalFeedbackBanner).toContainText(
      ordersData.messages.longTermOrderUpdatedSaveClone(targetId)
    );
    const afterSaveClone = await authenticatedLongTermPage.getLongTermEditFormValuesSnapshot();
    expect(afterSaveClone.client).toBe(master.clientFullName);
    expect(afterSaveClone.endDate).toBe(ordersData.longTermList.editDates.saveCloneEnd);
    await authenticatedLongTermPage.closeModal();

    const dbAfterSaveClone = await authenticatedLongTermPage.getLongTermOrderFromDb(targetId);
    expect(dbAfterSaveClone?.end_date).toBe(ordersData.longTermList.editDates.saveCloneEnd);
  });

  test('TC-04 - Verify Edit Long Term Order validation parity (UI End Date < Start Date & loop-driven PUT 400 matrix)', async ({
    authenticatedLongTermPage,
    cleanup,
  }) => {
    const tag = ordersData.generateRunTag('LTVal');
    const seed = await authenticatedLongTermPage.seedTestMasterDataViaApi(tag, cleanup, {
      seedInactiveClient: true,
      seedInactiveTemp: true,
      seedAltCertSpec: true,
      seedInactiveCert: true,
      seedHiddenLongTermType: true,
    });

    await authenticatedLongTermPage.gotoLongTermAndWaitForList();
    const visibleIds = await authenticatedLongTermPage.getVisibleOrderIds();
    expect(visibleIds.length).toBeGreaterThan(0);
    const targetId = visibleIds[0];

    // UI validation: setting End Date earlier than Start Date blocks submission and shows clear error
    await authenticatedLongTermPage.openEditLongTermOrderModalById(targetId);
    await authenticatedLongTermPage.fillLongTermEndDate(ordersData.longTermList.editDates.invalidEndBeforeStart);
    await authenticatedLongTermPage.clickSaveAction('Save & Done');
    await expect(authenticatedLongTermPage.modalDialog).toBeVisible();
    const inlineErrors = await authenticatedLongTermPage.getInlineValidationErrors();
    expect(inlineErrors).toContain(ordersData.messages.longTermDateRangeError);

    // Clearing required Client blocks submission
    await authenticatedLongTermPage.clearClient();
    await authenticatedLongTermPage.clickSaveAction('Save & Done');
    await expect(authenticatedLongTermPage.modalDialog).toBeVisible();
    const clientErrors = await authenticatedLongTermPage.getInlineValidationErrors();
    expect(clientErrors).toContain(ordersData.messages.emptySubmitAlert);
    await authenticatedLongTermPage.closeModal();

    // Backend PUT /api/long-term-orders/{id} validation parity (loop-driven 400 Bad Request matrix)
    const negativeCases = ordersData.buildLongTermNegativeApiCases(seed);
    for (const negCase of negativeCases) {
      const res = await authenticatedLongTermPage.updateLongTermOrderViaApi(targetId, negCase.payload);
      expect(res.status, `PUT negative case "${negCase.name}" should return ${negCase.expectedStatus}`).toBe(
        negCase.expectedStatus
      );
      const errMsg = typeof res.data === 'string' ? res.data : res.data?.message || JSON.stringify(res.data);
      expect(errMsg, `PUT negative case "${negCase.name}" message mismatch`).toMatch(negCase.expectedMessagePattern);
    }
  });

  test('TC-05/TC-06 - Verify 20/page pagination, Page 2 to Page 1 search reset, Clear Search & loop-driven 5-field case-insensitive Search', async ({
    authenticatedLongTermPage,
  }) => {
    const master = await authenticatedLongTermPage.getReusableActiveLongTermMasterData();

    // Create 1 known assigned Long Term order so we have deterministic search tokens across all 5 dimensions
    const targetRes = await authenticatedLongTermPage.createLongTermOrderViaApi({
      clientId: master.clientId,
      tempId: master.tempId,
      startDate: ordersData.longTermList.editDates.initialStart,
      endDate: ordersData.longTermList.editDates.initialEnd,
      shiftOptionId: master.shiftId,
      startTime: master.shiftStart24h,
      endTime: master.shiftEnd24h,
      certification: master.certName,
      specialty: master.specName,
      orderTypeId: master.defaultLongTermOrderTypeId,
    });
    expect(targetRes.status).toBe(201);
    const targetOrderId = Number(targetRes.data.id);

    // Ensure >20 Long Term orders exist for pagination verification without seeding unnecessarily
    let currentTotal = (await authenticatedLongTermPage.listLongTermOrdersViaApi('?page=1&pageSize=1')).data
      .totalCount as number;
    while (currentTotal < ordersData.list.paginationTargetTotal) {
      const seedRes = await authenticatedLongTermPage.createLongTermOrderViaApi({
        clientId: master.clientId,
        tempId: null,
        startDate: ordersData.longTermList.editDates.initialStart,
        endDate: ordersData.longTermList.editDates.initialEnd,
        shiftOptionId: master.shiftId,
        startTime: master.shiftStart24h,
        endTime: master.shiftEnd24h,
        certification: master.certName,
        specialty: master.specName,
        orderTypeId: master.defaultLongTermOrderTypeId,
      });
      expect(seedRes.status).toBe(201);
      currentTotal++;
    }

    await authenticatedLongTermPage.gotoLongTermAndWaitForList();

    // TC-06: Page 1 pagination state (20 rows, Previous disabled, Next enabled)
    const p1Ids = await authenticatedLongTermPage.getVisibleOrderIds();
    const p1Footer = await authenticatedLongTermPage.getPaginationFooterText();
    expect(p1Ids.length).toBe(ordersData.list.defaultPageSize);
    expect(p1Footer).toMatch(new RegExp(`^Page 1 of \\d+ \\(${currentTotal} total\\)$`));
    await expect(authenticatedLongTermPage.previousPageButton).toBeDisabled();
    await expect(authenticatedLongTermPage.nextPageButton).toBeEnabled();

    // Navigate to Page 2 -> verify descending non-overlapping slice & Previous enabled
    await authenticatedLongTermPage.goToNextLongTermPage();
    const p2Ids = await authenticatedLongTermPage.getVisibleOrderIds();
    const p2Footer = await authenticatedLongTermPage.getPaginationFooterText();
    expect(p2Ids.length).toBeGreaterThan(0);
    expect(p2Footer).toMatch(new RegExp(`^Page 2 of \\d+ \\(${currentTotal} total\\)$`));
    await expect(authenticatedLongTermPage.previousPageButton).toBeEnabled();
    expect(Math.min(...p1Ids)).toBeGreaterThan(Math.max(...p2Ids));
    for (const id of p2Ids) {
      expect(p1Ids).not.toContain(id);
    }

    // TC-05: Searching while on Page 2 resets pagination to Page 1
    await authenticatedLongTermPage.searchLongTermOrders(String(targetOrderId));
    expect(await authenticatedLongTermPage.getPaginationFooterText()).toMatch(/^Page 1 of /);
    expect(await authenticatedLongTermPage.getVisibleOrderIds()).toContain(targetOrderId);

    // Clearing search restores full unfiltered list
    await authenticatedLongTermPage.searchLongTermOrders('');
    expect(await authenticatedLongTermPage.getPaginationFooterText()).toBe(p1Footer);

    // Navigate Next -> Previous returns to identical Page 1 with Previous disabled
    await authenticatedLongTermPage.goToNextLongTermPage();
    await authenticatedLongTermPage.goToPreviousLongTermPage();
    expect(await authenticatedLongTermPage.getVisibleOrderIds()).toEqual(p1Ids);
    await expect(authenticatedLongTermPage.previousPageButton).toBeDisabled();

    // Loop-driven case-insensitive Search matrix across all 5 dimensions (including all 4 Temp name formats)
    const searchMatrix = [
      { dimension: 'Long Term Order ID', query: String(targetOrderId) },
      { dimension: 'Client (lowercase)', query: master.clientFullName.toLowerCase() },
      { dimension: 'Temp FirstName (lowercase)', query: master.tempFirstName.toLowerCase() },
      { dimension: 'Temp LastName (uppercase)', query: master.tempLastName.toUpperCase() },
      { dimension: 'Temp First Last (lowercase)', query: `${master.tempFirstName} ${master.tempLastName}`.toLowerCase() },
      { dimension: 'Temp Last, First (uppercase)', query: `${master.tempLastName}, ${master.tempFirstName}`.toUpperCase() },
      { dimension: 'Certification (lowercase)', query: master.certName.toLowerCase() },
      { dimension: 'Specialty (uppercase)', query: master.specName.toUpperCase() },
    ];

    for (const entry of searchMatrix) {
      await authenticatedLongTermPage.searchLongTermOrders(entry.query);
      const resultIds = await authenticatedLongTermPage.getVisibleOrderIds();
      expect(resultIds, `Search by ${entry.dimension} ("${entry.query}") should match order #${targetOrderId}`).toContain(
        targetOrderId
      );
      for (let i = 1; i < resultIds.length; i++) {
        expect(resultIds[i - 1], `Search results for ${entry.dimension} must stay sorted DESC`).toBeGreaterThan(
          resultIds[i]
        );
      }
    }
  });

  test('TC-07/TC-08 - Verify UI Loading/Empty/500/401 states & Backend API 401/404/boundary clamping/zero data loss', async ({
    authenticatedLongTermPage,
  }) => {
    const baselineIds = await authenticatedLongTermPage.getCoreTableBaselineIdsFromDb();
    const master = await authenticatedLongTermPage.getReusableActiveLongTermMasterData();

    await authenticatedLongTermPage.gotoLongTermAndWaitForList();
    const topIds = await authenticatedLongTermPage.getVisibleOrderIds();
    expect(topIds.length).toBeGreaterThan(0);
    const existingId = topIds[0];

    // TC-08: Unauthenticated 401 checks on GET list, GET by ID, and PUT by ID
    const unauthStatuses = await authenticatedLongTermPage.getLongTermOrdersUnauthenticatedStatuses(existingId);
    expect(unauthStatuses.listStatus).toBe(401);
    expect(unauthStatuses.getByIdStatus).toBe(401);
    expect(unauthStatuses.putStatus).toBe(401);

    // TC-08: Authenticated 404 Not Found checks for non-existent ID
    const get404 = await authenticatedLongTermPage.getLongTermOrderViaApi(ordersData.longTermList.nonexistentOrderId);
    expect(get404.status).toBe(404);
    expect(get404.data?.message).toBe(ordersData.messages.longTermOrderNotFound);

    const put404 = await authenticatedLongTermPage.updateLongTermOrderViaApi(
      ordersData.longTermList.nonexistentOrderId,
      {
        clientId: master.clientId,
        tempId: null,
        startDate: ordersData.longTermList.editDates.initialStart,
        endDate: ordersData.longTermList.editDates.initialEnd,
        shiftOptionId: master.shiftId,
        startTime: master.shiftStart24h,
        endTime: master.shiftEnd24h,
        certification: master.certName,
        specialty: master.specName,
        orderTypeId: master.defaultLongTermOrderTypeId,
      }
    );
    expect(put404.status).toBe(404);
    expect(put404.data?.message).toBe(ordersData.messages.longTermOrderNotFound);

    // TC-08: Loop-driven GET /api/long-term-orders query parameter clamping + DESC sort
    for (const boundary of ordersData.list.apiBoundaryCases) {
      const res = await authenticatedLongTermPage.listLongTermOrdersViaApi(boundary.query);
      expect(res.status, `Boundary case "${boundary.name}" status`).toBe(boundary.expectedStatus);
      expect(res.data.page, `Boundary case "${boundary.name}" page`).toBe(boundary.expectedPage);
      expect(res.data.pageSize).toBeGreaterThanOrEqual(boundary.expectedPageSizeMin);
      expect(res.data.pageSize).toBeLessThanOrEqual(boundary.expectedPageSizeMax);
      if (boundary.expectedExactPageSize !== undefined) {
        expect(res.data.pageSize).toBe(boundary.expectedExactPageSize);
      }
      expect(Array.isArray(res.data.items)).toBe(true);
      expect(typeof res.data.totalCount).toBe('number');
      const itemIds = (res.data.items as Array<{ id: number }>).map((item) => Number(item.id));
      for (let i = 1; i < itemIds.length; i++) {
        expect(itemIds[i - 1]).toBeGreaterThan(itemIds[i]);
      }
    }

    // TC-08: Trimmed whitespace search & special-character safety
    const trimmedRes = await authenticatedLongTermPage.listLongTermOrdersViaApi(
      `?search=${encodeURIComponent(`  ${existingId}  `)}`
    );
    expect(trimmedRes.status).toBe(200);
    expect((trimmedRes.data.items as Array<{ id: number }>).some((item) => Number(item.id) === existingId)).toBe(true);

    const specialRes = await authenticatedLongTermPage.listLongTermOrdersViaApi(
      `?search=${encodeURIComponent(ordersData.list.specialCharSearchQuery)}`
    );
    expect(specialRes.status).toBe(200);
    expect(Array.isArray(specialRes.data.items)).toBe(true);

    // TC-07: Empty state ("No records found."), Loading…, 500 error cell, and 401 redirect to /login
    await authenticatedLongTermPage.searchLongTermOrders(ordersData.longTermList.nonexistentListSearchQuery);
    await expect(authenticatedLongTermPage.tableBodyRows.first()).toContainText(ordersData.messages.noRecordsFound);

    const sawLoading = await authenticatedLongTermPage.observeDelayedLongTermLoadingState();
    expect(sawLoading).toBe(true);

    const errorText = await authenticatedLongTermPage.triggerLongTermFetchErrorAndGetText();
    expect(errorText).toBe(ordersData.messages.longTermOrdersLoadError);

    const redirectedUrl = await authenticatedLongTermPage.triggerLongTermFetch401AndWaitForLogin();
    expect(redirectedUrl).toContain('/login');

    // Parallel-safe zero data loss across core DB tables (baseline permanent rows preserved)
    const baselineIntegrity = await authenticatedLongTermPage.verifyCoreTableBaselineIdsInDb(baselineIds);
    for (const [tableName, stillPresent] of Object.entries(baselineIntegrity)) {
      expect(stillPresent, `Baseline record in "${tableName}" must be preserved`).toBe(true);
    }
  });
});
