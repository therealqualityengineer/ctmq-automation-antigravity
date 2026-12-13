import { test, expect } from '../../fixtures/customFixtures';
import { ordersData } from '../../test-data/ordersData';

test.describe('CTMQ-96 - Orders Paginated List, Descending Order ID, Search & Editable Order Popup', { tag: ['@regression', '@CTMQ-96', '@module:orders', '@critical'] }, () => {
  test.describe.configure({ mode: 'serial' });

  test('TC-01/TC-02 - Verify Orders list layout, columns, clickable blue Order ID links, descending sort, unassigned Temp & auto-refresh after Save & Done / Save & New / Save & Clone', { tag: '@smoke' }, async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const tag = ordersData.generateRunTag('OrdQA');
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(tag, cleanup);

    // Seed 1 filled order (assigned Temp) and 1 open order (unassigned Temp = null)
    const filledOrderRes = await authenticatedOrdersPage.createOrderViaApi({
      clientId: seed.activeClientId,
      tempId: seed.activeTempId,
      jobDate: ordersData.sampleDates.filledOrder,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    });
    expect(filledOrderRes.status).toBe(201);
    const filledOrderId = Number(filledOrderRes.data.id);
    cleanup.trackOrder(filledOrderId);

    const openOrderRes = await authenticatedOrdersPage.createOrderViaApi({
      clientId: seed.activeClientId,
      tempId: null,
      jobDate: ordersData.sampleDates.openOrder,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.altCertName,
      specialty: seed.altSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    });
    expect(openOrderRes.status).toBe(201);
    const openOrderId = Number(openOrderRes.data.id);
    cleanup.trackOrder(openOrderId);

    // TC-01: Navigate to /orders and verify layout, headers, blue Order ID button, descending order, unassigned Temp
    await authenticatedOrdersPage.gotoOrdersAndWaitForList();
    await expect(authenticatedOrdersPage.heading).toHaveText(ordersData.headings.page);
    await expect(authenticatedOrdersPage.newButton).toBeVisible();
    await expect(authenticatedOrdersPage.searchInput).toBeVisible();
    await expect(authenticatedOrdersPage.listSearchButton).toBeVisible();

    const layout = await authenticatedOrdersPage.getOrdersListLayoutSnapshot();
    expect(layout.asideCount).toBe(0);
    expect(layout.tableWrapperHasOverflowXAuto).toBe(true);
    let lastHeaderIdx = -1;
    for (const requiredCol of ordersData.list.tableHeaders) {
      const idx = layout.headers.indexOf(requiredCol);
      expect(idx, `Orders column "${requiredCol}" should exist in relative order`).toBeGreaterThan(lastHeaderIdx);
      lastHeaderIdx = idx;
    }
    expect(layout.paginationText).toMatch(/^Page \d+ of \d+ \(\d+ total\)$/);

    // Verify strictly descending unique numeric Order IDs with our seeded orders present in descending order
    expect(layout.rowIds.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < layout.rowIds.length; i++) {
      expect(layout.rowIds[i - 1]).toBeGreaterThan(layout.rowIds[i]);
    }
    expect(layout.rowIds.filter((id) => id === openOrderId || id === filledOrderId)).toEqual([
      openOrderId,
      filledOrderId,
    ]);

    // Verify clickable blue Order ID link styling
    expect(layout.firstOrderIdLink).not.toBeNull();
    expect(layout.firstOrderIdLink!.tag).toBe('BUTTON');
    expect(layout.firstOrderIdLink!.className).toContain('text-blue-600');
    expect(layout.firstOrderIdLink!.cursor).toBe('pointer');

    // Verify unassigned (open) and assigned rows render cleanly across all expected columns
    const openRow = await authenticatedOrdersPage.getRowByOrderIdAsMap(openOrderId);
    expect(openRow['Order ID']).toBe(String(openOrderId));
    expect(openRow['Client']).toBe(seed.activeClientName);
    expect(openRow['Temp']).toBe(ordersData.list.unassignedTempDisplay);
    expect(openRow['Shift']).toContain(seed.shiftName);
    expect(openRow['Certification']).toBe(seed.altCertName);
    expect(openRow['Specialty']).toBe(seed.altSpecName);
    expect(openRow['Order Type']).toBe(seed.defaultOrderTypeName);

    const filledRow = await authenticatedOrdersPage.getRowByOrderIdAsMap(filledOrderId);
    expect(filledRow['Temp']).toBe(seed.activeTempFullName);

    // TC-02a: Auto-refresh immediately after Save & Done
    await authenticatedOrdersPage.openNewOrderModal();
    await authenticatedOrdersPage.fillOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      tempSearchTerm: seed.activeTempFirstName,
      tempFullName: seed.activeTempFullName,
      jobDate: ordersData.list.editDates.initial,
      shiftLabel: seed.shiftName,
      certification: seed.altCertName,
      specialty: seed.altSpecName,
    });
    const saveDoneRes = await authenticatedOrdersPage.submitAndCaptureOrderResponse('Save & Done');
    expect(saveDoneRes.status).toBe(201);
    const saveDoneId = Number(saveDoneRes.body.id);
    cleanup.trackOrder(saveDoneId);

    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();
    await expect(authenticatedOrdersPage.pageFeedbackBanner).toContainText(ordersData.messages.createdOnPage);
    await expect
      .poll(async () => authenticatedOrdersPage.getVisibleOrderIds())
      .toContain(saveDoneId);
    const afterSaveDoneIds = await authenticatedOrdersPage.getVisibleOrderIds();
    for (let i = 1; i < afterSaveDoneIds.length; i++) {
      expect(afterSaveDoneIds[i - 1]).toBeGreaterThan(afterSaveDoneIds[i]);
    }

    // TC-02b: Auto-refresh after Save & New + Save & Clone followed by Close
    await authenticatedOrdersPage.openNewOrderModal();
    await authenticatedOrdersPage.fillOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      jobDate: ordersData.sampleDates.saveAndNew,
      shiftLabel: seed.shiftName,
      certification: seed.altCertName,
      specialty: seed.altSpecName,
    });
    const saveNewRes = await authenticatedOrdersPage.submitAndCaptureOrderResponse('Save & New');
    expect(saveNewRes.status).toBe(201);
    const saveNewId = Number(saveNewRes.body.id);
    cleanup.trackOrder(saveNewId);

    await authenticatedOrdersPage.fillOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      jobDate: ordersData.sampleDates.saveAndCloneInitial,
      shiftLabel: seed.shiftName,
      certification: seed.altCertName,
      specialty: seed.altSpecName,
    });
    const saveCloneRes = await authenticatedOrdersPage.submitAndCaptureOrderResponse('Save & Clone');
    expect(saveCloneRes.status).toBe(201);
    const saveCloneId = Number(saveCloneRes.body.id);
    cleanup.trackOrder(saveCloneId);

    await authenticatedOrdersPage.closeModal();
    const expectedIds = [saveCloneId, saveNewId, saveDoneId];
    await expect
      .poll(async () => {
        const visibleIds = await authenticatedOrdersPage.getVisibleOrderIds();
        return visibleIds.filter((id) => expectedIds.includes(id));
      })
      .toEqual(expectedIds);
    const afterCloneIds = await authenticatedOrdersPage.getVisibleOrderIds();
    for (let i = 1; i < afterCloneIds.length; i++) {
      expect(afterCloneIds[i - 1]).toBeGreaterThan(afterCloneIds[i]);
    }
  });

  test('TC-03 - Verify clickable blue Order ID link opens pre-filled editable Order popup and persists edits in-place', { tag: '@smoke' }, async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const tag = ordersData.generateRunTag('OrdQA');
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(tag, cleanup);

    const filledOrderRes = await authenticatedOrdersPage.createOrderViaApi({
      clientId: seed.activeClientId,
      tempId: seed.activeTempId,
      jobDate: ordersData.list.editDates.initial,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.altCertName,
      specialty: seed.altSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    });
    expect(filledOrderRes.status).toBe(201);
    const orderId = Number(filledOrderRes.data.id);
    cleanup.trackOrder(orderId);

    const openOrderRes = await authenticatedOrdersPage.createOrderViaApi({
      clientId: seed.activeClientId,
      tempId: null,
      jobDate: ordersData.sampleDates.openOrder,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.altCertName,
      specialty: seed.altSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    });
    expect(openOrderRes.status).toBe(201);
    const openOrderId = Number(openOrderRes.data.id);
    cleanup.trackOrder(openOrderId);

    await authenticatedOrdersPage.gotoOrdersAndWaitForList();
    const listBeforeEdit = await authenticatedOrdersPage.listOrdersViaApi('?page=1&pageSize=20');
    const totalBeforeEdit = Number(listBeforeEdit.data.totalCount);

    // 1. Open filled order by clicking its blue Order ID button and verify all 9 fields pre-filled & editable
    await authenticatedOrdersPage.openEditOrderModalById(orderId);
    await expect(authenticatedOrdersPage.modalTitle).toHaveText(`${ordersData.headings.editOrderModalPrefix}${orderId}`);

    for (const actionLabel of ordersData.buttons.toolbarActions) {
      await expect(authenticatedOrdersPage.modalDialog.getByRole('button', { name: actionLabel, exact: true })).toHaveCount(1);
    }
    await expect(authenticatedOrdersPage.modalCloseButton).toBeVisible();

    const prefilled = await authenticatedOrdersPage.getEditFormValuesSnapshot();
    expect(prefilled.allFieldsEditable).toBe(true);
    expect(prefilled.client).toBe(seed.activeClientName);
    expect(prefilled.temp).toBe(seed.activeTempFullName);
    expect(prefilled.jobDate).toBe(ordersData.list.editDates.initial);
    expect(prefilled.shiftValue).toBe(String(seed.shiftId));
    expect(prefilled.startTime).toBe(seed.shiftStart24h);
    expect(prefilled.endTime).toBe(seed.shiftEnd24h);
    expect(prefilled.certificationText).toBe(seed.altCertName);
    expect(prefilled.specialtyText).toBe(seed.altSpecName);
    expect(prefilled.orderTypeValue).toBe(String(seed.defaultOrderTypeId));

    // 2. Verify Reset Form reverts unsaved edits back to original order values without saving
    await authenticatedOrdersPage.fillJobDate(ordersData.list.editDates.resetCandidate);
    await authenticatedOrdersPage.clickResetForm();
    await expect(authenticatedOrdersPage.jobDateInput).toHaveValue(ordersData.list.editDates.initial);

    // 3. Edit Job Date & Start/End times and Save & Done -> verify PUT in-place update & no duplicate row
    await authenticatedOrdersPage.fillJobDate(ordersData.list.editDates.saved);
    await authenticatedOrdersPage.fillStartAndEndTime(
      ordersData.customTimes.editStart,
      ordersData.customTimes.editEnd
    );
    const editSaveRes = await authenticatedOrdersPage.submitEditActionAndCaptureResponse('Save & Done');
    expect(editSaveRes.method).toBe('PUT');
    expect(editSaveRes.status).toBe(200);
    expect(Number(editSaveRes.body.id)).toBe(orderId);

    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();
    await expect(authenticatedOrdersPage.pageFeedbackBanner).toContainText(
      ordersData.messages.orderUpdatedOnPage(orderId)
    );

    // Parallel-safe in-place check: unique seeded client still has only its 2 orders (no duplicate created by PUT)
    const clientOrdersAfterEdit = await authenticatedOrdersPage.listOrdersViaApi(
      `?search=${encodeURIComponent(seed.activeClientName)}&page=1&pageSize=20`
    );
    expect(Number(clientOrdersAfterEdit.data.totalCount)).toBe(2);
    const matchingOrderIds = (clientOrdersAfterEdit.data.items as Array<{ id: number }>).map((o) => Number(o.id));
    expect(matchingOrderIds).toContain(orderId);
    expect(matchingOrderIds).toContain(openOrderId);

    const updatedRow = await authenticatedOrdersPage.getRowByOrderIdAsMap(orderId);
    expect(updatedRow['Job Date']).toBe(ordersData.list.editDates.savedDisplay);
    expect(updatedRow['Shift']).toContain('08:15 AM - 04:15 PM');

    // Verify DB persistence
    const dbRow = await authenticatedOrdersPage.getOrderFromDb(orderId);
    expect(dbRow).not.toBeNull();
    expect(String(dbRow!.job_date)).toBe(ordersData.list.editDates.saved);

    // 4. Re-open, verify persisted edits, modify date and Close -> verify unsaved changes are discarded
    await authenticatedOrdersPage.openEditOrderModalById(orderId);
    await expect(authenticatedOrdersPage.jobDateInput).toHaveValue(ordersData.list.editDates.saved);
    await expect(authenticatedOrdersPage.startTimeInput).toHaveValue(ordersData.customTimes.editStart);
    await expect(authenticatedOrdersPage.endTimeInput).toHaveValue(ordersData.customTimes.editEnd);

    await authenticatedOrdersPage.fillJobDate(ordersData.list.editDates.cancelCandidate);
    await authenticatedOrdersPage.closeModal();

    const rowAfterClose = await authenticatedOrdersPage.getRowByOrderIdAsMap(orderId);
    expect(rowAfterClose['Job Date']).toBe(ordersData.list.editDates.savedDisplay);

    // 5. Open unassigned order via its blue Order ID link -> verify Temp input is blank
    await authenticatedOrdersPage.openEditOrderModalById(openOrderId);
    await expect(authenticatedOrdersPage.modalTitle).toHaveText(
      `${ordersData.headings.editOrderModalPrefix}${openOrderId}`
    );
    await expect(authenticatedOrdersPage.tempInput).toHaveValue('');
    await authenticatedOrdersPage.closeModal();

    // 6. Verify Save & Clone and Save & New transitions from Edit mode
    await authenticatedOrdersPage.openEditOrderModalById(orderId);
    await authenticatedOrdersPage.fillJobDate(ordersData.list.editDates.cloneSaved);
    const editCloneRes = await authenticatedOrdersPage.submitEditActionAndCaptureResponse('Save & Clone');
    expect(editCloneRes.status).toBe(200);
    await expect(authenticatedOrdersPage.modalTitle).toHaveText(ordersData.headings.modal);
    await expect(authenticatedOrdersPage.modalFeedbackBanner).toContainText(
      ordersData.messages.orderUpdatedSaveClone(orderId)
    );
    await expect(authenticatedOrdersPage.clientInput).toHaveValue(seed.activeClientName);
    await authenticatedOrdersPage.closeModal();

    await authenticatedOrdersPage.openEditOrderModalById(orderId);
    const editNewRes = await authenticatedOrdersPage.submitEditActionAndCaptureResponse('Save & New');
    expect(editNewRes.status).toBe(200);
    await expect(authenticatedOrdersPage.modalTitle).toHaveText(ordersData.headings.modal);
    await expect(authenticatedOrdersPage.modalFeedbackBanner).toContainText(
      ordersData.messages.orderUpdatedSaveNew(orderId)
    );
    await expect(authenticatedOrdersPage.clientInput).toHaveValue('');
    await authenticatedOrdersPage.closeModal();
  });

  test('TC-04/TC-05 - Verify 20/page pagination, Page 1 reset on search & loop-driven case-insensitive Search across all 5 fields', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    test.setTimeout(90_000);
    const tag = ordersData.generateRunTag('OrdQA');
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(tag, cleanup);
    const secondaryClient = await authenticatedOrdersPage.createAdditionalActiveClientViaApi(
      `${tag}_BetaHospital`,
      `${tag.toLowerCase()}_beta@example.com`,
      cleanup
    );

    // Seed 2 distinct searchable anchor orders (Order A: ClientA + Temp + baseCert/Spec, Order B: BetaHospital + unassigned + altCert/Spec)
    const orderARes = await authenticatedOrdersPage.createOrderViaApi({
      clientId: seed.activeClientId,
      tempId: seed.activeTempId,
      jobDate: ordersData.sampleDates.filledOrder,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    });
    expect(orderARes.status).toBe(201);
    const orderAId = Number(orderARes.data.id);
    cleanup.trackOrder(orderAId);

    const orderBRes = await authenticatedOrdersPage.createOrderViaApi({
      clientId: secondaryClient.id,
      tempId: null,
      jobDate: ordersData.sampleDates.openOrder,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.altCertName,
      specialty: seed.altSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    });
    expect(orderBRes.status).toBe(201);
    const orderBId = Number(orderBRes.data.id);
    cleanup.trackOrder(orderBId);

    // Ensure >20 total orders exist to exercise multi-page pagination
    const currentRes = await authenticatedOrdersPage.listOrdersViaApi('?page=1&pageSize=20');
    const needed = Math.max(0, ordersData.list.paginationTargetTotal - Number(currentRes.data.totalCount));
    const batchSize = 4;
    for (let i = 0; i < needed; i += batchSize) {
      const count = Math.min(batchSize, needed - i);
      const responses = await Promise.all(
        Array.from({ length: count }, () =>
          authenticatedOrdersPage.createOrderViaApi({
            clientId: seed.activeClientId,
            tempId: null,
            jobDate: ordersData.sampleDates.dynamicCheck,
            shiftOptionId: seed.shiftId,
            startTime: seed.shiftStart24h,
            endTime: seed.shiftEnd24h,
            certification: seed.baseCertName,
            specialty: seed.baseSpecName,
            orderTypeId: seed.defaultOrderTypeId,
          })
        )
      );
      for (const r of responses) {
        expect(r.status).toBe(201);
        cleanup.trackOrder(r.data.id);
      }
    }

    // TC-05: Pagination Page 1 -> Page 2 -> verify bounds, footer, and zero duplicates
    await authenticatedOrdersPage.gotoOrdersAndWaitForList();
    const p1Ids = await authenticatedOrdersPage.getVisibleOrderIds();
    const p1Footer = await authenticatedOrdersPage.getPaginationFooterText();
    expect(p1Ids.length).toBe(ordersData.list.defaultPageSize);
    expect(p1Footer).toMatch(/^Page 1 of \d+ \(\d+ total\)$/);
    await expect(authenticatedOrdersPage.previousPageButton).toBeDisabled();
    await expect(authenticatedOrdersPage.nextPageButton).toBeEnabled();

    await authenticatedOrdersPage.goToNextPage();
    const p2Ids = await authenticatedOrdersPage.getVisibleOrderIds();
    const p2Footer = await authenticatedOrdersPage.getPaginationFooterText();
    expect(p2Ids.length).toBeGreaterThanOrEqual(2);
    expect(p2Footer).toMatch(/^Page 2 of \d+ \(\d+ total\)$/);
    await expect(authenticatedOrdersPage.previousPageButton).toBeEnabled();
    expect(Math.min(...p1Ids)).toBeGreaterThan(Math.max(...p2Ids));
    for (const id of p2Ids) {
      expect(p1Ids).not.toContain(id);
    }

    // TC-04 (Page 1 Reset): While on Page 2, search for secondaryClient -> resets cleanly to Page 1
    await authenticatedOrdersPage.searchOrders(secondaryClient.fullName.toLowerCase());
    const resetFooter = await authenticatedOrdersPage.getPaginationFooterText();
    expect(resetFooter).toBe('Page 1 of 1 (1 total)');
    expect(await authenticatedOrdersPage.getVisibleOrderIds()).toEqual([orderBId]);

    // Clear search and verify full paginated list restores + Previous navigation returns identical Page 1
    await authenticatedOrdersPage.searchOrders('');
    expect(await authenticatedOrdersPage.getPaginationFooterText()).toBe(p1Footer);
    await authenticatedOrdersPage.goToNextPage();
    await authenticatedOrdersPage.goToPreviousPage();
    expect(await authenticatedOrdersPage.getVisibleOrderIds()).toEqual(p1Ids);
    await expect(authenticatedOrdersPage.previousPageButton).toBeDisabled();

    // TC-04 (Loop-driven 5-field case-insensitive search matrix)
    const tempLastName = seed.activeTempFullName.split(' ').slice(1).join(' ');
    const searchMatrix = [
      { label: 'Order ID exact', query: String(orderBId), expectedId: orderBId },
      { label: 'Order ID partial', query: String(orderBId).slice(-2), expectedId: orderBId },
      { label: 'Client lowercase partial', query: `${tag}_betahospital`.toLowerCase(), expectedId: orderBId },
      { label: 'Temp First Name lowercase', query: seed.activeTempFirstName.toLowerCase(), expectedId: orderAId },
      { label: 'Temp Last Name uppercase', query: tempLastName.toUpperCase(), expectedId: orderAId },
      { label: 'Temp Full Name mixed case', query: seed.activeTempFullName.toLowerCase(), expectedId: orderAId },
      { label: 'Certification lowercase', query: seed.altCertName.toLowerCase(), expectedId: orderBId },
      { label: 'Specialty uppercase', query: seed.altSpecName.toUpperCase(), expectedId: orderBId },
    ];

    for (const item of searchMatrix) {
      await authenticatedOrdersPage.searchOrders(item.query);
      const matchedIds = await authenticatedOrdersPage.getVisibleOrderIds();
      expect(matchedIds, `Search dimension failed: ${item.label}`).toContain(item.expectedId);
      for (let i = 1; i < matchedIds.length; i++) {
        expect(matchedIds[i - 1], `Sort DESC failed for: ${item.label}`).toBeGreaterThan(matchedIds[i]);
      }
    }
  });

  test('TC-06 - Verify Loading, Empty ("No records found."), 500 API error & 401 Unauthorized redirect states', async ({
    authenticatedOrdersPage,
  }) => {
    await authenticatedOrdersPage.gotoOrdersAndWaitForList();

    // 1. Empty state on non-matching search
    await authenticatedOrdersPage.searchOrders(ordersData.list.nonexistentListSearchQuery);
    await expect(authenticatedOrdersPage.ordersTable).toContainText(ordersData.messages.noRecordsFound);

    // 2. Loading state during delayed GET /api/orders
    const sawLoading = await authenticatedOrdersPage.observeDelayedLoadingState(700);
    expect(sawLoading).toBe(true);

    // 3. 500 API error state inside table cell
    const errorText = await authenticatedOrdersPage.triggerOrdersFetchErrorAndGetText();
    expect(errorText).toBe(ordersData.messages.ordersLoadError);

    // 4. 401 Unauthorized response redirects user to /login
    const urlAfter401 = await authenticatedOrdersPage.triggerOrdersFetch401AndWaitForLogin();
    expect(urlAfter401).toContain('/login');
  });

  test('TC-07 - Verify GET /api/orders 401 auth guard, boundary query clamping (loop-driven), special-char search & DB integrity', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const baselineIds = await authenticatedOrdersPage.getCoreTableBaselineIdsFromDb();

    // 1. Unauthenticated GET /api/orders -> 401
    const unauthStatus = await authenticatedOrdersPage.listOrdersUnauthenticatedViaApi();
    expect(unauthStatus).toBe(401);

    // Seed 1 order so trimmed search has a guaranteed unique target
    const tag = ordersData.generateRunTag('OrdQA');
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(tag, cleanup);
    const createdRes = await authenticatedOrdersPage.createOrderViaApi({
      clientId: seed.activeClientId,
      tempId: seed.activeTempId,
      jobDate: ordersData.sampleDates.apiValidation,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.altCertName,
      specialty: seed.altSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    });
    expect(createdRes.status).toBe(201);
    const createdOrderId = Number(createdRes.data.id);
    cleanup.trackOrder(createdOrderId);

    // 2. Loop-driven boundary clamping matrix
    for (const boundaryCase of ordersData.list.apiBoundaryCases) {
      const res = await authenticatedOrdersPage.listOrdersViaApi(boundaryCase.query);
      expect(res.status, boundaryCase.name).toBe(boundaryCase.expectedStatus);
      expect(res.data.page, boundaryCase.name).toBe(boundaryCase.expectedPage);
      expect(res.data.pageSize, boundaryCase.name).toBeGreaterThanOrEqual(boundaryCase.expectedPageSizeMin);
      expect(res.data.pageSize, boundaryCase.name).toBeLessThanOrEqual(boundaryCase.expectedPageSizeMax);
      if (boundaryCase.expectedExactPageSize !== undefined) {
        expect(res.data.pageSize, boundaryCase.name).toBe(boundaryCase.expectedExactPageSize);
      }
      expect(Array.isArray(res.data.items), boundaryCase.name).toBe(true);
      expect(typeof res.data.totalCount, boundaryCase.name).toBe('number');
      // Verify descending Order ID order in API response
      const apiIds = res.data.items.map((item: { id: number }) => Number(item.id));
      for (let i = 1; i < apiIds.length; i++) {
        expect(apiIds[i - 1]).toBeGreaterThan(apiIds[i]);
      }
    }

    // 3. Whitespace-trimmed search & special-character safety
    const trimmedSearchRes = await authenticatedOrdersPage.listOrdersViaApi(
      `?search=${encodeURIComponent(`   ${seed.altCertName}   `)}`
    );
    expect(trimmedSearchRes.status).toBe(200);
    expect(trimmedSearchRes.data.items.map((i: { id: number }) => Number(i.id))).toContain(createdOrderId);

    const specialSearchRes = await authenticatedOrdersPage.listOrdersViaApi(
      `?search=${encodeURIComponent(ordersData.list.specialCharSearchQuery)}`
    );
    expect(specialSearchRes.status).toBe(200);
    expect(specialSearchRes.data.items).toEqual([]);

    // 4. Verify core DB tables & permanent baseline records preserved (parallel-safe, no destructive data loss)
    const afterCounts = await authenticatedOrdersPage.getCoreTableCountsFromDb();
    for (const [table, count] of Object.entries(afterCounts)) {
      expect(count, `Table ${table} is unexpectedly empty`).toBeGreaterThan(0);
    }
    const baselinePresent = await authenticatedOrdersPage.verifyCoreTableBaselineIdsInDb(baselineIds);
    for (const [table, stillExists] of Object.entries(baselinePresent)) {
      expect(stillExists, `Baseline record #${baselineIds[table]} missing from table ${table}`).toBe(true);
    }
    const persistedOrder = await authenticatedOrdersPage.getOrderFromDb(createdOrderId);
    expect(persistedOrder).not.toBeNull();
    expect(Number(persistedOrder?.client_id)).toBe(seed.activeClientId);
    expect(Number(persistedOrder?.temp_id)).toBe(seed.activeTempId);
  });
});
