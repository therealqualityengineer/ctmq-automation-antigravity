import { test, expect } from '../../fixtures/customFixtures';
import { ordersData } from '../../test-data/ordersData';

test.describe(
  'CTMQ-110 - Create & List Linked Shift Orders from Long Term Order Orders View',
  { tag: ['@regression', '@CTMQ-110', '@module:long-term'] },
  () => {
    test('TC-01/TC-02 - Verify empty state, Filled vs Open LT Order pre-fill parity, Save & Done linked creation, 9-column table, descending sort & isolation', async ({
      authenticatedLongTermPage,
      apiSeeder,
    }) => {
      const linked = ordersData.longTermLinkedShifts;
      const dates = linked.sampleDates;

      const [clients, temps] = await Promise.all([
        apiSeeder.listActiveClients(),
        apiSeeder.listActiveTemps(),
      ]);
      expect(clients.length).toBeGreaterThan(0);
      expect(temps.length).toBeGreaterThan(0);

      const seededOrders: Array<{
        label: 'Filled' | 'Open';
        assignTemp: boolean;
        order: any;
      }> = [];
      const createdShiftIds: number[] = [];

      try {
        for (const variant of linked.prefillVariants) {
          const seeded = await apiSeeder.seedLongTermOrder({
            clientId: clients[0].id,
            tempId: variant.assignTemp ? temps[0].id : null,
            startDate: dates.startDate,
            endDate: dates.endDate,
          });
          seededOrders.push({ label: variant.label, assignTemp: variant.assignTemp, order: seeded });
        }

        await authenticatedLongTermPage.gotoLongTermAndWaitForList();

        // TC-01: Parameterized loop over Filled and Open LT Orders (empty state + exact pre-fill & editability)
        for (const item of seededOrders) {
          const { status } = await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(
            item.order.id
          );
          expect(status).toBe(200);

          await authenticatedLongTermPage.openInModalOrdersViewAndWait();
          const emptyTable = await authenticatedLongTermPage.getLinkedOrdersTableSnapshot();
          expect(emptyTable.headers).toEqual(linked.expectedLinkedColumns);
          expect(emptyTable.rows).toHaveLength(0);
          expect(emptyTable.emptyText).toBe(linked.emptyStateMessage);

          await authenticatedLongTermPage.openLinkedNewShiftModal(item.order.id);
          const prefill = await authenticatedLongTermPage.getLinkedShiftFormSnapshot();

          expect(prefill.title).toBe(ordersData.headings.modal);
          expect(prefill.clientValue).toBe(clients[0].fullName);
          expect(prefill.clientDisabled).toBe(false);
          if (item.assignTemp) {
            expect(prefill.tempValue).toContain(temps[0].firstName);
            expect(prefill.tempValue).toContain(temps[0].lastName);
          } else {
            expect(prefill.tempValue).toBe('');
          }
          expect(prefill.tempDisabled).toBe(false);
          expect(prefill.jobDateValue).toBe(dates.startDate);
          expect(prefill.jobDateMin).toBe(dates.startDate);
          expect(prefill.jobDateMax).toBe(dates.endDate);
          expect(prefill.jobDateDisabled).toBe(false);
          expect(prefill.shiftValue).toBe(String(item.order.shiftOptionId));
          expect(prefill.shiftDisabled).toBe(false);
          expect(prefill.startTimeValue).toBeTruthy();
          expect(prefill.startTimeDisabled).toBe(false);
          expect(prefill.endTimeValue).toBeTruthy();
          expect(prefill.endTimeDisabled).toBe(false);
          expect(prefill.certificationText).toBe(item.order.certification);
          expect(prefill.certificationDisabled).toBe(false);
          expect(prefill.specialtyText).toBe(item.order.specialty);
          expect(prefill.specialtyDisabled).toBe(false);
          expect(prefill.orderTypeValue).toBeTruthy();
          expect(prefill.orderTypeDisabled).toBe(false);

          await authenticatedLongTermPage.closeSubModalBackToOrdersView();
          await authenticatedLongTermPage.closeModal();
        }

        // TC-02: Save & Done linked creation (Filled + Open boundary End Date), FeedbackBanner, 9-column sort & isolation
        const filledLt = seededOrders.find((s) => s.label === 'Filled')!.order;
        const openLt = seededOrders.find((s) => s.label === 'Open')!.order;

        await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(filledLt.id);
        await authenticatedLongTermPage.openInModalOrdersViewAndWait();
        await authenticatedLongTermPage.openLinkedNewShiftModal(filledLt.id);

        const filledCreate = await authenticatedLongTermPage.submitLinkedShiftAndCaptureRequestResponse(
          'Save & Done'
        );
        expect(filledCreate.status).toBe(201);
        expect(filledCreate.requestBody.longTermOrderId).toBe(filledLt.id);
        expect(filledCreate.responseBody.longTermOrderId).toBe(filledLt.id);
        expect(filledCreate.responseBody.status).toBe(ordersData.statusColumn.badges.Filled.tooltip);
        createdShiftIds.push(filledCreate.responseBody.id);

        await expect(authenticatedLongTermPage.modalTitle).toHaveText(
          ordersData.longTermOrdersModalView.ordersViewHeading
        );
        const bannerText = await authenticatedLongTermPage.getModalFeedbackText();
        expect(bannerText).toContain(linked.messages.orderCreatedSuccess);

        // Create second linked shift on same LT Order with Temp cleared and inclusive boundary Job Date = End Date
        await authenticatedLongTermPage.openLinkedNewShiftModal(filledLt.id);
        await authenticatedLongTermPage.clearTemp();
        await authenticatedLongTermPage.fillJobDate(dates.endDate);
        const openCreate = await authenticatedLongTermPage.submitLinkedShiftAndCaptureRequestResponse(
          'Save & Done'
        );
        expect(openCreate.status).toBe(201);
        expect(openCreate.requestBody.longTermOrderId).toBe(filledLt.id);
        expect(openCreate.responseBody.longTermOrderId).toBe(filledLt.id);
        expect(openCreate.responseBody.status).toBe(ordersData.statusColumn.badges.Open.tooltip);
        createdShiftIds.push(openCreate.responseBody.id);

        const table = await authenticatedLongTermPage.getLinkedOrdersTableSnapshot();
        expect(table.headers).toEqual(linked.expectedLinkedColumns);
        expect(table.rows).toHaveLength(2);
        // Sorted by Order ID descending
        expect(table.rows[0].orderId).toBe(openCreate.responseBody.id);
        expect(table.rows[1].orderId).toBe(filledCreate.responseBody.id);
        expect(table.rows[0].orderId).toBeGreaterThan(table.rows[1].orderId);

        // Row 0: Open shift (green O badge, em-dash Temp, End Date)
        expect(table.rows[0].statusText).toBe(ordersData.statusColumn.badges.Open.code);
        expect(table.rows[0].badgeTitle).toBe(ordersData.statusColumn.badges.Open.tooltip);
        expect(table.rows[0].badgeAriaLabel).toBe(ordersData.statusColumn.badges.Open.tooltip);
        expect(table.rows[0].badgeClass).toContain(ordersData.statusColumn.badges.Open.bgClass);
        expect(table.rows[0].cells[3]).toBe(ordersData.list.unassignedTempDisplay);
        expect(table.rows[0].cells[4]).toBe(dates.endDateDisplay);

        // Row 1: Filled shift (blue F badge, Temp name, Start Date)
        expect(table.rows[1].statusText).toBe(ordersData.statusColumn.badges.Filled.code);
        expect(table.rows[1].badgeTitle).toBe(ordersData.statusColumn.badges.Filled.tooltip);
        expect(table.rows[1].badgeAriaLabel).toBe(ordersData.statusColumn.badges.Filled.tooltip);
        expect(table.rows[1].badgeClass).toContain(ordersData.statusColumn.badges.Filled.bgClass);
        expect(table.rows[1].cells[3]).toContain(temps[0].firstName);
        expect(table.rows[1].cells[4]).toBe(dates.startDateDisplay);

        await authenticatedLongTermPage.closeModal();

        // Isolation check: openLt Orders view must NOT list shifts belonging to filledLt
        await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(openLt.id);
        await authenticatedLongTermPage.openInModalOrdersViewAndWait();
        const isolatedTable = await authenticatedLongTermPage.getLinkedOrdersTableSnapshot();
        expect(isolatedTable.rows).toHaveLength(0);
        expect(isolatedTable.emptyText).toBe(linked.emptyStateMessage);
        await authenticatedLongTermPage.closeModal();
      } finally {
        for (const shiftId of createdShiftIds) {
          await authenticatedLongTermPage.voidOrderViaApi(shiftId).catch(() => {});
        }
        for (const item of seededOrders) {
          await authenticatedLongTermPage.voidLongTermOrderViaApi(item.order.id).catch(() => {});
        }
      }
    });

    test('TC-03 - Verify Reset Form, Save & New, Save & Clone & Close (X) refresh in linked-shift create mode', async ({
      authenticatedLongTermPage,
      apiSeeder,
    }) => {
      const linked = ordersData.longTermLinkedShifts;
      const dates = linked.sampleDates;

      const clients = await apiSeeder.listActiveClients();
      expect(clients.length).toBeGreaterThan(0);

      const seededLt = await apiSeeder.seedLongTermOrder({
        clientId: clients[0].id,
        tempId: null,
        startDate: dates.startDate,
        endDate: dates.endDate,
      });
      const createdShiftIds: number[] = [];

      try {
        await authenticatedLongTermPage.gotoLongTermAndWaitForList();
        await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(seededLt.id);
        await authenticatedLongTermPage.openInModalOrdersViewAndWait();
        await authenticatedLongTermPage.openLinkedNewShiftModal(seededLt.id);

        const initial = await authenticatedLongTermPage.getLinkedShiftFormSnapshot();

        // Modify fields and verify Reset Form restores parent LT Order defaults (not blank)
        await authenticatedLongTermPage.fillJobDate(dates.midDate);
        await authenticatedLongTermPage.fillStartAndEndTime(
          linked.overrideTimes.startTime,
          linked.overrideTimes.endTime
        );
        await authenticatedLongTermPage.clickResetForm();

        const afterReset = await authenticatedLongTermPage.getLinkedShiftFormSnapshot();
        expect(afterReset.clientValue).toBe(initial.clientValue);
        expect(afterReset.jobDateValue).toBe(dates.startDate);
        expect(afterReset.startTimeValue).toBe(initial.startTimeValue);
        expect(afterReset.endTimeValue).toBe(initial.endTimeValue);

        // Save & New: creates linked order with midDate, keeps modal open, resets back to LT defaults
        await authenticatedLongTermPage.fillJobDate(dates.midDate);
        const saveNew = await authenticatedLongTermPage.submitLinkedShiftAndCaptureRequestResponse(
          'Save & New'
        );
        expect(saveNew.status).toBe(201);
        expect(saveNew.requestBody.longTermOrderId).toBe(seededLt.id);
        expect(saveNew.responseBody.longTermOrderId).toBe(seededLt.id);
        createdShiftIds.push(saveNew.responseBody.id);

        await expect(authenticatedLongTermPage.modalTitle).toHaveText(ordersData.headings.modal);
        const afterSaveNew = await authenticatedLongTermPage.getLinkedShiftFormSnapshot();
        expect(afterSaveNew.clientValue).toBe(initial.clientValue);
        expect(afterSaveNew.jobDateValue).toBe(dates.startDate);

        // Save & Clone: creates linked order with endDate and retains edited endDate value
        await authenticatedLongTermPage.fillJobDate(dates.endDate);
        const saveClone = await authenticatedLongTermPage.submitLinkedShiftAndCaptureRequestResponse(
          'Save & Clone'
        );
        expect(saveClone.status).toBe(201);
        expect(saveClone.requestBody.longTermOrderId).toBe(seededLt.id);
        expect(saveClone.responseBody.longTermOrderId).toBe(seededLt.id);
        createdShiftIds.push(saveClone.responseBody.id);

        const afterSaveClone = await authenticatedLongTermPage.getLinkedShiftFormSnapshot();
        expect(afterSaveClone.clientValue).toBe(initial.clientValue);
        expect(afterSaveClone.jobDateValue).toBe(dates.endDate);

        // Close (X): returns to parent LT Order's Orders view and refreshes table with both shifts
        await authenticatedLongTermPage.closeSubModalBackToOrdersView();
        const refreshedTable = await authenticatedLongTermPage.getLinkedOrdersTableSnapshot();
        expect(refreshedTable.rows.map((r) => r.orderId)).toEqual([
          saveClone.responseBody.id,
          saveNew.responseBody.id,
        ]);
        expect(refreshedTable.rows[0].cells[4]).toBe(dates.endDateDisplay);
        expect(refreshedTable.rows[1].cells[4]).toBe(dates.midDateDisplay);

        await authenticatedLongTermPage.closeModal();
      } finally {
        for (const shiftId of createdShiftIds) {
          await authenticatedLongTermPage.voidOrderViaApi(shiftId).catch(() => {});
        }
        await authenticatedLongTermPage.voidLongTermOrderViaApi(seededLt.id).catch(() => {});
      }
    });

    test('TC-04 - Verify click-to-edit & Void Order on a linked Shift Order from inside Orders view', async ({
      authenticatedLongTermPage,
      apiSeeder,
    }) => {
      const linked = ordersData.longTermLinkedShifts;
      const dates = linked.sampleDates;

      const [clients, temps, refs] = await Promise.all([
        apiSeeder.listActiveClients(),
        apiSeeder.listActiveTemps(),
        apiSeeder.getActiveShiftAndOrderTypes(),
      ]);
      expect(clients.length).toBeGreaterThan(0);
      expect(temps.length).toBeGreaterThan(0);

      const seededLt = await apiSeeder.seedLongTermOrder({
        clientId: clients[0].id,
        tempId: null,
        startDate: dates.startDate,
        endDate: dates.endDate,
      });

      const shiftCreateRes = await authenticatedLongTermPage.createOrderViaApi({
        clientId: clients[0].id,
        tempId: null,
        jobDate: dates.startDate,
        shiftOptionId: seededLt.shiftOptionId,
        startTime: String(seededLt.startTime).slice(0, 5),
        endTime: String(seededLt.endTime).slice(0, 5),
        certification: seededLt.certification,
        specialty: seededLt.specialty,
        orderTypeId: refs.perDiemOrderType.id,
        longTermOrderId: seededLt.id,
      });
      expect(shiftCreateRes.status).toBe(201);
      const shiftId: number = shiftCreateRes.data.id;

      try {
        await authenticatedLongTermPage.gotoLongTermAndWaitForList();
        await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(seededLt.id);
        await authenticatedLongTermPage.openInModalOrdersViewAndWait();

        // Click linked Order ID -> Edit Order #<id> retains parent LT date-range min/max
        await authenticatedLongTermPage.openLinkedShiftEditModalById(shiftId);
        const editSnap = await authenticatedLongTermPage.getLinkedShiftFormSnapshot();
        expect(editSnap.title).toBe(`${ordersData.headings.editOrderModalPrefix}${shiftId}`);
        expect(editSnap.jobDateMin).toBe(dates.startDate);
        expect(editSnap.jobDateMax).toBe(dates.endDate);

        // Assign Temp & move Job Date to midDate -> Save & Done returns to & refreshes Orders view
        await authenticatedLongTermPage.searchTemp(temps[0].lastName);
        await authenticatedLongTermPage.selectTempMatch(`${temps[0].firstName} ${temps[0].lastName}`);
        await authenticatedLongTermPage.fillJobDate(dates.midDate);

        const putRes = await authenticatedLongTermPage.submitEditAndCaptureUpdate(
          'perDiem',
          shiftId,
          'Save & Done'
        );
        expect(putRes.status).toBe(200);
        expect(putRes.body.longTermOrderId).toBe(seededLt.id);
        expect(putRes.body.status).toBe(ordersData.statusColumn.badges.Filled.tooltip);

        await authenticatedLongTermPage.waitForLinkedOrdersViewSettled();
        const afterEditTable = await authenticatedLongTermPage.getLinkedOrdersTableSnapshot();
        const editedRow = afterEditTable.rows.find((r) => r.orderId === shiftId);
        expect(editedRow).toBeDefined();
        expect(editedRow!.statusText).toBe(ordersData.statusColumn.badges.Filled.code);
        expect(editedRow!.badgeAriaLabel).toBe(ordersData.statusColumn.badges.Filled.tooltip);
        expect(editedRow!.cells[3]).toContain(temps[0].firstName);
        expect(editedRow!.cells[4]).toBe(dates.midDateDisplay);

        // Re-open linked shift, Void Order, and close back to refreshed Orders view
        await authenticatedLongTermPage.openLinkedShiftEditModalById(shiftId);
        const voidRes = await authenticatedLongTermPage.clickVoidOrderAndConfirm('perDiem', shiftId);
        expect(voidRes.status).toBe(200);
        expect(voidRes.body.status).toBe(ordersData.statusColumn.badges.Voided.tooltip);
        expect(voidRes.body.longTermOrderId).toBe(seededLt.id);

        await authenticatedLongTermPage.closeSubModalBackToOrdersView();
        const afterVoidTable = await authenticatedLongTermPage.getLinkedOrdersTableSnapshot();
        const voidedRow = afterVoidTable.rows.find((r) => r.orderId === shiftId);
        expect(voidedRow).toBeDefined();
        expect(voidedRow!.statusText).toBe(ordersData.statusColumn.badges.Voided.code);
        expect(voidedRow!.badgeAriaLabel).toBe(ordersData.statusColumn.badges.Voided.tooltip);
        expect(voidedRow!.badgeClass).toContain(ordersData.statusColumn.badges.Voided.bgClass);

        await authenticatedLongTermPage.closeModal();
      } finally {
        await authenticatedLongTermPage.voidOrderViaApi(shiftId).catch(() => {});
        await authenticatedLongTermPage.voidLongTermOrderViaApi(seededLt.id).catch(() => {});
      }
    });

    test('TC-05 - Verify Job Date out-of-range validation blocks client-side & server-side on POST and PUT (parameterized loop)', async ({
      authenticatedLongTermPage,
      apiSeeder,
    }) => {
      const linked = ordersData.longTermLinkedShifts;
      const dates = linked.sampleDates;

      const [clients, refs] = await Promise.all([
        apiSeeder.listActiveClients(),
        apiSeeder.getActiveShiftAndOrderTypes(),
      ]);
      expect(clients.length).toBeGreaterThan(0);

      const seededLt = await apiSeeder.seedLongTermOrder({
        clientId: clients[0].id,
        tempId: null,
        startDate: dates.startDate,
        endDate: dates.endDate,
      });

      const basePayload = {
        clientId: clients[0].id,
        tempId: null,
        jobDate: dates.startDate,
        shiftOptionId: seededLt.shiftOptionId,
        startTime: String(seededLt.startTime).slice(0, 5),
        endTime: String(seededLt.endTime).slice(0, 5),
        certification: seededLt.certification,
        specialty: seededLt.specialty,
        orderTypeId: refs.perDiemOrderType.id,
        longTermOrderId: seededLt.id,
      };
      const validShiftRes = await authenticatedLongTermPage.createOrderViaApi(basePayload);
      expect(validShiftRes.status).toBe(201);
      const validShiftId: number = validShiftRes.data.id;

      const expectedRangeMessage = linked.messages.dateRangeError(
        dates.startDateDisplay,
        dates.endDateDisplay,
        seededLt.id
      );

      try {
        await authenticatedLongTermPage.gotoLongTermAndWaitForList();
        await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(seededLt.id);
        await authenticatedLongTermPage.openInModalOrdersViewAndWait();
        await authenticatedLongTermPage.openLinkedNewShiftModal(seededLt.id);

        // Parameterized loop over Before Start Date & After End Date (UI + API POST + API PUT)
        for (const outCase of linked.outOfRangeDateCases) {
          await authenticatedLongTermPage.fillJobDate(outCase.dateIso);
          const postCount = await authenticatedLongTermPage.countOrderPostsDuring(async () => {
            await authenticatedLongTermPage.clickSaveAction('Save & Done');
          });
          expect(postCount, `Client-side block failed for ${outCase.label}`).toBe(0);

          const uiErrors = await authenticatedLongTermPage.getInlineValidationErrors();
          expect(uiErrors.some((msg) => msg.includes(expectedRangeMessage))).toBe(true);
          await expect(authenticatedLongTermPage.modalTitle).toHaveText(ordersData.headings.modal);

          const apiPost = await authenticatedLongTermPage.createOrderViaApi({
            ...basePayload,
            jobDate: outCase.dateIso,
          });
          expect(apiPost.status, `POST 400 expected for ${outCase.label}`).toBe(400);
          expect(String(apiPost.data?.message || '')).toBe(expectedRangeMessage);

          const apiPut = await authenticatedLongTermPage.updateOrderViaApi(validShiftId, {
            ...basePayload,
            jobDate: outCase.dateIso,
          });
          expect(apiPut.status, `PUT 400 expected for ${outCase.label}`).toBe(400);
          expect(String(apiPut.data?.message || '')).toBe(expectedRangeMessage);
        }

        await authenticatedLongTermPage.closeSubModalBackToOrdersView();
        await authenticatedLongTermPage.closeModal();
      } finally {
        await authenticatedLongTermPage.voidOrderViaApi(validShiftId).catch(() => {});
        await authenticatedLongTermPage.voidLongTermOrderViaApi(seededLt.id).catch(() => {});
      }
    });

    test('TC-06/TC-07 - Verify API guardrails (Voided/missing LT, immutable longTermOrderId, 401), main /orders visibility, standalone parity & read-only DB schema', async ({
      authenticatedLongTermPage,
      apiSeeder,
    }) => {
      const linked = ordersData.longTermLinkedShifts;
      const dates = linked.sampleDates;

      const [clients, refs] = await Promise.all([
        apiSeeder.listActiveClients(),
        apiSeeder.getActiveShiftAndOrderTypes(),
      ]);
      expect(clients.length).toBeGreaterThan(0);

      const activeLt = await apiSeeder.seedLongTermOrder({
        clientId: clients[0].id,
        tempId: null,
        startDate: dates.startDate,
        endDate: dates.endDate,
      });
      const voidedLt = await apiSeeder.seedLongTermOrder({
        clientId: clients[0].id,
        tempId: null,
        startDate: dates.startDate,
        endDate: dates.endDate,
      });
      const voidLtRes = await authenticatedLongTermPage.voidLongTermOrderViaApi(voidedLt.id);
      expect(voidLtRes.status).toBe(200);

      const baseOrderPayload = {
        clientId: clients[0].id,
        tempId: null,
        jobDate: dates.startDate,
        shiftOptionId: activeLt.shiftOptionId,
        startTime: String(activeLt.startTime).slice(0, 5),
        endTime: String(activeLt.endTime).slice(0, 5),
        certification: activeLt.certification,
        specialty: activeLt.specialty,
        orderTypeId: refs.perDiemOrderType.id,
      };

      let linkedOrderId: number | null = null;
      let standaloneOrderId: number | null = null;

      try {
        // TC-06: Voided LT & Non-existent LT rejected with 400
        const invalidLtCases = [
          {
            label: 'Voided Long Term Order',
            longTermOrderId: voidedLt.id,
            expectedPattern: new RegExp(linked.messages.voidedLongTermOrderError, 'i'),
          },
          {
            label: 'Non-existent Long Term Order',
            longTermOrderId: linked.nonexistentLongTermOrderId,
            expectedPattern: linked.messages.missingLongTermOrderError,
          },
        ];
        for (const c of invalidLtCases) {
          const res = await authenticatedLongTermPage.createOrderViaApi({
            ...baseOrderPayload,
            longTermOrderId: c.longTermOrderId,
          });
          expect(res.status, `Expected 400 for ${c.label}`).toBe(400);
          expect(String(res.data?.message || '')).toMatch(c.expectedPattern);
        }

        // Create linked shift & standalone shift
        const linkedCreate = await authenticatedLongTermPage.createOrderViaApi({
          ...baseOrderPayload,
          longTermOrderId: activeLt.id,
        });
        expect(linkedCreate.status).toBe(201);
        expect(linkedCreate.data.longTermOrderId).toBe(activeLt.id);
        linkedOrderId = linkedCreate.data.id;

        const standaloneCreate = await authenticatedLongTermPage.createOrderViaApi(baseOrderPayload);
        expect(standaloneCreate.status).toBe(201);
        expect(standaloneCreate.data.longTermOrderId).toBeNull();
        standaloneOrderId = standaloneCreate.data.id;

        // TC-06: PUT preserves immutable longTermOrderId even if null or another ID is sent
        const putClear = await authenticatedLongTermPage.updateOrderViaApi(linkedOrderId!, {
          ...baseOrderPayload,
          jobDate: dates.midDate,
          longTermOrderId: null,
        });
        expect(putClear.status).toBe(200);
        expect(putClear.data.longTermOrderId).toBe(activeLt.id);

        const getAfterPut = await authenticatedLongTermPage.getOrderViaApi(linkedOrderId!);
        expect(getAfterPut.status).toBe(200);
        expect(getAfterPut.data.longTermOrderId).toBe(activeLt.id);

        // TC-06: GET /api/orders?longTermOrderId=<id> filters strictly to linked orders; 401 when unauthenticated
        const filteredList = await authenticatedLongTermPage.listOrdersViaApi(
          `?longTermOrderId=${activeLt.id}&page=1&pageSize=20`
        );
        expect(filteredList.status).toBe(200);
        const filteredIds: number[] = (filteredList.data?.items || []).map((o: any) => o.id);
        expect(filteredIds).toContain(linkedOrderId);
        expect(filteredIds).not.toContain(standaloneOrderId);

        const [unauthGetStatus, unauthPostStatus] = await Promise.all([
          authenticatedLongTermPage.listOrdersByLongTermOrderIdUnauthenticatedStatus(activeLt.id),
          authenticatedLongTermPage.createOrderUnauthenticatedViaApi({
            ...baseOrderPayload,
            longTermOrderId: activeLt.id,
          }),
        ]);
        expect(unauthGetStatus).toBe(401);
        expect(unauthPostStatus).toBe(401);

        // TC-07: Both linked and standalone orders appear on main /orders list page
        await authenticatedLongTermPage.gotoOrdersAndWaitForList();
        await authenticatedLongTermPage.searchOrders(String(linkedOrderId));
        const visibleLinkedIds = await authenticatedLongTermPage.getVisibleOrderIds();
        expect(visibleLinkedIds).toContain(linkedOrderId);

        await authenticatedLongTermPage.searchOrders(String(standaloneOrderId));
        const visibleStandaloneIds = await authenticatedLongTermPage.getVisibleOrderIds();
        expect(visibleStandaloneIds).toContain(standaloneOrderId);

        // TC-07: Strictly READ-ONLY DB schema & row persistence verification
        const schemaAudit = await authenticatedLongTermPage.getLinkedShiftDbSchemaAudit();
        expect(schemaAudit.columnName).toBe('long_term_order_id');
        expect(schemaAudit.dataType).toBe('bigint');
        expect(schemaAudit.isNullable).toBe('YES');
        expect(schemaAudit.fkForeignTable).toBe('long_term_orders');
        expect(schemaAudit.fkForeignColumn).toBe('id');
        expect(schemaAudit.fkDeleteRule).toBe('RESTRICT');
        expect(schemaAudit.indexNames.length).toBeGreaterThan(0);

        const [dbLinked, dbStandalone] = await Promise.all([
          authenticatedLongTermPage.getOrderFromDb(linkedOrderId!),
          authenticatedLongTermPage.getOrderFromDb(standaloneOrderId!),
        ]);
        expect(Number(dbLinked?.long_term_order_id)).toBe(activeLt.id);
        expect(dbStandalone?.long_term_order_id).toBeNull();
      } finally {
        if (linkedOrderId) {
          await authenticatedLongTermPage.voidOrderViaApi(linkedOrderId).catch(() => {});
        }
        if (standaloneOrderId) {
          await authenticatedLongTermPage.voidOrderViaApi(standaloneOrderId).catch(() => {});
        }
        await authenticatedLongTermPage.voidLongTermOrderViaApi(activeLt.id).catch(() => {});
      }
    });
  }
);
