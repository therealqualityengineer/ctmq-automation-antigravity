import { test, expect } from '../../fixtures/customFixtures';
import { rateGroupPublishingData } from '../../test-data/rateGroupPublishingData';
import { defaultEntities } from '../../test-data/defaultEntities';

test.describe(
  'CTMQ-146 - Accounting Rate Card Publish Workflow & Timecard Versioning',
  { tag: ['@regression', '@CTMQ-146', '@module:accounting'] },
  () => {
    test('TC-01..TC-05 & TC-08 - Full Rate Card publish lifecycle, draft isolation, weekend split versioning, immutable DB snapshots & monotonic v3', async ({
      authenticatedRateGroupsPage,
      clientDetailPage,
      timecardsPage,
      apiSeeder,
    }) => {
      test.setTimeout(120000);

      // 1. Seed fresh isolated Client + Temp + canonical defaults (RN, ER, 8D, Per Diem)
      const prereqs = await apiSeeder.seedOrderPrerequisites();
      const rgName = rateGroupPublishingData.buildUniqueRateGroupName('Auto_CTMQ146_RG');

      // TC-01: Create fresh Rate Group via UI -> starts unpublished (v0)
      const createdRg = await authenticatedRateGroupsPage.createRateGroupViaUi(
        rgName,
        rateGroupPublishingData.v1.description
      );
      expect(createdRg.publishedVersion).toBe(0);
      expect(createdRg.publishedAtUtc).toBeNull();
      expect(createdRg.hasUnpublishedChanges).toBe(false);

      await expect(authenticatedRateGroupsPage.notPublishedBadge).toBeVisible();
      await expect(authenticatedRateGroupsPage.publishRateCardButton).toBeVisible();
      await expect(authenticatedRateGroupsPage.draftOnlyNotice).toBeVisible();

      // Add canonical RN cert + ER specialty and save v1 draft rates + weekend period (Friday S3 -> Sunday S2)
      await authenticatedRateGroupsPage.addCertificationAndSpecialtyViaUi(
        defaultEntities.certification,
        defaultEntities.specialty
      );
      const putV1RatesStatus = await authenticatedRateGroupsPage.editSpecialtyRatesViaUi(
        defaultEntities.specialty,
        rateGroupPublishingData.v1.rates
      );
      expect(putV1RatesStatus).toBe(200);

      const putV1SettingsStatus = await authenticatedRateGroupsPage.saveGroupSettingsViaUi({
        description: rateGroupPublishingData.v1.description,
        weekend: rateGroupPublishingData.v1.weekend,
      });
      expect(putV1SettingsStatus).toBe(200);

      // Assign the unpublished Rate Group to our fresh Client via Client Detail AssignRateGroupModal UI
      const assignRes = await clientDetailPage.assignRateGroupViaUi(prereqs.client.id, rgName);
      expect(assignRes.status).toBe(200);
      expect(assignRes.options.some((opt) => opt.includes(rgName))).toBe(true);

      // Seed Weekday (Wednesday) & Weekend (Saturday) Per Diem Orders linked to the Client
      const weekdayOrder = await apiSeeder.seedOrder({
        clientId: prereqs.client.id,
        tempId: prereqs.temp.id,
        jobDate: rateGroupPublishingData.orders.weekdayDate,
        shiftOptionId: prereqs.shiftId,
        startTime: rateGroupPublishingData.orders.startTime,
        endTime: rateGroupPublishingData.orders.endTime,
        certification: prereqs.certification,
        specialty: prereqs.specialty,
        orderTypeId: prereqs.perDiemOrderTypeId,
      });
      const saturdayOrder = await apiSeeder.seedOrder({
        clientId: prereqs.client.id,
        tempId: prereqs.temp.id,
        jobDate: rateGroupPublishingData.orders.saturdayDate,
        shiftOptionId: prereqs.shiftId,
        startTime: rateGroupPublishingData.orders.startTime,
        endTime: rateGroupPublishingData.orders.endTime,
        certification: prereqs.certification,
        specialty: prereqs.specialty,
        orderTypeId: prereqs.perDiemOrderTypeId,
      });

      // TC-02: Unpublished Rate Group must NOT apply draft rates -> 0.00 & NotPublished notice
      const unpubTcRes = await timecardsPage.openTimecardByOrderId(weekdayOrder.id);
      expect(unpubTcRes.status).toBe(200);
      expect(unpubTcRes.body.rateMatchSource).toBe(rateGroupPublishingData.api.matchSourceNotPublished);
      expect(unpubTcRes.body.rateGroupPublishedVersion).toBeNull();
      for (const seg of unpubTcRes.body.segments) {
        expect(seg.payRate).toBe(0);
        expect(seg.billRate).toBe(0);
      }
      await expect(timecardsPage.summaryPayBillHours).toHaveText(rateGroupPublishingData.orders.expectedHoursSummary);
      await expect(timecardsPage.summaryPayBillAmounts).toHaveText(
        rateGroupPublishingData.orders.expectedZeroAmountsSummary
      );
      await expect(timecardsPage.getNotPublishedNoticeInModal()).toBeVisible();
      await timecardsPage.closeTimecardModal();

      // TC-03: Publish Rate Card as v1 -> badge, banner, list column, and Timecard v1 calculation
      await authenticatedRateGroupsPage.gotoRateGroupDetail(createdRg.id);
      const pubV1 = await authenticatedRateGroupsPage.publishRateCardViaUi();
      expect(pubV1.status).toBe(200);
      expect(pubV1.body.publishedVersion).toBe(1);
      expect(pubV1.body.publishedAtUtc).toBeTruthy();
      expect(pubV1.body.hasUnpublishedChanges).toBe(false);

      await expect(authenticatedRateGroupsPage.getPublishedVersionBadge(1)).toBeVisible();
      await expect(authenticatedRateGroupsPage.unpublishedChangesBadge).toBeHidden();
      await expect(authenticatedRateGroupsPage.feedbackStatusBanner).toContainText(
        rateGroupPublishingData.messages.publishSuccess(1)
      );

      // Verify Manage Rate Groups list shows v1
      await authenticatedRateGroupsPage.searchRateGroupInList(rgName);
      await expect(authenticatedRateGroupsPage.getRateGroupListRow(rgName)).toContainText('v1');

      // Verify Timecard UI & API reflect v1 Weekday AND Saturday (WeekEnd) rates
      const tcV1Wkday = await timecardsPage.openTimecardByOrderId(weekdayOrder.id);
      expect(tcV1Wkday.body.rateMatchSource).toBe(rateGroupPublishingData.api.matchSourceExact);
      expect(tcV1Wkday.body.rateGroupPublishedVersion).toBe(1);
      await expect(timecardsPage.getRateGroupVersionInModal(1)).toBeVisible();
      await expect(timecardsPage.summaryPayBillAmounts).toHaveText(
        rateGroupPublishingData.v1.expectedWeekday.amountsSummary
      );
      await timecardsPage.closeTimecardModal();

      const tcV1Sat = await timecardsPage.getOrderTimecardViaApi(saturdayOrder.id);
      expect(tcV1Sat.body.rateGroupPublishedVersion).toBe(1);
      const v1SatShift1 = tcV1Sat.body.segments.find((s: any) => s.shiftNumber === 1);
      expect(v1SatShift1.dayType).toBe(rateGroupPublishingData.v1.expectedSaturday.dayType);
      expect(v1SatShift1.payRate).toBe(rateGroupPublishingData.v1.expectedSaturday.shift1Pay);
      expect(v1SatShift1.billRate).toBe(rateGroupPublishingData.v1.expectedSaturday.shift1Bill);

      // TC-04: Save post-publish draft edits (Weekend Period + Rates) WITHOUT publishing -> Timecard stays v1
      await authenticatedRateGroupsPage.gotoRateGroupDetail(createdRg.id);
      await authenticatedRateGroupsPage.saveGroupSettingsViaUi({
        description: rateGroupPublishingData.v2.description,
        weekend: rateGroupPublishingData.v2.weekend,
      });
      await authenticatedRateGroupsPage.editSpecialtyRatesViaUi(
        defaultEntities.specialty,
        rateGroupPublishingData.v2.rates
      );

      // Reload & verify v1 remains published alongside "Unpublished changes" indicator
      await authenticatedRateGroupsPage.gotoRateGroupDetail(createdRg.id);
      await expect(authenticatedRateGroupsPage.getPublishedVersionBadge(1)).toBeVisible();
      await expect(authenticatedRateGroupsPage.unpublishedChangesBadge).toBeVisible();
      await expect(authenticatedRateGroupsPage.unpublishedChangesNotice).toBeVisible();

      const draftDetail = await authenticatedRateGroupsPage.getRateGroupDetailViaApi(createdRg.id);
      expect(draftDetail.body.publishedVersion).toBe(1);
      expect(draftDetail.body.hasUnpublishedChanges).toBe(true);

      // Verify BOTH Weekday & Saturday Timecards STILL compute strictly from v1 (ignoring unpublished edits)
      const tcDuringDraftWkday = await timecardsPage.getOrderTimecardViaApi(weekdayOrder.id);
      expect(tcDuringDraftWkday.body.rateGroupPublishedVersion).toBe(1);
      const draftWkdayS1 = tcDuringDraftWkday.body.segments.find((s: any) => s.shiftNumber === 1);
      expect(draftWkdayS1.payRate).toBe(rateGroupPublishingData.v1.expectedWeekday.shift1Pay);
      expect(draftWkdayS1.billRate).toBe(rateGroupPublishingData.v1.expectedWeekday.shift1Bill);

      const tcDuringDraftSat = await timecardsPage.getOrderTimecardViaApi(saturdayOrder.id);
      expect(tcDuringDraftSat.body.rateGroupPublishedVersion).toBe(1);
      const draftSatS1 = tcDuringDraftSat.body.segments.find((s: any) => s.shiftNumber === 1);
      expect(draftSatS1.dayType).toBe(rateGroupPublishingData.v1.expectedSaturday.dayType);
      expect(draftSatS1.payRate).toBe(rateGroupPublishingData.v1.expectedSaturday.shift1Pay);
      expect(draftSatS1.billRate).toBe(rateGroupPublishingData.v1.expectedSaturday.shift1Bill);

      // TC-05: Re-publish as v2 -> clears Unpublished changes, Timecard switches to v2 (incl. Saturday WeekDay flip) & DB snapshots immutable
      const pubV2 = await authenticatedRateGroupsPage.publishRateCardViaUi();
      expect(pubV2.status).toBe(200);
      expect(pubV2.body.publishedVersion).toBe(2);
      expect(pubV2.body.hasUnpublishedChanges).toBe(false);
      await expect(authenticatedRateGroupsPage.getPublishedVersionBadge(2)).toBeVisible();
      await expect(authenticatedRateGroupsPage.unpublishedChangesBadge).toBeHidden();
      await expect(authenticatedRateGroupsPage.feedbackStatusBanner).toContainText(
        rateGroupPublishingData.messages.publishSuccess(2)
      );

      // Open Saturday Timecard popup & verify Refresh + v2 WeekDay flip (60/95, 65/100 -> 485.00 | 765.00)
      const tcV2Sat = await timecardsPage.openTimecardByOrderId(saturdayOrder.id);
      expect(tcV2Sat.body.rateGroupPublishedVersion).toBe(2);
      const v2SatS1 = tcV2Sat.body.segments.find((s: any) => s.shiftNumber === 1);
      expect(v2SatS1.dayType).toBe(rateGroupPublishingData.v2.expectedWeekdayAndSaturday.dayType);
      expect(v2SatS1.payRate).toBe(rateGroupPublishingData.v2.expectedWeekdayAndSaturday.shift1Pay);
      expect(v2SatS1.billRate).toBe(rateGroupPublishingData.v2.expectedWeekdayAndSaturday.shift1Bill);
      await expect(timecardsPage.getRateGroupVersionInModal(2)).toBeVisible();
      await expect(timecardsPage.summaryPayBillAmounts).toHaveText(
        rateGroupPublishingData.v2.expectedWeekdayAndSaturday.amountsSummary
      );

      const refreshedV2 = await timecardsPage.refreshOpenTimecard(saturdayOrder.id);
      expect(refreshedV2.status).toBe(200);
      expect(refreshedV2.body.rateGroupPublishedVersion).toBe(2);
      await timecardsPage.closeTimecardModal();

      // Strictly read-only DB verification of rate_groups & immutable v1/v2 snapshots in rate_group_published_versions
      const dbState = await authenticatedRateGroupsPage.queryRateGroupPublishStateFromDb(createdRg.id);
      expect(dbState.rateGroup).not.toBeNull();
      expect(dbState.rateGroup!.published_version).toBe(2);
      expect(dbState.rateGroup!.published_at_utc).toBeTruthy();
      expect(dbState.rateGroup!.has_unpublished_changes).toBe(false);
      expect(dbState.snapshots).toHaveLength(2);
      expect(dbState.snapshots[0].version_number).toBe(1);
      expect(dbState.snapshots[0].weekend_start_day).toBe(rateGroupPublishingData.v1.weekend.weekendStartDay);
      expect(dbState.snapshots[0].weekend_end_day).toBe(rateGroupPublishingData.v1.weekend.weekendEndDay);
      expect(dbState.snapshots[1].version_number).toBe(2);
      expect(dbState.snapshots[1].weekend_start_day).toBe(rateGroupPublishingData.v2.weekend.weekendStartDay);
      expect(dbState.snapshots[1].weekend_end_day).toBe(rateGroupPublishingData.v2.weekend.weekendEndDay);

      // TC-08: Re-publish without new draft changes -> monotonic v2 -> v3 increment
      await authenticatedRateGroupsPage.gotoRateGroupDetail(createdRg.id);
      const pubV3 = await authenticatedRateGroupsPage.publishRateCardViaUi();
      expect(pubV3.status).toBe(200);
      expect(pubV3.body.publishedVersion).toBe(3);
      expect(pubV3.body.hasUnpublishedChanges).toBe(false);
      await expect(authenticatedRateGroupsPage.getPublishedVersionBadge(3)).toBeVisible();
      await expect(authenticatedRateGroupsPage.feedbackStatusBanner).toContainText(
        rateGroupPublishingData.messages.publishSuccess(3)
      );
    });

    test('TC-06 - Cloning a published Rate Group creates the clone in unpublished draft state (v0)', async ({
      authenticatedRateGroupsPage,
    }) => {
      const sourceName = rateGroupPublishingData.buildUniqueRateGroupName('Auto_CTMQ146_CloneSrc');
      const cloneName = rateGroupPublishingData.buildUniqueRateGroupName('Auto_CTMQ146_CloneCopy');

      const sourceRg = await authenticatedRateGroupsPage.createRateGroupViaUi(
        sourceName,
        rateGroupPublishingData.v1.description
      );
      await authenticatedRateGroupsPage.addCertificationAndSpecialtyViaUi(
        defaultEntities.certification,
        defaultEntities.specialty
      );
      await authenticatedRateGroupsPage.editSpecialtyRatesViaUi(
        defaultEntities.specialty,
        rateGroupPublishingData.v1.rates
      );

      // Publish source as v1 first
      const pubRes = await authenticatedRateGroupsPage.publishRateCardViaUi();
      expect(pubRes.status).toBe(200);
      expect(pubRes.body.publishedVersion).toBe(1);

      // Clone published source -> clone must reset to publishedVersion = 0
      const clonedRg = await authenticatedRateGroupsPage.createRateGroupViaUi(
        cloneName,
        undefined,
        sourceName
      );
      expect(clonedRg.publishedVersion).toBe(0);
      expect(clonedRg.publishedAtUtc).toBeNull();
      expect(clonedRg.hasUnpublishedChanges).toBe(false);
      expect(clonedRg.certifications.length).toBeGreaterThanOrEqual(1);

      await expect(authenticatedRateGroupsPage.notPublishedBadge).toBeVisible();
      await expect(authenticatedRateGroupsPage.draftOnlyNotice).toBeVisible();
    });

    test('TC-07 - Publish endpoint enforces 401 unauthenticated, 404 missing ID & list/detail publish metadata parity', async ({
      authenticatedRateGroupsPage,
    }) => {
      // List endpoint exposes publish metadata on existing Rate Groups
      const listRes = await authenticatedRateGroupsPage.getRateGroupsListViaApi();
      expect(listRes.status).toBe(200);
      const items = listRes.body.items ?? [];
      expect(items.length).toBeGreaterThan(0);

      const sampleItem = items[0];
      expect(typeof sampleItem.publishedVersion).toBe('number');
      expect('publishedAtUtc' in sampleItem).toBe(true);
      expect(typeof sampleItem.hasUnpublishedChanges).toBe('boolean');

      // Detail endpoint exposes matching publish metadata
      const detailRes = await authenticatedRateGroupsPage.getRateGroupDetailViaApi(sampleItem.id);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.publishedVersion).toBe(sampleItem.publishedVersion);
      expect(detailRes.body.publishedAtUtc).toBe(sampleItem.publishedAtUtc);
      expect(detailRes.body.hasUnpublishedChanges).toBe(sampleItem.hasUnpublishedChanges);

      // Unauthenticated POST /publish -> 401 Unauthorized
      const unauthStatus = await authenticatedRateGroupsPage.publishRateGroupUnauthenticated(sampleItem.id);
      expect(unauthStatus).toBe(401);

      // Authenticated POST /publish for non-existent ID -> 404 Not Found
      const notFoundRes = await authenticatedRateGroupsPage.publishRateGroupViaApi(
        rateGroupPublishingData.api.nonExistentRateGroupId
      );
      expect(notFoundRes.status).toBe(404);
      expect(notFoundRes.body.message).toBe(rateGroupPublishingData.messages.notFoundError);
    });
  }
);
