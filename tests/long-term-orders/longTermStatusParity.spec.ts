import { test, expect } from '../../fixtures/customFixtures';
import { ordersData } from '../../test-data/ordersData';

test.describe(
  'CTMQ-108 - Long Term Order Status Parity (O/F/V Badges, Column Placement & Popup Status)',
  { tag: ['@regression', '@CTMQ-108', '@module:long-term'] },
  () => {
    test('TC-01 - Verify /long-term 10-column placement, O/F/V pill badges with title & aria-label, layout & /orders parity', async ({
      authenticatedLongTermPage,
      cleanup,
    }) => {
      const ltMaster = await authenticatedLongTermPage.getReusableActiveLongTermMasterData();
      const pdMaster = await authenticatedLongTermPage.getReusableActivePerDiemMasterData();

      // Seed deterministic Open, Filled, and Voided Long Term orders via API
      const ltOpenRes = await authenticatedLongTermPage.createLongTermOrderViaApi({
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
      expect(ltOpenRes.status).toBe(201);
      const ltOpenId = Number(ltOpenRes.data.id);
      cleanup.trackLongTermOrder(ltOpenId);

      const ltFilledRes = await authenticatedLongTermPage.createLongTermOrderViaApi({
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
      expect(ltFilledRes.status).toBe(201);
      const ltFilledId = Number(ltFilledRes.data.id);
      cleanup.trackLongTermOrder(ltFilledId);

      const ltVoidSourceRes = await authenticatedLongTermPage.createLongTermOrderViaApi({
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
      expect(ltVoidSourceRes.status).toBe(201);
      const ltVoidedId = Number(ltVoidSourceRes.data.id);
      cleanup.trackLongTermOrder(ltVoidedId);
      const ltVoidRes = await authenticatedLongTermPage.voidLongTermOrderViaApi(ltVoidedId);
      expect(ltVoidRes.status).toBe(200);
      expect(ltVoidRes.data?.status).toBe('Voided');

      // Seed matching Open, Filled, and Voided Per Diem orders to verify 1-to-1 /orders badge parity
      const pdOpenRes = await authenticatedLongTermPage.createOrderViaApi({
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
      expect(pdOpenRes.status).toBe(201);
      const pdOpenId = Number(pdOpenRes.data.id);
      cleanup.trackOrder(pdOpenId);

      const pdFilledRes = await authenticatedLongTermPage.createOrderViaApi({
        clientId: pdMaster.clientId,
        tempId: pdMaster.tempId,
        jobDate: ordersData.orderStatusModal.sampleDates.pdOpenDate,
        shiftOptionId: pdMaster.shiftId,
        startTime: pdMaster.shiftStart24h,
        endTime: pdMaster.shiftEnd24h,
        certification: pdMaster.certName,
        specialty: pdMaster.specName,
        orderTypeId: pdMaster.defaultPerDiemOrderTypeId,
      });
      expect(pdFilledRes.status).toBe(201);
      const pdFilledId = Number(pdFilledRes.data.id);
      cleanup.trackOrder(pdFilledId);

      const pdVoidSourceRes = await authenticatedLongTermPage.createOrderViaApi({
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
      expect(pdVoidSourceRes.status).toBe(201);
      const pdVoidedId = Number(pdVoidSourceRes.data.id);
      cleanup.trackOrder(pdVoidedId);
      const pdVoidRes = await authenticatedLongTermPage.voidOrderViaApi(pdVoidedId);
      expect(pdVoidRes.status).toBe(200);

      // 1. Inspect /long-term exact 10-column placement & layout
      await authenticatedLongTermPage.gotoLongTermAndWaitForList();
      const layout = await authenticatedLongTermPage.getOrdersListLayoutSnapshot();
      expect(layout.headers).toEqual([...ordersData.longTermList.expectedColumnsWithStatus]);
      expect(layout.headers.indexOf(ordersData.statusColumn.headerName)).toBe(
        layout.headers.indexOf(ordersData.statusColumn.longTermPlacedAfterHeader) + 1
      );
      expect(layout.headers.indexOf(ordersData.statusColumn.longTermPlacedBeforeHeader)).toBe(
        layout.headers.indexOf(ordersData.statusColumn.headerName) + 1
      );
      expect(layout.asideCount).toBe(0);
      expect(layout.tableWrapperHasOverflowXAuto).toBe(true);
      expect(layout.paginationText).toMatch(/^Page 1 of \d+ \(\d+ total\)$/);
      expect(await authenticatedLongTermPage.getOrdersFilterSelectCount()).toBe(0);
      await expect(authenticatedLongTermPage.newButton).toBeVisible();
      await expect(authenticatedLongTermPage.searchInput).toHaveAttribute(
        'placeholder',
        ordersData.longTermList.searchPlaceholderPattern
      );

      // 2. Verify all 3 compact O/F/V pill badges (text, pill styling, title & aria-label) on /long-term
      const ltBadgeTargets = [
        { status: 'Open' as const, orderId: ltOpenId },
        { status: 'Filled' as const, orderId: ltFilledId },
        { status: 'Voided' as const, orderId: ltVoidedId },
      ];
      const ltBadgesByStatus: Record<string, Awaited<ReturnType<typeof authenticatedLongTermPage.getOrderStatusBadge>>> = {};

      for (const target of ltBadgeTargets) {
        const expected = ordersData.statusColumn.badges[target.status];
        const badge = await authenticatedLongTermPage.getOrderStatusBadge(target.orderId);
        expect(badge.found, `/long-term row #${target.orderId} (${target.status}) should be visible`).toBe(true);
        expect(badge.statusColumnIndex).toBe(1);
        expect(badge.tagName).toBe(ordersData.statusColumn.badgeTagName);
        expect(badge.text).toBe(expected.code);
        expect(badge.title).toBe(expected.tooltip);
        expect(badge.ariaLabel).toBe(expected.tooltip);
        expect(badge.className).toContain(ordersData.statusColumn.pillClass);
        expect(badge.className).toContain(expected.bgClass);
        expect(badge.className).toContain(expected.textClass);
        ltBadgesByStatus[target.status] = badge;
      }

      // 3. Verify 1-to-1 pill badge rendering parity with /orders
      await authenticatedLongTermPage.gotoOrdersAndWaitForList();
      const pdBadgeTargets = [
        { status: 'Open' as const, orderId: pdOpenId },
        { status: 'Filled' as const, orderId: pdFilledId },
        { status: 'Voided' as const, orderId: pdVoidedId },
      ];
      for (const target of pdBadgeTargets) {
        const pdBadge = await authenticatedLongTermPage.getOrderStatusBadge(target.orderId);
        const ltBadge = ltBadgesByStatus[target.status];
        expect(pdBadge.found, `/orders row #${target.orderId} (${target.status}) should be visible`).toBe(true);
        expect(ltBadge.tagName).toBe(pdBadge.tagName);
        expect(ltBadge.text).toBe(pdBadge.text);
        expect(ltBadge.title).toBe(pdBadge.title);
        expect(ltBadge.ariaLabel).toBe(pdBadge.ariaLabel);
        expect(ltBadge.className).toBe(pdBadge.className);
      }
    });

    test('TC-02/TC-03 - Verify /long-term modal status box & compact O/F/V badge sync across Open <-> Filled edits and Void Order lockout', async ({
      authenticatedLongTermPage,
      cleanup,
    }) => {
      const master = await authenticatedLongTermPage.getReusableActiveLongTermMasterData();

      // Seed Open & Filled Long Term orders via API
      const openCreated = await authenticatedLongTermPage.createLongTermOrderViaApi({
        clientId: master.clientId,
        tempId: null,
        startDate: ordersData.orderStatusModal.sampleDates.ltOpenStart,
        endDate: ordersData.orderStatusModal.sampleDates.ltOpenEnd,
        shiftOptionId: master.shiftId,
        startTime: master.shiftStart24h,
        endTime: master.shiftEnd24h,
        certification: master.certName,
        specialty: master.specName,
        orderTypeId: master.defaultLongTermOrderTypeId,
      });
      expect(openCreated.status).toBe(201);
      expect(openCreated.data?.status).toBe('Open');
      const openOrderId = Number(openCreated.data.id);
      cleanup.trackLongTermOrder(openOrderId);

      const filledCreated = await authenticatedLongTermPage.createLongTermOrderViaApi({
        clientId: master.clientId,
        tempId: master.tempId,
        startDate: ordersData.orderStatusModal.sampleDates.ltFilledStart,
        endDate: ordersData.orderStatusModal.sampleDates.ltFilledEnd,
        shiftOptionId: master.shiftId,
        startTime: master.shiftStart24h,
        endTime: master.shiftEnd24h,
        certification: master.certName,
        specialty: master.specName,
        orderTypeId: master.defaultLongTermOrderTypeId,
      });
      expect(filledCreated.status).toBe(201);
      expect(filledCreated.data?.status).toBe('Filled');
      const filledOrderId = Number(filledCreated.data.id);
      cleanup.trackLongTermOrder(filledOrderId);

      await authenticatedLongTermPage.gotoLongTermAndWaitForList();

      // Verify Create mode hides the bottom-right saved-order status box
      await authenticatedLongTermPage.openNewLongTermOrderModal();
      const createBox = await authenticatedLongTermPage.getModalStatusBoxSnapshot();
      expect(createBox.visible).toBe(false);
      await authenticatedLongTermPage.closeModal();

      // Verify initial Open & Filled modal status boxes in a loop
      const initialChecks = [
        { orderId: openOrderId, status: 'Open' as const },
        { orderId: filledOrderId, status: 'Filled' as const },
      ];
      for (const item of initialChecks) {
        await authenticatedLongTermPage.openEditLongTermOrderModalById(item.orderId);
        const box = await authenticatedLongTermPage.getModalStatusBoxSnapshot();
        expect(box.visible).toBe(true);
        expect(box.text).toBe(ordersData.orderStatusModal.boxText[item.status]);
        expect(box.text).not.toContain(ordersData.orderStatusModal.forbiddenOpenText);
        expect(box.fontWeight).toBeGreaterThanOrEqual(700);
        expect(box.inLowerHalf).toBe(true);
        expect(box.inRightHalf).toBe(true);
        await authenticatedLongTermPage.closeModal();
      }

      // Transition 1: Open -> Filled (assign Active Temp & save)
      await authenticatedLongTermPage.openEditLongTermOrderModalById(openOrderId);
      await authenticatedLongTermPage.searchTemp(master.tempFullName);
      await authenticatedLongTermPage.selectTempMatch(master.tempFullName);
      const toFilled = await authenticatedLongTermPage.submitEditAndCaptureUpdate(
        'longTerm',
        openOrderId,
        ordersData.buttons.saveAndDone
      );
      expect(toFilled.status).toBe(200);
      expect(toFilled.body?.status).toBe('Filled');
      await expect(authenticatedLongTermPage.modalDialog).toBeHidden();

      const filledBadge = await authenticatedLongTermPage.getOrderStatusBadge(openOrderId);
      expect(filledBadge.text).toBe(ordersData.statusColumn.badges.Filled.code);
      expect(filledBadge.title).toBe(ordersData.statusColumn.badges.Filled.tooltip);
      expect(filledBadge.ariaLabel).toBe(ordersData.statusColumn.badges.Filled.tooltip);
      expect(filledBadge.className).toContain(ordersData.statusColumn.badges.Filled.bgClass);
      expect(filledBadge.className).toContain(ordersData.statusColumn.badges.Filled.textClass);

      // Re-open to verify modal status box updated to Status: Filled, then Transition 2: Filled -> Open (clear Temp)
      await authenticatedLongTermPage.openEditLongTermOrderModalById(openOrderId);
      const boxAfterFilled = await authenticatedLongTermPage.getModalStatusBoxSnapshot();
      expect(boxAfterFilled.visible).toBe(true);
      expect(boxAfterFilled.text).toBe(ordersData.orderStatusModal.boxText.Filled);
      expect(boxAfterFilled.fontWeight).toBeGreaterThanOrEqual(700);

      await authenticatedLongTermPage.clearTemp();
      const toOpen = await authenticatedLongTermPage.submitEditAndCaptureUpdate(
        'longTerm',
        openOrderId,
        ordersData.buttons.saveAndDone
      );
      expect(toOpen.status).toBe(200);
      expect(toOpen.body?.status).toBe('Open');
      await expect(authenticatedLongTermPage.modalDialog).toBeHidden();

      const openBadge = await authenticatedLongTermPage.getOrderStatusBadge(openOrderId);
      expect(openBadge.text).toBe(ordersData.statusColumn.badges.Open.code);
      expect(openBadge.title).toBe(ordersData.statusColumn.badges.Open.tooltip);
      expect(openBadge.ariaLabel).toBe(ordersData.statusColumn.badges.Open.tooltip);
      expect(openBadge.className).toContain(ordersData.statusColumn.badges.Open.bgClass);
      expect(openBadge.className).toContain(ordersData.statusColumn.badges.Open.textClass);

      // Re-open to verify modal status box reverted to Status: Open, then Transition 3: Void Order
      await authenticatedLongTermPage.openEditLongTermOrderModalById(openOrderId);
      const boxAfterOpen = await authenticatedLongTermPage.getModalStatusBoxSnapshot();
      expect(boxAfterOpen.visible).toBe(true);
      expect(boxAfterOpen.text).toBe(ordersData.orderStatusModal.boxText.Open);

      const voidResult = await authenticatedLongTermPage.clickVoidOrderAndConfirm('longTerm', openOrderId);
      expect(voidResult.status).toBe(200);
      expect(voidResult.body?.status).toBe('Voided');

      const boxAfterVoid = await authenticatedLongTermPage.getModalStatusBoxSnapshot();
      expect(boxAfterVoid.visible).toBe(true);
      expect(boxAfterVoid.text).toBe(ordersData.orderStatusModal.boxText.Voided);
      expect(boxAfterVoid.fontWeight).toBeGreaterThanOrEqual(700);
      expect(boxAfterVoid.className).toContain(ordersData.orderStatusModal.boxClasses.Voided.bg);
      expect(boxAfterVoid.className).toContain(ordersData.orderStatusModal.boxClasses.Voided.text);

      const lockout = await authenticatedLongTermPage.getVoidedModalLockoutSnapshot();
      expect(lockout.saveDoneDisabled).toBe(true);
      expect(lockout.saveNewDisabled).toBe(true);
      expect(lockout.saveCloneDisabled).toBe(true);
      expect(lockout.resetFormDisabled).toBe(true);
      expect(lockout.allInputsDisabled).toBe(true);
      expect(lockout.voidButtonCount).toBe(0);
      expect(lockout.closeButtonDisabled).toBe(false);

      await authenticatedLongTermPage.closeModal();

      // Verify refreshed /long-term table row renders red V badge with title & aria-label="Voided" and DB persists Voided
      const voidedBadge = await authenticatedLongTermPage.getOrderStatusBadge(openOrderId);
      expect(voidedBadge.found).toBe(true);
      expect(voidedBadge.text).toBe(ordersData.statusColumn.badges.Voided.code);
      expect(voidedBadge.title).toBe(ordersData.statusColumn.badges.Voided.tooltip);
      expect(voidedBadge.ariaLabel).toBe(ordersData.statusColumn.badges.Voided.tooltip);
      expect(voidedBadge.className).toContain(ordersData.statusColumn.badges.Voided.bgClass);
      expect(voidedBadge.className).toContain(ordersData.statusColumn.badges.Voided.textClass);
      expect((await authenticatedLongTermPage.getLongTermOrderFromDb(openOrderId))?.status).toBe('Voided');
    });
  }
);
