import { test, expect } from '../../fixtures/customFixtures';
import { ordersData } from '../../test-data/ordersData';

test.describe('CTMQ-97 - Remove Duplicate Bottom Action Buttons from Order Popup Modal', { tag: ['@regression', '@CTMQ-97', '@module:orders'] }, () => {
  test('TC-01/TC-05 - Verify single top action bar, zero bottom footer/divider & pinned max-h-[90vh] scroll across New Order, Edit Order & New Long Term Order modals', { tag: '@smoke' }, async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('BarLayout'),
      cleanup,
      { seedActiveTemp: false }
    );

    // Seed an existing order via API so Edit Order mode is deterministically testable
    const seededOrder = await authenticatedOrdersPage.createOrderViaApi({
      clientId: seed.activeClientId,
      tempId: null,
      jobDate: ordersData.sampleDates.openOrder,
      shiftOptionId: seed.shiftId,
      startTime: seed.shiftStart24h,
      endTime: seed.shiftEnd24h,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
      orderTypeId: seed.defaultOrderTypeId,
    });
    expect(seededOrder.status).toBe(201);
    const seededOrderId = seededOrder.data?.id;
    cleanup.trackOrder(seededOrderId);

    // Reload /orders so the seeded order appears in the Orders table
    await authenticatedOrdersPage.gotoOrders();

    // 1. New Order modal (/orders) — layout + pinned header/action bar on scroll
    await authenticatedOrdersPage.openNewOrderModal();
    await expect(authenticatedOrdersPage.modalTitle).toHaveText(ordersData.headings.modal);

    const newOrderLayout = await authenticatedOrdersPage.getModalCardLayout(
      ordersData.buttons.toolbarActions
    );
    expect(newOrderLayout.directChildCount).toBe(3);
    expect(newOrderLayout.actionBarTop).toBeGreaterThanOrEqual(newOrderLayout.headerBottom - 2);
    expect(newOrderLayout.bodyTop).toBeGreaterThanOrEqual(newOrderLayout.actionBarBottom - 2);
    expect(newOrderLayout.topActionBarButtons).toEqual([...ordersData.buttons.toolbarActions]);
    for (const label of ordersData.buttons.toolbarActions) {
      expect(newOrderLayout.buttonCounts[label], `New Order: ${label} count should be 1`).toBe(1);
    }
    expect(newOrderLayout.bodyOverflowY).toBe('auto');
    expect(newOrderLayout.bodyPaddingBottomPx).toBeGreaterThan(0);
    expect(newOrderLayout.bodyBorderBottomWidthPx).toBe(0);
    expect(newOrderLayout.hasTrailingSiblingAfterBody).toBe(false);

    await authenticatedOrdersPage.setViewport(
      ordersData.constrainedViewport.width,
      ordersData.constrainedViewport.height
    );
    const newOrderScroll = await authenticatedOrdersPage.verifyPinnedHeaderAndActionBarOnScroll();
    expect(newOrderScroll.fitsMaxH90vh).toBe(true);
    expect(newOrderScroll.headerPinned).toBe(true);
    expect(newOrderScroll.actionBarPinned).toBe(true);
    expect(newOrderScroll.scrolled).toBe(true);
    expect(newOrderScroll.bodyPaddingBottomPx).toBeGreaterThan(0);
    expect(newOrderScroll.hasTrailingSiblingAfterBody).toBe(false);

    await authenticatedOrdersPage.closeModal();
    await authenticatedOrdersPage.setViewport(1440, 900);

    // 2. Edit Order modal (/orders) — single top action bar, zero bottom bar/footer
    await authenticatedOrdersPage.openEditOrderModalById(seededOrderId);
    await expect(authenticatedOrdersPage.modalTitle).toHaveText(
      `${ordersData.headings.editOrderModalPrefix}${seededOrderId}`
    );

    const editOrderLayout = await authenticatedOrdersPage.getModalCardLayout(
      ordersData.buttons.toolbarActions
    );
    // Edit Order modal has Header + Top Action Bar + Scrollable Body (+ optional read-only Status footer from CTMQ-107 with 0 action buttons)
    expect(editOrderLayout.directChildCount).toBeGreaterThanOrEqual(3);
    expect(editOrderLayout.directChildCount).toBeLessThanOrEqual(4);
    expect(editOrderLayout.actionBarTop).toBeGreaterThanOrEqual(editOrderLayout.headerBottom - 2);
    expect(editOrderLayout.bodyTop).toBeGreaterThanOrEqual(editOrderLayout.actionBarBottom - 2);
    expect(
      editOrderLayout.topActionBarButtons.filter((b) =>
        (ordersData.buttons.toolbarActions as readonly string[]).includes(b)
      )
    ).toEqual([...ordersData.buttons.toolbarActions]);
    for (const label of ordersData.buttons.toolbarActions) {
      expect(editOrderLayout.buttonCounts[label], `Edit Order: ${label} count should be 1`).toBe(1);
    }
    expect(editOrderLayout.bodyOverflowY).toBe('auto');
    expect(editOrderLayout.bodyBorderBottomWidthPx).toBe(0);
    expect(editOrderLayout.trailingSiblingButtonCount).toBe(0);
    await authenticatedOrdersPage.closeModal();

    // 3. New Long Term Order modal (/long-term) — layout + pinned header/action bar on scroll
    await authenticatedOrdersPage.gotoLongTerm();
    await expect(authenticatedOrdersPage.heading).toHaveText(ordersData.headings.longTermPage);
    await authenticatedOrdersPage.openNewLongTermOrderModal();
    await expect(authenticatedOrdersPage.modalTitle).toHaveText(ordersData.headings.longTermModal);

    const longTermLayout = await authenticatedOrdersPage.getModalCardLayout(
      ordersData.buttons.toolbarActions
    );
    expect(longTermLayout.directChildCount).toBe(3);
    expect(longTermLayout.actionBarTop).toBeGreaterThanOrEqual(longTermLayout.headerBottom - 2);
    expect(longTermLayout.bodyTop).toBeGreaterThanOrEqual(longTermLayout.actionBarBottom - 2);
    expect(longTermLayout.topActionBarButtons).toEqual([...ordersData.buttons.toolbarActions]);
    for (const label of ordersData.buttons.toolbarActions) {
      expect(longTermLayout.buttonCounts[label], `Long Term: ${label} count should be 1`).toBe(1);
    }
    expect(longTermLayout.bodyOverflowY).toBe('auto');
    expect(longTermLayout.bodyPaddingBottomPx).toBeGreaterThan(0);
    expect(longTermLayout.bodyBorderBottomWidthPx).toBe(0);
    expect(longTermLayout.hasTrailingSiblingAfterBody).toBe(false);

    await authenticatedOrdersPage.setViewport(
      ordersData.constrainedViewport.width,
      ordersData.constrainedViewport.height
    );
    const longTermScroll = await authenticatedOrdersPage.verifyPinnedHeaderAndActionBarOnScroll();
    expect(longTermScroll.fitsMaxH90vh).toBe(true);
    expect(longTermScroll.headerPinned).toBe(true);
    expect(longTermScroll.actionBarPinned).toBe(true);
    expect(longTermScroll.scrolled).toBe(true);
    expect(longTermScroll.bodyPaddingBottomPx).toBeGreaterThan(0);
    expect(longTermScroll.hasTrailingSiblingAfterBody).toBe(false);

    await authenticatedOrdersPage.closeModal();
  });

  test('TC-02/TC-03 - Verify top action bar Saving... disabled state, Edit Order Save & Done & Long Term Order Reset Form and Save & Done', async ({
    authenticatedOrdersPage,
    cleanup,
  }) => {
    cleanup.trackCreated('order', 'longTermOrder');
    const seed = await authenticatedOrdersPage.seedTestMasterDataViaApi(
      ordersData.generateRunTag('BarBehavior'),
      cleanup,
      { seedActiveTemp: false }
    );

    // 1. New Order top Save & Done: observe in-flight Saving... & disabled states across all 4 buttons
    await authenticatedOrdersPage.openNewOrderModal();
    await authenticatedOrdersPage.fillOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      jobDate: ordersData.sampleDates.filledOrder,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });

    const saveResult = await authenticatedOrdersPage.submitNewOrderAndObserveSavingState();
    expect(saveResult.status).toBe(201);
    expect(saveResult.savingTextSeen).toBe(true);
    expect(saveResult.allButtonsDisabledWhileSaving).toBe(true);
    const createdOrderId = saveResult.body?.id;
    cleanup.trackOrder(createdOrderId);

    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();
    await expect(authenticatedOrdersPage.pageFeedbackBanner).toContainText(
      ordersData.messages.createdOnPage
    );

    // 2. Edit Order top Save & Done: update Job Date and persist
    await authenticatedOrdersPage.openEditOrderModalById(createdOrderId);
    await expect(authenticatedOrdersPage.modalTitle).toHaveText(
      `${ordersData.headings.editOrderModalPrefix}${createdOrderId}`
    );
    await authenticatedOrdersPage.fillJobDate(ordersData.sampleDates.editOrderUpdated);

    const editResult = await authenticatedOrdersPage.submitEditOrderAndCaptureResponse();
    expect(editResult.status).toBe(200);
    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();
    await expect(authenticatedOrdersPage.pageFeedbackBanner).toContainText(
      ordersData.messages.orderUpdatedOnPage(createdOrderId)
    );

    const updatedRow = await authenticatedOrdersPage.getOrderFromDb(createdOrderId);
    expect(updatedRow).not.toBeNull();
    expect(updatedRow!.job_date).toBe(ordersData.sampleDates.editOrderUpdated);

    // 3. New Long Term Order (/long-term): top Reset Form + top Save & Done
    await authenticatedOrdersPage.gotoLongTerm();
    await authenticatedOrdersPage.openNewLongTermOrderModal();
    await authenticatedOrdersPage.fillLongTermOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      startDate: ordersData.sampleDates.longTermStart,
      endDate: ordersData.sampleDates.longTermEnd,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });

    await authenticatedOrdersPage.clickResetForm();
    await expect(authenticatedOrdersPage.modalDialog).toBeVisible();
    await expect(authenticatedOrdersPage.startDateInput).toHaveValue('');
    await expect(authenticatedOrdersPage.endDateInput).toHaveValue('');

    await authenticatedOrdersPage.fillLongTermOrderForm({
      clientSearchTerm: seed.activeClientName,
      clientFullName: seed.activeClientName,
      startDate: ordersData.sampleDates.longTermStart,
      endDate: ordersData.sampleDates.longTermEnd,
      shiftLabel: seed.shiftName,
      certification: seed.baseCertName,
      specialty: seed.baseSpecName,
    });

    const ltResult = await authenticatedOrdersPage.submitLongTermOrderAndCaptureResponse('Save & Done');
    expect(ltResult.status).toBe(201);
    cleanup.trackLongTermOrder(ltResult.body?.id);
    await expect(authenticatedOrdersPage.modalDialog).toBeHidden();
    await expect(authenticatedOrdersPage.pageFeedbackBanner).toContainText(
      ordersData.messages.longTermCreatedOnPage
    );
  });
});
