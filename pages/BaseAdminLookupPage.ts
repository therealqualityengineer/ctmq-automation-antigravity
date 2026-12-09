import { Page, Locator } from '@playwright/test';
import { BasePage } from './BasePage';
import { queryOne } from '../utils/dbClient';

export interface LinkedShiftRow {
  id: string;
  name: string;
  order_cnt: number;
  lto_cnt: number;
}

export interface LinkedOrderTypeRow {
  id: string;
  name: string;
  category: string;
  order_cnt: number;
  lto_cnt: number;
}

export interface LinkedStatusOptionRow {
  id: string;
  name: string;
  entity_type: string;
}

export interface LinkedCertSpecialtyRow {
  id: string;
  name: string;
  has_temps: boolean;
  has_orders: boolean;
  has_lto: boolean;
}

/**
 * Shared base Page Object for Admin General Settings lookup tables
 * (Shifts, Order Types, Status Options, Certifications, Specialties).
 * Centralizes individual row Delete buttons, shared ConfirmDeleteModal flows,
 * FeedbackBanner locators, read-only DB assertions, and API/error verification helpers.
 */
export class BaseAdminLookupPage extends BasePage {
  readonly confirmDeleteModal: Locator;
  readonly confirmDeleteTitle: Locator;
  readonly confirmDeleteCloseButton: Locator;
  readonly confirmDeleteCancelButton: Locator;
  readonly confirmDeleteButton: Locator;
  readonly statusSuccessBanner: Locator;
  readonly errorAlertBanner: Locator;

  constructor(page: Page) {
    super(page);
    this.confirmDeleteModal = page.locator('[role="dialog"]').first();
    this.confirmDeleteTitle = this.confirmDeleteModal.locator('h1, h2, h3').first();
    this.confirmDeleteCloseButton = this.confirmDeleteModal
      .locator('button[aria-label*="close" i], button:has-text("×")')
      .first();
    this.confirmDeleteCancelButton = this.confirmDeleteModal.getByRole('button', {
      name: /^Cancel$/i,
    });
    this.confirmDeleteButton = this.confirmDeleteModal.getByRole('button', {
      name: /^Delete$/i,
    });
    this.statusSuccessBanner = page.locator('[role="status"]').first();
    this.errorAlertBanner = page.locator('[role="alert"]').first();
  }

  getRowDeleteButton(row: Locator): Locator {
    return row.getByRole('button', { name: /^Delete$/i });
  }

  getRowDeleteButtonByName(name: string): Locator {
    return this.page
      .locator('table tbody tr')
      .filter({ hasText: name })
      .first()
      .getByRole('button', { name: /^Delete$/i });
  }

  async clickRowDelete(name: string): Promise<void> {
    const btn = this.getRowDeleteButtonByName(name);
    await btn.waitFor({ state: 'visible', timeout: 10000 });
    await btn.click();
    await this.confirmDeleteModal.waitFor({ state: 'visible', timeout: 5000 });
  }

