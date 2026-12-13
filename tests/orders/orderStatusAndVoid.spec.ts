import { test, expect } from '../../fixtures/customFixtures';
import { ordersData } from '../../test-data/ordersData';

test.describe('CTMQ-107 - Order Status (Open, Filled, Voided) Modal Box, List Column & Void Workflow', { tag: ['@regression', '@CTMQ-107', '@module:orders'] }, () => {
  test('TC-01 - Verify Long Term Order automatic status (Open vs Filled) on Create and Edit with DB & list badge sync', async ({
    authenticatedLongTermPage,
    cleanup,
  }) => {
    const master = await authenticatedLongTermPage.getReusableActiveLongTermMasterData();
    await authenticatedLongTermPage.gotoLongTermAndWaitForList();

    // Create Open (no Temp) and Filled (with Active Temp) Long Term Orders in a loop
    const createCases = [
      {
        label: 'Open' as const,
        tempName: undefined,
        startDate: ordersData.orderStatusModal.sampleDates.ltOpenStart,
        endDate: ordersData.orderStatusModal.sampleDates.ltOpenEnd,
      },
      {
        label: 'Filled' as const,
        tempName: master.tempFullName,
        startDate: ordersData.orderStatusModal.sampleDates.ltFilledStart,
        endDate: ordersData.orderStatusModal.sampleDates.ltFilledEnd,
      },
    ];

    let openOrderId = 0;

    for (const scenario of createCases) {
      await authenticatedLongTermPage.openNewLongTermOrderModal();
      await authenticatedLongTermPage.fillLongTermOrderForm({
        clientSearchTerm: master.clientFullName,
        clientFullName: master.clientFullName,
        tempSearchTerm: scenario.tempName,
        tempFullName: scenario.tempName,
        startDate: scenario.startDate,
        endDate: scenario.endDate,
        shiftLabel: master.shiftName,
        certification: master.certName,
        specialty: master.specName,
      });

      const created = await authenticatedLongTermPage.submitLongTermOrderAndCaptureResponse(
        ordersData.buttons.saveAndDone
      );
      expect(created.status).toBe(201);
      expect(created.body?.status).toBe(scenario.label);
      if (scenario.label === 'Open') {
        expect(created.body?.tempId).toBeNull();
        openOrderId = Number(created.body.id);
      } else {
        expect(created.body?.tempId).toBe(master.tempId);
      }
      cleanup.trackLongTermOrder(created.body?.id);

      await expect(authenticatedLongTermPage.modalDialog).toBeHidden();
      await expect(authenticatedLongTermPage.pageFeedbackBanner).toBeVisible();

      const dbRow = await authenticatedLongTermPage.getLongTermOrderFromDb(created.body.id);
      expect(dbRow?.status).toBe(scenario.label);

      const expectedBadge = ordersData.statusColumn.badges[scenario.label];
      const badge = await authenticatedLongTermPage.getOrderStatusBadge(created.body.id);
      expect(badge.found).toBe(true);
      expect(badge.statusColumnIndex).toBe(1);
      expect(badge.text).toBe(expectedBadge.code);
      expect(badge.title).toBe(expectedBadge.tooltip);
      expect(badge.className).toContain(expectedBadge.bgClass);
      expect(badge.className).toContain(expectedBadge.textClass);
    }

    // Edit Open Long Term Order -> assign Active Temp -> transitions to Filled
    await authenticatedLongTermPage.openEditLongTermOrderModalById(openOrderId);
    await authenticatedLongTermPage.searchTemp(master.tempFullName);
    await authenticatedLongTermPage.selectTempMatch(master.tempFullName);
    const editToFilled = await authenticatedLongTermPage.submitEditAndCaptureUpdate(
      'longTerm',
      openOrderId,
      ordersData.buttons.saveAndDone
    );
    expect(editToFilled.status).toBe(200);
    expect(editToFilled.body?.status).toBe('Filled');
    await expect(authenticatedLongTermPage.modalDialog).toBeHidden();

    const filledBadge = await authenticatedLongTermPage.getOrderStatusBadge(openOrderId);
    expect(filledBadge.text).toBe(ordersData.statusColumn.badges.Filled.code);
    expect(filledBadge.title).toBe(ordersData.statusColumn.badges.Filled.tooltip);
    expect((await authenticatedLongTermPage.getLongTermOrderFromDb(openOrderId))?.status).toBe('Filled');

    // Re-open Filled Long Term Order -> clear Temp -> transitions back to Open
    await authenticatedLongTermPage.openEditLongTermOrderModalById(openOrderId);
    await authenticatedLongTermPage.clearTemp();
    const editToOpen = await authenticatedLongTermPage.submitEditAndCaptureUpdate(
      'longTerm',
      openOrderId,
      ordersData.buttons.saveAndDone
    );
    expect(editToOpen.status).toBe(200);
    expect(editToOpen.body?.status).toBe('Open');
    await expect(authenticatedLongTermPage.modalDialog).toBeHidden();

    const revertedBadge = await authenticatedLongTermPage.getOrderStatusBadge(openOrderId);
    expect(revertedBadge.text).toBe(ordersData.statusColumn.badges.Open.code);
    expect(revertedBadge.title).toBe(ordersData.statusColumn.badges.Open.tooltip);
    expect((await authenticatedLongTermPage.getLongTermOrderFromDb(openOrderId))?.status).toBe('Open');
  });

  test('TC-02 - Verify bottom-right bold Status Box visibility in Edit mode and hiding in Create, Save & New, and Save & Clone (Per Diem & Long Term)', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const pdMaster = await authenticatedOrdersPage.getReusableActivePerDiemMasterData();
    const ltMaster = await authenticatedOrdersPage.getReusableActiveLongTermMasterData();

    // Seed 1 Open & 1 Filled order for each category via official REST APIs
    const pdOpen = await authenticatedOrdersPage.createOrderViaApi({
      clientId: pdMaster.clientId,
      tempId: null,
      jobDate: ordersData.orderStatusModal.sampleDates.pdOpenDate,
      shiftOptionId: pdMaster.shiftId,
      startTime: pdMaster.shiftStart24h,
      endTime: pdMaster.shiftEnd24h,
      certification: pdMaster.certName,
      specialty: pdMaster.specName,
      orderTypeId: pdMaster.defaultPerDiemOrderTypeId,
    });
    const pdFilled = await authenticatedOrdersPage.createOrderViaApi({
      clientId: pdMaster.clientId,
      tempId: pdMaster.tempId,
      jobDate: ordersData.orderStatusModal.sampleDates.pdFilledDate,
      shiftOptionId: pdMaster.shiftId,
      startTime: pdMaster.shiftStart24h,
      endTime: pdMaster.shiftEnd24h,
      certification: pdMaster.certName,
      specialty: pdMaster.specName,
      orderTypeId: pdMaster.defaultPerDiemOrderTypeId,
    });
    const ltOpen = await authenticatedOrdersPage.createLongTermOrderViaApi({
      clientId: ltMaster.clientId,
      tempId: null,
      startDate: ordersData.orderStatusModal.sampleDates.ltOpenStart,
      endDate: ordersData.orderStatusModal.sampleDates.ltOpenEnd,
      shiftOptionId: ltMaster.shiftId,
      startTime: ltMaster.shiftStart24h,
      endTime: ltMaster.shiftEnd24h,
      certification: ltMaster.certName,
      specialty: ltMaster.specName,
      orderTypeId: ltMaster.defaultLongTermOrderTypeId,
    });
    const ltFilled = await authenticatedOrdersPage.createLongTermOrderViaApi({
      clientId: ltMaster.clientId,
      tempId: ltMaster.tempId,
      startDate: ordersData.orderStatusModal.sampleDates.ltFilledStart,
      endDate: ordersData.orderStatusModal.sampleDates.ltFilledEnd,
      shiftOptionId: ltMaster.shiftId,
      startTime: ltMaster.shiftStart24h,
      endTime: ltMaster.shiftEnd24h,
      certification: ltMaster.certName,
      specialty: ltMaster.specName,
      orderTypeId: ltMaster.defaultLongTermOrderTypeId,
    });

    expect(pdOpen.status).toBe(201);
    expect(pdFilled.status).toBe(201);
    expect(ltOpen.status).toBe(201);
    expect(ltFilled.status).toBe(201);
    cleanup.trackOrder(pdOpen.data?.id);
    cleanup.trackOrder(pdFilled.data?.id);
    cleanup.trackLongTermOrder(ltOpen.data?.id);
    cleanup.trackLongTermOrder(ltFilled.data?.id);

    const flows = [
      {
        kind: 'perDiem' as const,
        openId: Number(pdOpen.data.id),
        filledId: Number(pdFilled.data.id),
        createHeading: ordersData.headings.modal,
      },
      {
        kind: 'longTerm' as const,
        openId: Number(ltOpen.data.id),
        filledId: Number(ltFilled.data.id),
        createHeading: ordersData.headings.longTermModal,
      },
    ];

    for (const flow of flows) {
      if (flow.kind === 'perDiem') {
        await authenticatedOrdersPage.gotoOrdersAndWaitForList();
        await authenticatedOrdersPage.openNewOrderModal();
      } else {
        await authenticatedOrdersPage.gotoLongTermAndWaitForList();
        await authenticatedOrdersPage.openNewLongTermOrderModal();
      }

      // 1. Create mode must NOT display saved-order status box
      const createBox = await authenticatedOrdersPage.getModalStatusBoxSnapshot();
      expect(createBox.visible).toBe(false);
      await authenticatedOrdersPage.closeModal();

      // 2. Edit Open order -> bottom-right bold "Status: Open" (never "Open Order")
      if (flow.kind === 'perDiem') {
        await authenticatedOrdersPage.openEditOrderModalById(flow.openId);
      } else {
        await authenticatedOrdersPage.openEditLongTermOrderModalById(flow.openId);
      }
      const openBox = await authenticatedOrdersPage.getModalStatusBoxSnapshot();
      expect(openBox.visible).toBe(true);
      expect(openBox.text).toBe(ordersData.orderStatusModal.boxText.Open);
      expect(openBox.text).not.toContain(ordersData.orderStatusModal.forbiddenOpenText);
      expect(openBox.fontWeight).toBeGreaterThanOrEqual(700);
      expect(openBox.inLowerHalf).toBe(true);
      expect(openBox.inRightHalf).toBe(true);
      expect(openBox.className).toContain(ordersData.orderStatusModal.boxClasses.Open.border);
      expect(openBox.className).toContain(ordersData.orderStatusModal.boxClasses.Open.bg);

      // 3. Edit -> Save & New transitions to Create mode and hides Status Box
      const saveNewRes = await authenticatedOrdersPage.submitEditAndCaptureUpdate(
        flow.kind,
        flow.openId,
        ordersData.buttons.saveAndNew
      );
      expect(saveNewRes.status).toBe(200);
      await expect(authenticatedOrdersPage.modalTitle).toHaveText(flow.createHeading);
      await expect(authenticatedOrdersPage.modalStatusBox).toHaveCount(0);
      await authenticatedOrdersPage.closeModal();

      // 4. Edit Filled order -> bottom-right bold "Status: Filled" -> Save & Clone hides Status Box
      if (flow.kind === 'perDiem') {
        await authenticatedOrdersPage.openEditOrderModalById(flow.filledId);
      } else {
        await authenticatedOrdersPage.openEditLongTermOrderModalById(flow.filledId);
      }
      const filledBox = await authenticatedOrdersPage.getModalStatusBoxSnapshot();
      expect(filledBox.visible).toBe(true);
      expect(filledBox.text).toBe(ordersData.orderStatusModal.boxText.Filled);
      expect(filledBox.fontWeight).toBeGreaterThanOrEqual(700);
      expect(filledBox.inLowerHalf).toBe(true);
      expect(filledBox.inRightHalf).toBe(true);
      expect(filledBox.className).toContain(ordersData.orderStatusModal.boxClasses.Filled.border);
      expect(filledBox.className).toContain(ordersData.orderStatusModal.boxClasses.Filled.bg);

      const saveCloneRes = await authenticatedOrdersPage.submitEditAndCaptureUpdate(
        flow.kind,
        flow.filledId,
        ordersData.buttons.saveAndClone
      );
      expect(saveCloneRes.status).toBe(200);
      await expect(authenticatedOrdersPage.modalTitle).toHaveText(flow.createHeading);
      await expect(authenticatedOrdersPage.modalStatusBox).toHaveCount(0);
      await authenticatedOrdersPage.closeModal();
    }
  });

  test('TC-03/TC-04 - Verify Void Order cancel/confirm workflow, UI read-only lockout, and backend 400 protections (Per Diem & Long Term)', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const pdMaster = await authenticatedOrdersPage.getReusableActivePerDiemMasterData();
    const ltMaster = await authenticatedOrdersPage.getReusableActiveLongTermMasterData();

    const pdSeed = await authenticatedOrdersPage.createOrderViaApi({
      clientId: pdMaster.clientId,
      tempId: null,
      jobDate: ordersData.orderStatusModal.sampleDates.pdOpenDate,
      shiftOptionId: pdMaster.shiftId,
      startTime: pdMaster.shiftStart24h,
      endTime: pdMaster.shiftEnd24h,
      certification: pdMaster.certName,
      specialty: pdMaster.specName,
      orderTypeId: pdMaster.defaultPerDiemOrderTypeId,
    });
    const ltSeed = await authenticatedOrdersPage.createLongTermOrderViaApi({
      clientId: ltMaster.clientId,
      tempId: null,
      startDate: ordersData.orderStatusModal.sampleDates.ltOpenStart,
      endDate: ordersData.orderStatusModal.sampleDates.ltOpenEnd,
      shiftOptionId: ltMaster.shiftId,
      startTime: ltMaster.shiftStart24h,
      endTime: ltMaster.shiftEnd24h,
      certification: ltMaster.certName,
      specialty: ltMaster.specName,
      orderTypeId: ltMaster.defaultLongTermOrderTypeId,
    });

    expect(pdSeed.status).toBe(201);
    expect(ltSeed.status).toBe(201);
    cleanup.trackOrder(pdSeed.data?.id);
    cleanup.trackLongTermOrder(ltSeed.data?.id);

    const voidFlows = [
      {
        kind: 'perDiem' as const,
        orderId: Number(pdSeed.data.id),
        updatePayload: {
          clientId: pdMaster.clientId,
          tempId: pdMaster.tempId,
          jobDate: ordersData.orderStatusModal.sampleDates.pdOpenDate,
          shiftOptionId: pdMaster.shiftId,
          startTime: pdMaster.shiftStart24h,
          endTime: pdMaster.shiftEnd24h,
          certification: pdMaster.certName,
          specialty: pdMaster.specName,
          orderTypeId: pdMaster.defaultPerDiemOrderTypeId,
        },
        alreadyVoidedPattern: ordersData.orderStatusModal.apiErrors.alreadyVoidedPerDiem,
      },
      {
        kind: 'longTerm' as const,
        orderId: Number(ltSeed.data.id),
        updatePayload: {
          clientId: ltMaster.clientId,
          tempId: ltMaster.tempId,
          startDate: ordersData.orderStatusModal.sampleDates.ltOpenStart,
          endDate: ordersData.orderStatusModal.sampleDates.ltOpenEnd,
          shiftOptionId: ltMaster.shiftId,
          startTime: ltMaster.shiftStart24h,
          endTime: ltMaster.shiftEnd24h,
          certification: ltMaster.certName,
          specialty: ltMaster.specName,
          orderTypeId: ltMaster.defaultLongTermOrderTypeId,
        },
        alreadyVoidedPattern: ordersData.orderStatusModal.apiErrors.alreadyVoidedLongTerm,
      },
    ];

    for (const flow of voidFlows) {
      if (flow.kind === 'perDiem') {
        await authenticatedOrdersPage.gotoOrdersAndWaitForList();
        await authenticatedOrdersPage.openEditOrderModalById(flow.orderId);
      } else {
        await authenticatedOrdersPage.gotoLongTermAndWaitForList();
        await authenticatedOrdersPage.openEditLongTermOrderModalById(flow.orderId);
      }

      // 1. Void Order button is visible & enabled; Cancel leaves order unchanged
      await expect(authenticatedOrdersPage.voidOrderButton).toBeVisible();
      await expect(authenticatedOrdersPage.voidOrderButton).toBeEnabled();
      const cancelResult = await authenticatedOrdersPage.clickVoidOrderAndCancel();
      expect(cancelResult.dialogText).toMatch(ordersData.orderStatusModal.confirmDialogTitlePattern);

      const boxAfterCancel = await authenticatedOrdersPage.getModalStatusBoxSnapshot();
      expect(boxAfterCancel.text).toBe(ordersData.orderStatusModal.boxText.Open);
      const dbAfterCancel =
        flow.kind === 'perDiem'
          ? await authenticatedOrdersPage.getOrderFromDb(flow.orderId)
          : await authenticatedOrdersPage.getLongTermOrderFromDb(flow.orderId);
      expect(dbAfterCancel?.status).toBe('Open');

      // 2. Confirm Void Order -> 200 OK, modal updates to bold Status: Voided, FeedbackBanner & DB updated
      const voidRes = await authenticatedOrdersPage.clickVoidOrderAndConfirm(flow.kind, flow.orderId);
      expect(voidRes.status).toBe(200);
      expect(voidRes.body?.status).toBe('Voided');

      await expect(authenticatedOrdersPage.modalStatusBox).toHaveText(
        ordersData.orderStatusModal.boxText.Voided
      );
      const boxAfterVoid = await authenticatedOrdersPage.getModalStatusBoxSnapshot();
      expect(boxAfterVoid.fontWeight).toBeGreaterThanOrEqual(700);
      expect(boxAfterVoid.className).toContain(ordersData.orderStatusModal.boxClasses.Voided.border);
      expect(boxAfterVoid.className).toContain(ordersData.orderStatusModal.boxClasses.Voided.bg);

      const expectedBannerPattern = ordersData.orderStatusModal.voidSuccessPatterns[flow.kind](flow.orderId);
      await expect(authenticatedOrdersPage.modalFeedbackBanner).toContainText(expectedBannerPattern);

      const dbAfterVoid =
        flow.kind === 'perDiem'
          ? await authenticatedOrdersPage.getOrderFromDb(flow.orderId)
          : await authenticatedOrdersPage.getLongTermOrderFromDb(flow.orderId);
      expect(dbAfterVoid?.status).toBe('Voided');

      // 3. Close modal & confirm underlying list row immediately reflects Voided red V badge
      await authenticatedOrdersPage.closeModal();
      const voidedBadge = await authenticatedOrdersPage.getOrderStatusBadge(flow.orderId);
      expect(voidedBadge.found).toBe(true);
      expect(voidedBadge.text).toBe(ordersData.statusColumn.badges.Voided.code);
      expect(voidedBadge.title).toBe(ordersData.statusColumn.badges.Voided.tooltip);
      expect(voidedBadge.className).toContain(ordersData.statusColumn.badges.Voided.bgClass);
      expect(voidedBadge.className).toContain(ordersData.statusColumn.badges.Voided.textClass);

      // 4. Re-open Voided order -> UI read-only lockout with Close functional
      if (flow.kind === 'perDiem') {
        await authenticatedOrdersPage.openEditOrderModalById(flow.orderId);
      } else {
        await authenticatedOrdersPage.openEditLongTermOrderModalById(flow.orderId);
      }
      await expect(authenticatedOrdersPage.modalStatusBox).toHaveText(
        ordersData.orderStatusModal.boxText.Voided
      );
      const lockout = await authenticatedOrdersPage.getVoidedModalLockoutSnapshot();
      expect(lockout.saveDoneDisabled).toBe(true);
      expect(lockout.saveNewDisabled).toBe(true);
      expect(lockout.saveCloneDisabled).toBe(true);
      expect(lockout.resetFormDisabled).toBe(true);
      expect(lockout.voidButtonCount).toBe(0);
      expect(lockout.allInputsDisabled).toBe(true);
      expect(lockout.allLookupButtonsDisabled).toBe(true);
      expect(lockout.closeButtonDisabled).toBe(false);
      await authenticatedOrdersPage.closeModal();

      // 5. Backend 400 protections: PUT on Voided order & re-void POST .../void
      const putVoided =
        flow.kind === 'perDiem'
          ? await authenticatedOrdersPage.updateOrderViaApi(flow.orderId, flow.updatePayload)
          : await authenticatedOrdersPage.updateLongTermOrderViaApi(flow.orderId, flow.updatePayload);
      expect(putVoided.status).toBe(400);
      expect(String(putVoided.data?.message || '')).toMatch(ordersData.orderStatusModal.apiErrors.voidedEdit);

      const reVoid =
        flow.kind === 'perDiem'
          ? await authenticatedOrdersPage.voidOrderViaApi(flow.orderId)
          : await authenticatedOrdersPage.voidLongTermOrderViaApi(flow.orderId);
      expect(reVoid.status).toBe(400);
      expect(String(reVoid.data?.message || '')).toMatch(flow.alreadyVoidedPattern);
    }
  });

  test('TC-05/TC-06 - Verify Long Term colSpan states, case-insensitive status search, 401/404 void guards & DB backfill integrity', async ({
    authenticatedOrdersPage,
  }) => {
    // 1. Case-insensitive status search on both /orders and /long-term (API + UI spot check)
    for (const searchCase of ordersData.orderStatusModal.searchStatusCases) {
      const pdRes = await authenticatedOrdersPage.listOrdersViaApi(
        `?search=${encodeURIComponent(searchCase.query)}&page=1&pageSize=20`
      );
      expect(pdRes.status).toBe(200);
      const pdItems: Array<{ status?: string }> = pdRes.data?.items || [];
      expect(pdItems.length).toBeGreaterThan(0);
      expect(pdItems.some((item) => item.status === searchCase.expectedStatus)).toBe(true);

      const ltRes = await authenticatedOrdersPage.listLongTermOrdersViaApi(
        `?search=${encodeURIComponent(searchCase.query)}&page=1&pageSize=20`
      );
      expect(ltRes.status).toBe(200);
      const ltItems: Array<{ status?: string }> = ltRes.data?.items || [];
      expect(ltItems.length).toBeGreaterThan(0);
      expect(ltItems.some((item) => item.status === searchCase.expectedStatus)).toBe(true);
    }

    // UI search bar verification on /orders & /long-term for case-insensitive 'VOIDED'
    await authenticatedOrdersPage.gotoOrdersAndWaitForList();
    await authenticatedOrdersPage.searchOrders('VOIDED');
    const pdVoidIds = await authenticatedOrdersPage.getVisibleOrderIds();
    expect(pdVoidIds.length).toBeGreaterThan(0);
    const pdVoidBadge = await authenticatedOrdersPage.getOrderStatusBadge(pdVoidIds[0]);
    expect(pdVoidBadge.title).toBe('Voided');

    await authenticatedOrdersPage.gotoLongTermAndWaitForList();
    await authenticatedOrdersPage.searchLongTermOrders('VOIDED');
    const ltVoidIds = await authenticatedOrdersPage.getVisibleOrderIds();
    expect(ltVoidIds.length).toBeGreaterThan(0);
    const ltVoidBadge = await authenticatedOrdersPage.getOrderStatusBadge(ltVoidIds[0]);
    expect(ltVoidBadge.title).toBe('Voided');

    // 2. /long-term Loading, Empty & 500 Error full-width colSpan states
    const ltColSpans = await authenticatedOrdersPage.getLongTermTableStateColSpans(
      ordersData.orderStatusModal.longTermEmptySearchQuery
    );
    expect(ltColSpans.headerCount).toBeGreaterThanOrEqual(10);
    expect(ltColSpans.loadingText).toContain(ordersData.messages.loadingOrders);
    expect(ltColSpans.loadingColSpan).toBe(ltColSpans.headerCount);
    expect(ltColSpans.emptyText).toContain(ordersData.messages.noRecordsFound);
    expect(ltColSpans.emptyColSpan).toBe(ltColSpans.headerCount);
    expect(ltColSpans.errorText).toContain(ordersData.orderStatusModal.longTermErrorMessage);
    expect(ltColSpans.errorColSpan).toBe(ltColSpans.headerCount);

    // 3. Void endpoints 401 (unauthenticated) & 404 (nonexistent IDs)
    const unauthVoid = await authenticatedOrdersPage.getVoidEndpointsUnauthenticatedStatuses(
      pdVoidIds[0],
      ltVoidIds[0]
    );
    expect(unauthVoid.perDiemVoidStatus).toBe(401);
    expect(unauthVoid.longTermVoidStatus).toBe(401);

    const pd404 = await authenticatedOrdersPage.voidOrderViaApi(ordersData.orderStatusModal.nonexistentVoidId);
    expect(pd404.status).toBe(404);
    expect(String(pd404.data?.message || '')).toMatch(ordersData.orderStatusModal.apiErrors.notFoundPerDiem);

    const lt404 = await authenticatedOrdersPage.voidLongTermOrderViaApi(
      ordersData.orderStatusModal.nonexistentVoidId
    );
    expect(lt404.status).toBe(404);
    expect(String(lt404.data?.message || '')).toMatch(ordersData.orderStatusModal.apiErrors.notFoundLongTerm);

    // 4. Read-only DB schema & backfill integrity on long_term_orders.status
    const ltAudit = await authenticatedOrdersPage.getLongTermStatusDbAudit();
    expect(ltAudit.columnName).toBe(ordersData.statusColumn.dbColumnExpected.columnName);
    expect(ltAudit.dataType).toBe(ordersData.statusColumn.dbColumnExpected.dataType);
    expect(ltAudit.maxLength).toBe(ordersData.statusColumn.dbColumnExpected.maxLength);
    expect(ltAudit.isNullable).toBe(ordersData.statusColumn.dbColumnExpected.isNullable);
    expect(ltAudit.totalOrders).toBeGreaterThan(0);
    expect(ltAudit.nullCount).toBe(0);
    expect(ltAudit.invalidCount).toBe(0);
    expect(ltAudit.openWithTempMismatch).toBe(0);
    expect(ltAudit.filledWithoutTempMismatch).toBe(0);
  });
});
