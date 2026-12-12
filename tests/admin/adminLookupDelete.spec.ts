import { test, expect } from '../../fixtures/customFixtures';
import { adminLookupDeleteData } from '../../test-data/adminLookupDeleteData';

test.describe('CTMQ-91 - Admin Lookup Delete with Confirmation Modal & Link Protection', { tag: ['@module:admin'] }, () => {
  test('TC-01 - Verify Actions column, individual row Delete buttons, stopPropagation, and empty-state colSpan across Shifts, Order Types, and Status Options', async ({
    authenticatedShiftsPage,
    orderTypesPage,
    statusOptionsPage,
  }) => {
    const unmatchedQuery = adminLookupDeleteData.unmatchedSearchQuery(Date.now().toString().slice(-5));

    for (const view of adminLookupDeleteData.uiViews) {
      const targetPage =
        view.key === 'shifts'
          ? authenticatedShiftsPage
          : view.key.startsWith('orderTypes')
            ? orderTypesPage
            : statusOptionsPage;

      if (view.key === 'shifts') {
        await authenticatedShiftsPage.openView();
      } else if (view.key === 'orderTypes_PerDiem') {
        await orderTypesPage.openView('PerDiem');
      } else if (view.key === 'orderTypes_LongTerm') {
        await orderTypesPage.openView('LongTerm');
      } else if (view.key === 'statusOptions_Client') {
        await statusOptionsPage.openView('Client');
      } else {
        await statusOptionsPage.openView('Temp');
      }

      // Verify rightmost Actions column and expected header structure
      const headers = await targetPage.getHeaderTexts();
      expect(headers.map((h) => h.toUpperCase())).toEqual(
        view.expectedHeaders.map((h) => h.toUpperCase())
      );
      expect(headers.length).toBe(view.expectedColCount);

      // Verify every table row has an individual Delete button
      expect(await targetPage.everyRowHasDeleteButton()).toBe(true);

      // Verify clicking Delete opens ONLY ConfirmDeleteModal (stopPropagation blocks Edit modal)
      await targetPage.clickFirstRowDelete();
      expect(await targetPage.getOpenDialogCount()).toBe(1);
      await expect(targetPage.confirmDeleteTitle).toHaveText(view.deleteModalTitle);
      await targetPage.dismissDeleteModalViaCancel();

      // Verify empty-state colSpan spans all columns including Actions cleanly
      await targetPage.search(unmatchedQuery);
      const emptyState = await targetPage.getEmptyStateColSpanInfo();
      expect(emptyState.colSpan).toBe(view.expectedColCount);
      expect(emptyState.colSpan).toBe(emptyState.headerCount);
      expect(emptyState.text).toBe(view.emptyStateText);
      await targetPage.clearSearch();
    }
  });

  test('TC-02 - Verify ConfirmDeleteModal prompt, all 4 dismissal paths without API calls, and in-flight Deleting… disabled state', async ({
    authenticatedShiftsPage,
    cleanup,
  }) => {
    const tag = Date.now().toString().slice(-6);
    const shiftPayload = adminLookupDeleteData.happyPathCases[0].buildPayload(tag);
    const created = await authenticatedShiftsPage.apiRequestJson(
      'POST',
      adminLookupDeleteData.happyPathCases[0].apiEndpoint,
      shiftPayload
    );
    expect(created.status).toBe(201);
    const shiftId = created.body.id;
    cleanup.trackShift(shiftId);

    await authenticatedShiftsPage.openView();
    await authenticatedShiftsPage.search(shiftPayload.name);
    await expect(authenticatedShiftsPage.getShiftRow(shiftPayload.name)).toBeVisible();

    // Verify all 4 dismissal paths trigger zero DELETE API requests
    const deleteRequestsDuringDismissals =
      await authenticatedShiftsPage.countDeleteRequestsDuring(
        `/api/admin/shifts/${shiftId}`,
        async () => {
          await authenticatedShiftsPage.clickRowDelete(shiftPayload.name);
          await expect(authenticatedShiftsPage.confirmDeleteTitle).toHaveText(
            adminLookupDeleteData.uiViews[0].deleteModalTitle
          );
          const modalText = await authenticatedShiftsPage.getConfirmDeleteModalText();
          expect(modalText).toContain(
            adminLookupDeleteData.confirmModal.expectedPrompt(shiftPayload.name)
          );
          await expect(authenticatedShiftsPage.confirmDeleteCancelButton).toBeVisible();
          await expect(authenticatedShiftsPage.confirmDeleteButton).toBeVisible();
          await authenticatedShiftsPage.dismissDeleteModalViaCancel();

          await authenticatedShiftsPage.clickRowDelete(shiftPayload.name);
          await authenticatedShiftsPage.dismissDeleteModalViaCloseIcon();

          await authenticatedShiftsPage.clickRowDelete(shiftPayload.name);
          await authenticatedShiftsPage.dismissDeleteModalViaEscape();

          await authenticatedShiftsPage.clickRowDelete(shiftPayload.name);
          await authenticatedShiftsPage.dismissDeleteModalViaBackdrop();
        }
      );

    expect(deleteRequestsDuringDismissals).toBe(0);
    await expect(authenticatedShiftsPage.getShiftRow(shiftPayload.name)).toBeVisible();

    // Verify in-flight Deleting… label and disabled state across all modal buttons
    await authenticatedShiftsPage.clickRowDelete(shiftPayload.name);
    const delayedResult = await authenticatedShiftsPage.confirmDeleteWithDelayAndObserveLoading(
      `/api/admin/shifts/${shiftId}`
    );

    expect(delayedResult.status).toBe(200);
    expect(delayedResult.body.message).toBe(
      adminLookupDeleteData.happyPathCases[0].expectedSuccessMessage
    );
    expect(delayedResult.inFlightButtons.every((b) => b.disabled)).toBe(true);
    expect(
      delayedResult.inFlightButtons.some((b) =>
        adminLookupDeleteData.confirmModal.deletingButtonPattern.test(b.text)
      )
    ).toBe(true);
    await expect(authenticatedShiftsPage.statusSuccessBanner).toContainText(
      adminLookupDeleteData.happyPathCases[0].expectedSuccessMessage
    );
  });

  test('TC-03/04/05 - Verify deleting unlinked Shifts, Order Types (Per Diem & Long Term), and Status Options (Client & Temp) removes records permanently with green feedback', async ({
    authenticatedShiftsPage,
    orderTypesPage,
    statusOptionsPage,
    cleanup,
  }) => {
    const tag = Date.now().toString().slice(-6);

    for (const scenario of adminLookupDeleteData.happyPathCases) {
      const targetPage =
        scenario.key === 'shifts'
          ? authenticatedShiftsPage
          : scenario.key.startsWith('orderTypes')
            ? orderTypesPage
            : statusOptionsPage;

      const payload = scenario.buildPayload(tag);
      const created = await targetPage.apiRequestJson('POST', scenario.apiEndpoint, payload);
      expect(created.status).toBe(201);
      const recordId = created.body.id;

      if (scenario.key === 'shifts') {
        cleanup.trackShift(recordId);
        await authenticatedShiftsPage.openView();
      } else if (scenario.key === 'orderTypes_PerDiem') {
        cleanup.trackOrderType(recordId);
        await orderTypesPage.openView('PerDiem');
      } else if (scenario.key === 'orderTypes_LongTerm') {
        cleanup.trackOrderType(recordId);
        await orderTypesPage.openView('LongTerm');
      } else if (scenario.key === 'statusOptions_Client') {
        cleanup.trackStatusOption(recordId);
        await statusOptionsPage.openView('Client');
      } else {
        cleanup.trackStatusOption(recordId);
        await statusOptionsPage.openView('Temp');
      }

      await targetPage.search(payload.name);
      await targetPage.clickRowDelete(payload.name);
      const deleted = await targetPage.confirmDeleteAndIntercept(`${scenario.apiEndpoint}/${recordId}`);

      expect(deleted.status).toBe(200);
      expect(deleted.body.message).toBe(scenario.expectedSuccessMessage);
      await expect(targetPage.confirmDeleteModal).toBeHidden();
      await expect(targetPage.statusSuccessBanner).toContainText(scenario.expectedSuccessMessage);
      await expect(targetPage.getRowDeleteButtonByName(payload.name)).toBeHidden();

      // Strictly read-only DB verification confirms permanent deletion
      const remainingCount = await targetPage.countRowsInReadOnlyDb(scenario.dbTable, recordId);
      expect(remainingCount).toBe(0);
    }
  });

  test('TC-06/07/08 - Verify 409 Conflict link-protection across Shifts, Order Types (Per Diem & Long Term), and Status Options (Client & Temp) displays red FeedbackBanner and preserves records', async ({
    authenticatedShiftsPage,
    orderTypesPage,
    statusOptionsPage,
  }) => {
    for (const scenario of adminLookupDeleteData.linkProtectionCases) {
      let targetRecord: { id: string; name: string } | null = null;
      const targetPage =
        scenario.key === 'shifts'
          ? authenticatedShiftsPage
          : scenario.key.startsWith('orderTypes')
            ? orderTypesPage
            : statusOptionsPage;

      if (scenario.key === 'shifts') {
        targetRecord = await authenticatedShiftsPage.findLinkedShiftInDb();
        await authenticatedShiftsPage.openView();
      } else if (scenario.key === 'orderTypes_PerDiem') {
        targetRecord = await orderTypesPage.findLinkedOrderTypeInDb('PerDiem');
        await orderTypesPage.openView('PerDiem');
      } else if (scenario.key === 'orderTypes_LongTerm') {
        targetRecord = await orderTypesPage.findLinkedOrderTypeInDb('LongTerm');
        await orderTypesPage.openView('LongTerm');
      } else if (scenario.key === 'statusOptions_Client') {
        targetRecord = await statusOptionsPage.findLinkedStatusOptionInDb('Client');
        await statusOptionsPage.openView('Client');
      } else {
        targetRecord = await statusOptionsPage.findLinkedStatusOptionInDb('Temp');
        await statusOptionsPage.openView('Temp');
      }

      expect(targetRecord).not.toBeNull();
      const linked = targetRecord!;

      await targetPage.search(linked.name);
      await targetPage.clickRowDelete(linked.name);
      const conflict = await targetPage.confirmDeleteAndIntercept(`${scenario.apiEndpoint}/${linked.id}`);

      expect(conflict.status).toBe(409);
      expect(conflict.body.message).toContain(scenario.expectedEntityPrefix);
      expect(conflict.body.message).toContain(linked.name);
      expect(conflict.body.message).toMatch(scenario.expectedLinkedKeywordPattern);

      await expect(targetPage.confirmDeleteModal).toBeHidden();
      await expect(targetPage.errorAlertBanner).toBeVisible();
      await expect(targetPage.errorAlertBanner).toContainText(conflict.body.message);

      // Strictly read-only DB check confirms linked record remains intact
      const remainingCount = await targetPage.countRowsInReadOnlyDb(scenario.dbTable, linked.id);
      expect(remainingCount).toBe(1);
    }
  });

  test('TC-08b - Verify Status Option cross-entity isolation: Client-linked option returns 409 while same-name Temp option deletes cleanly', async ({
    authenticatedStatusOptionsPage,
    cleanup,
  }) => {
    const tag = Date.now().toString().slice(-6);
    const sharedStatusName = adminLookupDeleteData.crossEntityStatusIsolation.buildStatusName(tag);

    const clientStatusRes = await authenticatedStatusOptionsPage.apiRequestJson(
      'POST',
      '/api/admin/status-options',
      { entityType: 'Client', name: sharedStatusName, isActive: true, displayOrder: 98 }
    );
    expect(clientStatusRes.status).toBe(201);
    const clientStatusId = clientStatusRes.body.id;
    cleanup.trackStatusOption(clientStatusId);

    const tempStatusRes = await authenticatedStatusOptionsPage.apiRequestJson(
      'POST',
      '/api/admin/status-options',
      { entityType: 'Temp', name: sharedStatusName, isActive: true, displayOrder: 98 }
    );
    expect(tempStatusRes.status).toBe(201);
    const tempStatusId = tempStatusRes.body.id;
    cleanup.trackStatusOption(tempStatusId);

    // Seed a temporary Client assigned to sharedStatusName (tracked LAST so LIFO deletes Client first)
    const sampleAddr = await authenticatedStatusOptionsPage.getFirstExistingClientAddressSample();
    const clientRes = await authenticatedStatusOptionsPage.apiRequestJson('POST', '/api/clients', {
      fullName: adminLookupDeleteData.crossEntityStatusIsolation.buildClientName(tag),
      status: sharedStatusName,
      address: sampleAddr.address,
      city: sampleAddr.city,
      county: sampleAddr.county,
      state: sampleAddr.state,
      zip: sampleAddr.zip,
      phone: adminLookupDeleteData.crossEntityStatusIsolation.phone,
      email: adminLookupDeleteData.crossEntityStatusIsolation.buildClientEmail(tag),
    });
    expect(clientRes.status).toBe(201);
    cleanup.trackClient(clientRes.body.id);

    // Client tab deletion must fail with 409 Conflict
    await authenticatedStatusOptionsPage.openView('Client');
    await authenticatedStatusOptionsPage.search(sharedStatusName);
    await authenticatedStatusOptionsPage.clickRowDelete(sharedStatusName);
    const clientConflict = await authenticatedStatusOptionsPage.confirmDeleteAndIntercept(
      `/api/admin/status-options/${clientStatusId}`
    );
    expect(clientConflict.status).toBe(409);
    expect(clientConflict.body.message).toBe(
      adminLookupDeleteData.crossEntityStatusIsolation.expectedClient409Message(sharedStatusName)
    );
    await expect(authenticatedStatusOptionsPage.errorAlertBanner).toContainText(
      clientConflict.body.message
    );

    // Same-name Temp Status Option is unlinked to any Temp and must delete with 200 OK
    await authenticatedStatusOptionsPage.openView('Temp');
    await authenticatedStatusOptionsPage.search(sharedStatusName);
    await authenticatedStatusOptionsPage.clickRowDelete(sharedStatusName);
    const tempDeleted = await authenticatedStatusOptionsPage.confirmDeleteAndIntercept(
      `/api/admin/status-options/${tempStatusId}`
    );
    expect(tempDeleted.status).toBe(200);
    expect(tempDeleted.body.message).toBe(
      adminLookupDeleteData.crossEntityStatusIsolation.expectedDeleteSuccess
    );
    await expect(authenticatedStatusOptionsPage.statusSuccessBanner).toContainText(
      adminLookupDeleteData.crossEntityStatusIsolation.expectedDeleteSuccess
    );
  });

  test('TC-09 - Verify API 401/404 guardrails across all 3 DELETE endpoints plus UI 500 error banner and 401 login redirect', async ({
    authenticatedShiftsPage,
  }) => {
    await authenticatedShiftsPage.openView();

    // Verify 401 Unauthorized (unauthenticated) and 404 Not Found (nonexistent ID) on all 3 endpoints
    for (const endpoint of adminLookupDeleteData.errorHandling.endpoints) {
      const unauthStatus = await authenticatedShiftsPage.apiDeleteUnauthenticated(endpoint.path);
      expect(unauthStatus).toBe(401);

      const notFoundRes = await authenticatedShiftsPage.apiRequestJson('DELETE', endpoint.path);
      expect(notFoundRes.status).toBe(404);
      expect(notFoundRes.body.message).toBe(endpoint.expected404Message);
    }

    // Verify UI 500 handling: closes modal and displays error in FeedbackBanner
    await authenticatedShiftsPage.mockDeleteResponseAndConfirm(
      adminLookupDeleteData.errorHandling.ui500Pattern,
      500,
      { message: adminLookupDeleteData.errorHandling.ui500Message },
      false
    );
    await expect(authenticatedShiftsPage.confirmDeleteModal).toBeHidden();
    await expect(authenticatedShiftsPage.errorAlertBanner).toContainText(
      adminLookupDeleteData.errorHandling.ui500Message
    );

    // Verify UI 401 handling: redirects cleanly to /login
    await authenticatedShiftsPage.mockDeleteResponseAndConfirm(
      adminLookupDeleteData.errorHandling.ui500Pattern,
      401,
      { message: adminLookupDeleteData.errorHandling.ui401Message },
      true
    );
    await expect(authenticatedShiftsPage.page).toHaveURL(
      adminLookupDeleteData.errorHandling.loginUrlPattern
    );
  });

  test('TC-10 - Verify deleting the sole remaining record on page > 1 automatically steps pagination back one page', async ({
    authenticatedShiftsPage,
  }) => {
    const result = await authenticatedShiftsPage.runPaginationStepBackCheck(
      adminLookupDeleteData.paginationStepBack
    );

    expect(result.requestedPages).toContain(2);
    expect(result.requestedPages[result.requestedPages.length - 1]).toBe(1);
    expect(result.finalRowCount).toBe(result.pageSize);
    expect(result.pageIndicator).toMatch(
      adminLookupDeleteData.paginationStepBack.expectedPage1IndicatorPattern
    );
    expect(result.bannerText).toContain(adminLookupDeleteData.paginationStepBack.successMessage);
  });
});
