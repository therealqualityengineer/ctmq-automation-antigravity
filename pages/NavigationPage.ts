import { Page, Locator } from '@playwright/test';
import { BasePage } from './BasePage';

export class NavigationPage extends BasePage {
  readonly navContainer: Locator;
  readonly appShellRoot: Locator;
  readonly homeLink: Locator;
  readonly ordersLink: Locator;
  readonly longTermLink: Locator;
  readonly tempLink: Locator;
  readonly clientLink: Locator;
  readonly reportsLink: Locator;
  readonly accountingLink: Locator;
  readonly adminLink: Locator;
  readonly headerLogo: Locator;
  readonly logoutButton: Locator;
  readonly userIdentity: Locator;
  readonly pageHeading: Locator;
  readonly mainContent: Locator;
  readonly mainReportWidgets: Locator;
  readonly leftSidebar: Locator;

  constructor(page: Page) {
    super(page);
    this.navContainer = page.locator('div.flex.gap-2.px-4, nav').first();
    this.appShellRoot = page.locator('div.min-h-screen').first();
    this.homeLink = page.getByRole('link', { name: 'Home', exact: true });
    this.ordersLink = page.getByRole('link', { name: 'Orders', exact: true });
    this.longTermLink = page.getByRole('link', { name: 'Long Term', exact: true });
    this.tempLink = page.getByRole('link', { name: 'Temp', exact: true });
    this.clientLink = page.getByRole('link', { name: 'Client', exact: true });
    this.reportsLink = page.getByRole('link', { name: 'Reports', exact: true });
    this.accountingLink = page.getByRole('link', { name: 'Accounting', exact: true });
    this.adminLink = page.getByRole('link', { name: 'Admin', exact: true });
    this.headerLogo = page.getByAltText('CTMQ — Contractor & Talent Management');
    this.logoutButton = page.getByRole('button', { name: /Logout/i });
    this.userIdentity = page.locator('header span').first();
    this.pageHeading = page.locator('h1').first();
    this.mainContent = page.locator('main').first();
    this.mainReportWidgets = page.locator('main table, main form, main input, main select, main canvas');
    this.leftSidebar = page.locator('aside, [role="navigation"].sidebar');
  }

  async gotoHome(): Promise<void> {
    await this.navigate('/');
  }

  async gotoOrders(): Promise<void> {
    await this.navigate('/orders');
  }

  async gotoLongTerm(): Promise<void> {
    await this.navigate('/long-term');
  }

  async gotoTemp(): Promise<void> {
    await this.navigate('/temp');
  }

  async gotoClient(): Promise<void> {
    await this.navigate('/client');
  }

  async gotoReports(): Promise<void> {
    await this.navigate('/reports');
  }

  async gotoAccounting(): Promise<void> {
    await this.navigate('/accounting');
  }

  async gotoAdmin(): Promise<void> {
    await this.navigate('/admin');
  }

  async gotoAdminUsers(): Promise<void> {
    await this.navigate('/admin/users');
  }

  async clickHome(): Promise<void> {
    await this.homeLink.click();
  }

  async clickOrders(): Promise<void> {
    await this.ordersLink.click();
  }

  async clickLongTerm(): Promise<void> {
    await this.longTermLink.click();
  }

  getPrimaryTabLink(name: string): Locator {
    return this.page.getByRole('link', { name, exact: true });
  }

  async clickPrimaryTab(name: string): Promise<void> {
    await this.getPrimaryTabLink(name).click();
  }

  async clickTemp(): Promise<void> {
    await this.tempLink.click();
  }

  async clickClient(): Promise<void> {
    await this.clientLink.click();
  }

  async clickReports(): Promise<void> {
    await this.reportsLink.click();
  }

  async clickAccounting(): Promise<void> {
    await this.accountingLink.click();
  }

  async clickAdmin(): Promise<void> {
    await this.adminLink.click();
  }

  async clickLogout(): Promise<void> {
    await this.logoutButton.click();
  }

  async getPrimaryTabNames(): Promise<string[]> {
    const links = this.navContainer.locator('a');
    const count = await links.count();
    const names: string[] = [];
    for (let i = 0; i < count; i++) {
      const text = await links.nth(i).innerText();
      names.push(text.trim());
    }
    return names;
  }

  async isTabActive(tabLocator: Locator): Promise<boolean> {
    const ariaCurrent = await tabLocator.getAttribute('aria-current');
    const className = await tabLocator.getAttribute('class');
    return ariaCurrent === 'page' || (className ? className.includes('border-blue-900') : false);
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
