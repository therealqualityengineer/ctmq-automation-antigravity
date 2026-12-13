import { test, expect } from '../../fixtures/customFixtures';
import { ordersData } from '../../test-data/ordersData';

test.describe('CTMQ-106 - Orders Status Column (Open, Filled, Voided) & Color-Coded Badges', { tag: ['@module:orders'] }, () => {
  test('TC-01/TC-02 - Verify Status column placement, Open/Filled automatic assignment on create, badge colors & tooltips', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const master = await authenticatedOrdersPage.getReusableActivePerDiemMasterData();
    await authenticatedOrdersPage.gotoOrdersAndWaitForList();

    // Verify Status column is positioned immediately after Order ID and no out-of-scope Status filter select exists
    const layout = await authenticatedOrdersPage.getOrdersListLayoutSnapshot();
    const orderIdIdx = layout.headers.indexOf(ordersData.statusColumn.placedAfterHeader);
    const statusIdx = layout.headers.indexOf(ordersData.statusColumn.headerName);
    expect(orderIdIdx).toBeGreaterThanOrEqual(0);
    expect(statusIdx).toBe(orderIdIdx + 1);
    expect(await authenticatedOrdersPage.getOrdersFilterSelectCount()).toBe(0);

    // Create Open order (no Temp) and Filled order (with Active Temp) via UI + New modal
    const createScenarios = [
      {
        expectedStatus: 'Open' as const,
        assignTemp: false,
        jobDate: ordersData.statusColumn.sampleDates.createOpen,
      },
      {
        expectedStatus: 'Filled' as const,
        assignTemp: true,
        jobDate: ordersData.statusColumn.sampleDates.createFilled,
      },
    ];

    for (const scenario of createScenarios) {
      await authenticatedOrdersPage.openNewOrderModal();
      await authenticatedOrdersPage.fillOrderForm({
        clientSearchTerm: master.clientFullName,
        clientFullName: master.clientFullName,
        tempSearchTerm: scenario.assignTemp ? master.tempFirstName : undefined,
        tempFullName: scenario.assignTemp ? master.tempFullName : undefined,
        jobDate: scenario.jobDate,
        shiftLabel: master.shiftName,
        certification: master.certName,
        specialty: master.specName,
      });

      const createRes = await authenticatedOrdersPage.submitAndCaptureOrderResponse('Save & Done');
      expect(createRes.status).toBe(201);
      expect(createRes.body.status).toBe(scenario.expectedStatus);
      const createdId = Number(createRes.body.id);
      cleanup.trackOrder(createdId);

      await expect(authenticatedOrdersPage.modalDialog).toBeHidden();
      await expect
        .poll(async () => authenticatedOrdersPage.getVisibleOrderIds())
        .toContain(createdId);

      // Verify persisted DB status (strictly read-only SELECT)
      const dbRow = await authenticatedOrdersPage.getOrderFromDb(createdId);
      expect(dbRow).not.toBeNull();
      expect(dbRow!.status).toBe(scenario.expectedStatus);
      if (scenario.assignTemp) {
        expect(dbRow!.temp_id).not.toBeNull();
      } else {
        expect(dbRow!.temp_id).toBeNull();
      }

      // Verify Status badge text, green/blue pill styling & hover tooltip attributes
      const expectedBadge = ordersData.statusColumn.badges[scenario.expectedStatus];
      const badge = await authenticatedOrdersPage.getOrderStatusBadge(createdId);
      expect(badge.found).toBe(true);
      expect(badge.tagName).toBe('SPAN');
      expect(badge.text).toBe(expectedBadge.code);
      expect(badge.className).toContain(expectedBadge.bgClass);
      expect(badge.className).toContain(expectedBadge.textClass);
      expect(badge.title).toBe(expectedBadge.tooltip);
      expect(badge.ariaLabel).toBe(expectedBadge.tooltip);
      expect(badge.statusColumnIndex).toBe(statusIdx);
    }
  });

  test('TC-03 - Verify Edit Order automatically synchronizes Open <-> Filled status and preserves status on non-Temp edits', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const master = await authenticatedOrdersPage.getReusableActivePerDiemMasterData();

    // Seed an Open order via API
    const createRes = await authenticatedOrdersPage.createOrderViaApi({
      clientId: master.clientId,
      tempId: null,
      jobDate: ordersData.statusColumn.sampleDates.createOpen,
      shiftOptionId: master.shiftId,
      startTime: master.shiftStart24h,
      endTime: master.shiftEnd24h,
      certification: master.certName,
      specialty: master.specName,
      orderTypeId: master.defaultPerDiemOrderTypeId,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.data.status).toBe('Open');
    const orderId = Number(createRes.data.id);
    cleanup.trackOrder(orderId);

    await authenticatedOrdersPage.gotoOrdersAndWaitForList();
    const initialBadge = await authenticatedOrdersPage.getOrderStatusBadge(orderId);
    expect(initialBadge.text).toBe(ordersData.statusColumn.badges.Open.code);

    // 1. Open -> Filled: Assign Active Temp via Edit Order modal
    await authenticatedOrdersPage.openEditOrderModalById(orderId);
    await authenticatedOrdersPage.searchTemp(master.tempFirstName);
    await authenticatedOrdersPage.selectTempMatch(master.tempFullName);
    const toFilledRes = await authenticatedOrdersPage.submitEditActionAndCaptureResponse('Save & Done');
    expect(toFilledRes.status).toBe(200);
    expect(toFilledRes.body.status).toBe('Filled');
    expect(Number(toFilledRes.body.tempId)).toBe(master.tempId);
    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();

    await expect
      .poll(async () => (await authenticatedOrdersPage.getOrderStatusBadge(orderId)).text)
      .toBe(ordersData.statusColumn.badges.Filled.code);
    const filledBadge = await authenticatedOrdersPage.getOrderStatusBadge(orderId);
    expect(filledBadge.className).toContain(ordersData.statusColumn.badges.Filled.bgClass);
    expect(filledBadge.className).toContain(ordersData.statusColumn.badges.Filled.textClass);
    expect(filledBadge.title).toBe(ordersData.statusColumn.badges.Filled.tooltip);
    expect((await authenticatedOrdersPage.getOrderFromDb(orderId))?.status).toBe('Filled');

    // 2. Filled -> Open: Clear Temp via Edit Order modal
    await authenticatedOrdersPage.openEditOrderModalById(orderId);
    await authenticatedOrdersPage.clearTemp();
    const toOpenRes = await authenticatedOrdersPage.submitEditActionAndCaptureResponse('Save & Done');
    expect(toOpenRes.status).toBe(200);
    expect(toOpenRes.body.status).toBe('Open');
    expect(toOpenRes.body.tempId).toBeNull();
    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();

    await expect
      .poll(async () => (await authenticatedOrdersPage.getOrderStatusBadge(orderId)).text)
      .toBe(ordersData.statusColumn.badges.Open.code);
    const revertedBadge = await authenticatedOrdersPage.getOrderStatusBadge(orderId);
    expect(revertedBadge.className).toContain(ordersData.statusColumn.badges.Open.bgClass);
    expect(revertedBadge.className).toContain(ordersData.statusColumn.badges.Open.textClass);
    expect(revertedBadge.title).toBe(ordersData.statusColumn.badges.Open.tooltip);
    expect((await authenticatedOrdersPage.getOrderFromDb(orderId))?.status).toBe('Open');

    // 3. Non-Temp edit (Job Date change) preserves Open status
    await authenticatedOrdersPage.openEditOrderModalById(orderId);
    await authenticatedOrdersPage.fillJobDate(ordersData.statusColumn.sampleDates.nonTempEdit);
    const nonTempEditRes = await authenticatedOrdersPage.submitEditActionAndCaptureResponse('Save & Done');
    expect(nonTempEditRes.status).toBe(200);
    expect(nonTempEditRes.body.status).toBe('Open');
    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();
    expect((await authenticatedOrdersPage.getOrderFromDb(orderId))?.status).toBe('Open');
  });

  test('TC-04 - Verify Voided order renders red V badge with tooltip and preserves Voided status on update', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    // 1. Verify UI red V badge & tooltip via controlled GET /api/orders response
    const controlledVoidBadge = await authenticatedOrdersPage.verifyVoidedOrderBadgeViaControlledResponse(
      ordersData.statusColumn.syntheticVoidedOrderId
    );
    const expectedVoided = ordersData.statusColumn.badges.Voided;
    expect(controlledVoidBadge.found).toBe(true);
    expect(controlledVoidBadge.tagName).toBe('SPAN');
    expect(controlledVoidBadge.text).toBe(expectedVoided.code);
    expect(controlledVoidBadge.className).toContain(expectedVoided.bgClass);
    expect(controlledVoidBadge.className).toContain(expectedVoided.textClass);
    expect(controlledVoidBadge.title).toBe(expectedVoided.tooltip);
    expect(controlledVoidBadge.ariaLabel).toBe(expectedVoided.tooltip);

    // 2. Verify live persisted Voided order renders red V and retains Voided status on PUT /api/orders/{id}
    const master = await authenticatedOrdersPage.getReusableActivePerDiemMasterData();
    const createRes = await authenticatedOrdersPage.createOrderViaApi({
      clientId: master.clientId,
      tempId: null,
      jobDate: ordersData.statusColumn.sampleDates.createOpen,
      shiftOptionId: master.shiftId,
      startTime: master.shiftStart24h,
      endTime: master.shiftEnd24h,
      certification: master.certName,
      specialty: master.specName,
      orderTypeId: master.defaultPerDiemOrderTypeId,
    });
    expect(createRes.status).toBe(201);
    const orderId = Number(createRes.data.id);
    cleanup.trackOrder(orderId);

    const voidRes = await authenticatedOrdersPage.voidOrderViaApi(orderId);
    if (voidRes.status === 200) {
      expect(voidRes.data.status).toBe('Voided');
      await authenticatedOrdersPage.gotoOrdersAndWaitForList();
      const liveVoidBadge = await authenticatedOrdersPage.getOrderStatusBadge(orderId);
      expect(liveVoidBadge.found).toBe(true);
      expect(liveVoidBadge.text).toBe(expectedVoided.code);
      expect(liveVoidBadge.className).toContain(expectedVoided.bgClass);
      expect(liveVoidBadge.className).toContain(expectedVoided.textClass);
      expect(liveVoidBadge.title).toBe(expectedVoided.tooltip);

      // Attempt PUT with a Temp -> must preserve Voided status (either 400 rejecting edit or 200 preserving Voided)
      const putRes = await authenticatedOrdersPage.updateOrderViaApi(orderId, {
        clientId: master.clientId,
        tempId: master.tempId,
        jobDate: ordersData.statusColumn.sampleDates.createOpen,
        shiftOptionId: master.shiftId,
        startTime: master.shiftStart24h,
        endTime: master.shiftEnd24h,
        certification: master.certName,
        specialty: master.specName,
        orderTypeId: master.defaultPerDiemOrderTypeId,
      });
      expect([200, 400]).toContain(putRes.status);
      if (putRes.status === 200) {
        expect(putRes.data.status).toBe('Voided');
      }
      expect((await authenticatedOrdersPage.getOrderFromDb(orderId))?.status).toBe('Voided');
    }
  });

  test('TC-05/TC-06 - Verify DB migration backfill integrity, full-width colSpan table states & 401 access control', async ({
    authenticatedOrdersPage,
  }) => {
    // 1. Read-only DB schema & backfill integrity verification
    const audit = await authenticatedOrdersPage.getOrdersStatusDbAudit();
    expect(audit.columnName).toBe(ordersData.statusColumn.dbColumnExpected.columnName);
    expect(audit.dataType).toBe(ordersData.statusColumn.dbColumnExpected.dataType);
    expect(audit.maxLength).toBe(ordersData.statusColumn.dbColumnExpected.maxLength);
    expect(audit.isNullable).toBe(ordersData.statusColumn.dbColumnExpected.isNullable);
    expect(audit.totalOrders).toBeGreaterThan(0);
    expect(audit.nullCount).toBe(0);
    expect(audit.invalidCount).toBe(0);
    expect(audit.openWithTempMismatch).toBe(0);
    expect(audit.filledWithoutTempMismatch).toBe(0);

    // 2. Verify GET /api/orders returns canonical status values matching tempId for non-voided items
    const listRes = await authenticatedOrdersPage.listOrdersViaApi('?page=1&pageSize=20');
    expect(listRes.status).toBe(200);
    const items: any[] = listRes.data?.items || [];
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(ordersData.statusColumn.canonicalStatuses).toContain(item.status);
      if (item.status !== 'Voided') {
        expect(item.status).toBe(item.tempId ? 'Filled' : 'Open');
      }
    }

    // 3. Verify Loading, Empty & Error state cells span full header width (colSpan === headerCount >= 9)
    const states = await authenticatedOrdersPage.getOrdersTableStateColSpans(
      ordersData.statusColumn.emptySearchQuery
    );
    expect(states.headerCount).toBeGreaterThanOrEqual(9);
    expect(states.loadingText).toContain(ordersData.messages.loadingOrders);
    expect(states.loadingColSpan).toBe(states.headerCount);
    expect(states.emptyText).toContain(ordersData.messages.noRecordsFound);
    expect(states.emptyColSpan).toBe(states.headerCount);
    expect(states.errorText).toContain(ordersData.messages.ordersLoadError);
    expect(states.errorColSpan).toBe(states.headerCount);

    // 4. Verify [Authorize] protection across GET, POST & PUT /api/orders endpoints
    const sampleId = Number(items[0].id);
    const unauth = await authenticatedOrdersPage.getOrdersUnauthenticatedStatuses(sampleId);
    expect(unauth.get).toBe(401);
    expect(unauth.post).toBe(401);
    expect(unauth.put).toBe(401);
  });
});
