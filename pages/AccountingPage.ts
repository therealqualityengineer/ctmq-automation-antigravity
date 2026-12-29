import { Page, Locator } from '@playwright/test';
import { BasePage } from './BasePage';

export class AccountingPage extends BasePage {
  readonly accountingSubNav: Locator;
  readonly accountingSubNavLinks: Locator;
  readonly timecardSubTab: Locator;
  readonly invoicingSubTab: Locator;
  readonly accountingCardsGrid: Locator;
  readonly timecardsCard: Locator;
  readonly timecardsCardHeader: Locator;
  readonly timecardsSubsectionHeading: Locator;
  readonly viewEditTimeCardsLink: Locator;
  readonly invoicingCard: Locator;
  readonly invoicingCardHeader: Locator;
  readonly invoicingSubsectionHeading: Locator;
  readonly viewPrintInvoicesLink: Locator;
  readonly accountingCardLinks: Locator;
  readonly backToAccountingLink: Locator;
  readonly pageHeading: Locator;
  readonly invoicingPlaceholderText: Locator;
  readonly mainInteractiveWidgets: Locator;

  constructor(page: Page) {
    super(page);
    this.accountingSubNav = page
      .locator('div.bg-slate-100')
      .filter({ has: page.locator('a[href="/accounting/timecards"]') })
      .first();
    this.accountingSubNavLinks = this.accountingSubNav.locator('a');
    this.timecardSubTab = this.accountingSubNav.getByRole('link', { name: 'Timecard', exact: true });
    this.invoicingSubTab = this.accountingSubNav.getByRole('link', { name: 'Invoicing', exact: true });

    this.accountingCardsGrid = page.locator('main div.grid').first();
    this.timecardsCard = page
      .locator('main section')
      .filter({ has: page.getByRole('link', { name: 'View/Edit Time Cards', exact: true }) })
      .first();
    this.timecardsCardHeader = this.timecardsCard.locator('div.border-b').first();
    this.timecardsSubsectionHeading = this.timecardsCard.getByRole('heading', { name: 'Timecards', exact: true });
    this.viewEditTimeCardsLink = this.timecardsCard.getByRole('link', { name: 'View/Edit Time Cards', exact: true });

    this.invoicingCard = page.getByRole('region', { name: 'Invoicing' });
    this.invoicingCardHeader = this.invoicingCard.locator('div.border-b').first();
    this.invoicingSubsectionHeading = this.invoicingCard.getByRole('heading', { name: 'Invoicing', exact: true });
    this.viewPrintInvoicesLink = this.invoicingCard.getByRole('link', { name: 'View/Print Invoices', exact: true });
    this.accountingCardLinks = page.locator('main section a');

    this.backToAccountingLink = page.locator('main').getByRole('link', { name: /Back to Accounting/i });
    this.pageHeading = page.locator('main h1').first();
    this.invoicingPlaceholderText = page.locator('main p').first();
    this.mainInteractiveWidgets = page.locator(
      'main table, main form, main input, main select, main textarea, main button, main canvas'
    );
  }

  async gotoAccounting(): Promise<void> {
    await this.navigate('/accounting');
  }

  async gotoTimecards(): Promise<void> {
    await this.navigate('/accounting/timecards');
  }

  async gotoInvoicing(): Promise<void> {
    await this.navigate('/accounting/invoicing');
  }

  async gotoRoute(route: string): Promise<void> {
    await this.navigate(route);
  }

  async clickTimecardSubTab(): Promise<void> {
    await this.timecardSubTab.click();
  }

  async clickInvoicingSubTab(): Promise<void> {
    await this.invoicingSubTab.click();
  }

  async clickViewEditTimeCards(): Promise<void> {
    await this.viewEditTimeCardsLink.click();
  }

  async clickViewPrintInvoices(): Promise<void> {
    await this.viewPrintInvoicesLink.click();
  }

  async clickBackToAccounting(): Promise<void> {
    await this.backToAccountingLink.click();
  }

  async getSubNavLinkTexts(): Promise<string[]> {
    const texts = await this.accountingSubNavLinks.allInnerTexts();
    return texts.map((t) => t.trim());
  }

  async isSubTabActive(subTabLocator: Locator): Promise<boolean> {
    const ariaCurrent = await subTabLocator.getAttribute('aria-current');
    const className = await subTabLocator.getAttribute('class');
    return ariaCurrent === 'page' || (className ? className.includes('bg-blue-900') : false);
  }

  async reloadPage(): Promise<void> {
    await this.page.reload({ waitUntil: 'domcontentloaded' });
  }

  async goBack(): Promise<void> {
    await this.page.goBack();
  }

  async goForward(): Promise<void> {
    await this.page.goForward();
  }
}
