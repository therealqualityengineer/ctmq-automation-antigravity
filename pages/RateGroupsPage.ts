import { Page, Locator, request as playwrightRequest } from '@playwright/test';
import { BasePage } from './BasePage';
import { getStagingOrigin } from '../utils/envConfig';
import { queryDb } from '../utils/dbClient';
import type { RateCellSet, WeekendPeriodConfig } from '../test-data/rateGroupPublishingData';

export interface RateGroupPublishDbState {
  rateGroup: {
    id: number;
    published_version: number;
    published_at_utc: string | null;
    has_unpublished_changes: boolean;
  } | null;
  snapshots: Array<{
    version_number: number;
    weekend_start_day: string;
    weekend_start_shift: number;
    weekend_end_day: string;
    weekend_end_shift: number;
    published_at_utc: string;
    snapshot_json: any;
  }>;
}

export class RateGroupsPage extends BasePage {
  // List Page (/accounting/rate-groups)
  readonly newRateGroupLink: Locator;
  readonly listSearchInput: Locator;
  readonly listSearchButton: Locator;

  // Create / Clone Page (/accounting/rate-groups/new)
  readonly createNameInput: Locator;
  readonly createDescriptionInput: Locator;
  readonly cloneRateGroupSelect: Locator;
  readonly createGroupButton: Locator;

  // Detail Page (/accounting/rate-groups/:id) — Top Publish Bar & Feedback
  readonly publishRateCardButton: Locator;
  readonly publishHeaderContainer: Locator;
  readonly notPublishedBadge: Locator;
  readonly unpublishedChangesBadge: Locator;
  readonly draftOnlyNotice: Locator;
  readonly unpublishedChangesNotice: Locator;
  readonly feedbackStatusBanner: Locator;

  // Detail Page — Group Settings & Weekend Period
  readonly settingsNameInput: Locator;
  readonly settingsDescriptionInput: Locator;
  readonly weekendStartDaySelect: Locator;
  readonly weekendStartShiftSelect: Locator;
  readonly weekendEndDaySelect: Locator;
  readonly weekendEndShiftSelect: Locator;
  readonly saveGroupSettingsButton: Locator;

  // Detail Page — Certifications & Specialty Rows
  readonly newCertificationRowButton: Locator;
  readonly newCertSelect: Locator;
  readonly addCertificationConfirmButton: Locator;
  readonly addNewSpecialtyRowButton: Locator;
  readonly saveRatesButton: Locator;

  constructor(page: Page) {
    super(page);

    // List Page
    this.newRateGroupLink = page.getByRole('link', { name: 'New Rate Group' });
    this.listSearchInput = page.locator('input[type="search"], input[placeholder*="Search"]').first();
    this.listSearchButton = page.getByRole('button', { name: 'Search', exact: true });

    // Create / Clone Page
    this.createNameInput = page.locator('#rate-group-name');
    this.createDescriptionInput = page.locator('#rate-group-description');
    this.cloneRateGroupSelect = page.locator('#clone-rate-group');
    this.createGroupButton = page.getByRole('button', { name: 'Create Group' });

    // Detail Page — Top Publish Bar
    this.publishRateCardButton = page.getByRole('button', { name: 'Publish this rate card' });
    this.publishHeaderContainer = this.publishRateCardButton.locator('..');
    this.notPublishedBadge = this.publishHeaderContainer.getByText('Not Published', { exact: true });
    this.unpublishedChangesBadge = this.publishHeaderContainer.getByText('Unpublished changes', { exact: true });
    this.draftOnlyNotice = page.getByText(
      'Draft only — saving updates this rate card, but Orders/Timecards will not use these rates until you click Publish this rate card.'
    );
    this.unpublishedChangesNotice = page.getByText(/Unpublished changes saved — Orders\/Timecards currently use Published v\d+/);
    this.feedbackStatusBanner = page.locator('[role="status"]');

    // Detail Page — Group Settings
    this.settingsNameInput = page.locator('#rg-settings-name');
    this.settingsDescriptionInput = page.locator('#rg-settings-description');
    this.weekendStartDaySelect = page.locator('#rg-weekend-start-day');
    this.weekendStartShiftSelect = page.locator('#rg-weekend-start-shift');
    this.weekendEndDaySelect = page.locator('#rg-weekend-end-day');
    this.weekendEndShiftSelect = page.locator('#rg-weekend-end-shift');
    this.saveGroupSettingsButton = page.getByRole('button', { name: 'Save Group Settings' });

    // Detail Page — Certifications & Specialty Rows
    this.newCertificationRowButton = page.getByRole('button', { name: 'New Certification Row' });
    this.newCertSelect = page.locator('#new-cert-row-select');
    this.addCertificationConfirmButton = page.getByRole('button', { name: 'Add Certification' });
    this.addNewSpecialtyRowButton = page.getByRole('button', { name: 'Add New Specialty Row' }).first();
    this.saveRatesButton = page.getByRole('button', { name: /Save Rates/i }).last();
  }

