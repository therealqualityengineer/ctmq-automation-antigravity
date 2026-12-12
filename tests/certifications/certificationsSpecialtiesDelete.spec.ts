import { test, expect } from '../../fixtures/customFixtures';
import { certificationsSpecialtiesDeleteData as data } from '../../test-data/certificationsSpecialtiesDeleteData';

test.describe(
  'CTMQ-92 - Admin Certifications & Specialties Delete with Confirmation Modal and Link Protection',
  { tag: ['@regression', '@CTMQ-92', '@module:certifications'] },
  () => {
    test('TC-01 - Verify Actions column, individual row Delete buttons, stopPropagation, and 4-column empty state across Certifications and Specialties', async ({
      authenticatedCertificationsPage,
      specialtiesPage,
    }) => {
      const unmatchedQuery = data.unmatchedSearchQuery(Date.now().toString().slice(-5));

      for (const view of data.uiViews) {
        const targetPage =
          view.key === 'certifications' ? authenticatedCertificationsPage : specialtiesPage;

        await targetPage.openView();

        // Verify 4-column header structure with Actions on the right
        const headers = await targetPage.getHeaderTexts();
        expect(headers.map((h) => h.toUpperCase())).toEqual(
          view.expectedHeaders.map((h) => h.toUpperCase())
        );
        expect(headers.length).toBe(view.expectedColCount);

        // Verify every rendered row has an individual Delete button
        expect(await targetPage.everyRowHasDeleteButton()).toBe(true);

        // Verify clicking Delete opens ONLY ConfirmDeleteModal (stopPropagation blocks Edit modal)
        await targetPage.clickFirstRowDelete();
        expect(await targetPage.getOpenDialogCount()).toBe(1);
        await expect(targetPage.confirmDeleteTitle).toHaveText(view.deleteModalTitle);
        await targetPage.dismissDeleteModalViaCancel();

        // Verify empty-state cell spans all 4 columns cleanly
        await targetPage.search(unmatchedQuery);
        const emptyState = await targetPage.getEmptyStateColSpanInfo();
        expect(emptyState.colSpan).toBe(view.expectedColCount);
        expect(emptyState.colSpan).toBe(emptyState.headerCount);
        expect(emptyState.text).toBe(view.emptyStateText);
        await targetPage.clearSearch();
      }
    });

    test('TC-02 - Verify ConfirmDeleteModal prompt, all 4 dismissal paths with zero DELETE calls, and in-flight Deleting… disabled state', async ({
      authenticatedCertificationsPage,
      cleanup,
    }) => {
      const tag = Date.now().toString().slice(-6);
      const certPayload = data.buildInFlightCertPayload(tag);
      const created = await authenticatedCertificationsPage.apiRequestJson(
        'POST',
        data.uiViews[0].apiEndpoint,
        certPayload
      );
      expect(created.status).toBe(201);
      const certId = created.body.id;
      cleanup.trackCertification(certId);

      await authenticatedCertificationsPage.openView();
      await authenticatedCertificationsPage.search(certPayload.name);
      await expect(authenticatedCertificationsPage.getCertRow(certPayload.name)).toBeVisible();

      // Verify all 4 dismissal paths close the modal without firing DELETE
      const deleteRequestsDuringDismissals =
        await authenticatedCertificationsPage.countDeleteRequestsDuring(
          `${data.uiViews[0].apiEndpoint}/${certId}`,
          async () => {
            // 1. Cancel button
            await authenticatedCertificationsPage.clickExactRowDelete(certPayload.name);
            await expect(authenticatedCertificationsPage.confirmDeleteTitle).toHaveText(
              data.uiViews[0].deleteModalTitle
            );
            const modalText = await authenticatedCertificationsPage.getConfirmDeleteModalText();
            expect(modalText).toContain(data.confirmModal.expectedPrompt(certPayload.name));
            await expect(authenticatedCertificationsPage.confirmDeleteCancelButton).toBeVisible();
            await expect(authenticatedCertificationsPage.confirmDeleteButton).toBeVisible();
            await authenticatedCertificationsPage.dismissDeleteModalViaCancel();

            // 2. Close (×) button
            await authenticatedCertificationsPage.clickExactRowDelete(certPayload.name);
            await authenticatedCertificationsPage.dismissDeleteModalViaCloseIcon();

            // 3. Escape key
            await authenticatedCertificationsPage.clickExactRowDelete(certPayload.name);
            await authenticatedCertificationsPage.dismissDeleteModalViaEscape();

            // 4. Backdrop click
            await authenticatedCertificationsPage.clickExactRowDelete(certPayload.name);
            await authenticatedCertificationsPage.dismissDeleteModalViaBackdrop();
          }
        );

      expect(deleteRequestsDuringDismissals).toBe(0);
      await expect(authenticatedCertificationsPage.getCertRow(certPayload.name)).toBeVisible();

      // Verify in-flight Deleting… text and disabled controls
      await authenticatedCertificationsPage.clickExactRowDelete(certPayload.name);
      const inFlight =
        await authenticatedCertificationsPage.confirmDeleteWithDelayAndObserveLoading(
          `${data.uiViews[0].apiEndpoint}/${certId}`
        );

      expect(inFlight.status).toBe(200);
      expect(inFlight.inFlightButtons.length).toBeGreaterThanOrEqual(2);
      expect(inFlight.inFlightButtons.every((b) => b.disabled)).toBe(true);
      expect(
        inFlight.inFlightButtons.some((b) => data.confirmModal.loadingButtonPattern.test(b.text))
      ).toBe(true);
      await expect(authenticatedCertificationsPage.statusSuccessBanner).toContainText(
        data.bidirectionalDeleteCases[0].expectedSuccessMessage
      );
      expect(
        await authenticatedCertificationsPage.countRowsInReadOnlyDb('certifications', certId)
      ).toBe(0);
    });

    test('TC-03 & TC-04 - Verify deleting unlinked Certification and Specialty removes record permanently with green banner and cleans up reciprocal bidirectional mapping', async ({
      authenticatedCertificationsPage,
      specialtiesPage,
      cleanup,
    }) => {
      for (const scenario of data.bidirectionalDeleteCases) {
        const tag = `${Date.now().toString().slice(-6)}_${scenario.id.replace('-', '')}`;
        const { certName, specName } = scenario.buildNames(tag);

        let certId: number;
        let specId: number;

        if (scenario.deleteTarget === 'certification') {
          // Seed Specialty first, then Certification mapped to that Specialty
          const specRes = await authenticatedCertificationsPage.apiRequestJson(
            'POST',
            '/api/admin/specialties',
            { name: specName, status: 'Active', certificationMapping: '' }
          );
          expect(specRes.status).toBe(201);
          specId = specRes.body.id;
          cleanup.trackSpecialty(specId);

          const certRes = await authenticatedCertificationsPage.apiRequestJson(
            'POST',
            '/api/admin/certifications',
            { name: certName, status: 'Active', mappedSpecialties: specName }
          );
          expect(certRes.status).toBe(201);
          certId = certRes.body.id;
          cleanup.trackCertification(certId);

          // Confirm reciprocal mapping on /admin/specialties before deletion
          await specialtiesPage.openView();
          await specialtiesPage.search(specName);
          expect(await specialtiesPage.getCertificationMappingFor(specName)).toContain(certName);

          // Delete Certification via UI on /admin/certifications
          await authenticatedCertificationsPage.openView();
          await authenticatedCertificationsPage.search(certName);
          await authenticatedCertificationsPage.clickExactRowDelete(certName);
          const delRes = await authenticatedCertificationsPage.confirmDeleteAndIntercept(
            `${scenario.deleteApiEndpoint}/${certId}`
          );

          expect(delRes.status).toBe(200);
          expect(delRes.body?.message).toBe(scenario.expectedSuccessMessage);
          await expect(authenticatedCertificationsPage.statusSuccessBanner).toContainText(
            scenario.expectedSuccessMessage
          );
          await expect(authenticatedCertificationsPage.getCertRow(certName)).toHaveCount(0);
          expect(
            await authenticatedCertificationsPage.countRowsInReadOnlyDb(scenario.dbTable, certId)
          ).toBe(0);

          // Confirm reciprocal Specialty.CertificationMapping cleaned up in UI & PostgreSQL
          await specialtiesPage.openView();
          await specialtiesPage.search(specName);
          const mappingAfter = await specialtiesPage.getCertificationMappingFor(specName);
          expect(mappingAfter).not.toContain(certName);
          expect(mappingAfter).toBe(data.confirmModal.fallbackMappingPlaceholder);
          expect(
            await specialtiesPage.getMappingColumnFromReadOnlyDb(scenario.reciprocalDbTable, specId)
          ).toBeNull();
        } else {
          // Seed Certification first, then Specialty mapped to that Certification
          const certRes = await authenticatedCertificationsPage.apiRequestJson(
            'POST',
            '/api/admin/certifications',
            { name: certName, status: 'Active', mappedSpecialties: '' }
          );
          expect(certRes.status).toBe(201);
          certId = certRes.body.id;
          cleanup.trackCertification(certId);

          const specRes = await authenticatedCertificationsPage.apiRequestJson(
            'POST',
            '/api/admin/specialties',
            { name: specName, status: 'Active', certificationMapping: certName }
          );
          expect(specRes.status).toBe(201);
          specId = specRes.body.id;
          cleanup.trackSpecialty(specId);

          // Confirm reciprocal mapping on /admin/certifications before deletion
          await authenticatedCertificationsPage.openView();
          await authenticatedCertificationsPage.search(certName);
          expect(await authenticatedCertificationsPage.getMappedSpecialtiesFor(certName)).toContain(
            specName
          );

          // Delete Specialty via UI on /admin/specialties
          await specialtiesPage.openView();
          await specialtiesPage.search(specName);
          await specialtiesPage.clickExactRowDelete(specName);
          const delRes = await specialtiesPage.confirmDeleteAndIntercept(
            `${scenario.deleteApiEndpoint}/${specId}`
          );

          expect(delRes.status).toBe(200);
          expect(delRes.body?.message).toBe(scenario.expectedSuccessMessage);
          await expect(specialtiesPage.statusSuccessBanner).toContainText(
            scenario.expectedSuccessMessage
          );
          await expect(specialtiesPage.getSpecialtyRow(specName)).toHaveCount(0);
          expect(await specialtiesPage.countRowsInReadOnlyDb(scenario.dbTable, specId)).toBe(0);

          // Confirm reciprocal Certification.MappedSpecialties cleaned up in UI & PostgreSQL
          await authenticatedCertificationsPage.openView();
          await authenticatedCertificationsPage.search(certName);
          const mappingAfter =
            await authenticatedCertificationsPage.getMappedSpecialtiesFor(certName);
          expect(mappingAfter).not.toContain(specName);
          expect(mappingAfter).toBe(data.confirmModal.fallbackMappingPlaceholder);
          expect(
            await authenticatedCertificationsPage.getMappingColumnFromReadOnlyDb(
              scenario.reciprocalDbTable,
              certId
            )
          ).toBeNull();
        }
      }
    });

    test('TC-05 & TC-06 - Verify 409 Conflict link-protection blocks deleting linked Certifications and Specialties with scrolled red FeedbackBanner and preserves records', async ({
      authenticatedCertificationsPage,
      specialtiesPage,
    }) => {
      for (const scenario of data.linkProtectionCases) {
        const isCert = scenario.entityKey === 'certifications';
        const targetPage = isCert ? authenticatedCertificationsPage : specialtiesPage;
        const linkedRecord = isCert
          ? await authenticatedCertificationsPage.findLinkedCertificationInDb()
          : await specialtiesPage.findLinkedSpecialtyInDb();

        expect(
          linkedRecord,
          `Expected at least one linked ${scenario.entityLabel} in staging DB`
        ).not.toBeNull();

        await targetPage.openView();
        await targetPage.search(linkedRecord!.name);
        await targetPage.clickExactRowDelete(linkedRecord!.name);
        const delRes = await targetPage.confirmDeleteAndIntercept(
          `${scenario.apiEndpoint}/${linkedRecord!.id}`
        );

        expect(delRes.status).toBe(409);
        const conflictMsg: string = delRes.body?.message || '';
        expect(conflictMsg).toContain(`${scenario.entityLabel} '${linkedRecord!.name}'`);
        expect(conflictMsg.toLowerCase()).toContain('cannot be deleted');
        if (linkedRecord!.has_temps) expect(conflictMsg).toContain('Temps');
        if (linkedRecord!.has_orders) expect(conflictMsg).toContain('Orders');
        if (linkedRecord!.has_lto) expect(conflictMsg).toContain('Long Term Orders');

        // Modal closes, red FeedbackBanner displays exact conflict message & scrolls into view
        await expect(targetPage.confirmDeleteModal).toBeHidden();
        await expect(targetPage.errorAlertBanner).toBeVisible();
        await expect(targetPage.errorAlertBanner).toContainText(conflictMsg);
        expect(await targetPage.isErrorBannerInViewport()).toBe(true);

        // Record remains intact in UI and PostgreSQL
        if (isCert) {
          await expect(authenticatedCertificationsPage.getCertRow(linkedRecord!.name)).toBeVisible();
        } else {
          await expect(specialtiesPage.getSpecialtyRow(linkedRecord!.name)).toBeVisible();
        }
        expect(await targetPage.countRowsInReadOnlyDb(scenario.dbTable, linkedRecord!.id)).toBe(1);
      }
    });

    test('TC-07 - Verify 401 unauthenticated, 404 nonexistent ID, UI 500 error banner, and UI 401 redirect across Certifications and Specialties DELETE endpoints', async ({
      authenticatedCertificationsPage,
      specialtiesPage,
    }) => {
      // 1. Direct API 401 (unauthenticated) & 404 (nonexistent ID) across both endpoints
      for (const ep of data.errorHandling.endpoints) {
        const unauthStatus = await authenticatedCertificationsPage.apiDeleteUnauthenticated(
          `${ep.apiEndpoint}/1`
        );
        expect(unauthStatus).toBe(401);

        const notFoundRes = await authenticatedCertificationsPage.apiRequestJson(
          'DELETE',
          `${ep.apiEndpoint}/${data.errorHandling.nonExistentId}`
        );
        expect(notFoundRes.status).toBe(404);
        expect(notFoundRes.body?.message).toBe(ep.notFoundMessage);
      }

      // 2. UI 500 error handling on /admin/certifications
      await authenticatedCertificationsPage.openView();
      await authenticatedCertificationsPage.mockDeleteResponseAndConfirm(
        '**/api/admin/certifications/*',
        500,
        { message: data.errorHandling.endpoints[0].simulated500Message },
        false
      );
      await expect(authenticatedCertificationsPage.errorAlertBanner).toBeVisible();
      await expect(authenticatedCertificationsPage.errorAlertBanner).toContainText(
        data.errorHandling.endpoints[0].simulated500Message
      );

      // 3. UI 401 handling redirects to /login on /admin/specialties
      await specialtiesPage.openView();
      await specialtiesPage.mockDeleteResponseAndConfirm(
        '**/api/admin/specialties/*',
        401,
        data.errorHandling.simulated401Body,
        true
      );
      await expect(specialtiesPage.page).toHaveURL(/\/login/);
    });

    test('TC-08 - Verify pagination steps back to page N-1 when deleting the sole remaining record on page > 1', async ({
      authenticatedCertificationsPage,
    }) => {
      const result = await authenticatedCertificationsPage.runPaginationStepBackCheck(
        data.paginationStepBack
      );

      expect(result.requestedPages).toContain(2);
      expect(result.requestedPages[result.requestedPages.length - 1]).toBe(1);
      expect(result.finalRowCount).toBe(result.pageSize);
      expect(result.pageIndicator).toMatch(/Page 1 of 1/i);
      expect(result.bannerText).toContain(data.paginationStepBack.successMessage);
    });
  }
);