  getExactRowDeleteButtonByName(name: string): Locator {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return this.page
      .locator('table tbody tr')
      .filter({
        has: this.page
          .locator('td')
          .first()
          .filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`, 'i') }),
      })
      .first()
      .getByRole('button', { name: /^Delete$/i });
  }

  async clickExactRowDelete(name: string): Promise<void> {
    const btn = this.getExactRowDeleteButtonByName(name);
    await btn.waitFor({ state: 'visible', timeout: 10000 });
    await btn.click();
    await this.confirmDeleteModal.waitFor({ state: 'visible', timeout: 5000 });
  }

  async isErrorBannerInViewport(): Promise<boolean> {
    await this.errorAlertBanner.waitFor({ state: 'visible', timeout: 8000 });
    return await this.errorAlertBanner.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= window.innerHeight;
    });
  }

  async clickFirstRowDelete(): Promise<void> {
    const firstRow = this.page.locator('table tbody tr').first();
    await firstRow.waitFor({ state: 'visible', timeout: 10000 });
    await this.getRowDeleteButton(firstRow).click();
    await this.confirmDeleteModal.waitFor({ state: 'visible', timeout: 5000 });
  }

  async waitForTableDataLoaded(): Promise<void> {
    await this.page
      .locator('table tbody tr td', { hasText: /loading/i })
      .waitFor({ state: 'hidden', timeout: 15000 })
      .catch(() => {});
    await this.page
      .locator('table tbody tr')
      .first()
      .getByRole('button', { name: /^Delete$/i })
      .waitFor({ state: 'visible', timeout: 15000 });
  }

  async getHeaderTexts(): Promise<string[]> {
    const headers = await this.page.locator('table thead th').allInnerTexts();
    return headers.map((h) => h.trim());
  }

  async everyRowHasDeleteButton(): Promise<boolean> {
    const rows = this.page.locator('table tbody tr');
    const count = await rows.count();
    if (count === 0) return false;
    for (let i = 0; i < count; i++) {
      const visible = await this.getRowDeleteButton(rows.nth(i)).isVisible();
      if (!visible) return false;
    }
    return true;
  }

  async getOpenDialogCount(): Promise<number> {
    return await this.page.locator('[role="dialog"]').count();
  }

  async getConfirmDeleteModalText(): Promise<string> {
    return ((await this.confirmDeleteModal.textContent()) || '').trim();
  }

  async getEmptyStateColSpanInfo(): Promise<{
    headerCount: number;
    colSpan: number | null;
    text: string;
  }> {
    await this.page
      .locator('table tbody tr td', { hasText: /loading/i })
      .waitFor({ state: 'hidden', timeout: 15000 })
      .catch(() => {});
    await this.page
      .locator('table tbody tr td[colspan]')
      .first()
      .waitFor({ state: 'visible', timeout: 10000 });
    return await this.page.evaluate(() => {
      const headerCount = document.querySelectorAll('table thead th').length;
      const td = document.querySelector('table tbody tr td');
      const colSpanAttr = td?.getAttribute('colspan');
      return {
        headerCount,
        colSpan: colSpanAttr ? Number(colSpanAttr) : null,
        text: (td?.textContent || '').trim(),
      };
    });
  }

  async dismissDeleteModalViaCancel(): Promise<void> {
    await this.confirmDeleteCancelButton.click();
    await this.confirmDeleteModal.waitFor({ state: 'hidden', timeout: 5000 });
  }

  async dismissDeleteModalViaCloseIcon(): Promise<void> {
    await this.confirmDeleteCloseButton.click();
    await this.confirmDeleteModal.waitFor({ state: 'hidden', timeout: 5000 });
  }

  async dismissDeleteModalViaEscape(): Promise<void> {
    await this.page.keyboard.press('Escape');
    await this.confirmDeleteModal.waitFor({ state: 'hidden', timeout: 5000 });
  }

  async dismissDeleteModalViaBackdrop(): Promise<void> {
    await this.page.mouse.click(20, 20);
    await this.confirmDeleteModal.waitFor({ state: 'hidden', timeout: 5000 });
  }

  async countDeleteRequestsDuring(
    apiPathPrefix: string,
    action: () => Promise<void>
  ): Promise<number> {
    let deleteCount = 0;
    const listener = (req: { method: () => string; url: () => string }) => {
      if (req.method() === 'DELETE' && req.url().includes(apiPathPrefix)) {
        deleteCount++;
      }
    };
    this.page.on('request', listener);
    try {
      await action();
    } finally {
      this.page.off('request', listener);
    }
    return deleteCount;
  }

  async confirmDeleteAndIntercept(
    apiPathPrefix: string
  ): Promise<{ status: number; body: any }> {
    const responsePromise = this.page.waitForResponse(
      (res) => res.request().method() === 'DELETE' && res.url().includes(apiPathPrefix)
    );
    await this.confirmDeleteButton.click();
    const response = await responsePromise;
    await this.confirmDeleteModal.waitFor({ state: 'hidden', timeout: 5000 });
    await this.page.waitForLoadState('networkidle');
    let body: any = {};
    try {
      body = await response.json();
    } catch {
      body = { rawText: await response.text() };
    }
    return { status: response.status(), body };
  }

  async confirmDeleteWithDelayAndObserveLoading(
    apiPathPrefix: string,
    delayMs: number = 900
  ): Promise<{
    inFlightButtons: Array<{ text: string; disabled: boolean }>;
    status: number;
    body: any;
  }> {
    const pattern = `**${apiPathPrefix}*`;
    await this.page.route(pattern, async (route) => {
      if (route.request().method() === 'DELETE') {
        await new Promise((r) => setTimeout(r, delayMs));
      }
      await route.continue();
    });

    try {
      const responsePromise = this.page.waitForResponse(
        (res) => res.request().method() === 'DELETE' && res.url().includes(apiPathPrefix)
      );
      await this.confirmDeleteButton.click();
      await this.confirmDeleteModal
        .getByRole('button', { name: /deleting/i })
        .waitFor({ state: 'visible', timeout: 4000 });

      const inFlightButtons = await this.confirmDeleteModal.evaluate((el) =>
        Array.from(el.querySelectorAll('button')).map((b) => ({
          text: (b.textContent || '').trim(),
          disabled: b.disabled,
        }))
      );

      const response = await responsePromise;
      await this.confirmDeleteModal.waitFor({ state: 'hidden', timeout: 5000 });
      await this.page.waitForLoadState('networkidle');
      let body: any = {};
      try {
        body = await response.json();
      } catch {
        body = { rawText: await response.text() };
      }
      return { inFlightButtons, status: response.status(), body };
    } finally {
      await this.page.unroute(pattern);
    }
  }

  async apiRequestJson(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: Record<string, unknown>
  ): Promise<{ status: number; body: any }> {
    const response =
      method === 'GET'
        ? await this.page.request.get(path)
        : method === 'POST'
          ? await this.page.request.post(path, { data: body })
          : await this.page.request.delete(path);
    let parsed: any = {};
    try {
      parsed = await response.json();
    } catch {
      parsed = { rawText: await response.text() };
    }
    return { status: response.status(), body: parsed };
  }

  async apiDeleteUnauthenticated(path: string): Promise<number> {
    const unauthContext = await this.page.context().browser()!.newContext();
    try {
      const baseOrigin = new URL(this.page.url()).origin;
      const response = await unauthContext.request.delete(`${baseOrigin}${path}`);
      return response.status();
    } finally {
      await unauthContext.close();
    }
  }

  async countRowsInReadOnlyDb(
    table: 'shift_options' | 'order_types' | 'status_options' | 'certifications' | 'specialties',
    id: number | string
  ): Promise<number> {
    const sqlByTable: Record<
      'shift_options' | 'order_types' | 'status_options' | 'certifications' | 'specialties',
      string
    > = {
      shift_options: 'SELECT COUNT(*)::int AS cnt FROM shift_options WHERE id = $1',
      order_types: 'SELECT COUNT(*)::int AS cnt FROM order_types WHERE id = $1',
      status_options: 'SELECT COUNT(*)::int AS cnt FROM status_options WHERE id = $1',
      certifications: 'SELECT COUNT(*)::int AS cnt FROM certifications WHERE id = $1',
      specialties: 'SELECT COUNT(*)::int AS cnt FROM specialties WHERE id = $1',
    };
    const row = await queryOne<{ cnt: number }>(sqlByTable[table], [Number(id)]);
    return row?.cnt ?? 0;
  }

  async getMappingColumnFromReadOnlyDb(
    table: 'certifications' | 'specialties',
    id: number | string
  ): Promise<string | null> {
    const sql =
      table === 'certifications'
        ? 'SELECT mapped_specialties AS mapping FROM certifications WHERE id = $1'
        : 'SELECT certification_mapping AS mapping FROM specialties WHERE id = $1';
    const row = await queryOne<{ mapping: string | null }>(sql, [Number(id)]);
    return row?.mapping ?? null;
  }

  async findLinkedCertificationInDb(): Promise<LinkedCertSpecialtyRow | null> {
    return await queryOne<LinkedCertSpecialtyRow>(`
      SELECT c.id::text AS id, c.name,
        EXISTS(SELECT 1 FROM temps t WHERE LOWER(TRIM(t.certification)) = LOWER(TRIM(c.name))) AS has_temps,
        EXISTS(SELECT 1 FROM orders o WHERE LOWER(TRIM(o.certification)) = LOWER(TRIM(c.name))) AS has_orders,
        EXISTS(SELECT 1 FROM long_term_orders l WHERE LOWER(TRIM(l.certification)) = LOWER(TRIM(c.name))) AS has_lto
      FROM certifications c
      WHERE EXISTS(SELECT 1 FROM temps t WHERE LOWER(TRIM(t.certification)) = LOWER(TRIM(c.name)))
         OR EXISTS(SELECT 1 FROM orders o WHERE LOWER(TRIM(o.certification)) = LOWER(TRIM(c.name)))
         OR EXISTS(SELECT 1 FROM long_term_orders l WHERE LOWER(TRIM(l.certification)) = LOWER(TRIM(c.name)))
      ORDER BY (
        CASE WHEN EXISTS(SELECT 1 FROM temps t WHERE LOWER(TRIM(t.certification)) = LOWER(TRIM(c.name))) THEN 1 ELSE 0 END +
        CASE WHEN EXISTS(SELECT 1 FROM orders o WHERE LOWER(TRIM(o.certification)) = LOWER(TRIM(c.name))) THEN 1 ELSE 0 END +
        CASE WHEN EXISTS(SELECT 1 FROM long_term_orders l WHERE LOWER(TRIM(l.certification)) = LOWER(TRIM(c.name))) THEN 1 ELSE 0 END
      ) DESC, c.id ASC
      LIMIT 1
    `);
  }

  async findLinkedSpecialtyInDb(): Promise<LinkedCertSpecialtyRow | null> {
    return await queryOne<LinkedCertSpecialtyRow>(`
      SELECT s.id::text AS id, s.name,
        EXISTS(SELECT 1 FROM temps t WHERE LOWER(TRIM(t.specialty)) = LOWER(TRIM(s.name))) AS has_temps,
        EXISTS(SELECT 1 FROM orders o WHERE LOWER(TRIM(o.specialty)) = LOWER(TRIM(s.name))) AS has_orders,
        EXISTS(SELECT 1 FROM long_term_orders l WHERE LOWER(TRIM(l.specialty)) = LOWER(TRIM(s.name))) AS has_lto
      FROM specialties s
      WHERE EXISTS(SELECT 1 FROM temps t WHERE LOWER(TRIM(t.specialty)) = LOWER(TRIM(s.name)))
         OR EXISTS(SELECT 1 FROM orders o WHERE LOWER(TRIM(o.specialty)) = LOWER(TRIM(s.name)))
         OR EXISTS(SELECT 1 FROM long_term_orders l WHERE LOWER(TRIM(l.specialty)) = LOWER(TRIM(s.name)))
      ORDER BY (
        CASE WHEN EXISTS(SELECT 1 FROM temps t WHERE LOWER(TRIM(t.specialty)) = LOWER(TRIM(s.name))) THEN 1 ELSE 0 END +
        CASE WHEN EXISTS(SELECT 1 FROM orders o WHERE LOWER(TRIM(o.specialty)) = LOWER(TRIM(s.name))) THEN 1 ELSE 0 END +
        CASE WHEN EXISTS(SELECT 1 FROM long_term_orders l WHERE LOWER(TRIM(l.specialty)) = LOWER(TRIM(s.name))) THEN 1 ELSE 0 END
      ) DESC, s.id ASC
      LIMIT 1
    `);
  }

  async findLinkedShiftInDb(): Promise<LinkedShiftRow | null> {
    return await queryOne<LinkedShiftRow>(`
      SELECT s.id::text AS id, s.name,
        (SELECT COUNT(*) FROM orders o WHERE o.shift_option_id = s.id)::int AS order_cnt,
        (SELECT COUNT(*) FROM long_term_orders l WHERE l.shift_option_id = s.id)::int AS lto_cnt
      FROM shift_options s
      WHERE EXISTS (SELECT 1 FROM orders o WHERE o.shift_option_id = s.id)
         OR EXISTS (SELECT 1 FROM long_term_orders l WHERE l.shift_option_id = s.id)
      ORDER BY 3 DESC, 4 DESC
      LIMIT 1
    `);
  }

  async findLinkedOrderTypeInDb(
    category: 'PerDiem' | 'LongTerm'
  ): Promise<LinkedOrderTypeRow | null> {
    return await queryOne<LinkedOrderTypeRow>(
      `
      SELECT ot.id::text AS id, ot.name, ot.category,
        (SELECT COUNT(*) FROM orders o WHERE o.order_type_id = ot.id)::int AS order_cnt,
        (SELECT COUNT(*) FROM long_term_orders l WHERE l.order_type_id = ot.id)::int AS lto_cnt
      FROM order_types ot
      WHERE ot.category = $1
        AND (
          EXISTS (SELECT 1 FROM orders o WHERE o.order_type_id = ot.id)
          OR EXISTS (SELECT 1 FROM long_term_orders l WHERE l.order_type_id = ot.id)
        )
      ORDER BY 4 DESC, 5 DESC
      LIMIT 1
      `,
      [category]
    );
  }

  async findLinkedStatusOptionInDb(
    entityType: 'Client' | 'Temp'
  ): Promise<LinkedStatusOptionRow | null> {
    if (entityType === 'Client') {
      return await queryOne<LinkedStatusOptionRow>(`
        SELECT so.id::text AS id, so.name, so.entity_type
        FROM status_options so
        WHERE so.entity_type = 'Client'
          AND EXISTS (SELECT 1 FROM clients c WHERE LOWER(TRIM(c.status)) = LOWER(TRIM(so.name)))
        LIMIT 1
      `);
    }
    return await queryOne<LinkedStatusOptionRow>(`
      SELECT so.id::text AS id, so.name, so.entity_type
      FROM status_options so
      WHERE so.entity_type = 'Temp'
        AND EXISTS (SELECT 1 FROM temps t WHERE LOWER(TRIM(t.status)) = LOWER(TRIM(so.name)))
      LIMIT 1
    `);
  }

  async getFirstExistingClientAddressSample(): Promise<{
    address: string;
    city: string;
    county: string;
    state: string;
    zip: string;
  }> {
    const listRes = await this.apiRequestJson('GET', '/api/clients?page=1&pageSize=1');
    const firstId = listRes.body?.items?.[0]?.id;
    if (firstId) {
      const detail = await this.apiRequestJson('GET', `/api/clients/${firstId}`);
      if (detail.body?.zip && detail.body?.county) {
        return {
          address: detail.body.address || '100 Main St',
          city: detail.body.city || 'New York',
          county: detail.body.county,
          state: detail.body.state || 'NY',
          zip: detail.body.zip,
        };
      }
    }
    return {
      address: '100 Main St',
      city: 'New York',
      county: 'New York',
      state: 'NY',
      zip: '10001',
    };
  }

  async mockDeleteResponseAndConfirm(
    urlPattern: string,
    status: number,
    body: Record<string, unknown>,
    expectRedirectToLogin: boolean = false
  ): Promise<void> {
    await this.page.route(urlPattern, async (route) => {
      if (route.request().method() === 'DELETE') {
        await route.fulfill({
          status,
          contentType: 'application/json',
          body: JSON.stringify(body),
        });
      } else {
        await route.continue();
      }
    });

    try {
      await this.clickFirstRowDelete();
      await this.confirmDeleteButton.click();
      if (expectRedirectToLogin) {
        await this.page.waitForURL(/\/login/, { timeout: 10000 });
      } else {
        await this.confirmDeleteModal.waitFor({ state: 'hidden', timeout: 5000 });
      }
    } finally {
      await this.page.unroute(urlPattern);
    }
  }

  async runPaginationStepBackCheck(config: {
    apiPattern: string;
    route: string;
    mockPage2Id: number;
    mockPage2Name: string;
    successMessage: string;
    buildMockItem?: (id: number, name: string) => Record<string, unknown>;
  }): Promise<{
    requestedPages: number[];
    pageSize: number;
    finalRowCount: number;
    pageIndicator: string;
    bannerText: string;
  }> {
    const requestedPages: number[] = [];
    let observedPageSize = 20;
    let deletedMockItem = false;
    const makeItem =
      config.buildMockItem ??
      ((id: number, name: string) => ({
        id,
        name,
        startTime: '08:00',
        endTime: '16:00',
        isActive: true,
        isDefault: id === 700000,
      }));

    await this.page.route(config.apiPattern, async (route) => {
      const url = new URL(route.request().url());
      if (
        route.request().method() === 'DELETE' &&
        url.pathname.endsWith(`/${config.mockPage2Id}`)
      ) {
        deletedMockItem = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ message: config.successMessage }),
        });
        return;
      }
      if (route.request().method() === 'GET') {
        const reqPage = Number(url.searchParams.get('page') || '1');
        const reqPageSize = Number(url.searchParams.get('pageSize') || '20');
        observedPageSize = reqPageSize;
        requestedPages.push(reqPage);

        const buildPage1Items = () =>
          Array.from({ length: reqPageSize }, (_, i) => makeItem(700000 + i, `Mock Item ${i + 1}`));

        if (!deletedMockItem) {
          if (reqPage === 1) {
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                items: buildPage1Items(),
                page: 1,
                pageSize: reqPageSize,
                totalCount: reqPageSize + 1,
              }),
            });
          } else {
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                items: [makeItem(config.mockPage2Id, config.mockPage2Name)],
                page: 2,
                pageSize: reqPageSize,
                totalCount: reqPageSize + 1,
              }),
            });
          }
        } else {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              items: buildPage1Items(),
              page: 1,
              pageSize: reqPageSize,
              totalCount: reqPageSize,
            }),
          });
        }
        return;
      }
      await route.continue();
    });

    try {
      await this.navigate(config.route);
      await this.page.waitForLoadState('networkidle');
      const nextBtn = this.page.getByRole('button', { name: /^Next$/i });
      await nextBtn.waitFor({ state: 'visible', timeout: 8000 });
      await nextBtn.click();
      await this.page.waitForLoadState('networkidle');

      await this.clickRowDelete(config.mockPage2Name);
      await this.confirmDeleteButton.click();
      await this.confirmDeleteModal.waitFor({ state: 'hidden', timeout: 5000 });
      await this.statusSuccessBanner.waitFor({ state: 'visible', timeout: 8000 });
      await this.page.waitForLoadState('networkidle');

      const finalRowCount = await this.page.locator('table tbody tr').count();
      const pageIndicator = (
        (await this.page.locator('text=/Page \\d+ of \\d+/i').first().textContent()) || ''
      ).trim();
      const bannerText = ((await this.statusSuccessBanner.textContent()) || '').trim();

      return {
        requestedPages,
        pageSize: observedPageSize,
        finalRowCount,
        pageIndicator,
        bannerText,
      };
    } finally {
      await this.page.unroute(config.apiPattern);
    }
  }
}
