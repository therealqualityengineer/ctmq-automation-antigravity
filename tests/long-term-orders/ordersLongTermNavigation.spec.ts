import { test, expect } from '../../fixtures/customFixtures';
import { ordersNavData } from '../../test-data/ordersNavData';

test.describe('CTMQ-85 - Orders and Long Term Primary Navigation Tabs', { tag: ['@regression', '@CTMQ-85', '@module:long-term'] }, () => {
  test('TC-01 - Primary navigation tab order, styling parity, and global chrome preservation', { tag: '@smoke' }, async ({
    authenticatedNavigationPage,
  }) => {
    await expect(authenticatedNavigationPage.homeLink).toBeVisible();
    await expect(authenticatedNavigationPage.ordersLink).toBeVisible();
    await expect(authenticatedNavigationPage.longTermLink).toBeVisible();
    await expect(authenticatedNavigationPage.tempLink).toBeVisible();
    await expect(authenticatedNavigationPage.clientLink).toBeVisible();
    await expect(authenticatedNavigationPage.adminLink).toBeVisible();

    const tabNames = await authenticatedNavigationPage.getPrimaryTabNames();
    const homeIdx = tabNames.indexOf(ordersNavData.tabs.home);
    const ordersIdx = tabNames.indexOf(ordersNavData.tabs.orders);
    const longTermIdx = tabNames.indexOf(ordersNavData.tabs.longTerm);
    const tempIdx = tabNames.indexOf(ordersNavData.tabs.temp);
    const clientIdx = tabNames.indexOf(ordersNavData.tabs.client);
    const adminIdx = tabNames.indexOf(ordersNavData.tabs.admin);

    // Orders immediately after Home, Long Term immediately after Orders, followed by Temp, Client, ..., Admin
    expect(homeIdx).toBe(0);
    expect(ordersIdx).toBe(homeIdx + 1);
    expect(longTermIdx).toBe(ordersIdx + 1);
    expect(tempIdx).toBe(longTermIdx + 1);
    expect(clientIdx).toBe(tempIdx + 1);
    expect(adminIdx).toBeGreaterThan(clientIdx);

    // Verify styling parity of new inactive tabs against existing Temp tab
    const tempStyles = await authenticatedNavigationPage.getElementComputedStyles(
      authenticatedNavigationPage.tempLink,
      ['fontSize', 'fontWeight', 'paddingLeft', 'paddingRight', 'borderBottomWidth']
    );
    for (const tabCase of ordersNavData.newTabs) {
      const tabLink = authenticatedNavigationPage.getPrimaryTabLink(tabCase.name);
      const tabClasses = await authenticatedNavigationPage.getElementClassName(tabLink);
      for (const cls of ordersNavData.styles.inactiveHoverClasses) {
        expect(tabClasses).toContain(cls);
      }
      const tabStyles = await authenticatedNavigationPage.getElementComputedStyles(tabLink, [
        'fontSize',
        'fontWeight',
        'paddingLeft',
        'paddingRight',
        'borderBottomWidth',
      ]);
      expect(tabStyles).toEqual(tempStyles);
    }

    // Verify global header chrome, select-none shell behavior, and absence of left sidebar
    await expect(authenticatedNavigationPage.headerLogo).toBeVisible();
    await expect(authenticatedNavigationPage.userIdentity).toBeVisible();
    await expect(authenticatedNavigationPage.logoutButton).toBeVisible();
    await expect(authenticatedNavigationPage.leftSidebar).toHaveCount(0);
    const shellClass = await authenticatedNavigationPage.getElementClassName(
      authenticatedNavigationPage.appShellRoot
    );
    expect(shellClass).toContain(ordersNavData.styles.selectNoneClass);
  });

  test('TC-02 & TC-05 - Orders and Long Term navigation, exclusive active styling, headings, and AdminSubNav isolation', { tag: '@smoke' }, async ({
    authenticatedNavigationPage,
    adminPage,
    page,
  }) => {
    // Confirm AdminSubNav appears on /admin before switching to Orders & Long Term
    await authenticatedNavigationPage.clickAdmin();
    await expect(adminPage.adminSubNav).toBeVisible();

    for (const tabCase of ordersNavData.newTabs) {
      const targetTab = authenticatedNavigationPage.getPrimaryTabLink(tabCase.name);
      await authenticatedNavigationPage.clickPrimaryTab(tabCase.name);
      await expect(page).toHaveURL(tabCase.urlPattern);

      // Verify standard page heading inside AppShell
      await expect(authenticatedNavigationPage.pageHeading).toBeVisible();
      await expect(authenticatedNavigationPage.pageHeading).toHaveText(tabCase.expectedHeading);
      const headingClasses = await authenticatedNavigationPage.getElementClassName(
        authenticatedNavigationPage.pageHeading
      );
      for (const cls of ordersNavData.styles.headingClasses) {
        expect(headingClasses).toContain(cls);
      }

      // Verify active tab highlight classes and exclusivity
      expect(await authenticatedNavigationPage.isTabActive(targetTab)).toBe(true);
      const activeClasses = await authenticatedNavigationPage.getElementClassName(targetTab);
      for (const cls of ordersNavData.styles.activeClasses) {
        expect(activeClasses).toContain(cls);
      }
      for (const siblingName of Object.values(ordersNavData.tabs).filter((n) => n !== tabCase.name)) {
        const siblingTab = authenticatedNavigationPage.getPrimaryTabLink(siblingName);
        expect(await authenticatedNavigationPage.isTabActive(siblingTab)).toBe(false);
      }

      // Verify AdminSubNav remains hidden on /orders and /long-term
      await expect(adminPage.adminSubNav).toBeHidden();
    }
  });

  test('TC-03 - Direct URL navigation, page reload, and browser back/forward preserve route and active tab', async ({
    authenticatedNavigationPage,
    page,
  }) => {
    // Direct URL + reload on /orders
    await authenticatedNavigationPage.gotoOrders();
    await expect(page).toHaveURL(ordersNavData.newTabs[0].urlPattern);
    await expect(authenticatedNavigationPage.pageHeading).toHaveText(ordersNavData.newTabs[0].expectedHeading);
    await authenticatedNavigationPage.reloadPage();
    await expect(page).toHaveURL(ordersNavData.newTabs[0].urlPattern);
    await expect(authenticatedNavigationPage.pageHeading).toHaveText(ordersNavData.newTabs[0].expectedHeading);
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.ordersLink)).toBe(true);

    // Direct URL + reload on /long-term
    await authenticatedNavigationPage.gotoLongTerm();
    await expect(page).toHaveURL(ordersNavData.newTabs[1].urlPattern);
    await expect(authenticatedNavigationPage.pageHeading).toHaveText(ordersNavData.newTabs[1].expectedHeading);
    await authenticatedNavigationPage.reloadPage();
    await expect(page).toHaveURL(ordersNavData.newTabs[1].urlPattern);
    await expect(authenticatedNavigationPage.pageHeading).toHaveText(ordersNavData.newTabs[1].expectedHeading);
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.longTermLink)).toBe(true);

    // Browser Back -> /orders
    await authenticatedNavigationPage.goBack();
    await expect(page).toHaveURL(ordersNavData.newTabs[0].urlPattern);
    await expect(authenticatedNavigationPage.pageHeading).toHaveText(ordersNavData.newTabs[0].expectedHeading);
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.ordersLink)).toBe(true);

    // Browser Forward -> /long-term
    await authenticatedNavigationPage.goForward();
    await expect(page).toHaveURL(ordersNavData.newTabs[1].urlPattern);
    await expect(authenticatedNavigationPage.pageHeading).toHaveText(ordersNavData.newTabs[1].expectedHeading);
    expect(await authenticatedNavigationPage.isTabActive(authenticatedNavigationPage.longTermLink)).toBe(true);
  });

  test('TC-04 - Unauthenticated direct access to /orders and /long-term redirects to /login', async ({
    navigationPage,
    page,
  }) => {
    for (const tabCase of ordersNavData.newTabs) {
      await navigationPage.navigate(tabCase.route);
      await expect(page).toHaveURL(ordersNavData.urls.loginPattern);
      await expect(navigationPage.ordersLink).toBeHidden();
      await expect(navigationPage.longTermLink).toBeHidden();
    }
  });
});
