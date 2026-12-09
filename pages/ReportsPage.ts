import { Page, Locator } from '@playwright/test';
import { BasePage } from './BasePage';

export class ReportsPage extends BasePage {
  readonly tempReportsCard: Locator;
  readonly tempReportsHeader: Locator;
  readonly tempSubsectionHeading: Locator;
  readonly reportCardLinks: Locator;
  readonly tempProfileLink: Locator;
  readonly backToReportsLink: Locator;
  readonly tempProfileHeading: Locator;
  readonly tempProfilePlaceholderText: Locator;
  readonly mainInteractiveWidgets: Locator;

  constructor(page: Page) {
    super(page);
    this.tempReportsCard = page.getByRole('region', { name: 'Temp Reports' });
    this.tempReportsHeader = this.tempReportsCard.locator('div.border-b').first();
    this.tempSubsectionHeading = this.tempReportsCard.getByRole('heading', { name: 'Temp', exact: true });
    this.reportCardLinks = page.locator('main section a');
    this.tempProfileLink = this.tempReportsCard.getByRole('link', { name: 'Temp Profile', exact: true });
    this.backToReportsLink = page.locator('main').getByRole('link', { name: /Back to Reports/i });
    this.tempProfileHeading = page.locator('main h1').first();
    this.tempProfilePlaceholderText = page.locator('main p').first();
    this.mainInteractiveWidgets = page.locator(
      'main table, main form, main input, main select, main textarea, main button, main canvas'
    );
  }

  async gotoReports(): Promise<void> {
    await this.navigate('/reports');
  }

  async gotoTempProfileReport(): Promise<void> {
    await this.navigate('/reports/temp-profile');
  }

  async clickTempProfileLink(): Promise<void> {
    await this.tempProfileLink.click();
  }

  async clickBackToReports(): Promise<void> {
    await this.backToReportsLink.click();
  }

  async getReportCardLinkTexts(): Promise<string[]> {
    const texts = await this.reportCardLinks.allInnerTexts();
    return texts.map((text) => text.trim());
  }
}
