import { test, expect } from '../../fixtures/customFixtures';
import { accountingNavData } from '../../test-data/accountingNavData';

test.describe(
  'CTMQ-130 - Accounting Primary Tab, Submenu & Landing Page Cards',
  { tag: ['@regression', '@CTMQ-130', '@module:accounting'] },
  () => {
    test('TC-01 & TC-02 - Accounting primary tab placement, style parity, landing page cards, and conditional AccountingSubNav', async ({
      authenticatedNavigationPage,
      accountingPage,
      adminPage,
      page,
    }) => {
      // TC-01: Verify Accounting tab sits strictly right of Reports and left of Admin with identical tab styling
      await expect(authenticatedNavigationPage.accountingLink).toBeVisible();
      await expect(authenticatedNavigationPage.accountingLink).toHaveAttribute(
        'href',
        accountingNavData.urls.accounting
      );

      const tabNames = await authenticatedNavigationPage.getPrimaryTabNames();
      const homeIdx = tabNames.indexOf(accountingNavData.tabs.home);
      const ordersIdx = tabNames.indexOf(accountingNavData.tabs.orders);
      const longTermIdx = tabNames.indexOf(accountingNavData.tabs.longTerm);
      const tempIdx = tabNames.indexOf(accountingNavData.tabs.temp);
      const clientIdx = tabNames.indexOf(accountingNavData.tabs.client);
      const reportsIdx = tabNames.indexOf(accountingNavData.tabs.reports);
      const accountingIdx = tabNames.indexOf(accountingNavData.tabs.accounting);
      const adminIdx = tabNames.indexOf(accountingNavData.tabs.admin);

      expect(homeIdx).toBe(0);
      expect(ordersIdx).toBe(homeIdx + 1);
      expect(longTermIdx).toBe(ordersIdx + 1);
      expect(tempIdx).toBe(longTermIdx + 1);
      expect(clientIdx).toBe(tempIdx + 1);
      expect(reportsIdx).toBe(clientIdx + 1);
      expect(accountingIdx).toBe(reportsIdx + 1);
      expect(adminIdx).toBe(accountingIdx + 1);

      const reportsStyles = await authenticatedNavigationPage.getElementComputedStyles(
        authenticatedNavigationPage.reportsLink,
        accountingNavData.computedStyleProps
      );
      const accountingStyles = await authenticatedNavigationPage.getElementComputedStyles(
        authenticatedNavigationPage.accountingLink,
        accountingNavData.computedStyleProps
      );
      expect(accountingStyles).toEqual(reportsStyles);

      // Shell chrome & no-sidebar check
      await expect(authenticatedNavigationPage.headerLogo).toBeVisible();
      await expect(authenticatedNavigationPage.logoutButton).toBeVisible();
      await expect(authenticatedNavigationPage.leftSidebar).toHaveCount(0);
      const shellClass = await authenticatedNavigationPage.getElementClassName(
        authenticatedNavigationPage.appShellRoot
      );
      // CTMQ-145 removed global `select-none` so users can select and copy text across CTMQ
      expect(shellClass).not.toContain(accountingNavData.styles.shellSelectNoneClass);

      // Capture Admin General Settings card computed styles for parity check
      await authenticatedNavigationPage.clickAdmin();
      await expect(page).toHaveURL(accountingNavData.urls.adminPattern);
      const adminCardStyles = await adminPage.getElementComputedStyles(
        adminPage.generalSettingsCard,
        accountingNavData.styles.cardParityProps
      );
      const adminHeaderStyles = await adminPage.getElementComputedStyles(
        adminPage.generalSettingsHeader,
        accountingNavData.styles.headerParityProps
      );

      // TC-02: Click Accounting tab -> /accounting
      await authenticatedNavigationPage.clickAccounting();
      await expect(page).toHaveURL(accountingNavData.urls.accountingPattern);
      await expect(authenticatedNavigationPage.accountingLink).toHaveAttribute('aria-current', 'page');
      await expect(authenticatedNavigationPage.accountingLink).toHaveClass(
        accountingNavData.styles.primaryTabActivePattern
      );
      await expect(authenticatedNavigationPage.reportsLink).not.toHaveAttribute('aria-current', 'page');
      await expect(authenticatedNavigationPage.adminLink).not.toHaveAttribute('aria-current', 'page');

      // Conditional horizontal AccountingSubNav shows only Timecard & Invoicing (AdminSubNav hidden)
      await expect(accountingPage.accountingSubNav).toBeVisible();
      expect(await accountingPage.getSubNavLinkTexts()).toEqual(accountingNavData.subTabs.expectedOrder);
      await expect(accountingPage.timecardSubTab).toHaveAttribute('href', accountingNavData.urls.timecards);
      await expect(accountingPage.invoicingSubTab).toHaveAttribute('href', accountingNavData.urls.invoicing);
      await expect(adminPage.userManagerSubTab).toBeHidden();

      // Responsive grid + TIMECARDS and INVOICING category cards
      const gridClass = await accountingPage.getElementClassName(accountingPage.accountingCardsGrid);
      for (const token of accountingNavData.styles.gridClassTokens) {
        expect(gridClass).toContain(token);
      }

      await expect(accountingPage.timecardsCard).toBeVisible();
      await expect(accountingPage.timecardsCardHeader).toHaveText(accountingNavData.cards.timecardsHeaderPattern);
      await expect(accountingPage.timecardsSubsectionHeading).toBeVisible();
      await expect(accountingPage.viewEditTimeCardsLink).toBeVisible();
      await expect(accountingPage.viewEditTimeCardsLink).toHaveAttribute('href', accountingNavData.urls.timecards);

      await expect(accountingPage.invoicingCard).toBeVisible();
      await expect(accountingPage.invoicingCardHeader).toHaveText(accountingNavData.cards.invoicingHeaderText);
      await expect(accountingPage.invoicingSubsectionHeading).toBeVisible();
      await expect(accountingPage.viewPrintInvoicesLink).toBeVisible();
      await expect(accountingPage.viewPrintInvoicesLink).toHaveAttribute('href', accountingNavData.urls.invoicing);

      // Verify AdminPage computed style parity on Accounting category cards
      const invoicingCardStyles = await accountingPage.getElementComputedStyles(
        accountingPage.invoicingCard,
        accountingNavData.styles.cardParityProps
      );
      const invoicingHeaderStyles = await accountingPage.getElementComputedStyles(
        accountingPage.invoicingCardHeader,
        accountingNavData.styles.headerParityProps
      );
      expect(invoicingCardStyles).toEqual(adminCardStyles);
      expect(invoicingHeaderStyles).toEqual(adminHeaderStyles);
      await expect(authenticatedNavigationPage.leftSidebar).toHaveCount(0);
    });

    test('TC-03 - Timecard and Invoicing navigation via landing cards, subtabs, active highlights, and Back to Accounting return', async ({
      authenticatedAccountingPage,
      navigationPage,
      adminPage,
      page,
    }) => {
      // Navigate via View/Edit Time Cards card link
      await authenticatedAccountingPage.clickViewEditTimeCards();
      await expect(page).toHaveURL(accountingNavData.urls.timecardsPattern);
      await expect(navigationPage.accountingLink).toHaveAttribute('aria-current', 'page');
      await expect(authenticatedAccountingPage.timecardSubTab).toHaveAttribute('aria-current', 'page');
      await expect(authenticatedAccountingPage.timecardSubTab).toHaveClass(accountingNavData.styles.subTabActivePattern);
      await expect(authenticatedAccountingPage.invoicingSubTab).not.toHaveAttribute('aria-current', 'page');
      await expect(adminPage.userManagerSubTab).toBeHidden();
      await expect(authenticatedAccountingPage.pageHeading).toBeVisible();
      await expect(authenticatedAccountingPage.backToAccountingLink).toBeVisible();
      await expect(authenticatedAccountingPage.backToAccountingLink).toHaveText(
        accountingNavData.childPages.backLinkText
      );

      // Return via ← Back to Accounting
      await authenticatedAccountingPage.clickBackToAccounting();
      await expect(page).toHaveURL(accountingNavData.urls.accountingPattern);
      await expect(authenticatedAccountingPage.invoicingCard).toBeVisible();

      // Navigate via View/Print Invoices card link
      await authenticatedAccountingPage.clickViewPrintInvoices();
      await expect(page).toHaveURL(accountingNavData.urls.invoicingPattern);
      await expect(navigationPage.accountingLink).toHaveAttribute('aria-current', 'page');
      await expect(authenticatedAccountingPage.invoicingSubTab).toHaveAttribute('aria-current', 'page');
      await expect(authenticatedAccountingPage.invoicingSubTab).toHaveClass(
        accountingNavData.styles.subTabActivePattern
      );
      await expect(authenticatedAccountingPage.timecardSubTab).not.toHaveAttribute('aria-current', 'page');
      await expect(authenticatedAccountingPage.pageHeading).toHaveText(accountingNavData.childPages.invoicingHeading);
      await expect(authenticatedAccountingPage.invoicingPlaceholderText).toHaveText(
        accountingNavData.childPages.invoicingPlaceholderBody
      );
      await expect(authenticatedAccountingPage.mainInteractiveWidgets).toHaveCount(0);
      await expect(authenticatedAccountingPage.backToAccountingLink).toBeVisible();

      // Return via ← Back to Accounting
      await authenticatedAccountingPage.clickBackToAccounting();
      await expect(page).toHaveURL(accountingNavData.urls.accountingPattern);

      // Navigate directly via horizontal AccountingSubNav subtabs and toggle active state
      await authenticatedAccountingPage.clickTimecardSubTab();
      await expect(page).toHaveURL(accountingNavData.urls.timecardsPattern);
      await expect(authenticatedAccountingPage.timecardSubTab).toHaveAttribute('aria-current', 'page');
      await expect(authenticatedAccountingPage.timecardSubTab).toHaveClass(accountingNavData.styles.subTabActivePattern);
      await expect(authenticatedAccountingPage.invoicingSubTab).not.toHaveAttribute('aria-current', 'page');

      await authenticatedAccountingPage.clickInvoicingSubTab();
      await expect(page).toHaveURL(accountingNavData.urls.invoicingPattern);
      await expect(authenticatedAccountingPage.invoicingSubTab).toHaveAttribute('aria-current', 'page');
      await expect(authenticatedAccountingPage.invoicingSubTab).toHaveClass(
        accountingNavData.styles.subTabActivePattern
      );
      await expect(authenticatedAccountingPage.timecardSubTab).not.toHaveAttribute('aria-current', 'page');
    });

    test('TC-04 - Direct URL navigation, full page reload, browser back/forward, and conditional submenu isolation', async ({
      authenticatedAccountingPage,
      navigationPage,
      adminPage,
      page,
    }) => {
      // Loop across all 3 Accounting routes: direct navigation + full page reload
      for (const route of accountingNavData.reloadRoutes) {
        await authenticatedAccountingPage.gotoRoute(route.path);
        await expect(page).toHaveURL(route.urlPattern);
        await authenticatedAccountingPage.reloadPage();
        await expect(page).toHaveURL(route.urlPattern);
        await expect(navigationPage.accountingLink).toHaveAttribute('aria-current', 'page');
        await expect(authenticatedAccountingPage.accountingSubNav).toBeVisible();
        await expect(adminPage.userManagerSubTab).toBeHidden();

        if (route.activeSubTab === 'timecard') {
          await expect(authenticatedAccountingPage.timecardSubTab).toHaveAttribute('aria-current', 'page');
          await expect(authenticatedAccountingPage.timecardSubTab).toHaveClass(
            accountingNavData.styles.subTabActivePattern
          );
          await expect(authenticatedAccountingPage.invoicingSubTab).not.toHaveAttribute('aria-current', 'page');
        } else if (route.activeSubTab === 'invoicing') {
          await expect(authenticatedAccountingPage.invoicingSubTab).toHaveAttribute('aria-current', 'page');
          await expect(authenticatedAccountingPage.invoicingSubTab).toHaveClass(
            accountingNavData.styles.subTabActivePattern
          );
          await expect(authenticatedAccountingPage.timecardSubTab).not.toHaveAttribute('aria-current', 'page');
        }
      }

      // Cross-module submenu isolation: /accounting/timecards -> /admin -> /reports -> Back -> Back -> Forward
      await authenticatedAccountingPage.gotoTimecards();
      await expect(authenticatedAccountingPage.accountingSubNav).toBeVisible();

      await navigationPage.clickAdmin();
      await expect(page).toHaveURL(accountingNavData.urls.adminPattern);
      await expect(authenticatedAccountingPage.accountingSubNav).toBeHidden();
      await expect(adminPage.userManagerSubTab).toBeVisible();

      await navigationPage.clickReports();
      await expect(page).toHaveURL(accountingNavData.urls.reportsPattern);
      await expect(authenticatedAccountingPage.accountingSubNav).toBeHidden();
      await expect(adminPage.userManagerSubTab).toBeHidden();

      await authenticatedAccountingPage.goBack();
      await expect(page).toHaveURL(accountingNavData.urls.adminPattern);
      await expect(adminPage.userManagerSubTab).toBeVisible();
      await expect(authenticatedAccountingPage.accountingSubNav).toBeHidden();

      await authenticatedAccountingPage.goBack();
      await expect(page).toHaveURL(accountingNavData.urls.timecardsPattern);
      await expect(authenticatedAccountingPage.accountingSubNav).toBeVisible();
      await expect(navigationPage.accountingLink).toHaveAttribute('aria-current', 'page');
      await expect(authenticatedAccountingPage.timecardSubTab).toHaveAttribute('aria-current', 'page');
      await expect(authenticatedAccountingPage.timecardSubTab).toHaveClass(accountingNavData.styles.subTabActivePattern);

      await authenticatedAccountingPage.goForward();
      await expect(page).toHaveURL(accountingNavData.urls.adminPattern);
      await expect(adminPage.userManagerSubTab).toBeVisible();
    });

    test('TC-05 - Unauthenticated direct access to all /accounting* routes redirects to /login', async ({
      accountingPage,
      navigationPage,
      page,
    }) => {
      for (const route of accountingNavData.protectedRoutes) {
        await accountingPage.gotoRoute(route);
        await expect(page).toHaveURL(accountingNavData.urls.loginPattern);
        await expect(navigationPage.accountingLink).toBeHidden();
        await expect(accountingPage.accountingSubNav).toBeHidden();
      }
    });
  }
);
