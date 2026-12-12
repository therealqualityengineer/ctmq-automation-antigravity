import { test, expect } from '../../fixtures/customFixtures';
import { reportsNavData } from '../../test-data/reportsNavData';

test.describe('CTMQ-88 - Reports Primary Navigation Tab', { tag: ['@module:reports'] }, () => {
  test('TC-01 - Reports tab placement next to Client, styling parity, and global chrome preservation', async ({
    authenticatedNavigationPage,
  }) => {
    await expect(authenticatedNavigationPage.clientLink).toBeVisible();
    await expect(authenticatedNavigationPage.reportsLink).toBeVisible();
    await expect(authenticatedNavigationPage.adminLink).toBeVisible();

    const tabNames = await authenticatedNavigationPage.getPrimaryTabNames();
    const homeIdx = tabNames.indexOf(reportsNavData.tabs.home);
    const ordersIdx = tabNames.indexOf(reportsNavData.tabs.orders);
    const longTermIdx = tabNames.indexOf(reportsNavData.tabs.longTerm);
    const tempIdx = tabNames.indexOf(reportsNavData.tabs.temp);
    const clientIdx = tabNames.indexOf(reportsNavData.tabs.client);
    const reportsIdx = tabNames.indexOf(reportsNavData.tabs.reports);
    const adminIdx = tabNames.indexOf(reportsNavData.tabs.admin);

    // Exact expected positional order: Home | Orders | Long Term | Temp | Client | Reports | Admin
    expect(homeIdx).toBe(0);
    expect(ordersIdx).toBe(homeIdx + 1);
    expect(longTermIdx).toBe(ordersIdx + 1);
    expect(tempIdx).toBe(longTermIdx + 1);
    expect(clientIdx).toBe(tempIdx + 1);
    expect(reportsIdx).toBe(clientIdx + 1);
    expect(adminIdx).toBeGreaterThan(reportsIdx);
    expect(adminIdx).toBe(tabNames.length - 1);

    // Verify inactive Reports tab matches Client tab styling and computed typography/spacing
    const clientStyles = await authenticatedNavigationPage.getElementComputedStyles(
      authenticatedNavigationPage.clientLink,
      reportsNavData.computedStyleProps
    );
    const reportsStyles = await authenticatedNavigationPage.getElementComputedStyles(
      authenticatedNavigationPage.reportsLink,
      reportsNavData.computedStyleProps
    );
    expect(reportsStyles).toEqual(clientStyles);

    const reportsInactiveClasses = await authenticatedNavigationPage.getElementClassName(
      authenticatedNavigationPage.reportsLink
    );
    for (const cls of reportsNavData.styles.inactiveHoverClasses) {
      expect(reportsInactiveClasses).toContain(cls);
    }

    // Verify global shell chrome preserved and no left sidebar exists
    await expect(authenticatedNavigationPage.headerLogo).toBeVisible();
    await expect(authenticatedNavigationPage.userIdentity).toBeVisible();
    await expect(authenticatedNavigationPage.logoutButton).toBeVisible();
    const shellClasses = await authenticatedNavigationPage.getElementClassName(
      authenticatedNavigationPage.appShellRoot
    );
    expect(shellClasses).toContain(reportsNavData.styles.selectNoneClass);
    await expect(authenticatedNavigationPage.leftSidebar).toHaveCount(0);
  });

  test('TC-02 & TC-05 - Clicking Reports navigates to /reports with exclusive active state, shell content, and AdminSubNav isolation', async ({
    authenticatedNavigationPage,
    adminPage,
    page,
  }) => {
    await authenticatedNavigationPage.clickClient();
    await expect(page).toHaveURL(reportsNavData.urls.clientPattern);
    await expect
      .poll(() => authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.clientLink))
      .toBe(true);

    await authenticatedNavigationPage.clickReports();
    await expect(page).toHaveURL(reportsNavData.urls.reportsPattern);

    // Reports tab is active with standard styling; previous tab (Client) and Admin are inactive
    await expect
      .poll(() => authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.reportsLink))
      .toBe(true);
    await expect
      .poll(() => authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.clientLink))
      .toBe(false);
    await expect
      .poll(() => authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.adminLink))
      .toBe(false);

    const reportsActiveClasses = await authenticatedNavigationPage.getElementClassName(
      authenticatedNavigationPage.reportsLink
    );
    for (const cls of reportsNavData.styles.activeClasses) {
      expect(reportsActiveClasses).toContain(cls);
    }

    // Main content renders inside AppShell without report filters, tables, forms, or charts
    await expect(authenticatedNavigationPage.mainContent).toBeVisible();
    await expect(authenticatedNavigationPage.mainReportWidgets).toHaveCount(0);

    // AdminSubNav remains hidden on /reports and appears only under /admin
    await expect(adminPage.adminSubNav).toBeHidden();

    await authenticatedNavigationPage.clickAdmin();
    await expect(page).toHaveURL(reportsNavData.urls.adminPattern);
    await expect(adminPage.adminSubNav).toBeVisible();
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.adminLink)).toBe(true);
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.reportsLink)).toBe(false);
  });

  test('TC-03 - Direct /reports URL navigation, page reload, and browser back/forward preserve route and active tab', async ({
    authenticatedNavigationPage,
    adminPage,
    page,
  }) => {
    await authenticatedNavigationPage.gotoReports();
    await expect(page).toHaveURL(reportsNavData.urls.reportsPattern);
    await expect(authenticatedNavigationPage.mainContent).toBeVisible();
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.reportsLink)).toBe(true);
    await expect(adminPage.adminSubNav).toBeHidden();

    await authenticatedNavigationPage.reloadPage();
    await expect(page).toHaveURL(reportsNavData.urls.reportsPattern);
    await expect(authenticatedNavigationPage.mainContent).toBeVisible();
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.reportsLink)).toBe(true);
    await expect(adminPage.adminSubNav).toBeHidden();

    // Navigate to Admin and verify Back / Forward transitions cleanly toggle active tab and AdminSubNav
    await authenticatedNavigationPage.clickAdmin();
    await expect(page).toHaveURL(reportsNavData.urls.adminPattern);
    await expect(adminPage.adminSubNav).toBeVisible();

    await authenticatedNavigationPage.goBack();
    await expect(page).toHaveURL(reportsNavData.urls.reportsPattern);
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.reportsLink)).toBe(true);
    await expect(adminPage.adminSubNav).toBeHidden();

    await authenticatedNavigationPage.goForward();
    await expect(page).toHaveURL(reportsNavData.urls.adminPattern);
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.adminLink)).toBe(true);
    await expect(adminPage.adminSubNav).toBeVisible();
  });

  test('TC-04 - Unauthenticated direct access to /reports redirects to /login', async ({
    navigationPage,
    page,
  }) => {
    await navigationPage.gotoReports();
    await expect(page).toHaveURL(reportsNavData.urls.loginPattern);
    await expect(navigationPage.reportsLink).toBeHidden();
  });
});