  async gotoRateGroups(): Promise<void> {
    await this.navigate('/accounting/rate-groups');
    await this.page.waitForLoadState('networkidle');
  }

  async gotoNewRateGroup(): Promise<void> {
    await this.navigate('/accounting/rate-groups/new');
    await this.page.waitForLoadState('networkidle');
  }

  async gotoRateGroupDetail(id: number | string): Promise<void> {
    await this.navigate(`/accounting/rate-groups/${id}`);
    await this.page.waitForLoadState('networkidle');
  }

  getPublishedVersionBadge(version: number): Locator {
    return this.publishHeaderContainer.getByText(`Published v${version}`, { exact: true });
  }

  getRateGroupListRow(name: string): Locator {
    return this.page.locator('tbody tr').filter({ hasText: name }).first();
  }

  async searchRateGroupInList(name: string): Promise<void> {
    await this.gotoRateGroups();
    if (await this.listSearchInput.isVisible().catch(() => false)) {
      await this.listSearchInput.fill(name);
      await this.listSearchButton.click();
      await this.page.waitForLoadState('networkidle');
    }
  }

  async createRateGroupViaUi(
    name: string,
    description?: string,
    cloneFromName?: string
  ): Promise<any> {
    await this.gotoNewRateGroup();
    await this.createNameInput.fill(name);
    if (description !== undefined) {
      await this.createDescriptionInput.fill(description);
    }
    if (cloneFromName) {
      await this.cloneRateGroupSelect.selectOption({ label: cloneFromName });
    }
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (r) => r.url().includes('/api/accounting/rate-groups') && r.request().method() === 'POST'
      ),
      this.createGroupButton.click(),
    ]);
    const body = await response.json();
    await this.page.waitForURL(new RegExp(`/accounting/rate-groups/${body.id}`), { timeout: 15000 });
    await this.page.waitForLoadState('networkidle');
    return body;
  }

  async addCertificationAndSpecialtyViaUi(certName: string, specialtyName: string): Promise<void> {
    await this.newCertificationRowButton.click();
    await this.newCertSelect.waitFor({ state: 'visible' });
    await this.newCertSelect.selectOption({ label: certName });
    await Promise.all([
      this.page.waitForResponse(
        (r) => r.url().includes('/certifications') && r.request().method() === 'POST'
      ),
      this.addCertificationConfirmButton.click(),
    ]);
    await this.page.waitForLoadState('networkidle');

    await this.addNewSpecialtyRowButton.click();
    const specSelect = this.page.locator('select').filter({ hasText: new RegExp(`\\b${specialtyName}\\b`) }).last();
    await specSelect.waitFor({ state: 'visible' });
    await specSelect.selectOption({ label: specialtyName });
    const confirmSpecBtn = this.page.getByRole('button', { name: /Add Specialty|Save Specialty|Add$/i }).last();
    await Promise.all([
      this.page.waitForResponse(
        (r) => r.url().includes('/specialty-rows') && r.request().method() === 'POST'
      ),
      confirmSpecBtn.click(),
    ]);
    await this.page.waitForLoadState('networkidle');
  }

  async editSpecialtyRatesViaUi(specialtyName: string, rates: RateCellSet): Promise<number> {
    // The added specialty row appears after the default "No Selections" row under the certification
    await this.page.getByRole('button', { name: 'Edit Rates' }).last().click();

    await this.page.getByLabel(`${specialtyName} Reg Pay Week Day Shift 1`).fill(rates.regPayWeekDayShift1);
    await this.page.getByLabel(`${specialtyName} Reg Bill Week Day Shift 1`).fill(rates.regBillWeekDayShift1);
    await this.page.getByLabel(`${specialtyName} Reg Pay Week Day Shift 3`).fill(rates.regPayWeekDayShift3);
    await this.page.getByLabel(`${specialtyName} Reg Bill Week Day Shift 3`).fill(rates.regBillWeekDayShift3);
    await this.page.getByLabel(`${specialtyName} Reg Pay Week End Shift 1`).fill(rates.regPayWeekEndShift1);
    await this.page.getByLabel(`${specialtyName} Reg Bill Week End Shift 1`).fill(rates.regBillWeekEndShift1);
    await this.page.getByLabel(`${specialtyName} Reg Pay Week End Shift 3`).fill(rates.regPayWeekEndShift3);
    await this.page.getByLabel(`${specialtyName} Reg Bill Week End Shift 3`).fill(rates.regBillWeekEndShift3);

    const [putResp] = await Promise.all([
      this.page.waitForResponse((r) => r.url().includes('/rates') && r.request().method() === 'PUT'),
      this.saveRatesButton.click(),
    ]);
    await this.page.waitForLoadState('networkidle');
    return putResp.status();
  }

  async saveGroupSettingsViaUi(options: {
    description?: string;
    weekend?: WeekendPeriodConfig;
  }): Promise<number> {
    if (options.description !== undefined) {
      await this.settingsDescriptionInput.fill(options.description);
    }
    if (options.weekend) {
      await this.weekendStartDaySelect.selectOption(options.weekend.weekendStartDay);
      await this.weekendStartShiftSelect.selectOption(options.weekend.weekendStartShift);
      await this.weekendEndDaySelect.selectOption(options.weekend.weekendEndDay);
      await this.weekendEndShiftSelect.selectOption(options.weekend.weekendEndShift);
    }
    const [putResp] = await Promise.all([
      this.page.waitForResponse(
        (r) =>
          /\/api\/accounting\/rate-groups\/\d+$/.test(new URL(r.url()).pathname) &&
          r.request().method() === 'PUT'
      ),
      this.saveGroupSettingsButton.click(),
    ]);
    await this.page.waitForLoadState('networkidle');
    return putResp.status();
  }

  async publishRateCardViaUi(): Promise<{ status: number; body: any }> {
    const [resp] = await Promise.all([
      this.page.waitForResponse(
        (r) => r.url().includes('/publish') && r.request().method() === 'POST'
      ),
      this.publishRateCardButton.click(),
    ]);
    const body = await resp.json().catch(() => ({}));
    await this.page.waitForLoadState('networkidle');
    return { status: resp.status(), body };
  }

  async getRateGroupDetailViaApi(id: number | string): Promise<{ status: number; body: any }> {
    const res = await this.page.request.get(`/api/accounting/rate-groups/${id}`);
    const body = await res.json().catch(() => ({}));
    return { status: res.status(), body };
  }

  async getRateGroupsListViaApi(search?: string): Promise<{ status: number; body: any }> {
    const url = search
      ? `/api/accounting/rate-groups?search=${encodeURIComponent(search)}`
      : '/api/accounting/rate-groups';
    const res = await this.page.request.get(url);
    const body = await res.json().catch(() => ({}));
    return { status: res.status(), body };
  }

  async publishRateGroupViaApi(id: number | string): Promise<{ status: number; body: any }> {
    const res = await this.page.request.post(`/api/accounting/rate-groups/${id}/publish`);
    const body = await res.json().catch(() => ({}));
    return { status: res.status(), body };
  }

  async publishRateGroupUnauthenticated(id: number | string): Promise<number> {
    const unauthContext = await playwrightRequest.newContext({ baseURL: getStagingOrigin() });
    try {
      const res = await unauthContext.post(`/api/accounting/rate-groups/${id}/publish`);
      return res.status();
    } finally {
      await unauthContext.dispose();
    }
  }

  /**
   * STRICTLY READ-ONLY DB verification of `rate_groups` and `rate_group_published_versions`.
   */
  async queryRateGroupPublishStateFromDb(id: number): Promise<RateGroupPublishDbState> {
    const rgRows = await queryDb(
      `SELECT id, published_version, published_at_utc, has_unpublished_changes
       FROM rate_groups
       WHERE id = $1`,
      [id]
    );
    const snapshotRows = await queryDb(
      `SELECT version_number, weekend_start_day, weekend_start_shift,
              weekend_end_day, weekend_end_shift, published_at_utc, snapshot_json
       FROM rate_group_published_versions
       WHERE rate_group_id = $1
       ORDER BY version_number ASC`,
      [id]
    );
    return {
      rateGroup: (rgRows[0] as any) || null,
      snapshots: snapshotRows as any[],
    };
  }
}
