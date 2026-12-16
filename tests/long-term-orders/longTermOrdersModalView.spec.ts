import { test, expect } from '../../fixtures/customFixtures';
import { ordersData } from '../../test-data/ordersData';

test.describe(
  'CTMQ-109 - Edit Long Term Order Modal Orders Button & In-Modal Orders View',
  { tag: ['@regression', '@CTMQ-109', '@module:long-term'] },
  () => {
    test('TC-01/TC-02/TC-03 - Verify Orders button placement, in-modal Orders view, Create a Shift link, Back state preservation & Close reset for Open and Filled Long Term Orders', async ({
      authenticatedLongTermPage,
      apiSeeder,
    }) => {
      // Reuse existing Active Client & Active Temp so seeded LT orders do not create orphaned master records
      const [clients, temps] = await Promise.all([
        apiSeeder.listActiveClients(),
        apiSeeder.listActiveTemps(),
      ]);
      expect(clients.length).toBeGreaterThan(0);
      expect(temps.length).toBeGreaterThan(0);

      const seededByVariant: Array<{
        label: 'Open' | 'Filled';
        expectedStatusText: string;
        orderId: number;
      }> = [];

      for (const variant of ordersData.longTermOrdersModalView.orderStatusVariants) {
        const seeded = await apiSeeder.seedLongTermOrder({
          clientId: clients[0].id,
          tempId: variant.assignTemp ? temps[0].id : null,
          startDate: variant.assignTemp
            ? ordersData.orderStatusModal.sampleDates.ltFilledStart
            : ordersData.orderStatusModal.sampleDates.ltOpenStart,
          endDate: variant.assignTemp
            ? ordersData.orderStatusModal.sampleDates.ltFilledEnd
            : ordersData.orderStatusModal.sampleDates.ltOpenEnd,
        });
        seededByVariant.push({
          label: variant.label,
          expectedStatusText: variant.expectedStatusText,
          orderId: seeded.id,
        });
      }

      await authenticatedLongTermPage.gotoLongTermAndWaitForList();

      for (const item of seededByVariant) {
        const { status } = await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(
          item.orderId
        );
        expect(status).toBe(200);
        await expect(authenticatedLongTermPage.modalTitle).toHaveText(
          `${ordersData.headings.editLongTermOrderModalPrefix}${item.orderId}`
        );
        await expect(authenticatedLongTermPage.modalStatusBox).toHaveText(item.expectedStatusText);

        // TC-01: Orders button is positioned immediately to the right of Reset Form
        await expect(authenticatedLongTermPage.modalOrdersButton).toBeVisible();
        await expect(authenticatedLongTermPage.modalOrdersButton).toBeEnabled();
        const placement =
          await authenticatedLongTermPage.getOrdersButtonPlacementRelativeToResetForm();
        expect(placement.isImmediatelyRightOfResetForm).toBe(true);
        expect(placement.sameRow).toBe(true);

        // Capture full hydrated Edit form snapshot before switching to Orders view
        const formBefore = await authenticatedLongTermPage.getLongTermEditFormValuesSnapshot();

        // TC-01: In-place switch to Orders view on /long-term + dynamic Create a Shift link
        await authenticatedLongTermPage.openInModalOrdersView();
        expect(new URL(authenticatedLongTermPage.page.url()).pathname).toBe(
          ordersData.longTermRoute
        );
        await expect(authenticatedLongTermPage.modalTitle).toHaveText(
          ordersData.longTermOrdersModalView.ordersViewHeading
        );
        await expect(authenticatedLongTermPage.modalBackToLongTermButton).toBeVisible();
        await expect(authenticatedLongTermPage.modalBackToLongTermButton).toHaveText(
          `${ordersData.longTermOrdersModalView.backButtonPrefix}${item.orderId}`
        );

        const createShiftLink = authenticatedLongTermPage.getCreateShiftLink(item.orderId);
        await expect(createShiftLink).toBeVisible();
        await expect(createShiftLink).toBeEnabled();

        // Click Create a Shift link: clean execution with 0 console/page errors & URL remains /long-term
        const clickResult = await authenticatedLongTermPage.clickCreateShiftLinkSafely(item.orderId);
        expect(clickResult.consoleErrors).toEqual([]);
        expect(clickResult.pageErrors).toEqual([]);
        expect(clickResult.pathnameAfterClick).toBe(ordersData.longTermRoute);
        expect(clickResult.dialogVisible).toBe(true);

        // TC-02: Back returns to Edit Long Term Order #<id> preserving all form fields & Status box
        await authenticatedLongTermPage.clickBackToLongTermOrder(item.orderId);
        await expect(authenticatedLongTermPage.modalTitle).toHaveText(
          `${ordersData.headings.editLongTermOrderModalPrefix}${item.orderId}`
        );
        await expect(authenticatedLongTermPage.modalStatusBox).toHaveText(item.expectedStatusText);
        await expect(authenticatedLongTermPage.modalOrdersButton).toBeVisible();

        const formAfterBack = await authenticatedLongTermPage.getLongTermEditFormValuesSnapshot();
        expect(formAfterBack).toEqual(formBefore);

        // Repeated Orders <-> Back toggle stability, then TC-03: Close (X) directly from Orders view
        await authenticatedLongTermPage.openInModalOrdersView();
        await expect(authenticatedLongTermPage.modalTitle).toHaveText(
          ordersData.longTermOrdersModalView.ordersViewHeading
        );
        await authenticatedLongTermPage.closeModal();
        await expect(authenticatedLongTermPage.modalDialog).toBeHidden();
      }

      // TC-03: Reopen first order after closing from Orders view -> always initializes on Edit form view
      const firstOrder = seededByVariant[0];
      await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(firstOrder.orderId);
      await expect(authenticatedLongTermPage.modalTitle).toHaveText(
        `${ordersData.headings.editLongTermOrderModalPrefix}${firstOrder.orderId}`
      );
      await expect(authenticatedLongTermPage.modalOrdersButton).toBeVisible();
      await authenticatedLongTermPage.closeModal();
    });

    test('TC-04/TC-05 - Verify Orders button is hidden in Create mode, Per Diem modals (New & Edit), and after Save & New / Save & Clone transitions', async ({
      authenticatedLongTermPage,
      apiSeeder,
    }) => {
      const clients = await apiSeeder.listActiveClients();
      expect(clients.length).toBeGreaterThan(0);

      const [seededLt, seededPd] = await Promise.all([
        apiSeeder.seedLongTermOrder({
          clientId: clients[0].id,
          tempId: null,
          startDate: ordersData.orderStatusModal.sampleDates.ltOpenStart,
          endDate: ordersData.orderStatusModal.sampleDates.ltOpenEnd,
        }),
        apiSeeder.seedOrder({
          clientId: clients[0].id,
          tempId: null,
          jobDate: ordersData.orderStatusModal.sampleDates.pdOpenDate,
        }),
      ]);

      // TC-04a: New Long Term Order modal on /long-term must NOT display Orders button
      await authenticatedLongTermPage.gotoLongTermAndWaitForList();
      await authenticatedLongTermPage.openNewLongTermOrderModal();
      await expect(authenticatedLongTermPage.modalTitle).toHaveText(ordersData.headings.longTermModal);
      await expect(authenticatedLongTermPage.modalOrdersButton).toHaveCount(0);
      await authenticatedLongTermPage.closeModal();

      // TC-05: Save & New and Save & Clone from Edit Long Term Order hide Orders button
      for (const action of ordersData.longTermOrdersModalView.modeTransitionActions) {
        await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(seededLt.id);
        await expect(authenticatedLongTermPage.modalOrdersButton).toBeVisible();

        const updateRes = await authenticatedLongTermPage.submitEditAndCaptureUpdate(
          'longTerm',
          seededLt.id,
          action
        );
        expect(updateRes.status).toBe(200);
        await expect(authenticatedLongTermPage.modalTitle).toHaveText(
          ordersData.headings.longTermModal
        );
        await expect(authenticatedLongTermPage.modalOrdersButton).toHaveCount(0);
        await authenticatedLongTermPage.closeModal();
      }

      // TC-04b & TC-04c: Per Diem /orders modals (New Order & Edit Order) must NOT display Orders button
      await authenticatedLongTermPage.gotoOrdersAndWaitForList();
      await authenticatedLongTermPage.openNewOrderModal();
      await expect(authenticatedLongTermPage.modalTitle).toHaveText(ordersData.headings.modal);
      await expect(authenticatedLongTermPage.modalOrdersButton).toHaveCount(0);
      await authenticatedLongTermPage.closeModal();

      await authenticatedLongTermPage.searchAndOpenEditPerDiemOrderModalById(seededPd.id);
      await expect(authenticatedLongTermPage.modalTitle).toHaveText(
        `${ordersData.headings.editOrderModalPrefix}${seededPd.id}`
      );
      await expect(authenticatedLongTermPage.modalOrdersButton).toHaveCount(0);
      await authenticatedLongTermPage.closeModal();
    });

    test('TC-06 - Verify modal accessibility (aria-labelledby & keyboard focus) and hiding of Orders button immediately on Void Order and on Voided reopen', async ({
      authenticatedLongTermPage,
      apiSeeder,
    }) => {
      const clients = await apiSeeder.listActiveClients();
      expect(clients.length).toBeGreaterThan(0);

      const disposableLt = await apiSeeder.seedLongTermOrder({
        clientId: clients[0].id,
        tempId: null,
        startDate: ordersData.orderStatusModal.sampleDates.ltOpenStart,
        endDate: ordersData.orderStatusModal.sampleDates.ltOpenEnd,
      });

      await authenticatedLongTermPage.gotoLongTermAndWaitForList();
      await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(disposableLt.id);

      // Accessibility in Edit view
      expect(await authenticatedLongTermPage.getModalAriaLabelledBy()).toBe(
        ordersData.longTermOrdersModalView.modalTitleId
      );
      expect(
        await authenticatedLongTermPage.isLocatorKeyboardFocusable(
          authenticatedLongTermPage.modalOrdersButton
        )
      ).toBe(true);

      // Accessibility in Orders view
      await authenticatedLongTermPage.openInModalOrdersView();
      expect(await authenticatedLongTermPage.getModalAriaLabelledBy()).toBe(
        ordersData.longTermOrdersModalView.modalTitleId
      );
      expect(
        await authenticatedLongTermPage.isLocatorKeyboardFocusable(
          authenticatedLongTermPage.modalBackToLongTermButton
        )
      ).toBe(true);
      expect(
        await authenticatedLongTermPage.isLocatorKeyboardFocusable(
          authenticatedLongTermPage.getCreateShiftLink(disposableLt.id)
        )
      ).toBe(true);

      // Return to Edit view and void order via UI Void Order workflow
      await authenticatedLongTermPage.clickBackToLongTermOrder(disposableLt.id);
      const voidRes = await authenticatedLongTermPage.clickVoidOrderAndConfirm(
        'longTerm',
        disposableLt.id
      );
      expect(voidRes.status).toBe(200);

      // Orders button hides immediately post-void while modal shows Status: Voided
      await expect(authenticatedLongTermPage.modalStatusBox).toHaveText(
        ordersData.orderStatusModal.boxText.Voided
      );
      await expect(authenticatedLongTermPage.modalOrdersButton).toHaveCount(0);
      await authenticatedLongTermPage.closeModal();

      // Reopening the Voided Long Term Order keeps Orders button absent
      await authenticatedLongTermPage.searchAndOpenEditLongTermOrderModalById(disposableLt.id);
      await expect(authenticatedLongTermPage.modalStatusBox).toHaveText(
        ordersData.orderStatusModal.boxText.Voided
      );
      await expect(authenticatedLongTermPage.modalOrdersButton).toHaveCount(0);
      await authenticatedLongTermPage.closeModal();
    });
  }
);
