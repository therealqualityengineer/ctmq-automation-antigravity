import { test, expect } from '../../fixtures/customFixtures';
import { tempProfileReportData } from '../../test-data/tempProfileReportData';

test.describe('CTMQ-89 - Reports Temp Profile Link & Placeholder Route', { tag: ['@module:reports'] }, () => {
  test('TC-01 - Reports landing page renders AdminPage-styled category card with exclusive Temp Profile link and no report widgets', async ({
    authenticatedReportsPage,
    adminPage,
    navigationPage,
    page,
  }) => {
    await expect(page).toHaveURL(tempProfileReportData.urls.reportsPattern);
    await expect(authenticatedReportsPage.tempReportsCard).toBeVisible();
    await expect(authenticatedReportsPage.tempReportsHeader).toHaveText(tempProfileReportData.card.headerText);
    await expect(authenticatedReportsPage.tempSubsectionHeading).toHaveText(
      tempProfileReportData.card.subsectionHeading
    );
    await expect(authenticatedReportsPage.tempProfileLink).toBeVisible();
    await expect(authenticatedReportsPage.tempProfileLink).toHaveText(tempProfileReportData.card.tempProfileLinkText);
    await expect(authenticatedReportsPage.tempProfileLink).toHaveAttribute(
      'href',
      tempProfileReportData.urls.tempProfile
    );

    // Strictly only the Temp Profile link exists (no extra report links, report widgets, or left sidebar)
    const reportLinks = await authenticatedReportsPage.getReportCardLinkTexts();
    expect(reportLinks).toEqual(tempProfileReportData.card.expectedLinkTexts);
    await expect(authenticatedReportsPage.mainInteractiveWidgets).toHaveCount(0);
    await expect(navigationPage.leftSidebar).toHaveCount(0);

    // Verify Tailwind class tokens and capture computed styles for AdminPage parity comparison
    const reportsCardClass = await authenticatedReportsPage.getElementClassName(
      authenticatedReportsPage.tempReportsCard
    );
    const reportsHeaderClass = await authenticatedReportsPage.getElementClassName(
      authenticatedReportsPage.tempReportsHeader
    );
    const reportsLinkClass = await authenticatedReportsPage.getElementClassName(
      authenticatedReportsPage.tempProfileLink
    );

    for (const token of tempProfileReportData.styles.cardClassTokens) {
      expect(reportsCardClass).toContain(token);
    }
    for (const token of tempProfileReportData.styles.headerClassTokens) {
      expect(reportsHeaderClass).toContain(token);
    }
    for (const token of tempProfileReportData.styles.linkClassTokens) {
      expect(reportsLinkClass).toContain(token);
    }

    const reportsCardStyles = await authenticatedReportsPage.getElementComputedStyles(
      authenticatedReportsPage.tempReportsCard,
      tempProfileReportData.styles.cardParityProps
    );
    const reportsHeaderStyles = await authenticatedReportsPage.getElementComputedStyles(
      authenticatedReportsPage.tempReportsHeader,
      tempProfileReportData.styles.headerParityProps
    );
    const reportsLinkStyles = await authenticatedReportsPage.getElementComputedStyles(
      authenticatedReportsPage.tempProfileLink,
      tempProfileReportData.styles.linkParityProps
    );

    // Compare computed styling against AdminPage General Settings card
    await navigationPage.clickAdmin();
    await expect(page).toHaveURL(tempProfileReportData.urls.adminPattern);
    await expect(adminPage.generalSettingsCard).toBeVisible();

    const adminCardStyles = await adminPage.getElementComputedStyles(
      adminPage.generalSettingsCard,
      tempProfileReportData.styles.cardParityProps
    );
    const adminHeaderStyles = await adminPage.getElementComputedStyles(
      adminPage.generalSettingsHeader,
      tempProfileReportData.styles.headerParityProps
    );
    const adminLinkStyles = await adminPage.getElementComputedStyles(
      adminPage.generalSettingLinks.first(),
      tempProfileReportData.styles.linkParityProps
    );

    expect(reportsCardStyles).toEqual(adminCardStyles);
    expect(reportsHeaderStyles).toEqual(adminHeaderStyles);
    expect(reportsLinkStyles).toEqual(adminLinkStyles);
  });

  test('TC-02 - Clicking Temp Profile renders minimal placeholder page, keeps Reports tab exclusively active, hides AdminSubNav, and returns to Reports', async ({
    authenticatedReportsPage,
    navigationPage,
    adminPage,
    page,
  }) => {
    await authenticatedReportsPage.clickTempProfileLink();
    await expect(page).toHaveURL(tempProfileReportData.urls.tempProfilePattern);

    // Minimal placeholder heading, body, and back link inside AppShell
    await expect(authenticatedReportsPage.tempProfileHeading).toBeVisible();
    await expect(authenticatedReportsPage.tempProfileHeading).toHaveText(tempProfileReportData.placeholder.heading);
    const headingClass = await authenticatedReportsPage.getElementClassName(
      authenticatedReportsPage.tempProfileHeading
    );
    for (const token of tempProfileReportData.styles.headingClasses) {
      expect(headingClass).toContain(token);
    }
    await expect(authenticatedReportsPage.tempProfilePlaceholderText).toHaveText(
      tempProfileReportData.placeholder.bodyText
    );
    await expect(authenticatedReportsPage.backToReportsLink).toBeVisible();
    await expect(authenticatedReportsPage.backToReportsLink).toHaveAttribute('href', tempProfileReportData.urls.reports);

    // No filters, tables, forms, export buttons, or left sidebar
    await expect(authenticatedReportsPage.mainInteractiveWidgets).toHaveCount(0);
    await expect(navigationPage.leftSidebar).toHaveCount(0);

    // Reports primary tab stays exclusively highlighted as active and AdminSubNav remains hidden
    await expect(navigationPage.reportsLink).toHaveAttribute('aria-current', 'page');
    const reportsTabClass = await navigationPage.getElementClassName(navigationPage.reportsLink);
    for (const token of tempProfileReportData.styles.activeClasses) {
      expect(reportsTabClass).toContain(token);
    }
    for (const otherTab of [
      navigationPage.homeLink,
      navigationPage.ordersLink,
      navigationPage.longTermLink,
      navigationPage.tempLink,
      navigationPage.clientLink,
      navigationPage.adminLink,
    ]) {
      expect(await navigationPage.isTabActive(otherTab)).toBe(false);
    }
    await expect(adminPage.adminSubNav).toBeHidden();

    // Return to /reports via Back to Reports link, re-enter, and return via Reports primary tab
    await authenticatedReportsPage.clickBackToReports();
    await expect(page).toHaveURL(tempProfileReportData.urls.reportsPattern);
    await expect(authenticatedReportsPage.tempReportsCard).toBeVisible();

    await authenticatedReportsPage.clickTempProfileLink();
    await expect(page).toHaveURL(tempProfileReportData.urls.tempProfilePattern);
    await navigationPage.clickReports();
    await expect(page).toHaveURL(tempProfileReportData.urls.reportsPattern);
    await expect(authenticatedReportsPage.tempReportsCard).toBeVisible();
  });

  test('TC-03 & TC-05 - Direct /reports/temp-profile URL, reload, browser back/forward, and AdminSubNav isolation work cleanly', async ({
    authenticatedReportsPage,
    navigationPage,
    adminPage,
    page,
  }) => {
    // Direct URL access
    await authenticatedReportsPage.gotoTempProfileReport();
    await expect(page).toHaveURL(tempProfileReportData.urls.tempProfilePattern);
    await expect(authenticatedReportsPage.tempProfileHeading).toHaveText(tempProfileReportData.placeholder.heading);
    await expect(navigationPage.reportsLink).toHaveAttribute('aria-current', 'page');
    await expect(adminPage.adminSubNav).toBeHidden();

    // Page refresh preserves route, placeholder, active Reports tab, and hidden AdminSubNav
    await navigationPage.reloadPage();
    await expect(page).toHaveURL(tempProfileReportData.urls.tempProfilePattern);
    await expect(authenticatedReportsPage.tempProfileHeading).toHaveText(tempProfileReportData.placeholder.heading);
    await expect(navigationPage.reportsLink).toHaveAttribute('aria-current', 'page');
    await expect(adminPage.adminSubNav).toBeHidden();

    // Navigate to Admin and verify AdminSubNav + General Settings card remain intact
    await navigationPage.clickAdmin();
    await expect(page).toHaveURL(tempProfileReportData.urls.adminPattern);
    await expect(adminPage.adminSubNav).toBeVisible();
    await expect(adminPage.generalSettingsCard).toBeVisible();

    // Browser Back returns to /reports/temp-profile with Reports active and AdminSubNav hidden
    await navigationPage.goBack();
    await expect(page).toHaveURL(tempProfileReportData.urls.tempProfilePattern);
    await expect(navigationPage.reportsLink).toHaveAttribute('aria-current', 'page');
    await expect(adminPage.adminSubNav).toBeHidden();

    // Browser Forward returns to /admin with AdminSubNav visible
    await navigationPage.goForward();
    await expect(page).toHaveURL(tempProfileReportData.urls.adminPattern);
    await expect(adminPage.adminSubNav).toBeVisible();

    // Browser Back/Forward between /reports and /reports/temp-profile
    await navigationPage.clickReports();
    await expect(page).toHaveURL(tempProfileReportData.urls.reportsPattern);
    await authenticatedReportsPage.clickTempProfileLink();
    await expect(page).toHaveURL(tempProfileReportData.urls.tempProfilePattern);

    await navigationPage.goBack();
    await expect(page).toHaveURL(tempProfileReportData.urls.reportsPattern);
    await expect(authenticatedReportsPage.tempReportsCard).toBeVisible();

    await navigationPage.goForward();
    await expect(page).toHaveURL(tempProfileReportData.urls.tempProfilePattern);
    await expect(authenticatedReportsPage.tempProfileHeading).toHaveText(tempProfileReportData.placeholder.heading);
  });

  test('TC-04 - Unauthenticated direct access to /reports/temp-profile redirects to /login', async ({
    reportsPage,
    navigationPage,
    page,
  }) => {
    await reportsPage.gotoTempProfileReport();
    await expect(page).toHaveURL(tempProfileReportData.urls.loginPattern);
    await expect(navigationPage.reportsLink).toBeHidden();
    await expect(reportsPage.tempProfileHeading).toBeHidden();
  });
});
