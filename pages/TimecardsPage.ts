import { Page, Locator } from '@playwright/test';
import { BasePage } from './BasePage';

export class TimecardsPage extends BasePage {
  // Timecard Manager filters (/accounting/timecards)
  readonly orderIdInput: Locator;
  readonly showTimecardsButton: Locator;
  readonly resetFiltersButton: Locator;

  // Timecard Detail Modal
  readonly modalDialog: Locator;
  readonly modalTitle: Locator;
  readonly summaryCard: Locator;
  readonly summaryPayBillHours: Locator;
  readonly summaryPayBillAmounts: Locator;
  readonly refreshButton: Locator;
  readonly closeButton: Locator;

  constructor(page: Page) {
    super(page);

    this.orderIdInput = page.locator('#timecard-order-id');
    this.showTimecardsButton = page.getByRole('button', { name: 'Show Timecards' });
    this.resetFiltersButton = page.getByRole('button', { name: 'Reset Filters' });

    this.modalDialog = page.locator('[role="dialog"]').first();
    this.modalTitle = this.modalDialog.locator('#timecard-popup-title');
    this.summaryCard = this.modalDialog.locator('[aria-label="Timecard summary card"]');
    this.summaryPayBillHours = this.summaryCard.locator('[title="Total Pay Hours | Total Billing Hours"]');
    this.summaryPayBillAmounts = this.summaryCard.locator('[title="Total Pay Amount | Total Billing Amount"]');
    this.refreshButton = this.modalDialog.getByRole('button', { name: 'Refresh', exact: true });
    this.closeButton = this.modalDialog.getByRole('button', { name: 'Close', exact: true });
  }

  async gotoTimecards(): Promise<void> {
    await this.navigate('/accounting/timecards');
    await this.page.waitForLoadState('networkidle');
  }

  async openTimecardByOrderId(orderId: number | string): Promise<{ status: number; body: any }> {
    await this.gotoTimecards();
    await this.orderIdInput.fill(String(orderId));
    const [resp] = await Promise.all([
      this.page.waitForResponse(
        (r) =>
          r.url().includes(`/api/accounting/timecards/order/${orderId}`) &&
          r.request().method() === 'GET'
      ),
      this.showTimecardsButton.click(),
    ]);
    await this.modalDialog.waitFor({ state: 'visible' });
    const body = await resp.json().catch(() => ({}));
    return { status: resp.status(), body };
  }

  async refreshOpenTimecard(orderId: number | string): Promise<{ status: number; body: any }> {
    const [resp] = await Promise.all([
      this.page.waitForResponse(
        (r) =>
          r.url().includes(`/api/accounting/timecards/order/${orderId}`) &&
          r.request().method() === 'GET'
      ),
      this.refreshButton.click(),
    ]);
    const body = await resp.json().catch(() => ({}));
    return { status: resp.status(), body };
  }

  async closeTimecardModal(): Promise<void> {
    await this.closeButton.click();
    await this.modalDialog.waitFor({ state: 'hidden' });
  }

  getRateGroupVersionInModal(version: number): Locator {
    return this.modalDialog.getByText(`v${version}`, { exact: true });
  }

  getNotPublishedNoticeInModal(): Locator {
    return this.modalDialog.getByText('(Rate Group not published — 0.00)');
  }

  async getOrderTimecardViaApi(orderId: number | string): Promise<{ status: number; body: any }> {
    const res = await this.page.request.get(`/api/accounting/timecards/order/${orderId}`);
    const body = await res.json().catch(() => ({}));
    return { status: res.status(), body };
  }
}
