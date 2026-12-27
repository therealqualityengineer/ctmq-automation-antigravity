import { Page, Locator } from '@playwright/test';
import { BasePage } from './BasePage';
import { TestCleanup } from '../utils/testCleanup';
import { queryDb, queryOne } from '../utils/dbClient';
import { getStagingOrigin } from '../utils/envConfig';
import { OrderSeedContext, OrderSeedOptions, ordersData } from '../test-data/ordersData';
import { defaultEntities } from '../test-data/defaultEntities';

export type OrderSaveAction = 'Save & Done' | 'Save & New' | 'Save & Clone';

export interface FillOrderInput {
  clientSearchTerm: string;
  clientFullName: string;
  tempSearchTerm?: string;
  tempFullName?: string;
  jobDate: string;
  orderTypeLabel?: string;
  shiftLabel: string;
  overrideStartTime?: string;
  overrideEndTime?: string;
  certification: string;
  specialty: string;
}

export interface FillLongTermOrderInput extends Omit<FillOrderInput, 'jobDate'> {
  startDate: string;
  endDate: string;
}

export interface ModalCardLayoutSnapshot {
  directChildCount: number;
  headerBottom: number;
  actionBarTop: number;
  actionBarBottom: number;
  bodyTop: number;
  bodyOverflowY: string;
  bodyPaddingBottomPx: number;
  bodyBorderBottomWidthPx: number;
  hasTrailingSiblingAfterBody: boolean;
  trailingSiblingButtonCount: number;
  topActionBarButtons: string[];
  buttonCounts: Record<string, number>;
}

export interface PinnedScrollSnapshot {
  cardHeight: number;
  maxAllowedHeight: number;
  fitsMaxH90vh: boolean;
  headerPinned: boolean;
  actionBarPinned: boolean;
  scrolled: boolean;
  bodyPaddingBottomPx: number;
  hasTrailingSiblingAfterBody: boolean;
}

export interface SavingStateSubmitResult {
  status: number;
  body: any;
  savingTextSeen: boolean;
  allButtonsDisabledWhileSaving: boolean;
}

export interface OrderDbRow {
  id: string;
  client_id: string;
  temp_id: string | null;
  job_date: Date | string;
  shift_option_id: string;
  start_time: string;
  end_time: string;
  certification: string;
  specialty: string;
  order_type_id: string;
  status?: string;
  long_term_order_id?: string | null;
}

export interface LinkedShiftFormSnapshot {
  title: string;
  clientValue: string;
  clientDisabled: boolean;
  tempValue: string;
  tempDisabled: boolean;
  jobDateValue: string;
  jobDateMin: string | null;
  jobDateMax: string | null;
  jobDateDisabled: boolean;
  shiftValue: string;
  shiftText: string;
  shiftDisabled: boolean;
  startTimeValue: string;
  startTimeDisabled: boolean;
  endTimeValue: string;
  endTimeDisabled: boolean;
  certificationText: string;
  certificationDisabled: boolean;
  specialtyText: string;
  specialtyDisabled: boolean;
  orderTypeValue: string;
  orderTypeText: string;
  orderTypeDisabled: boolean;
}

export interface LinkedOrderRowSnapshot {
  orderId: number;
  statusText: string;
  badgeTitle: string | null;
  badgeAriaLabel: string | null;
  badgeClass: string;
  cells: string[];
}

export interface LinkedOrdersTableSnapshot {
  headers: string[];
  emptyText: string;
  rows: LinkedOrderRowSnapshot[];
}

export interface LinkedShiftDbSchemaAudit {
  columnName: string;
  dataType: string;
  isNullable: string;
  fkConstraintName: string;
  fkDeleteRule: string;
  fkForeignTable: string;
  fkForeignColumn: string;
  indexNames: string[];
}

export interface OrderStatusBadgeSnapshot {
  found: boolean;
  tagName: string;
  text: string;
  className: string;
  title: string | null;
  ariaLabel: string | null;
  statusColumnIndex: number;
}

export interface OrderStatusDbAudit {
  columnName: string;
  dataType: string;
  maxLength: number;
  isNullable: string;
  totalOrders: number;
  nullCount: number;
  invalidCount: number;
  openWithTempMismatch: number;
  filledWithoutTempMismatch: number;
}

export interface OrdersTableStateColSpanSnapshot {
  headerCount: number;
  loadingText: string;
  loadingColSpan: number;
  emptyText: string;
  emptyColSpan: number;
  errorText: string;
  errorColSpan: number;
}

export interface ReusablePerDiemMasterData {
  clientId: number;
  clientFullName: string;
  tempId: number;
  tempFirstName: string;
  tempLastName: string;
  tempFullName: string;
  shiftId: number;
  shiftName: string;
  shiftStart24h: string;
  shiftEnd24h: string;
  certName: string;
  specName: string;
  defaultPerDiemOrderTypeId: number;
  defaultPerDiemOrderTypeName: string;
}

export interface LongTermOrderDbRow {
  id: string;
  client_id: string;
  temp_id: string | null;
  start_date: string;
  end_date: string;
  shift_option_id: string;
  start_time: string;
  end_time: string;
  certification: string;
  specialty: string;
  order_type_id: string;
  status?: string;
}

export interface ModalStatusBoxSnapshot {
  visible: boolean;
  text: string;
  className: string;
  fontWeight: number;
  inLowerHalf: boolean;
  inRightHalf: boolean;
}

export interface VoidedModalLockoutSnapshot {
  saveDoneDisabled: boolean;
  saveNewDisabled: boolean;
  saveCloneDisabled: boolean;
  resetFormDisabled: boolean;
  voidButtonCount: number;
  closeButtonDisabled: boolean;
  allInputsDisabled: boolean;
  allLookupButtonsDisabled: boolean;
}

export interface OrdersListLayoutSnapshot {
  asideCount: number;
  tableWrapperHasOverflowXAuto: boolean;
  headers: string[];
  rowIds: number[];
  paginationText: string;
  firstOrderIdLink: {
    tag: string;
    className: string;
    color: string;
    cursor: string;
  } | null;
}

export interface EditFormValuesSnapshot {
  client: string;
  temp: string;
  jobDate: string;
  shiftValue: string;
  startTime: string;
  endTime: string;
  certificationText: string;
  specialtyText: string;
  orderTypeValue: string;
  allFieldsEditable: boolean;
}

export interface LongTermEditFormValuesSnapshot {
  client: string;
  temp: string;
  startDate: string;
  endDate: string;
  shiftValue: string;
  startTime: string;
  endTime: string;
  certificationText: string;
  specialtyText: string;
  orderTypeValue: string;
  allFieldsEditable: boolean;
}

export interface ReusableLongTermMasterData {
  clientId: number;
  clientFullName: string;
  tempId: number;
  tempFirstName: string;
  tempLastName: string;
  tempFullName: string;
  shiftId: number;
  shiftName: string;
  shiftDisplayLabel: string;
  shiftStart24h: string;
  shiftEnd24h: string;
  shiftStartDisplay: string;
  shiftEndDisplay: string;
  certName: string;
  specName: string;
  defaultLongTermOrderTypeId: number;
  defaultLongTermOrderTypeName: string;
}

function to24HourTime(raw: string): string {
  const trimmed = String(raw || '').trim();
  const ampmMatch = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(trimmed);
  if (ampmMatch) {
    let hour = Number(ampmMatch[1]);
    const minute = ampmMatch[2];
    const period = ampmMatch[3].toUpperCase();
    if (period === 'PM' && hour < 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${minute}`;
  }
  const hhmm = /^(\d{2}:\d{2})/.exec(trimmed);
  return hhmm ? hhmm[1] : trimmed;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class OrdersPage extends BasePage {
  readonly heading: Locator;
  readonly newButton: Locator;
  readonly pageFeedbackBanner: Locator;
  readonly searchInput: Locator;
  readonly listSearchButton: Locator;
  readonly ordersTable: Locator;
  readonly tableHeaders: Locator;
  readonly tableBodyRows: Locator;
  readonly tableErrorCell: Locator;
  readonly previousPageButton: Locator;
  readonly nextPageButton: Locator;

  readonly modalDialog: Locator;
  readonly modalTitle: Locator;
  readonly modalCloseButton: Locator;
  readonly modalFeedbackBanner: Locator;
  readonly modalStatusBox: Locator;
  readonly modalOrdersButton: Locator;
  readonly modalBackToLongTermButton: Locator;
  readonly voidOrderButton: Locator;
  readonly voidConfirmDialog: Locator;
  readonly voidConfirmCancelButton: Locator;
  readonly voidConfirmSubmitButton: Locator;

  readonly clientInput: Locator;
  readonly clientSearchButton: Locator;
  readonly clientBrowseButton: Locator;
  readonly clientClearButton: Locator;

  readonly tempInput: Locator;
  readonly tempSearchButton: Locator;
  readonly tempBrowseButton: Locator;
  readonly tempClearButton: Locator;

  readonly jobDateInput: Locator;
  readonly startDateInput: Locator;
  readonly endDateInput: Locator;
  readonly orderTypeSelect: Locator;
  readonly shiftSelect: Locator;
  readonly startTimeInput: Locator;
  readonly endTimeInput: Locator;
  readonly certificationTrigger: Locator;
  readonly specialtyTrigger: Locator;

  constructor(page: Page) {
    super(page);
    this.heading = page.locator('main h1').first();
    this.newButton = page.getByRole('button', { name: ordersData.buttons.newOrder, exact: true });
    this.pageFeedbackBanner = page.locator('main [role="status"], main [role="alert"]').first();
    this.searchInput = page.locator('main form input').first();
    this.listSearchButton = page.locator('main form button[type="submit"]').first();
    this.ordersTable = page.locator('main table').first();
    this.tableHeaders = this.ordersTable.locator('thead th');
    this.tableBodyRows = this.ordersTable.locator('tbody tr');
    this.tableErrorCell = this.ordersTable.locator('tbody td.text-red-700').first();
    this.previousPageButton = page.getByRole('button', { name: ordersData.buttons.previous, exact: true });
    this.nextPageButton = page.getByRole('button', { name: ordersData.buttons.next, exact: true });

    this.modalDialog = page.locator('[role="dialog"][aria-labelledby="order-form-modal-title"]');
    this.modalTitle = this.modalDialog.locator('#order-form-modal-title');
    this.modalCloseButton = this.modalDialog.locator('button[aria-label="Close"]');
    this.modalFeedbackBanner = this.modalDialog.locator('[role="status"], [role="alert"]').first();
    this.modalStatusBox = this.modalDialog.getByTestId('order-status-box');
    this.modalOrdersButton = this.modalDialog.getByRole('button', {
      name: ordersData.longTermOrdersModalView.ordersButtonLabel,
      exact: true,
    });
    this.modalBackToLongTermButton = this.modalDialog.getByRole('button', {
      name: /Back to Long Term Order/i,
    });
    this.voidOrderButton = this.modalDialog.getByRole('button', {
      name: ordersData.orderStatusModal.voidButtonLabel,
      exact: true,
    });
    this.voidConfirmDialog = page.locator('[role="dialog"][aria-labelledby="void-order-confirm-title"]');
    this.voidConfirmCancelButton = this.voidConfirmDialog.getByRole('button', {
      name: ordersData.orderStatusModal.cancelButtonLabel,
      exact: true,
    });
    this.voidConfirmSubmitButton = this.voidConfirmDialog.getByRole('button', {
      name: ordersData.orderStatusModal.voidButtonLabel,
      exact: true,
    });

    this.clientInput = this.modalDialog.locator('#order-client');
    this.clientSearchButton = this.modalDialog.getByRole('button', { name: ordersData.buttons.search, exact: true }).nth(0);
    this.clientBrowseButton = this.modalDialog.getByRole('button', { name: ordersData.buttons.browse, exact: true }).nth(0);
    this.clientClearButton = this.modalDialog.getByRole('button', { name: ordersData.buttons.clear, exact: true }).nth(0);

    this.tempInput = this.modalDialog.locator('#order-temp');
    this.tempSearchButton = this.modalDialog.getByRole('button', { name: ordersData.buttons.search, exact: true }).nth(1);
    this.tempBrowseButton = this.modalDialog.getByRole('button', { name: ordersData.buttons.browse, exact: true }).nth(1);
    this.tempClearButton = this.modalDialog.getByRole('button', { name: ordersData.buttons.clear, exact: true }).nth(1);

    this.jobDateInput = this.modalDialog.locator('#order-job-date');
    this.startDateInput = this.modalDialog.locator('#order-start-date');
    this.endDateInput = this.modalDialog.locator('#order-end-date');
    this.orderTypeSelect = this.modalDialog.locator('#order-type');
    this.shiftSelect = this.modalDialog.locator('#order-shift');
    this.startTimeInput = this.modalDialog.locator('#order-start-time');
    this.endTimeInput = this.modalDialog.locator('#order-end-time');
    this.certificationTrigger = this.modalDialog.locator('#order-certification');
    this.specialtyTrigger = this.modalDialog.locator('#order-specialty');
  }

  async gotoOrders(): Promise<void> {
    await this.navigate(ordersData.route);
    await this.heading.waitFor({ state: 'visible' });
  }

  async gotoLongTerm(): Promise<void> {
    await this.navigate(ordersData.longTermRoute);
    await this.heading.waitFor({ state: 'visible' });
  }

  async openNewOrderModal(): Promise<void> {
    await this.newButton.click();
    await this.modalDialog.waitFor({ state: 'visible' });
    // Wait until dynamic Order Type & Shift options finish initial mount
    await this.orderTypeSelect.locator('option').nth(1).waitFor({ state: 'attached', timeout: 10000 });
  }

  async openNewLongTermOrderModal(): Promise<void> {
    await this.newButton.click();
    await this.modalDialog.waitFor({ state: 'visible' });
    await this.orderTypeSelect.locator('option').nth(1).waitFor({ state: 'attached', timeout: 10000 });
  }

  async openEditOrderModalById(orderId: number | string): Promise<void> {
    const orderIdButton = this.page
      .locator('tbody tr td:first-child')
      .getByRole('button', { name: String(orderId), exact: true })
      .first();
    await orderIdButton.waitFor({ state: 'visible', timeout: 10000 });
    await orderIdButton.click();
    await this.modalDialog.waitFor({ state: 'visible' });
    await this.orderTypeSelect.locator('option').nth(1).waitFor({ state: 'attached', timeout: 10000 });
    await this.page.waitForFunction(
      () => {
        const dateEl = document.querySelector<HTMLInputElement>('#order-job-date');
        const shiftEl = document.querySelector<HTMLSelectElement>('#order-shift');
        return Boolean(dateEl && dateEl.value && shiftEl && shiftEl.value);
      },
      { timeout: 10000 }
    );
  }

  async closeModal(): Promise<void> {
    await this.modalCloseButton.click();
    await this.modalDialog.waitFor({ state: 'hidden' });
  }

  getToolbarButton(label: string): Locator {
    return this.modalDialog.getByRole('button', { name: label, exact: true }).first();
  }

  async getToolbarActionLayout(label: string): Promise<{ count: number; ys: number[] }> {
    return this.modalDialog.evaluate((el, btnLabel) => {
      const matches = Array.from(el.querySelectorAll('button')).filter(
        (b) => b.textContent?.trim() === btnLabel
      );
      return {
        count: matches.length,
        ys: matches.map((b) => Math.round(b.getBoundingClientRect().y)),
      };
    }, label);
  }

  async getModalCardLayout(actionLabels: readonly string[]): Promise<ModalCardLayoutSnapshot> {
    return this.modalDialog.evaluate((el, labels) => {
      const card = el.firstElementChild || el;
      const children = Array.from(card.children);
      const header = children[0];
      const actionBar = children[1];
      const body = children[2];

      const headerRect = header.getBoundingClientRect();
      const actionBarRect = actionBar.getBoundingClientRect();
      const bodyRect = body.getBoundingClientRect();
      const bodyStyle = window.getComputedStyle(body);

      const topActionBarButtons = Array.from(actionBar.querySelectorAll('button')).map((b) =>
        (b.textContent || '').trim()
      );
      const buttonCounts: Record<string, number> = {};
      const allButtons = Array.from(el.querySelectorAll('button'));
      for (const label of labels) {
        buttonCounts[label] = allButtons.filter((b) => (b.textContent || '').trim() === label).length;
      }

      return {
        directChildCount: children.length,
        headerBottom: Math.round(headerRect.bottom),
        actionBarTop: Math.round(actionBarRect.top),
        actionBarBottom: Math.round(actionBarRect.bottom),
        bodyTop: Math.round(bodyRect.top),
        bodyOverflowY: bodyStyle.overflowY,
        bodyPaddingBottomPx: parseFloat(bodyStyle.paddingBottom) || 0,
        bodyBorderBottomWidthPx: parseFloat(bodyStyle.borderBottomWidth) || 0,
        hasTrailingSiblingAfterBody: body.nextElementSibling !== null,
        trailingSiblingButtonCount: body.nextElementSibling
          ? body.nextElementSibling.querySelectorAll('button').length
          : 0,
        topActionBarButtons,
        buttonCounts,
      };
    }, [...actionLabels]);
  }

  async verifyPinnedHeaderAndActionBarOnScroll(): Promise<PinnedScrollSnapshot> {
    return this.modalDialog.evaluate((el) => {
      const card = el.firstElementChild || el;
      const cardRect = card.getBoundingClientRect();
      const maxAllowedHeight = Math.round(window.innerHeight * 0.9) + 2;
      const heading = card.querySelector('h1, h2, h3');
      const saveDoneBtn = Array.from(card.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === 'Save & Done'
      );
      const scrollEl = Array.from(card.children).find((node) => {
        const st = window.getComputedStyle(node);
        return st.overflowY === 'auto' || st.overflowY === 'scroll';
      });

      const beforeHeaderTop = heading ? Math.round(heading.getBoundingClientRect().top) : -1;
      const beforeBarTop = saveDoneBtn ? Math.round(saveDoneBtn.getBoundingClientRect().top) : -1;

      let scrolled = false;
      let bodyPaddingBottomPx = 0;
      let hasTrailingSiblingAfterBody = true;
      if (scrollEl) {
        scrollEl.scrollTop = scrollEl.scrollHeight;
        scrolled = scrollEl.scrollTop > 0;
        bodyPaddingBottomPx = parseFloat(window.getComputedStyle(scrollEl).paddingBottom) || 0;
        hasTrailingSiblingAfterBody = scrollEl.nextElementSibling !== null;
      }

      const afterHeaderTop = heading ? Math.round(heading.getBoundingClientRect().top) : -2;
      const afterBarTop = saveDoneBtn ? Math.round(saveDoneBtn.getBoundingClientRect().top) : -2;

      return {
        cardHeight: Math.round(cardRect.height),
        maxAllowedHeight,
        fitsMaxH90vh: Math.round(cardRect.height) <= maxAllowedHeight,
        headerPinned: beforeHeaderTop >= 0 && beforeHeaderTop === afterHeaderTop,
        actionBarPinned: beforeBarTop >= 0 && beforeBarTop === afterBarTop,
        scrolled,
        bodyPaddingBottomPx,
        hasTrailingSiblingAfterBody,
      };
    });
  }

  async getFieldLabelAsteriskState(htmlFor: string): Promise<{ text: string; hasRedAsterisk: boolean }> {
    return this.modalDialog.evaluate((el, targetFor) => {
      const label = el.querySelector(`label[for="${targetFor}"]`);
      if (!label) return { text: '', hasRedAsterisk: false };
      const star = label.querySelector('.text-red-500, .text-red-600');
      return {
        text: label.textContent?.trim() || '',
        hasRedAsterisk: Boolean(star && star.textContent?.includes('*')),
      };
    }, htmlFor);
  }

  async findExcludedLegacyTerms(terms: string[]): Promise<string[]> {
    return this.modalDialog.evaluate((el, forbidden) => {
      const text = (el.textContent || '').toLowerCase();
      return forbidden.filter((term) => text.includes(term.toLowerCase()));
    }, terms);
  }

  // --- Client Lookup Actions ---
  async browseClients(): Promise<void> {
    await Promise.all([
      this.page.waitForResponse((r) => r.url().includes('/api/clients') && r.request().method() === 'GET'),
      this.clientBrowseButton.click(),
    ]);
    await this.modalDialog.getByText('Active Clients', { exact: true }).waitFor({ state: 'visible' });
  }

  async searchClient(query: string, viaEnter: boolean = false): Promise<void> {
    await this.clientInput.fill(query);
    await Promise.all([
      this.page.waitForResponse((r) => r.url().includes('/api/clients') && r.request().method() === 'GET'),
      viaEnter ? this.clientInput.press('Enter') : this.clientSearchButton.click(),
    ]);
    await this.modalDialog.getByText('Matching Active Clients', { exact: true }).waitFor({ state: 'visible' });
  }

  getClientMatchOption(clientName: string): Locator {
    return this.modalDialog.getByRole('button', { name: new RegExp(escapeRegExp(clientName)) }).first();
  }

  async selectClientMatch(clientName: string): Promise<void> {
    await this.getClientMatchOption(clientName).click();
  }

  async clearClient(): Promise<void> {
    await this.clientClearButton.click();
  }

  async getModalText(): Promise<string> {
    return (await this.modalDialog.innerText()) || '';
  }

  // --- Temp Lookup Actions ---
  async browseTemps(): Promise<void> {
    await Promise.all([
      this.page.waitForResponse((r) => r.url().includes('/api/temps') && r.request().method() === 'GET'),
      this.tempBrowseButton.click(),
    ]);
    await this.modalDialog.getByText('Active Temps', { exact: true }).waitFor({ state: 'visible' });
  }

  async searchTemp(query: string, viaEnter: boolean = false): Promise<void> {
    await this.tempInput.fill(query);
    await Promise.all([
      this.page.waitForResponse((r) => r.url().includes('/api/temps') && r.request().method() === 'GET'),
      viaEnter ? this.tempInput.press('Enter') : this.tempSearchButton.click(),
    ]);
    await this.modalDialog.getByText('Matching Active Temps', { exact: true }).waitFor({ state: 'visible' });
  }

  getTempMatchOption(tempName: string): Locator {
    return this.modalDialog.getByRole('button', { name: new RegExp(escapeRegExp(tempName)) }).first();
  }

  async selectTempMatch(tempName: string): Promise<void> {
    await this.getTempMatchOption(tempName).click();
  }

  async clearTemp(): Promise<void> {
    await this.tempClearButton.click();
  }

  // --- Form Controls ---
  async fillJobDate(dateIso: string): Promise<void> {
    await this.jobDateInput.fill(dateIso);
  }

  async selectOrderTypeByLabel(label: string): Promise<void> {
    await this.orderTypeSelect.selectOption({ label });
  }

  async getSelectedOrderTypeText(): Promise<string> {
    return this.orderTypeSelect.evaluate(
      (s: HTMLSelectElement) => s.options[s.selectedIndex]?.textContent?.trim() || ''
    );
  }

  async getOrderTypeOptionTexts(): Promise<string[]> {
    return this.getSelectOptionTexts(this.orderTypeSelect);
  }

  async selectShiftByLabel(label: string): Promise<void> {
    await this.shiftSelect.selectOption({ label });
  }

  async fillStartAndEndTime(startTime: string, endTime: string): Promise<void> {
    await this.startTimeInput.fill(startTime);
    await this.endTimeInput.fill(endTime);
  }

  private async openSearchableListbox(triggerId: 'order-certification' | 'order-specialty'): Promise<Locator> {
    const container = this.modalDialog.locator(`#${triggerId}`).locator('xpath=..');
    const listbox = container.locator('[role="listbox"]');
    if (!(await listbox.isVisible())) {
      await this.modalDialog.locator(`#${triggerId}`).click();
      await listbox.waitFor({ state: 'visible' });
    }
    return container;
  }

  async getCertificationDropdownOptions(): Promise<string[]> {
    const container = await this.openSearchableListbox('order-certification');
    const texts = await container.locator('[role="listbox"] li').allInnerTexts();
    // Close dropdown cleanly by clicking trigger
    await this.certificationTrigger.click();
    return texts.map((t) => t.trim()).filter(Boolean);
  }

  async selectCertification(certName: string): Promise<void> {
    const container = await this.openSearchableListbox('order-certification');
    const exactRegex = new RegExp(`^${escapeRegExp(certName)}$`);
    await container.locator('[role="listbox"] li').filter({ hasText: exactRegex }).first().click();
  }

  async getSpecialtyDropdownOptions(): Promise<string[]> {
    const container = await this.openSearchableListbox('order-specialty');
    const texts = await container.locator('[role="listbox"] li').allInnerTexts();
    await this.specialtyTrigger.click();
    return texts.map((t) => t.trim()).filter(Boolean);
  }

  async selectSpecialty(specName: string): Promise<void> {
    const container = await this.openSearchableListbox('order-specialty');
    const exactRegex = new RegExp(`^${escapeRegExp(specName)}$`);
    await container.locator('[role="listbox"] li').filter({ hasText: exactRegex }).first().click();
  }

  async fillOrderForm(input: FillOrderInput): Promise<void> {
    await this.searchClient(input.clientSearchTerm, false);
    await this.selectClientMatch(input.clientFullName);

    if (input.tempSearchTerm && input.tempFullName) {
      await this.searchTemp(input.tempSearchTerm, false);
      await this.selectTempMatch(input.tempFullName);
    } else {
      await this.clearTemp();
    }

    await this.fillJobDate(input.jobDate);
    if (input.orderTypeLabel) {
      await this.selectOrderTypeByLabel(input.orderTypeLabel);
    }
    await this.selectShiftByLabel(input.shiftLabel);
    if (input.overrideStartTime && input.overrideEndTime) {
      await this.fillStartAndEndTime(input.overrideStartTime, input.overrideEndTime);
    }
    await this.selectCertification(input.certification);
    await this.selectSpecialty(input.specialty);
  }

  async fillLongTermOrderForm(input: FillLongTermOrderInput): Promise<void> {
    await this.searchClient(input.clientSearchTerm, false);
    await this.selectClientMatch(input.clientFullName);

    if (input.tempSearchTerm && input.tempFullName) {
      await this.searchTemp(input.tempSearchTerm, false);
      await this.selectTempMatch(input.tempFullName);
    } else {
      await this.clearTemp();
    }

    await this.startDateInput.fill(input.startDate);
    await this.endDateInput.fill(input.endDate);
    if (input.orderTypeLabel) {
      await this.selectOrderTypeByLabel(input.orderTypeLabel);
    }
    await this.selectShiftByLabel(input.shiftLabel);
    if (input.overrideStartTime && input.overrideEndTime) {
      await this.fillStartAndEndTime(input.overrideStartTime, input.overrideEndTime);
    }
    await this.selectCertification(input.certification);
    await this.selectSpecialty(input.specialty);
  }

  async clickResetForm(): Promise<void> {
    await this.getToolbarButton('Reset Form').click();
  }

  async clickSaveAction(action: OrderSaveAction): Promise<void> {
    await this.getToolbarButton(action).click();
  }

  async countOrderPostsDuring(action: () => Promise<void>): Promise<number> {
    let postCount = 0;
    const listener = (req: { method: () => string; url: () => string }) => {
      if (req.method() === 'POST' && req.url().includes('/api/orders')) {
        postCount++;
      }
    };
    this.page.on('request', listener);
    try {
      await action();
    } finally {
      this.page.off('request', listener);
    }
    return postCount;
  }

  async countLongTermOrderPostsDuring(action: () => Promise<void>): Promise<number> {
    let postCount = 0;
    const listener = (req: { method: () => string; url: () => string }) => {
      if (req.method() === 'POST' && req.url().includes('/api/long-term-orders')) {
        postCount++;
      }
    };
    this.page.on('request', listener);
    try {
      await action();
    } finally {
      this.page.off('request', listener);
    }
    return postCount;
  }

  async submitAndCaptureOrderResponse(
    action: OrderSaveAction
  ): Promise<{ status: number; body: any }> {
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('/api/orders') && res.request().method() === 'POST'
      ),
      this.getToolbarButton(action).click(),
    ]);
    let body: any = null;
    try {
      body = await response.json();
    } catch {
      body = await response.text();
    }
    return { status: response.status(), body };
  }

  async submitNewOrderAndObserveSavingState(): Promise<SavingStateSubmitResult> {
    const routePattern = '**/api/orders';
    const delayHandler = async (route: any) => {
      if (route.request().method() === 'POST') {
        await new Promise((r) => setTimeout(r, 450));
      }
      await route.continue();
    };
    await this.page.route(routePattern, delayHandler);

    try {
      const responsePromise = this.page.waitForResponse(
        (res) => res.url().includes('/api/orders') && res.request().method() === 'POST'
      );
      await this.getToolbarButton('Save & Done').click();
      await this.modalDialog
        .getByRole('button', { name: ordersData.messages.savingIndicator, exact: true })
        .waitFor({ state: 'visible', timeout: 5000 });

      const inFlightButtons = await this.modalDialog.evaluate((el) =>
        Array.from(el.querySelectorAll('button'))
          .map((b) => ({ text: (b.textContent || '').trim(), disabled: (b as HTMLButtonElement).disabled }))
          .filter((b) => /save|saving|reset/i.test(b.text))
      );

      const response = await responsePromise;
      let body: any = null;
      try {
        body = await response.json();
      } catch {
        body = await response.text();
      }

      return {
        status: response.status(),
        body,
        savingTextSeen: inFlightButtons.some((b) => b.text === ordersData.messages.savingIndicator),
        allButtonsDisabledWhileSaving:
          inFlightButtons.length === 4 && inFlightButtons.every((b) => b.disabled),
      };
    } finally {
      await this.page.unroute(routePattern, delayHandler);
    }
  }

  async submitEditOrderAndCaptureResponse(): Promise<{ status: number; body: any }> {
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          /\/api\/orders\/\d+/.test(res.url()) &&
          (res.request().method() === 'PUT' || res.request().method() === 'PATCH')
      ),
      this.getToolbarButton('Save & Done').click(),
    ]);
    let body: any = null;
    try {
      body = await response.json();
    } catch {
      body = await response.text();
    }
    return { status: response.status(), body };
  }

  async submitLongTermOrderAndCaptureResponse(
    action: OrderSaveAction
  ): Promise<{ status: number; body: any }> {
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('/api/long-term-orders') && res.request().method() === 'POST'
      ),
      this.getToolbarButton(action).click(),
    ]);
    let body: any = null;
    try {
      body = await response.json();
    } catch {
      body = await response.text();
    }
    return { status: response.status(), body };
  }

  async getInlineValidationErrors(): Promise<string[]> {
    return this.modalDialog.evaluate((el) =>
      Array.from(el.querySelectorAll('p.text-red-600, p.text-red-500'))
        .map((n) => n.textContent?.trim() || '')
        .filter((t) => Boolean(t) && t !== '*')
    );
  }

  async areSaveButtonsEnabled(): Promise<boolean> {
    for (const label of ['Save & Done', 'Save & New', 'Save & Clone']) {
      const btn = this.modalDialog.getByRole('button', { name: label, exact: true });
      if ((await btn.count()) !== 1) return false;
      if (await btn.first().isDisabled()) return false;
    }
    return true;
  }

  // --- API & DB Helpers (Encapsulated in Page Object) ---
  private async apiJson(method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> {
    return this.page.evaluate(
      async ({ method, path, body }) => {
        const res = await fetch(path, {
          method,
          headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const text = await res.text();
        let data: any = null;
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
        return { status: res.status, data };
      },
      { method, path, body }
    );
  }

  async seedTestMasterDataViaApi(
    tag: string,
    cleanup: TestCleanup,
    options: OrderSeedOptions = {}
  ): Promise<OrderSeedContext> {
    const {
      seedActiveClient = true,
      seedInactiveClient = false,
      seedActiveTemp = true,
      seedInactiveTemp = false,
      seedAltCertSpec = false,
      seedInactiveCert = false,
      seedAltPerDiemType = false,
      seedHiddenPerDiemType = false,
      seedAltLongTermType = false,
      seedHiddenLongTermType = false,
    } = options;

    const extractItems = (payload: any): any[] =>
      Array.isArray(payload) ? payload : payload?.items || payload?.data || [];
    const byIdAsc = (a: any, b: any) =>
      Number(a?.id ?? Number.MAX_SAFE_INTEGER) - Number(b?.id ?? Number.MAX_SAFE_INTEGER);

    const isPermanentRecord = (name: string): boolean =>
      !/^(Lkp|Dyn|Done|Rapid|Api|OrdQA|ManualQA|BarBehavior|BarLayout|LT|LTLkp|LTDyn|LTDone|LTRapid|LTApi|LTVal)_|^(BLS-Mapping-Test|ACLS-No-Mapping|CPR-Inactive-Test)$/i.test(
        String(name || '').trim()
      );

    // 1. Resolve Tier 1 canonical defaults (`RN`, `ER`, `8D`, `Per Diem`, `Travel`) first via targeted + paginated queries
    const canonicalCertLower = defaultEntities.certification.toLowerCase();
    const canonicalSpecLower = defaultEntities.specialty.toLowerCase();
    const canonicalShiftLower = defaultEntities.shift.name.toLowerCase();
    const canonicalPerDiemLower = defaultEntities.orderTypes.perDiem.toLowerCase();
    const canonicalLongTermLower = defaultEntities.orderTypes.longTerm.toLowerCase();

    const [shiftsRes, targetCertRes, activeSpecsRes, perDiemRes, longTermRes] = await Promise.all([
      this.apiJson('GET', '/api/admin/shifts?page=1&pageSize=100'),
      this.apiJson(
        'GET',
        `/api/admin/certifications?search=${encodeURIComponent(defaultEntities.certification)}&page=1&pageSize=50`
      ),
      this.apiJson('GET', '/api/admin/specialties?status=Active&page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/order-types?category=PerDiem&page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/order-types?category=LongTerm&page=1&pageSize=100'),
    ]);

    const shifts = extractItems(shiftsRes.data).sort(byIdAsc);
    const activeShift =
      shifts.find((s: any) => String(s.name || '').trim().toLowerCase() === canonicalShiftLower) ||
      shifts.find((s: any) => s.isDefault && isPermanentRecord(s.name)) ||
      shifts[0];
    if (!activeShift) throw new Error('[OrdersPage] No Shift configured in Admin General Settings.');

    const activeSpecs = extractItems(activeSpecsRes.data)
      .filter((s: any) => !s.status || String(s.status).toLowerCase() === 'active')
      .sort(byIdAsc);
    const activeSpecNameByLower = new Map<string, string>(
      activeSpecs.map((s: any) => [String(s.name).trim().toLowerCase(), String(s.name).trim()])
    );

    const resolveMappedActiveSpec = (cert: any): string | null => {
      const raw = String(cert.mappedSpecialties || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const preferred = raw.find((n) => n.toLowerCase() === canonicalSpecLower);
      const ordered = preferred ? [preferred, ...raw.filter((n) => n !== preferred)] : raw;
      for (const name of ordered) {
        const canonical = activeSpecNameByLower.size === 0 ? name : activeSpecNameByLower.get(name.toLowerCase());
        if (canonical) return canonical;
      }
      return null;
    };

    const targetCerts = extractItems(targetCertRes.data)
      .filter((c: any) => String(c.status || '').toLowerCase() === 'active')
      .sort(byIdAsc);
    let baseCert = targetCerts.find(
      (c: any) =>
        String(c.name || '').trim().toLowerCase() === canonicalCertLower &&
        resolveMappedActiveSpec(c) !== null
    );
    if (!baseCert) {
      const activeCerts = extractItems(
        (await this.apiJson('GET', '/api/admin/certifications?status=Active&page=1&pageSize=100')).data
      ).sort(byIdAsc);
      baseCert =
        activeCerts.find((c: any) => isPermanentRecord(c.name) && resolveMappedActiveSpec(c) !== null) ||
        activeCerts.find((c: any) => resolveMappedActiveSpec(c) !== null);
    }
    if (!baseCert) throw new Error('[OrdersPage] No Active Certification with mapped specialty found.');
    const baseSpecName = resolveMappedActiveSpec(baseCert)!;

    const perDiemTypes = extractItems(perDiemRes.data).sort(byIdAsc);
    const defaultOT =
      perDiemTypes.find(
        (ot: any) =>
          ot.status === 'Active' && String(ot.name || '').trim().toLowerCase() === canonicalPerDiemLower
      ) ||
      perDiemTypes.find((ot: any) => ot.status === 'Active' && ot.isDefault && isPermanentRecord(ot.name)) ||
      perDiemTypes.find((ot: any) => ot.status === 'Active' && isPermanentRecord(ot.name)) ||
      perDiemTypes[0];
    if (!defaultOT) throw new Error('[OrdersPage] No Active PerDiem Order Type found.');

    const longTermTypes = extractItems(longTermRes.data).sort(byIdAsc);
    const defaultLongTermOT =
      longTermTypes.find(
        (ot: any) =>
          ot.status === 'Active' && String(ot.name || '').trim().toLowerCase() === canonicalLongTermLower
      ) ||
      longTermTypes.find((ot: any) => ot.status === 'Active' && ot.isDefault && isPermanentRecord(ot.name)) ||
      longTermTypes.find((ot: any) => ot.status === 'Active' && isPermanentRecord(ot.name)) ||
      longTermTypes[0];
    if (!defaultLongTermOT) throw new Error('[OrdersPage] No Active LongTerm Order Type found.');

    // 2. Clone existing Client/Temp DTO shape only if seeding Clients or Temps
    const needsClients = seedActiveClient || seedInactiveClient;
    const needsTemps = seedActiveTemp || seedInactiveTemp;

    let sampleClient: Record<string, any> = {
      address: '100 Main St',
      city: 'Austin',
      state: 'TX',
      zip: '78701',
    };
    if (needsClients) {
      const existingClients = extractItems((await this.apiJson('GET', '/api/clients')).data);
      const permanentClient = existingClients.find((c: any) => isPermanentRecord(c.fullName)) || existingClients[0];
      if (permanentClient) {
        sampleClient = (await this.apiJson('GET', `/api/clients/${permanentClient.id}`)).data;
      }
    }

    let sampleTemp: Record<string, any> = {
      cellPhone: '555-234-5678',
      address: '101 Oak St',
      city: 'Austin',
      state: 'TX',
      zip: '78701',
      certification: baseCert.name,
      specialty: baseSpecName,
    };
    if (needsTemps) {
      const existingTemps = extractItems((await this.apiJson('GET', '/api/temps')).data);
      const permanentTemp = existingTemps.find((t: any) => isPermanentRecord(t.firstName)) || existingTemps[0];
      if (permanentTemp) {
        sampleTemp = (await this.apiJson('GET', `/api/temps/${permanentTemp.id}`)).data;
      }
    }

    // 3. Seed Tier 2 Active Client (and optional Inactive Client only when requested)
    let activeClientId = 0;
    let activeClientName = '';
    if (seedActiveClient) {
      activeClientName = `${tag}_ActClient`;
      const actClientRes = await this.apiJson('POST', '/api/clients', {
        ...sampleClient,
        id: undefined,
        createdAt: undefined,
        updatedAt: undefined,
        fullName: activeClientName,
        email: `${tag.toLowerCase()}_actclient@example.com`,
        status: defaultEntities.clientStatus,
      });
      if (actClientRes.status !== 201) {
        throw new Error(`Failed to seed Active Client: ${actClientRes.status} ${JSON.stringify(actClientRes.data)}`);
      }
      activeClientId = actClientRes.data.id;
      cleanup.trackClient(activeClientId);
    }

    let inactiveClientId = 0;
    let inactiveClientName = '';
    if (seedInactiveClient) {
      inactiveClientName = `${tag}_InactClient`;
      const inactClientRes = await this.apiJson('POST', '/api/clients', {
        ...sampleClient,
        id: undefined,
        createdAt: undefined,
        updatedAt: undefined,
        fullName: inactiveClientName,
        email: `${tag.toLowerCase()}_inactclient@example.com`,
        status: defaultEntities.status.inactive,
      });
      if (inactClientRes.status !== 201) {
        throw new Error(`Failed to seed Inactive Client: ${inactClientRes.status} ${JSON.stringify(inactClientRes.data)}`);
      }
      inactiveClientId = inactClientRes.data.id;
      cleanup.trackClient(inactiveClientId);
    }

    // 4. Seed Tier 2 Active Temp (and optional Inactive Temp only when requested)
    let activeTempId = 0;
    let activeTempFirstName = '';
    let activeTempFullName = '';
    if (seedActiveTemp) {
      activeTempFirstName = `${tag}Act`;
      activeTempFullName = `${activeTempFirstName} Worker`;
      const actTempRes = await this.apiJson('POST', '/api/temps', {
        ...sampleTemp,
        id: undefined,
        createdAt: undefined,
        updatedAt: undefined,
        firstName: activeTempFirstName,
        lastName: 'Worker',
        email: `${tag.toLowerCase()}_acttemp@example.com`,
        certification: baseCert.name,
        specialty: baseSpecName,
        status: defaultEntities.tempStatus,
      });
      if (actTempRes.status !== 201) {
        throw new Error(`Failed to seed Active Temp: ${actTempRes.status} ${JSON.stringify(actTempRes.data)}`);
      }
      activeTempId = actTempRes.data.id;
      cleanup.trackTemp(activeTempId);
    }

    let inactiveTempId = 0;
    let inactiveTempFirstName = '';
    if (seedInactiveTemp) {
      inactiveTempFirstName = `${tag}Inact`;
      const inactTempRes = await this.apiJson('POST', '/api/temps', {
        ...sampleTemp,
        id: undefined,
        createdAt: undefined,
        updatedAt: undefined,
        firstName: inactiveTempFirstName,
        lastName: 'Worker',
        email: `${tag.toLowerCase()}_inacttemp@example.com`,
        certification: baseCert.name,
        specialty: baseSpecName,
        status: defaultEntities.status.inactive,
      });
      if (inactTempRes.status !== 201) {
        throw new Error(`Failed to seed Inactive Temp: ${inactTempRes.status} ${JSON.stringify(inactTempRes.data)}`);
      }
      inactiveTempId = inactTempRes.data.id;
      cleanup.trackTemp(inactiveTempId);
    }

    // 5. Optional throwaway Master Lookups — ONLY created when explicitly opted in by tests verifying cascade / inactive / hidden rules
    let altCertName = '';
    let altSpecName = '';
    if (seedAltCertSpec) {
      altCertName = `${tag}_CertB`;
      altSpecName = `${tag}_SpecB`;
      const altCertRes = await this.apiJson('POST', '/api/admin/certifications', {
        name: altCertName,
        status: defaultEntities.status.active,
      });
      if (altCertRes.status !== 201) throw new Error(`Failed to seed altCert: ${altCertRes.status}`);
      cleanup.trackCertification(altCertRes.data.id);

      const altSpecRes = await this.apiJson('POST', '/api/admin/specialties', {
        name: altSpecName,
        certificationMapping: altCertName,
        status: defaultEntities.status.active,
      });
      if (altSpecRes.status !== 201) throw new Error(`Failed to seed altSpec: ${altSpecRes.status}`);
      cleanup.trackSpecialty(altSpecRes.data.id);
    }

    let inactiveCertName = '';
    if (seedInactiveCert) {
      inactiveCertName = `${tag}_InactCert`;
      const inactCertRes = await this.apiJson('POST', '/api/admin/certifications', {
        name: inactiveCertName,
        status: defaultEntities.status.inactive,
      });
      if (inactCertRes.status !== 201) throw new Error(`Failed to seed inactiveCert: ${inactCertRes.status}`);
      cleanup.trackCertification(inactCertRes.data.id);
    }

    let altOrderTypeId = 0;
    let altOrderTypeName = '';
    if (seedAltPerDiemType) {
      altOrderTypeName = `${tag}_AltPerDiem`;
      const altOTRes = await this.apiJson('POST', '/api/admin/order-types', {
        category: 'PerDiem',
        name: altOrderTypeName,
        status: defaultEntities.status.active,
        isDefault: false,
      });
      if (altOTRes.status !== 201) throw new Error(`Failed to seed altOrderType: ${altOTRes.status}`);
      altOrderTypeId = altOTRes.data.id;
      cleanup.trackOrderType(altOrderTypeId);
    }

    let hiddenOrderTypeId = 0;
    let hiddenOrderTypeName = '';
    if (seedHiddenPerDiemType) {
      hiddenOrderTypeName = `${tag}_HiddenOT`;
      const hiddenOTRes = await this.apiJson('POST', '/api/admin/order-types', {
        category: 'PerDiem',
        name: hiddenOrderTypeName,
        status: 'Hidden',
        isDefault: false,
      });
      if (hiddenOTRes.status !== 201) throw new Error(`Failed to seed hiddenOrderType: ${hiddenOTRes.status}`);
      hiddenOrderTypeId = hiddenOTRes.data.id;
      cleanup.trackOrderType(hiddenOrderTypeId);
    }

    let longTermOrderTypeId = 0;
    let longTermOrderTypeName = '';
    if (seedAltLongTermType) {
      longTermOrderTypeName = `${tag}_LongTermOT`;
      const ltOTRes = await this.apiJson('POST', '/api/admin/order-types', {
        category: 'LongTerm',
        name: longTermOrderTypeName,
        status: defaultEntities.status.active,
        isDefault: false,
      });
      if (ltOTRes.status !== 201) throw new Error(`Failed to seed longTermOrderType: ${ltOTRes.status}`);
      longTermOrderTypeId = ltOTRes.data.id;
      cleanup.trackOrderType(longTermOrderTypeId);
    }

    let hiddenLongTermOrderTypeId = 0;
    let hiddenLongTermOrderTypeName = '';
    if (seedHiddenLongTermType) {
      hiddenLongTermOrderTypeName = `${tag}_HiddenLT`;
      const hiddenLtOTRes = await this.apiJson('POST', '/api/admin/order-types', {
        category: 'LongTerm',
        name: hiddenLongTermOrderTypeName,
        status: 'Hidden',
        isDefault: false,
      });
      if (hiddenLtOTRes.status !== 201) throw new Error(`Failed to seed hiddenLongTermOrderType: ${hiddenLtOTRes.status}`);
      hiddenLongTermOrderTypeId = hiddenLtOTRes.data.id;
      cleanup.trackOrderType(hiddenLongTermOrderTypeId);
    }

    return {
      activeClientId,
      activeClientName,
      inactiveClientId,
      inactiveClientName,
      activeTempId,
      activeTempFirstName,
      activeTempFullName,
      inactiveTempId,
      inactiveTempFirstName,
      shiftId: activeShift.id,
      shiftName: activeShift.name,
      shiftStart24h: to24HourTime(activeShift.startTime),
      shiftEnd24h: to24HourTime(activeShift.endTime),
      baseCertName: baseCert.name,
      baseSpecName,
      altCertName,
      altSpecName,
      inactiveCertName,
      defaultOrderTypeId: defaultOT.id,
      defaultOrderTypeName: defaultOT.name,
      altOrderTypeId,
      altOrderTypeName,
      hiddenOrderTypeId,
      hiddenOrderTypeName,
      longTermOrderTypeId,
      longTermOrderTypeName,
      defaultLongTermOrderTypeId: defaultLongTermOT.id,
      defaultLongTermOrderTypeName: defaultLongTermOT.name,
      hiddenLongTermOrderTypeId,
      hiddenLongTermOrderTypeName,
    };
  }

  async createOrderViaApi(payload: Record<string, unknown>): Promise<{ status: number; data: any }> {
    return this.apiJson('POST', '/api/orders', payload);
  }

  async createOrderUnauthenticatedViaApi(payload: Record<string, unknown>): Promise<number> {
    const res = await fetch(`${getStagingOrigin()}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.status;
  }

  async createLongTermOrderViaApi(payload: Record<string, unknown>): Promise<{ status: number; data: any }> {
    return this.apiJson('POST', '/api/long-term-orders', payload);
  }

  async createLongTermOrderUnauthenticatedViaApi(payload: Record<string, unknown>): Promise<number> {
    const res = await fetch(`${getStagingOrigin()}/api/long-term-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.status;
  }

  async getActiveClientsViaApi(): Promise<Array<{ id: number; fullName: string; status: string }>> {
    const res = await this.apiJson('GET', '/api/clients?status=Active&pageSize=500');
    return Array.isArray(res.data) ? res.data : res.data?.items || [];
  }

  async getActiveTempsViaApi(): Promise<Array<{ id: number; firstName: string; lastName: string; status: string }>> {
    const res = await this.apiJson('GET', '/api/temps?status=Active&pageSize=500');
    return Array.isArray(res.data) ? res.data : res.data?.items || [];
  }

  async getOrderFromDb(id: number | string): Promise<OrderDbRow | null> {
    return queryOne<OrderDbRow>(
      `SELECT id, client_id, temp_id, to_char(job_date, 'YYYY-MM-DD') AS job_date,
              shift_option_id, start_time, end_time, certification, specialty, order_type_id, status,
              long_term_order_id
       FROM orders
       WHERE id = $1`,
      [id]
    );
  }

  async getLongTermOrderFromDb(id: number | string): Promise<LongTermOrderDbRow | null> {
    return queryOne<LongTermOrderDbRow>(
      `SELECT id, client_id, temp_id,
              to_char(start_date, 'YYYY-MM-DD') AS start_date,
              to_char(end_date, 'YYYY-MM-DD') AS end_date,
              shift_option_id, start_time, end_time, certification, specialty, order_type_id, status
       FROM long_term_orders
       WHERE id = $1`,
      [id]
    );
  }

  async getLongTermOrdersColumnsFromDb(): Promise<string[]> {
    const rows = await queryDb<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'long_term_orders'
       ORDER BY ordinal_position`
    );
    return rows.map((r) => r.column_name);
  }

  async getCoreTableCountsFromDb(): Promise<Record<string, number>> {
    const rows = await queryDb<{ tbl: string; cnt: number }>(`
      SELECT 'users' AS tbl, COUNT(*)::int AS cnt FROM users
      UNION ALL SELECT 'temps', COUNT(*)::int FROM temps
      UNION ALL SELECT 'clients', COUNT(*)::int FROM clients
      UNION ALL SELECT 'certifications', COUNT(*)::int FROM certifications
      UNION ALL SELECT 'specialties', COUNT(*)::int FROM specialties
      UNION ALL SELECT 'status_options', COUNT(*)::int FROM status_options
      UNION ALL SELECT 'shift_options', COUNT(*)::int FROM shift_options
      UNION ALL SELECT 'order_types', COUNT(*)::int FROM order_types
    `);
    return Object.fromEntries(rows.map((r) => [r.tbl, Number(r.cnt)]));
  }

  async getCoreTableBaselineIdsFromDb(): Promise<Record<string, number>> {
    const rows = await queryDb<{ tbl: string; min_id: number }>(`
      SELECT 'users' AS tbl, MIN(id)::int AS min_id FROM users
      UNION ALL SELECT 'temps', MIN(id)::int FROM temps
      UNION ALL SELECT 'clients', MIN(id)::int FROM clients
      UNION ALL SELECT 'certifications', MIN(id)::int FROM certifications
      UNION ALL SELECT 'specialties', MIN(id)::int FROM specialties
      UNION ALL SELECT 'status_options', MIN(id)::int FROM status_options
      UNION ALL SELECT 'shift_options', MIN(id)::int FROM shift_options
      UNION ALL SELECT 'order_types', MIN(id)::int FROM order_types
    `);
    return Object.fromEntries(rows.map((r) => [r.tbl, Number(r.min_id)]));
  }

  async verifyCoreTableBaselineIdsInDb(baselineIds: Record<string, number>): Promise<Record<string, boolean>> {
    const rows = await queryDb<{ tbl: string; exists_flag: boolean }>(
      `
      SELECT 'users' AS tbl, EXISTS(SELECT 1 FROM users WHERE id = $1) AS exists_flag
      UNION ALL SELECT 'temps', EXISTS(SELECT 1 FROM temps WHERE id = $2)
      UNION ALL SELECT 'clients', EXISTS(SELECT 1 FROM clients WHERE id = $3)
      UNION ALL SELECT 'certifications', EXISTS(SELECT 1 FROM certifications WHERE id = $4)
      UNION ALL SELECT 'specialties', EXISTS(SELECT 1 FROM specialties WHERE id = $5)
      UNION ALL SELECT 'status_options', EXISTS(SELECT 1 FROM status_options WHERE id = $6)
      UNION ALL SELECT 'shift_options', EXISTS(SELECT 1 FROM shift_options WHERE id = $7)
      UNION ALL SELECT 'order_types', EXISTS(SELECT 1 FROM order_types WHERE id = $8)
      `,
      [
        baselineIds.users,
        baselineIds.temps,
        baselineIds.clients,
        baselineIds.certifications,
        baselineIds.specialties,
        baselineIds.status_options,
        baselineIds.shift_options,
        baselineIds.order_types,
      ]
    );
    return Object.fromEntries(rows.map((r) => [r.tbl, Boolean(r.exists_flag)]));
  }

  // ---------------------------------------------------------------------------
  // Orders List, Search, Pagination & Edit Order Helpers (CTMQ-96)
  // ---------------------------------------------------------------------------

  async waitForOrdersTableLoaded(): Promise<void> {
    await this.ordersTable.waitFor({ state: 'visible', timeout: 10000 });
    await this.page.waitForFunction(
      (loadingText) => {
        const tbody = document.querySelector('main table tbody');
        if (!tbody) return false;
        const text = (tbody.textContent || '').trim();
        return text.length > 0 && text !== loadingText;
      },
      ordersData.messages.loadingOrders,
      { timeout: 10000 }
    );
  }

  async gotoOrdersAndWaitForList(): Promise<void> {
    await this.gotoOrders();
    await this.waitForOrdersTableLoaded();
  }

  async getOrdersListLayoutSnapshot(): Promise<OrdersListLayoutSnapshot> {
    await this.waitForOrdersTableLoaded();
    return this.page.evaluate(() => {
      const asideCount = document.querySelectorAll('aside').length;
      const table = document.querySelector('main table');
      const wrapperClass = table?.parentElement?.className || '';
      const headers = Array.from(document.querySelectorAll('main table thead th')).map((th) =>
        (th.textContent || '').trim()
      );
      const idButtons = Array.from(
        document.querySelectorAll<HTMLButtonElement>('main table tbody tr td:first-child button')
      );
      const rowIds = idButtons.map((btn) => Number((btn.textContent || '').trim())).filter((n) => !Number.isNaN(n));
      const firstBtn = idButtons[0];
      const firstStyle = firstBtn ? window.getComputedStyle(firstBtn) : null;
      const mainText = document.querySelector('main')?.innerText || '';
      const paginationMatch = mainText.match(/Page \d+ of \d+ \(\d+ total\)/);
      return {
        asideCount,
        tableWrapperHasOverflowXAuto: wrapperClass.includes('overflow-x-auto'),
        headers,
        rowIds,
        paginationText: paginationMatch ? paginationMatch[0] : '',
        firstOrderIdLink: firstBtn
          ? {
              tag: firstBtn.tagName,
              className: firstBtn.className,
              color: firstStyle?.color || '',
              cursor: firstStyle?.cursor || '',
            }
          : null,
      };
    });
  }

  async getVisibleOrderIds(): Promise<number[]> {
    await this.waitForOrdersTableLoaded();
    return this.ordersTable
      .locator('tbody tr td:first-child button')
      .evaluateAll((els) => els.map((e) => Number((e.textContent || '').trim())));
  }

  async getRowCellsByOrderId(orderId: number | string): Promise<string[]> {
    const row = this.tableBodyRows.filter({
      has: this.page.locator('td:first-child button', {
        hasText: new RegExp(`^${escapeRegExp(String(orderId))}$`),
      }),
    });
    await row.first().waitFor({ state: 'visible', timeout: 10000 });
    const cells = await row.first().locator('td').allTextContents();
    return cells.map((c) => c.trim());
  }

  async getPaginationFooterText(): Promise<string> {
    const mainText = await this.page.locator('main').innerText();
    const match = mainText.match(/Page \d+ of \d+ \(\d+ total\)/);
    return match ? match[0] : '';
  }

  async searchOrders(query: string): Promise<void> {
    await this.searchInput.fill(query);
    await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('/api/orders') && res.request().method() === 'GET'
      ),
      this.listSearchButton.click(),
    ]);
    await this.waitForOrdersTableLoaded();
  }

  async goToNextPage(): Promise<void> {
    await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('/api/orders') && res.request().method() === 'GET'
      ),
      this.nextPageButton.click(),
    ]);
    await this.waitForOrdersTableLoaded();
  }

  async goToPreviousPage(): Promise<void> {
    await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('/api/orders') && res.request().method() === 'GET'
      ),
      this.previousPageButton.click(),
    ]);
    await this.waitForOrdersTableLoaded();
  }

  async getEditFormValuesSnapshot(): Promise<EditFormValuesSnapshot> {
    return this.modalDialog.evaluate((el) => {
      const clientEl = el.querySelector<HTMLInputElement>('#order-client');
      const tempEl = el.querySelector<HTMLInputElement>('#order-temp');
      const dateEl = el.querySelector<HTMLInputElement>('#order-job-date');
      const shiftEl = el.querySelector<HTMLSelectElement>('#order-shift');
      const startEl = el.querySelector<HTMLInputElement>('#order-start-time');
      const endEl = el.querySelector<HTMLInputElement>('#order-end-time');
      const certEl = el.querySelector<HTMLButtonElement>('#order-certification');
      const specEl = el.querySelector<HTMLButtonElement>('#order-specialty');
      const typeEl = el.querySelector<HTMLSelectElement>('#order-type');
      const controls = [clientEl, tempEl, dateEl, shiftEl, startEl, endEl, certEl, specEl, typeEl];
      return {
        client: clientEl?.value || '',
        temp: tempEl?.value || '',
        jobDate: dateEl?.value || '',
        shiftValue: shiftEl?.value || '',
        startTime: startEl?.value || '',
        endTime: endEl?.value || '',
        certificationText: (certEl?.textContent || '').replace(/×/g, '').trim(),
        specialtyText: (specEl?.textContent || '').replace(/×/g, '').trim(),
        orderTypeValue: typeEl?.value || '',
        allFieldsEditable: controls.every((c) => Boolean(c) && !c!.disabled),
      };
    });
  }

  async submitEditActionAndCaptureResponse(
    action: OrderSaveAction
  ): Promise<{ status: number; method: string; body: any }> {
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          /\/api\/orders\/\d+/.test(res.url()) &&
          (res.request().method() === 'PUT' || res.request().method() === 'PATCH')
      ),
      this.getToolbarButton(action).click(),
    ]);
    let body: any = null;
    try {
      body = await response.json();
    } catch {
      body = await response.text();
    }
    return { status: response.status(), method: response.request().method(), body };
  }

  async observeDelayedLoadingState(delayMs: number = 800): Promise<boolean> {
    let sawLoading = false;
    const handler = async (route: any) => {
      await new Promise((r) => setTimeout(r, delayMs));
      try {
        await route.continue();
      } catch {
        // Ignore if route was already unrouted
      }
    };
    await this.page.route('**/api/orders*', handler);
    try {
      const responsePromise = this.page.waitForResponse(
        (res) => res.url().includes('/api/orders') && res.request().method() === 'GET'
      );
      await this.searchInput.fill('');
      await this.listSearchButton.click();
      await this.page.waitForTimeout(200);
      const tbodyText = (await this.ordersTable.locator('tbody').innerText()).trim();
      sawLoading = tbodyText.includes(ordersData.messages.loadingOrders);
      await responsePromise;
    } finally {
      await this.page.unroute('**/api/orders*', handler);
    }
    await this.waitForOrdersTableLoaded();
    return sawLoading;
  }

  async triggerOrdersFetchErrorAndGetText(): Promise<string> {
    const handler = async (route: any) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Simulated server error' }),
      });
    };
    await this.page.route('**/api/orders*', handler);
    try {
      await this.searchInput.fill('ctmq96_err_check');
      await this.listSearchButton.click();
      await this.tableErrorCell.waitFor({ state: 'visible', timeout: 8000 });
      return (await this.tableErrorCell.textContent())?.trim() || '';
    } finally {
      await this.page.unroute('**/api/orders*', handler);
    }
  }

  async triggerOrdersFetch401AndWaitForLogin(): Promise<string> {
    const handler = async (route: any) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Unauthorized' }),
      });
    };
    await this.page.route('**/api/orders*', handler);
    try {
      await this.searchInput.fill('ctmq96_unauth_check');
      await this.listSearchButton.click();
      await this.page.waitForURL('**/login', { timeout: 8000 });
      return this.page.url();
    } finally {
      await this.page.unroute('**/api/orders*', handler);
    }
  }

  async listOrdersViaApi(queryString: string = ''): Promise<{ status: number; data: any }> {
    return this.apiJson('GET', `/api/orders${queryString}`);
  }

  async listOrdersUnauthenticatedViaApi(): Promise<number> {
    const res = await fetch(`${getStagingOrigin()}/api/orders`, { method: 'GET' });
    return res.status;
  }

  async createAdditionalActiveClientViaApi(
    fullName: string,
    email: string,
    cleanup: TestCleanup
  ): Promise<{ id: number; fullName: string }> {
    const clientsList = await this.apiJson('GET', '/api/clients?page=1&pageSize=10');
    const sampleId = clientsList.data?.items?.[0]?.id || 1;
    const sample = (await this.apiJson('GET', `/api/clients/${sampleId}`)).data;
    const res = await this.apiJson('POST', '/api/clients', {
      ...sample,
      id: undefined,
      createdAt: undefined,
      updatedAt: undefined,
      fullName,
      email,
      status: 'Active',
    });
    if (res.status !== 201 || !res.data?.id) {
      throw new Error(`Failed to create secondary Active client (${res.status}): ${JSON.stringify(res.data)}`);
    }
    cleanup.trackClient(res.data.id);
    return { id: Number(res.data.id), fullName };
  }

  // --- Long Term Orders List, Search, Pagination & Edit Modal Helpers (CTMQ-105) ---

  async gotoLongTermAndWaitForList(): Promise<void> {
    await this.gotoLongTerm();
    await this.waitForOrdersTableLoaded();
  }

  async openEditLongTermOrderModalById(orderId: number | string): Promise<{ status: number; body: any }> {
    const orderIdButton = this.page
      .locator('tbody tr td:first-child')
      .getByRole('button', { name: String(orderId), exact: true })
      .first();
    await orderIdButton.waitFor({ state: 'visible', timeout: 10000 });
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          new RegExp(`/api/long-term-orders/${escapeRegExp(String(orderId))}(?:\\?|$)`).test(res.url()) &&
          res.request().method() === 'GET'
      ),
      orderIdButton.click(),
    ]);
    await this.modalDialog.waitFor({ state: 'visible', timeout: 10000 });
    await this.orderTypeSelect.locator('option').nth(1).waitFor({ state: 'attached', timeout: 10000 });
    await this.page.waitForFunction(
      () => {
        const startEl = document.querySelector<HTMLInputElement>('#order-start-date');
        const endEl = document.querySelector<HTMLInputElement>('#order-end-date');
        const shiftEl = document.querySelector<HTMLSelectElement>('#order-shift');
        return Boolean(startEl?.value && endEl?.value && shiftEl?.value);
      },
      null,
      { timeout: 10000 }
    );
    // Allow React hydration effects after GET /api/long-term-orders/:id to settle
    await this.page.waitForTimeout(300);
    let body: any = null;
    try {
      body = await response.json();
    } catch {
      body = await response.text();
    }
    return { status: response.status(), body };
  }

  async getLongTermEditFormValuesSnapshot(): Promise<LongTermEditFormValuesSnapshot> {
    return this.modalDialog.evaluate((el) => {
      const clientEl = el.querySelector<HTMLInputElement>('#order-client');
      const tempEl = el.querySelector<HTMLInputElement>('#order-temp');
      const startDateEl = el.querySelector<HTMLInputElement>('#order-start-date');
      const endDateEl = el.querySelector<HTMLInputElement>('#order-end-date');
      const shiftEl = el.querySelector<HTMLSelectElement>('#order-shift');
      const startEl = el.querySelector<HTMLInputElement>('#order-start-time');
      const endEl = el.querySelector<HTMLInputElement>('#order-end-time');
      const certEl = el.querySelector<HTMLButtonElement>('#order-certification');
      const specEl = el.querySelector<HTMLButtonElement>('#order-specialty');
      const typeEl = el.querySelector<HTMLSelectElement>('#order-type');
      const controls = [clientEl, tempEl, startDateEl, endDateEl, shiftEl, startEl, endEl, certEl, specEl, typeEl];
      return {
        client: clientEl?.value || '',
        temp: tempEl?.value || '',
        startDate: startDateEl?.value || '',
        endDate: endDateEl?.value || '',
        shiftValue: shiftEl?.value || '',
        startTime: startEl?.value || '',
        endTime: endEl?.value || '',
        certificationText: (certEl?.textContent || '').replace(/×/g, '').trim(),
        specialtyText: (specEl?.textContent || '').replace(/×/g, '').trim(),
        orderTypeValue: typeEl?.value || '',
        allFieldsEditable: controls.every((c) => Boolean(c) && !c!.disabled),
      };
    });
  }

  async fillLongTermEndDate(endDateIso: string): Promise<void> {
    await this.endDateInput.fill(endDateIso);
  }

  async submitEditLongTermActionAndCaptureResponse(
    action: OrderSaveAction
  ): Promise<{ status: number; method: string; body: any }> {
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          /\/api\/long-term-orders\/\d+/.test(res.url()) &&
          (res.request().method() === 'PUT' || res.request().method() === 'PATCH')
      ),
      this.getToolbarButton(action).click(),
    ]);
    let body: any = null;
    try {
      body = await response.json();
    } catch {
      body = await response.text();
    }
    return { status: response.status(), method: response.request().method(), body };
  }

  async getRowByOrderIdAsMap(orderId: number | string): Promise<Record<string, string>> {
    const headers = (await this.tableHeaders.allTextContents()).map((h) => h.trim());
    const cells = await this.getRowCellsByOrderId(orderId);
    const map: Record<string, string> = {};
    headers.forEach((h, idx) => {
      map[h] = cells[idx] ?? '';
    });
    return map;
  }

  async searchLongTermOrders(query: string): Promise<void> {
    await this.searchInput.fill(query);
    await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('/api/long-term-orders') && res.request().method() === 'GET'
      ),
      this.listSearchButton.click(),
    ]);
    await this.waitForOrdersTableLoaded();
  }

  async goToNextLongTermPage(): Promise<void> {
    await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('/api/long-term-orders') && res.request().method() === 'GET'
      ),
      this.nextPageButton.click(),
    ]);
    await this.waitForOrdersTableLoaded();
  }

  async goToPreviousLongTermPage(): Promise<void> {
    await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('/api/long-term-orders') && res.request().method() === 'GET'
      ),
      this.previousPageButton.click(),
    ]);
    await this.waitForOrdersTableLoaded();
  }

  async observeDelayedLongTermLoadingState(delayMs: number = 800): Promise<boolean> {
    let sawLoading = false;
    const handler = async (route: any) => {
      await new Promise((r) => setTimeout(r, delayMs));
      try {
        await route.continue();
      } catch {
        // Ignore if route was already unrouted
      }
    };
    await this.page.route('**/api/long-term-orders?*', handler);
    try {
      const responsePromise = this.page.waitForResponse(
        (res) => res.url().includes('/api/long-term-orders') && res.request().method() === 'GET'
      );
      await this.searchInput.fill('');
      await this.listSearchButton.click();
      await this.page.waitForTimeout(200);
      const tbodyText = (await this.ordersTable.locator('tbody').innerText()).trim();
      sawLoading = tbodyText.includes(ordersData.messages.loadingOrders);
      await responsePromise;
    } finally {
      await this.page.unroute('**/api/long-term-orders?*', handler);
    }
    await this.waitForOrdersTableLoaded();
    return sawLoading;
  }

  async triggerLongTermFetchErrorAndGetText(): Promise<string> {
    const handler = async (route: any) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Simulated server error' }),
      });
    };
    await this.page.route('**/api/long-term-orders?*', handler);
    try {
      await this.searchInput.fill('ctmq105_err_check');
      await this.listSearchButton.click();
      await this.tableErrorCell.waitFor({ state: 'visible', timeout: 8000 });
      return (await this.tableErrorCell.textContent())?.trim() || '';
    } finally {
      await this.page.unroute('**/api/long-term-orders?*', handler);
    }
  }

  async triggerLongTermFetch401AndWaitForLogin(): Promise<string> {
    const handler = async (route: any) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Unauthorized' }),
      });
    };
    await this.page.route('**/api/long-term-orders?*', handler);
    try {
      await this.searchInput.fill('ctmq105_unauth_check');
      await this.listSearchButton.click();
      await this.page.waitForURL('**/login', { timeout: 8000 });
      return this.page.url();
    } finally {
      await this.page.unroute('**/api/long-term-orders?*', handler);
    }
  }

  async listLongTermOrdersViaApi(queryString: string = ''): Promise<{ status: number; data: any }> {
    return this.apiJson('GET', `/api/long-term-orders${queryString}`);
  }

  async getLongTermOrderViaApi(orderId: number | string): Promise<{ status: number; data: any }> {
    return this.apiJson('GET', `/api/long-term-orders/${orderId}`);
  }

  async updateLongTermOrderViaApi(
    orderId: number | string,
    payload: Record<string, unknown>
  ): Promise<{ status: number; data: any }> {
    return this.apiJson('PUT', `/api/long-term-orders/${orderId}`, payload);
  }

  async getLongTermOrdersUnauthenticatedStatuses(
    sampleId: number | string = 1
  ): Promise<{ listStatus: number; getByIdStatus: number; putStatus: number }> {
    const origin = getStagingOrigin();
    const [listRes, getRes, putRes] = await Promise.all([
      fetch(`${origin}/api/long-term-orders`, { method: 'GET' }),
      fetch(`${origin}/api/long-term-orders/${sampleId}`, { method: 'GET' }),
      fetch(`${origin}/api/long-term-orders/${sampleId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
    ]);
    return {
      listStatus: listRes.status,
      getByIdStatus: getRes.status,
      putStatus: putRes.status,
    };
  }

  async getReusableActiveLongTermMasterData(): Promise<ReusableLongTermMasterData> {
    const [clientsRes, tempsRes, shiftsRes, certsRes, specsRes, ltTypesRes] = await Promise.all([
      this.apiJson('GET', '/api/clients?status=Active&page=1&pageSize=100'),
      this.apiJson('GET', '/api/temps?status=Active&page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/shifts?page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/certifications?status=Active&page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/specialties?status=Active&page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/order-types?category=LongTerm&page=1&pageSize=100'),
    ]);
    const byIdAsc = (a: any, b: any) => Number(a?.id ?? 0) - Number(b?.id ?? 0);
    const clients = [...(Array.isArray(clientsRes.data) ? clientsRes.data : clientsRes.data?.items || [])].sort(
      byIdAsc
    );
    const temps = [...(Array.isArray(tempsRes.data) ? tempsRes.data : tempsRes.data?.items || [])].sort(byIdAsc);
    const shifts = [...(Array.isArray(shiftsRes.data) ? shiftsRes.data : shiftsRes.data?.items || [])].sort(byIdAsc);
    const certs = [...(Array.isArray(certsRes.data) ? certsRes.data : certsRes.data?.items || [])].sort(byIdAsc);
    const specs = [...(Array.isArray(specsRes.data) ? specsRes.data : specsRes.data?.items || [])].sort(byIdAsc);
    const ltTypes = (Array.isArray(ltTypesRes.data) ? ltTypesRes.data : ltTypesRes.data?.items || [])
      .filter((t: any) => !t.isHidden && t.status !== 'Hidden')
      .sort(byIdAsc);

    const activeClient = clients[0];
    const activeTemp = temps.find((t: any) => t.firstName && t.lastName) || temps[0];
    const canonicalShiftLower = defaultEntities.shift.name.toLowerCase();
    const canonicalLongTermLower = defaultEntities.orderTypes.longTerm.toLowerCase();
    const canonicalCertLower = defaultEntities.certification.toLowerCase();
    const canonicalSpecLower = defaultEntities.specialty.toLowerCase();

    const activeShift =
      shifts.find((s: any) => String(s.name || '').trim().toLowerCase() === canonicalShiftLower) ||
      shifts.find((s: any) => s.isDefault) ||
      shifts[0];
    const defaultLtType =
      ltTypes.find((t: any) => String(t.name || '').trim().toLowerCase() === canonicalLongTermLower) ||
      ltTypes.find((t: any) => t.isDefault) ||
      ltTypes[0];

    const orderedCerts = [
      ...certs.filter((c: any) => String(c.name || '').trim().toLowerCase() === canonicalCertLower),
      ...certs.filter((c: any) => String(c.name || '').trim().toLowerCase() !== canonicalCertLower),
    ];
    const orderedSpecs = [
      ...specs.filter((s: any) => String(s.name || '').trim().toLowerCase() === canonicalSpecLower),
      ...specs.filter((s: any) => String(s.name || '').trim().toLowerCase() !== canonicalSpecLower),
    ];

    let chosenCert: any = null;
    let chosenSpec: any = null;
    for (const c of orderedCerts) {
      const mapped = orderedSpecs.find((s: any) => {
        const mappedCerts = String(s.certificationMapping || '')
          .split(',')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean);
        const mappedSpecs = String(c.mappedSpecialties || c.specialtyMapping || '')
          .split(',')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean);
        return (
          mappedCerts.includes(String(c.name || '').trim().toLowerCase()) ||
          mappedSpecs.includes(String(s.name || '').trim().toLowerCase())
        );
      });
      if (mapped) {
        chosenCert = c;
        chosenSpec = mapped;
        break;
      }
    }

    if (!activeClient || !activeTemp || !activeShift || !chosenCert || !chosenSpec || !defaultLtType) {
      throw new Error('Missing required active master data on staging for Long Term Orders tests.');
    }

    return {
      clientId: Number(activeClient.id),
      clientFullName: String(activeClient.fullName || activeClient.name),
      tempId: Number(activeTemp.id),
      tempFirstName: String(activeTemp.firstName),
      tempLastName: String(activeTemp.lastName),
      tempFullName: `${activeTemp.firstName} ${activeTemp.lastName}`,
      shiftId: Number(activeShift.id),
      shiftName: String(activeShift.name),
      shiftDisplayLabel: `${activeShift.name} (${activeShift.startTime} - ${activeShift.endTime})`,
      shiftStart24h: to24HourTime(activeShift.startTime),
      shiftEnd24h: to24HourTime(activeShift.endTime),
      shiftStartDisplay: String(activeShift.startTime),
      shiftEndDisplay: String(activeShift.endTime),
      certName: String(chosenCert.name),
      specName: String(chosenSpec.name),
      defaultLongTermOrderTypeId: Number(defaultLtType.id),
      defaultLongTermOrderTypeName: String(defaultLtType.name),
    };
  }

  // ---------------------------------------------------------------------------
  // Orders Status Column & Lifecycle Helpers (CTMQ-106)
  // ---------------------------------------------------------------------------

  async getReusableActivePerDiemMasterData(): Promise<ReusablePerDiemMasterData> {
    const [clientsRes, tempsRes, shiftsRes, certsRes, specsRes, pdTypesRes] = await Promise.all([
      this.apiJson('GET', '/api/clients?status=Active&page=1&pageSize=100'),
      this.apiJson('GET', '/api/temps?status=Active&page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/shifts?page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/certifications?status=Active&page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/specialties?status=Active&page=1&pageSize=100'),
      this.apiJson('GET', '/api/admin/order-types?category=PerDiem&page=1&pageSize=100'),
    ]);
    // Sort oldest-first (id ASC) so parallel-worker transient records (highest IDs) are never selected
    const byIdAsc = (a: any, b: any) => Number(a?.id ?? 0) - Number(b?.id ?? 0);
    const clients = [...(Array.isArray(clientsRes.data) ? clientsRes.data : clientsRes.data?.items || [])].sort(byIdAsc);
    const temps = [...(Array.isArray(tempsRes.data) ? tempsRes.data : tempsRes.data?.items || [])].sort(byIdAsc);
    const shifts = [...(Array.isArray(shiftsRes.data) ? shiftsRes.data : shiftsRes.data?.items || [])].sort(byIdAsc);
    const certs = [...(Array.isArray(certsRes.data) ? certsRes.data : certsRes.data?.items || [])].sort(byIdAsc);
    const specs = [...(Array.isArray(specsRes.data) ? specsRes.data : specsRes.data?.items || [])].sort(byIdAsc);
    const pdTypes = (Array.isArray(pdTypesRes.data) ? pdTypesRes.data : pdTypesRes.data?.items || [])
      .filter((t: any) => !t.isHidden && t.status !== 'Hidden')
      .sort(byIdAsc);

    const activeClient = clients[0];
    const activeTemp = temps.find((t: any) => t.firstName && t.lastName) || temps[0];
    const canonicalShiftLower = defaultEntities.shift.name.toLowerCase();
    const canonicalPerDiemLower = defaultEntities.orderTypes.perDiem.toLowerCase();
    const canonicalCertLower = defaultEntities.certification.toLowerCase();
    const canonicalSpecLower = defaultEntities.specialty.toLowerCase();

    const activeShift =
      shifts.find((s: any) => String(s.name || '').trim().toLowerCase() === canonicalShiftLower) ||
      shifts.find((s: any) => s.isDefault) ||
      shifts[0];
    const defaultPdType =
      pdTypes.find((t: any) => String(t.name || '').trim().toLowerCase() === canonicalPerDiemLower) ||
      pdTypes.find((t: any) => t.isDefault) ||
      pdTypes[0];

    const orderedCerts = [
      ...certs.filter((c: any) => String(c.name || '').trim().toLowerCase() === canonicalCertLower),
      ...certs.filter((c: any) => String(c.name || '').trim().toLowerCase() !== canonicalCertLower),
    ];
    const orderedSpecs = [
      ...specs.filter((s: any) => String(s.name || '').trim().toLowerCase() === canonicalSpecLower),
      ...specs.filter((s: any) => String(s.name || '').trim().toLowerCase() !== canonicalSpecLower),
    ];

    let chosenCert: any = null;
    let chosenSpec: any = null;
    for (const c of orderedCerts) {
      const mapped = orderedSpecs.find((s: any) => {
        const mappedCerts = String(s.certificationMapping || '')
          .split(',')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean);
        const mappedSpecs = String(c.mappedSpecialties || c.specialtyMapping || '')
          .split(',')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean);
        return (
          mappedCerts.includes(String(c.name || '').trim().toLowerCase()) ||
          mappedSpecs.includes(String(s.name || '').trim().toLowerCase())
        );
      });
      if (mapped) {
        chosenCert = c;
        chosenSpec = mapped;
        break;
      }
    }

    if (!activeClient || !activeTemp || !activeShift || !chosenCert || !chosenSpec || !defaultPdType) {
      throw new Error('Missing required active master data on staging for Per Diem Orders status tests.');
    }

    return {
      clientId: Number(activeClient.id),
      clientFullName: String(activeClient.fullName || activeClient.name),
      tempId: Number(activeTemp.id),
      tempFirstName: String(activeTemp.firstName),
      tempLastName: String(activeTemp.lastName),
      tempFullName: `${activeTemp.firstName} ${activeTemp.lastName}`,
      shiftId: Number(activeShift.id),
      shiftName: String(activeShift.name),
      shiftStart24h: to24HourTime(activeShift.startTime),
      shiftEnd24h: to24HourTime(activeShift.endTime),
      certName: String(chosenCert.name),
      specName: String(chosenSpec.name),
      defaultPerDiemOrderTypeId: Number(defaultPdType.id),
      defaultPerDiemOrderTypeName: String(defaultPdType.name),
    };
  }

  async getOrderStatusBadge(orderId: number | string): Promise<OrderStatusBadgeSnapshot> {
    await this.waitForOrdersTableLoaded();
    return this.page.evaluate((idStr) => {
      const headers = Array.from(document.querySelectorAll('main table thead th')).map((th) =>
        (th.textContent || '').trim()
      );
      const statusColIdx = headers.indexOf('Status');
      const rows = Array.from(document.querySelectorAll('main table tbody tr'));
      for (const row of rows) {
        const cells = Array.from(row.querySelectorAll('td'));
        if (cells.length <= Math.max(1, statusColIdx)) continue;
        const firstText = (cells[0].textContent || '').trim();
        if (firstText === idStr) {
          const statusCell = cells[statusColIdx >= 0 ? statusColIdx : 1];
          const badge = statusCell.querySelector('span') || statusCell;
          return {
            found: true,
            tagName: badge.tagName,
            text: (badge.textContent || '').trim(),
            className: badge.getAttribute('class') || '',
            title: badge.getAttribute('title'),
            ariaLabel: badge.getAttribute('aria-label'),
            statusColumnIndex: statusColIdx,
          };
        }
      }
      return {
        found: false,
        tagName: '',
        text: '',
        className: '',
        title: null,
        ariaLabel: null,
        statusColumnIndex: statusColIdx,
      };
    }, String(orderId));
  }

  async getOrdersFilterSelectCount(): Promise<number> {
    return this.page.locator('main select').count();
  }

  async updateOrderViaApi(orderId: number | string, payload: Record<string, unknown>): Promise<{ status: number; data: any }> {
    return this.apiJson('PUT', `/api/orders/${orderId}`, payload);
  }

  /**
   * Registers a pre-teardown API reassignment on an editable Per Diem Order back to canonical
   * Tier 1 defaults (`RN`, `ER`, `8D`, `Per Diem`) so `TestCleanup` can delete any throwaway
   * master lookup (e.g., alternate Order Type or Certification) without hitting `409 Conflict`.
   */
  registerOrderResetToDefaultsOnCleanup(
    cleanup: TestCleanup,
    orderId: number | string | undefined | null,
    seed: OrderSeedContext
  ): void {
    if (orderId === undefined || orderId === null) return;
    cleanup.registerPreTeardown(async () => {
      const getRes = await this.page.request.get(`/api/orders/${orderId}`, { timeout: 15000 });
      if (!getRes.ok()) return;
      const existing = await getRes.json().catch(() => null);
      if (!existing || String(existing.status || '').toLowerCase() === 'voided') return;
      await this.page.request.put(`/api/orders/${orderId}`, {
        timeout: 15000,
        data: {
          clientId: Number(existing.clientId ?? seed.activeClientId),
          tempId: existing.tempId ?? null,
          jobDate: String(existing.jobDate || '').slice(0, 10),
          shiftOptionId: seed.shiftId,
          startTime: seed.shiftStart24h,
          endTime: seed.shiftEnd24h,
          certification: seed.baseCertName,
          specialty: seed.baseSpecName,
          orderTypeId: seed.defaultOrderTypeId,
          ...(existing.notes !== undefined && existing.notes !== null ? { notes: existing.notes } : {}),
        },
      });
    });
  }

  /**
   * Registers a pre-teardown API reassignment on an editable Long-Term Order back to canonical
   * Tier 1 defaults (`RN`, `ER`, `8D`, `Travel`) so `TestCleanup` can delete any throwaway
   * master lookup (e.g., alternate Long Term Order Type) without hitting `409 Conflict`.
   */
  registerLongTermOrderResetToDefaultsOnCleanup(
    cleanup: TestCleanup,
    orderId: number | string | undefined | null,
    seed: OrderSeedContext
  ): void {
    if (orderId === undefined || orderId === null) return;
    cleanup.registerPreTeardown(async () => {
      const getRes = await this.page.request.get(`/api/long-term-orders/${orderId}`, { timeout: 15000 });
      if (!getRes.ok()) return;
      const existing = await getRes.json().catch(() => null);
      if (!existing || String(existing.status || '').toLowerCase() === 'voided') return;
      await this.page.request.put(`/api/long-term-orders/${orderId}`, {
        timeout: 15000,
        data: {
          clientId: Number(existing.clientId ?? seed.activeClientId),
          tempId: existing.tempId ?? null,
          startDate: String(existing.startDate || '').slice(0, 10),
          endDate: String(existing.endDate || '').slice(0, 10),
          shiftOptionId: seed.shiftId,
          startTime: seed.shiftStart24h,
          endTime: seed.shiftEnd24h,
          certification: seed.baseCertName,
          specialty: seed.baseSpecName,
          orderTypeId: seed.defaultLongTermOrderTypeId,
          ...(existing.notes !== undefined && existing.notes !== null ? { notes: existing.notes } : {}),
        },
      });
    });
  }

  async voidOrderViaApi(orderId: number | string): Promise<{ status: number; data: any }> {
    return this.apiJson('POST', `/api/orders/${orderId}/void`);
  }

  async getOrdersUnauthenticatedStatuses(sampleId: number | string = 1): Promise<{
    get: number;
    post: number;
    put: number;
  }> {
    const origin = getStagingOrigin();
    const [getRes, postRes, putRes] = await Promise.all([
      fetch(`${origin}/api/orders`, { method: 'GET' }),
      fetch(`${origin}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      fetch(`${origin}/api/orders/${sampleId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
    ]);
    return { get: getRes.status, post: postRes.status, put: putRes.status };
  }

  async verifyVoidedOrderBadgeViaControlledResponse(syntheticOrderId: number): Promise<OrderStatusBadgeSnapshot> {
    const handler = async (route: any) => {
      if (route.request().method() === 'GET' && !/\/api\/orders\/\d+/.test(route.request().url())) {
        const resp = await route.fetch();
        const data = await resp.json();
        const template = (Array.isArray(data.items) && data.items[0]) || {
          id: syntheticOrderId,
          clientId: 1,
          clientName: 'Controlled Client',
          tempId: null,
          tempName: null,
          jobDate: '2026-12-20',
          shiftOptionId: 1,
          shiftName: '8D',
          startTime: '07:00 AM',
          endTime: '03:00 PM',
          certification: 'RN',
          specialty: 'ICU',
          orderTypeId: 1,
          orderTypeName: 'Per Diem',
          longTermOrderId: null,
          status: 'Voided',
        };
        data.items = [{ ...template, id: syntheticOrderId, status: 'Voided' }, ...(data.items || [])];
        data.totalCount = (data.totalCount || 0) + 1;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
      } else {
        await route.continue();
      }
    };
    await this.page.route('**/api/orders*', handler);
    try {
      await this.gotoOrdersAndWaitForList();
      return await this.getOrderStatusBadge(syntheticOrderId);
    } finally {
      await this.page.unroute('**/api/orders*', handler);
    }
  }

  async getOrdersTableStateColSpans(emptyQuery: string): Promise<OrdersTableStateColSpanSnapshot> {
    await this.gotoOrdersAndWaitForList();
    const headerCount = await this.tableHeaders.count();

    // 1. Empty state via non-matching search
    await this.searchOrders(emptyQuery);
    const emptyInfo = await this.page.evaluate(() => {
      const td = document.querySelector('main table tbody td');
      return {
        text: (td?.textContent || '').trim(),
        colSpan: Number(td?.getAttribute('colspan') || '0'),
      };
    });

    // 2. Loading state via delayed GET /api/orders
    let releaseLoading: (() => void) | null = null;
    const loadingGate = new Promise<void>((resolve) => {
      releaseLoading = resolve;
    });
    const loadingHandler = async (route: any) => {
      if (route.request().method() === 'GET') {
        await loadingGate;
      }
      try {
        await route.continue();
      } catch {
        // Ignore if unrouted
      }
    };
    await this.page.route('**/api/orders*', loadingHandler);
    let loadingInfo = { text: '', colSpan: 0 };
    try {
      const reloadPromise = this.page.reload({ waitUntil: 'domcontentloaded' });
      await this.ordersTable.locator('tbody td', { hasText: ordersData.messages.loadingOrders }).waitFor({
        state: 'visible',
        timeout: 10000,
      });
      loadingInfo = await this.page.evaluate(() => {
        const td = document.querySelector('main table tbody td');
        return {
          text: (td?.textContent || '').trim(),
          colSpan: Number(td?.getAttribute('colspan') || '0'),
        };
      });
      releaseLoading!();
      await reloadPromise;
    } finally {
      await this.page.unroute('**/api/orders*', loadingHandler);
    }
    await this.waitForOrdersTableLoaded();

    // 3. Error state via mocked 500 response
    const errorHandler = async (route: any) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Simulated server error' }),
        });
      } else {
        await route.continue();
      }
    };
    await this.page.route('**/api/orders*', errorHandler);
    let errorInfo = { text: '', colSpan: 0 };
    try {
      await this.searchInput.fill('ctmq106_err_colspan');
      await this.listSearchButton.click();
      await this.tableErrorCell.waitFor({ state: 'visible', timeout: 8000 });
      errorInfo = await this.page.evaluate(() => {
        const td = document.querySelector('main table tbody td.text-red-700');
        return {
          text: (td?.textContent || '').trim(),
          colSpan: Number(td?.getAttribute('colspan') || '0'),
        };
      });
    } finally {
      await this.page.unroute('**/api/orders*', errorHandler);
    }

    return {
      headerCount,
      loadingText: loadingInfo.text,
      loadingColSpan: loadingInfo.colSpan,
      emptyText: emptyInfo.text,
      emptyColSpan: emptyInfo.colSpan,
      errorText: errorInfo.text,
      errorColSpan: errorInfo.colSpan,
    };
  }

  async getOrdersStatusDbAudit(): Promise<OrderStatusDbAudit> {
    const colInfo = await queryOne<{
      column_name: string;
      data_type: string;
      character_maximum_length: number;
      is_nullable: string;
    }>(
      `SELECT column_name, data_type, character_maximum_length, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'status'`
    );
    const stats = await queryOne<{
      total_orders: number;
      null_count: number;
      invalid_count: number;
      open_with_temp_mismatch: number;
      filled_without_temp_mismatch: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_orders,
         COUNT(*) FILTER (WHERE status IS NULL)::int AS null_count,
         COUNT(*) FILTER (WHERE status NOT IN ('Open', 'Filled', 'Voided'))::int AS invalid_count,
         COUNT(*) FILTER (WHERE status = 'Open' AND temp_id IS NOT NULL)::int AS open_with_temp_mismatch,
         COUNT(*) FILTER (WHERE status = 'Filled' AND temp_id IS NULL)::int AS filled_without_temp_mismatch
       FROM orders`
    );
    return {
      columnName: colInfo?.column_name || '',
      dataType: colInfo?.data_type || '',
      maxLength: Number(colInfo?.character_maximum_length || 0),
      isNullable: colInfo?.is_nullable || '',
      totalOrders: stats?.total_orders ?? 0,
      nullCount: stats?.null_count ?? -1,
      invalidCount: stats?.invalid_count ?? -1,
      openWithTempMismatch: stats?.open_with_temp_mismatch ?? -1,
      filledWithoutTempMismatch: stats?.filled_without_temp_mismatch ?? -1,
    };
  }

  // ---------------------------------------------------------------------------
  // Order Modal Status Box, Void Order & Long Term Status Helpers (CTMQ-107)
  // ---------------------------------------------------------------------------

  async getModalStatusBoxSnapshot(): Promise<ModalStatusBoxSnapshot> {
    const count = await this.modalStatusBox.count();
    if (count === 0) {
      return {
        visible: false,
        text: '',
        className: '',
        fontWeight: 0,
        inLowerHalf: false,
        inRightHalf: false,
      };
    }
    const visible = await this.modalStatusBox.isVisible();
    if (!visible) {
      return {
        visible: false,
        text: '',
        className: '',
        fontWeight: 0,
        inLowerHalf: false,
        inRightHalf: false,
      };
    }
    return this.modalDialog.evaluate((dialog) => {
      const box = dialog.querySelector('[data-testid="order-status-box"]') as HTMLElement | null;
      if (!box) {
        return {
          visible: false,
          text: '',
          className: '',
          fontWeight: 0,
          inLowerHalf: false,
          inRightHalf: false,
        };
      }
      const dRect = dialog.getBoundingClientRect();
      const bRect = box.getBoundingClientRect();
      const cs = window.getComputedStyle(box);
      return {
        visible: true,
        text: (box.textContent || '').trim(),
        className: box.getAttribute('class') || '',
        fontWeight: Number(cs.fontWeight) || 0,
        inLowerHalf: bRect.top >= dRect.top + dRect.height * 0.5,
        inRightHalf: bRect.left >= dRect.left + dRect.width * 0.4,
      };
    });
  }

  async submitEditAndCaptureUpdate(
    kind: 'perDiem' | 'longTerm',
    orderId: number | string,
    action: OrderSaveAction
  ): Promise<{ status: number; body: any }> {
    const endpoint = kind === 'perDiem' ? `/api/orders/${orderId}` : `/api/long-term-orders/${orderId}`;
    const responsePromise = this.page.waitForResponse(
      (res) => res.url().includes(endpoint) && res.request().method() === 'PUT'
    );
    await this.clickSaveAction(action);
    const res = await responsePromise;
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { status: res.status(), body };
  }

  async clickVoidOrderAndCancel(): Promise<{ dialogText: string }> {
    await this.voidOrderButton.click();
    await this.voidConfirmDialog.waitFor({ state: 'visible', timeout: 8000 });
    const dialogText = ((await this.voidConfirmDialog.textContent()) || '').trim();
    await this.voidConfirmCancelButton.click();
    await this.voidConfirmDialog.waitFor({ state: 'hidden', timeout: 8000 });
    return { dialogText };
  }

  async clickVoidOrderAndConfirm(
    kind: 'perDiem' | 'longTerm',
    orderId: number | string
  ): Promise<{ status: number; body: any }> {
    const endpoint =
      kind === 'perDiem' ? `/api/orders/${orderId}/void` : `/api/long-term-orders/${orderId}/void`;
    await this.voidOrderButton.click();
    await this.voidConfirmDialog.waitFor({ state: 'visible', timeout: 8000 });
    const responsePromise = this.page.waitForResponse(
      (res) => res.url().includes(endpoint) && res.request().method() === 'POST'
    );
    await this.voidConfirmSubmitButton.click();
    const res = await responsePromise;
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    await this.voidConfirmDialog.waitFor({ state: 'hidden', timeout: 8000 });
    return { status: res.status(), body };
  }

  async getVoidedModalLockoutSnapshot(): Promise<VoidedModalLockoutSnapshot> {
    const saveDoneDisabled = await this.getToolbarButton(ordersData.buttons.saveAndDone).isDisabled();
    const saveNewDisabled = await this.getToolbarButton(ordersData.buttons.saveAndNew).isDisabled();
    const saveCloneDisabled = await this.getToolbarButton(ordersData.buttons.saveAndClone).isDisabled();
    const resetFormDisabled = await this.getToolbarButton(ordersData.buttons.resetForm).isDisabled();
    const voidButtonCount = await this.voidOrderButton.count();
    const closeButtonDisabled = await this.modalCloseButton.isDisabled();

    const fieldChecks = await this.modalDialog.evaluate((dialog) => {
      const inputs = Array.from(dialog.querySelectorAll('input, select, textarea')) as HTMLInputElement[];
      const allInputsDisabled = inputs.length > 0 && inputs.every((el) => el.disabled);
      const lookupButtons = Array.from(dialog.querySelectorAll('button')).filter((btn) =>
        ['Search', 'Browse', 'Clear'].includes((btn.textContent || '').trim())
      ) as HTMLButtonElement[];
      const allLookupButtonsDisabled =
        lookupButtons.length > 0 && lookupButtons.every((btn) => btn.disabled);
      return { allInputsDisabled, allLookupButtonsDisabled };
    });

    return {
      saveDoneDisabled,
      saveNewDisabled,
      saveCloneDisabled,
      resetFormDisabled,
      voidButtonCount,
      closeButtonDisabled,
      allInputsDisabled: fieldChecks.allInputsDisabled,
      allLookupButtonsDisabled: fieldChecks.allLookupButtonsDisabled,
    };
  }

  async voidLongTermOrderViaApi(orderId: number | string): Promise<{ status: number; data: any }> {
    return this.apiJson('POST', `/api/long-term-orders/${orderId}/void`);
  }

  async getVoidEndpointsUnauthenticatedStatuses(
    perDiemId: number | string = 1,
    longTermId: number | string = 1
  ): Promise<{ perDiemVoidStatus: number; longTermVoidStatus: number }> {
    const origin = getStagingOrigin();
    const [pdRes, ltRes] = await Promise.all([
      fetch(`${origin}/api/orders/${perDiemId}/void`, { method: 'POST' }),
      fetch(`${origin}/api/long-term-orders/${longTermId}/void`, { method: 'POST' }),
    ]);
    return {
      perDiemVoidStatus: pdRes.status,
      longTermVoidStatus: ltRes.status,
    };
  }

  async getLongTermTableStateColSpans(emptyQuery: string): Promise<OrdersTableStateColSpanSnapshot> {
    await this.gotoLongTermAndWaitForList();
    const headerCount = await this.tableHeaders.count();

    // 1. Loading state colSpan (delayed list GET)
    let releaseLoading!: () => void;
    const loadingGate = new Promise<void>((resolve) => {
      releaseLoading = resolve;
    });
    const loadingHandler = async (route: any) => {
      if (route.request().method() === 'GET' && !/\/api\/long-term-orders\/\d+/.test(route.request().url())) {
        await loadingGate;
        await route.continue();
        return;
      }
      await route.continue();
    };
    await this.page.route('**/api/long-term-orders*', loadingHandler);
    let loadingInfo = { text: '', colSpan: 0 };
    try {
      const navPromise = this.page.goto(ordersData.longTermRoute, { waitUntil: 'domcontentloaded' });
      await this.ordersTable.locator('tbody td', { hasText: /Loading/i }).waitFor({
        state: 'visible',
        timeout: 10000,
      });
      loadingInfo = await this.ordersTable.evaluate((table) => {
        const td = table.querySelector('tbody tr td');
        return {
          text: (td?.textContent || '').trim(),
          colSpan: Number(td?.getAttribute('colspan') || 0),
        };
      });
      releaseLoading();
      await navPromise;
      await this.waitForOrdersTableLoaded();
    } finally {
      releaseLoading();
      await this.page.unroute('**/api/long-term-orders*', loadingHandler);
    }

    // 2. Empty state colSpan (non-matching search)
    await this.searchLongTermOrders(emptyQuery);
    const emptyInfo = await this.ordersTable.evaluate((table) => {
      const td = table.querySelector('tbody tr td');
      return {
        text: (td?.textContent || '').trim(),
        colSpan: Number(td?.getAttribute('colspan') || 0),
      };
    });

    // 3. Error state colSpan (HTTP 500)
    const errorHandler = async (route: any) => {
      if (route.request().method() === 'GET' && !/\/api\/long-term-orders\/\d+/.test(route.request().url())) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Simulated long term orders 500' }),
        });
        return;
      }
      await route.continue();
    };
    await this.page.route('**/api/long-term-orders*', errorHandler);
    let errorInfo = { text: '', colSpan: 0 };
    try {
      await this.searchInput.fill(`${emptyQuery}_err`);
      await this.listSearchButton.click();
      await this.tableErrorCell.waitFor({ state: 'visible', timeout: 10000 });
      errorInfo = await this.ordersTable.evaluate((table) => {
        const td = table.querySelector('tbody tr td');
        return {
          text: (td?.textContent || '').trim(),
          colSpan: Number(td?.getAttribute('colspan') || 0),
        };
      });
    } finally {
      await this.page.unroute('**/api/long-term-orders*', errorHandler);
    }

    return {
      headerCount,
      loadingText: loadingInfo.text,
      loadingColSpan: loadingInfo.colSpan,
      emptyText: emptyInfo.text,
      emptyColSpan: emptyInfo.colSpan,
      errorText: errorInfo.text,
      errorColSpan: errorInfo.colSpan,
    };
  }

  async getLongTermStatusDbAudit(): Promise<OrderStatusDbAudit> {
    const colInfo = await queryOne<{
      column_name: string;
      data_type: string;
      character_maximum_length: number;
      is_nullable: string;
    }>(
      `SELECT column_name, data_type, character_maximum_length, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'long_term_orders' AND column_name = 'status'`
    );
    const stats = await queryOne<{
      total_orders: number;
      null_count: number;
      invalid_count: number;
      open_with_temp_mismatch: number;
      filled_without_temp_mismatch: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_orders,
         COUNT(*) FILTER (WHERE status IS NULL)::int AS null_count,
         COUNT(*) FILTER (WHERE status NOT IN ('Open', 'Filled', 'Voided'))::int AS invalid_count,
         COUNT(*) FILTER (WHERE status = 'Open' AND temp_id IS NOT NULL)::int AS open_with_temp_mismatch,
         COUNT(*) FILTER (WHERE status = 'Filled' AND temp_id IS NULL)::int AS filled_without_temp_mismatch
       FROM long_term_orders`
    );
    return {
      columnName: colInfo?.column_name || '',
      dataType: colInfo?.data_type || '',
      maxLength: Number(colInfo?.character_maximum_length || 0),
      isNullable: colInfo?.is_nullable || '',
      totalOrders: stats?.total_orders ?? 0,
      nullCount: stats?.null_count ?? -1,
      invalidCount: stats?.invalid_count ?? -1,
      openWithTempMismatch: stats?.open_with_temp_mismatch ?? -1,
      filledWithoutTempMismatch: stats?.filled_without_temp_mismatch ?? -1,
    };
  }

  // ============================================================
  // CTMQ-109 — Edit Long Term Order "Orders" Button & In-Modal Orders View
  // ============================================================

  getCreateShiftLink(orderId: number | string): Locator {
    return this.modalDialog.getByRole('button', {
      name: `${ordersData.longTermOrdersModalView.createShiftLinkPrefix}${orderId}`,
      exact: true,
    });
  }

  async searchAndOpenEditLongTermOrderModalById(orderId: number | string): Promise<{ status: number; body: any }> {
    const idText = String(orderId);
    const idButton = this.page
      .locator('tbody tr td:first-child')
      .getByRole('button', { name: idText, exact: true })
      .first();
    if (!(await idButton.isVisible().catch(() => false))) {
      await this.searchLongTermOrders(idText);
    }
    return this.openEditLongTermOrderModalById(orderId);
  }

  async searchAndOpenEditPerDiemOrderModalById(orderId: number | string): Promise<void> {
    const idText = String(orderId);
    const idButton = this.page
      .locator('tbody tr td:first-child')
      .getByRole('button', { name: idText, exact: true })
      .first();
    if (!(await idButton.isVisible().catch(() => false))) {
      await this.searchOrders(idText);
    }
    await this.openEditOrderModalById(orderId);
  }

  async getOrdersButtonPlacementRelativeToResetForm(): Promise<{
    resetFormIndex: number;
    ordersIndex: number;
    isImmediatelyRightOfResetForm: boolean;
    resetFormX: number;
    ordersX: number;
    sameRow: boolean;
  }> {
    return this.modalDialog.evaluate(
      (el, labels) => {
        const visibleButtons = Array.from(el.querySelectorAll('button'))
          .map((btn) => {
            const rect = btn.getBoundingClientRect();
            return {
              text: (btn.textContent || '').trim(),
              x: Math.round(rect.x),
              y: Math.round(rect.y),
              visible: rect.width > 0 && rect.height > 0,
            };
          })
          .filter((b) => b.visible);
        const resetFormIndex = visibleButtons.findIndex((b) => b.text === labels.resetForm);
        const ordersIndex = visibleButtons.findIndex((b) => b.text === labels.orders);
        const resetBtn = resetFormIndex >= 0 ? visibleButtons[resetFormIndex] : null;
        const ordersBtn = ordersIndex >= 0 ? visibleButtons[ordersIndex] : null;
        const sameRow = Boolean(resetBtn && ordersBtn && Math.abs(ordersBtn.y - resetBtn.y) <= 6);
        const isImmediatelyRightOfResetForm = Boolean(
          resetBtn && ordersBtn && ordersIndex === resetFormIndex + 1 && ordersBtn.x > resetBtn.x && sameRow
        );
        return {
          resetFormIndex,
          ordersIndex,
          isImmediatelyRightOfResetForm,
          resetFormX: resetBtn?.x ?? -1,
          ordersX: ordersBtn?.x ?? -1,
          sameRow,
        };
      },
      {
        resetForm: ordersData.buttons.resetForm,
        orders: ordersData.longTermOrdersModalView.ordersButtonLabel,
      }
    );
  }

  async openInModalOrdersView(): Promise<void> {
    await this.modalOrdersButton.click();
    await this.modalTitle.waitFor({ state: 'visible', timeout: 8000 });
    await this.page.waitForFunction(
      (expected) =>
        (document.querySelector('#order-form-modal-title')?.textContent || '').trim() === expected,
      ordersData.longTermOrdersModalView.ordersViewHeading,
      { timeout: 8000 }
    );
  }

  async clickBackToLongTermOrder(orderId: number | string): Promise<void> {
    await this.modalBackToLongTermButton.click();
    await this.page.waitForFunction(
      (expected) =>
        (document.querySelector('#order-form-modal-title')?.textContent || '').trim() === expected,
      `${ordersData.headings.editLongTermOrderModalPrefix}${orderId}`,
      { timeout: 8000 }
    );
    await this.page.waitForFunction(
      () => {
        const typeEl = document.querySelector<HTMLSelectElement>('#order-type');
        const shiftEl = document.querySelector<HTMLSelectElement>('#order-shift');
        return Boolean(typeEl?.value && shiftEl?.value);
      },
      null,
      { timeout: 8000 }
    );
  }

  async clickCreateShiftLinkSafely(orderId: number | string): Promise<{
    consoleErrors: string[];
    pageErrors: string[];
    pathnameAfterClick: string;
    dialogVisible: boolean;
  }> {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const onConsole = (msg: { type: () => string; text: () => string }) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    };
    const onPageError = (err: Error) => {
      pageErrors.push(String(err));
    };
    this.page.on('console', onConsole);
    this.page.on('pageerror', onPageError);
    try {
      const shiftLink = this.getCreateShiftLink(orderId);
      await shiftLink.click();
      await this.page.waitForTimeout(300);
      const pathnameAfterClick = new URL(this.page.url()).pathname;
      const dialogVisible = await this.modalDialog.isVisible();
      // If deployed follow-up CTMQ-110 transitioned the modal in-place to "New Order", close back to "Orders" view
      const currentTitle = ((await this.modalTitle.textContent()) || '').trim();
      if (dialogVisible && currentTitle === ordersData.headings.modal) {
        await this.modalCloseButton.click();
        await this.page.waitForFunction(
          (expected) =>
            (document.querySelector('#order-form-modal-title')?.textContent || '').trim() === expected,
          ordersData.longTermOrdersModalView.ordersViewHeading,
          { timeout: 8000 }
        );
      }
      return { consoleErrors, pageErrors, pathnameAfterClick, dialogVisible };
    } finally {
      this.page.off('console', onConsole);
      this.page.off('pageerror', onPageError);
    }
  }

  async getModalAriaLabelledBy(): Promise<string | null> {
    return this.modalDialog.getAttribute('aria-labelledby');
  }

  async isLocatorKeyboardFocusable(locator: Locator): Promise<boolean> {
    await locator.focus();
    return locator.evaluate((el) => document.activeElement === el);
  }

  // ---------------------------------------------------------------------------
  // Linked Shift Orders from Long Term Order's Orders View (CTMQ-110)
  // ---------------------------------------------------------------------------

  async waitForLinkedOrdersViewSettled(): Promise<void> {
    await this.page.waitForFunction(
      (expectedHeading) => {
        const title = (document.querySelector('#order-form-modal-title')?.textContent || '').trim();
        if (title !== expectedHeading) return false;
        const dialog = document.querySelector('[role="dialog"]');
        if (!dialog) return false;
        const tbodyText = (dialog.querySelector('table tbody')?.textContent || '').trim();
        return tbodyText.length > 0 && !/^Loading/i.test(tbodyText);
      },
      ordersData.longTermOrdersModalView.ordersViewHeading,
      { timeout: 15000 }
    );
  }

  async openInModalOrdersViewAndWait(): Promise<void> {
    await this.openInModalOrdersView();
    await this.waitForLinkedOrdersViewSettled();
  }

  async openLinkedNewShiftModal(ltOrderId: number | string): Promise<void> {
    await this.getCreateShiftLink(ltOrderId).click();
    await this.page.waitForFunction(
      (expectedHeading) => {
        const title = (document.querySelector('#order-form-modal-title')?.textContent || '').trim();
        const typeEl = document.querySelector<HTMLSelectElement>('#order-type');
        const shiftEl = document.querySelector<HTMLSelectElement>('#order-shift');
        return title === expectedHeading && Boolean(typeEl?.value && shiftEl?.value);
      },
      ordersData.headings.modal,
      { timeout: 15000 }
    );
  }

  async getLinkedShiftFormSnapshot(): Promise<LinkedShiftFormSnapshot> {
    return this.modalDialog.evaluate((dialog) => {
      const stripChipClose = (text: string) => text.replace(/×\s*$/, '').trim();
      const clientEl = dialog.querySelector<HTMLInputElement>('#order-client');
      const tempEl = dialog.querySelector<HTMLInputElement>('#order-temp');
      const jobDateEl = dialog.querySelector<HTMLInputElement>('#order-job-date');
      const shiftEl = dialog.querySelector<HTMLSelectElement>('#order-shift');
      const startEl = dialog.querySelector<HTMLInputElement>('#order-start-time');
      const endEl = dialog.querySelector<HTMLInputElement>('#order-end-time');
      const certEl = dialog.querySelector<HTMLButtonElement>('#order-certification');
      const specEl = dialog.querySelector<HTMLButtonElement>('#order-specialty');
      const typeEl = dialog.querySelector<HTMLSelectElement>('#order-type');
      return {
        title: (dialog.querySelector('#order-form-modal-title')?.textContent || '').trim(),
        clientValue: clientEl?.value || '',
        clientDisabled: Boolean(clientEl?.disabled),
        tempValue: tempEl?.value || '',
        tempDisabled: Boolean(tempEl?.disabled),
        jobDateValue: jobDateEl?.value || '',
        jobDateMin: jobDateEl?.getAttribute('min') ?? null,
        jobDateMax: jobDateEl?.getAttribute('max') ?? null,
        jobDateDisabled: Boolean(jobDateEl?.disabled),
        shiftValue: shiftEl?.value || '',
        shiftText: (shiftEl?.selectedOptions?.[0]?.textContent || '').trim(),
        shiftDisabled: Boolean(shiftEl?.disabled),
        startTimeValue: startEl?.value || '',
        startTimeDisabled: Boolean(startEl?.disabled),
        endTimeValue: endEl?.value || '',
        endTimeDisabled: Boolean(endEl?.disabled),
        certificationText: stripChipClose(certEl?.textContent || ''),
        certificationDisabled: Boolean(certEl?.disabled),
        specialtyText: stripChipClose(specEl?.textContent || ''),
        specialtyDisabled: Boolean(specEl?.disabled),
        orderTypeValue: typeEl?.value || '',
        orderTypeText: (typeEl?.selectedOptions?.[0]?.textContent || '').trim(),
        orderTypeDisabled: Boolean(typeEl?.disabled),
      };
    });
  }

  async getLinkedOrdersTableSnapshot(): Promise<LinkedOrdersTableSnapshot> {
    return this.modalDialog.evaluate((dialog) => {
      const headers = Array.from(dialog.querySelectorAll('table thead th')).map((th) =>
        (th.textContent || '').trim()
      );
      const bodyRows = Array.from(dialog.querySelectorAll('table tbody tr'));
      if (bodyRows.length === 1 && bodyRows[0].querySelectorAll('td').length === 1) {
        return {
          headers,
          emptyText: (bodyRows[0].textContent || '').trim(),
          rows: [],
        };
      }
      const rows = bodyRows.map((tr) => {
        const cells = Array.from(tr.querySelectorAll('td')).map((td) => (td.textContent || '').trim());
        const badge = tr.querySelector('td:nth-child(2) span');
        return {
          orderId: Number(cells[0] || '0'),
          statusText: (cells[1] || '').trim(),
          badgeTitle: badge?.getAttribute('title') ?? null,
          badgeAriaLabel: badge?.getAttribute('aria-label') ?? null,
          badgeClass: badge?.getAttribute('class') || '',
          cells,
        };
      });
      return { headers, emptyText: '', rows };
    });
  }

  async submitLinkedShiftAndCaptureRequestResponse(
    action: OrderSaveAction
  ): Promise<{ status: number; requestBody: any; responseBody: any }> {
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) => res.url().includes('/api/orders') && res.request().method() === 'POST'
      ),
      this.getToolbarButton(action).click(),
    ]);
    let requestBody: any = null;
    try {
      requestBody = JSON.parse(response.request().postData() || '{}');
    } catch {
      requestBody = null;
    }
    let responseBody: any = null;
    try {
      responseBody = await response.json();
    } catch {
      responseBody = await response.text();
    }
    if (action === 'Save & Done' && response.status() >= 200 && response.status() < 300) {
      await this.waitForLinkedOrdersViewSettled();
    }
    return { status: response.status(), requestBody, responseBody };
  }

  async closeSubModalBackToOrdersView(): Promise<void> {
    await this.modalCloseButton.click();
    await this.waitForLinkedOrdersViewSettled();
  }

  async openLinkedShiftEditModalById(shiftOrderId: number | string): Promise<void> {
    const linkBtn = this.modalDialog
      .locator('table tbody tr td:first-child')
      .getByRole('button', { name: String(shiftOrderId), exact: true })
      .first();
    await linkBtn.waitFor({ state: 'visible', timeout: 10000 });
    await linkBtn.click();
    await this.page.waitForFunction(
      (expectedHeading) => {
        const title = (document.querySelector('#order-form-modal-title')?.textContent || '').trim();
        const typeEl = document.querySelector<HTMLSelectElement>('#order-type');
        const shiftEl = document.querySelector<HTMLSelectElement>('#order-shift');
        return title === expectedHeading && Boolean(typeEl?.value && shiftEl?.value);
      },
      `${ordersData.headings.editOrderModalPrefix}${shiftOrderId}`,
      { timeout: 15000 }
    );
  }

  async getModalFeedbackText(): Promise<string> {
    return this.modalDialog.evaluate((dialog) => {
      const el = dialog.querySelector('[role="status"], [role="alert"]');
      return (el?.textContent || '').trim();
    });
  }

  async getOrderViaApi(orderId: number | string): Promise<{ status: number; data: any }> {
    return this.apiJson('GET', `/api/orders/${orderId}`);
  }

  async listOrdersByLongTermOrderIdUnauthenticatedStatus(
    ltOrderId: number | string
  ): Promise<number> {
    const res = await fetch(`${getStagingOrigin()}/api/orders?longTermOrderId=${ltOrderId}`, {
      method: 'GET',
    });
    return res.status;
  }

  async getLinkedShiftDbSchemaAudit(): Promise<LinkedShiftDbSchemaAudit> {
    const col = await queryOne<{
      column_name: string;
      data_type: string;
      is_nullable: string;
    }>(
      `SELECT column_name, data_type, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'long_term_order_id'`
    );
    const fk = await queryOne<{
      constraint_name: string;
      delete_rule: string;
      foreign_table: string;
      foreign_column: string;
    }>(
      `SELECT tc.constraint_name, rc.delete_rule, ccu.table_name AS foreign_table, ccu.column_name AS foreign_column
       FROM information_schema.table_constraints tc
       JOIN information_schema.referential_constraints rc ON tc.constraint_name = rc.constraint_name
       JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name
       WHERE tc.table_schema = 'public'
         AND tc.table_name = 'orders'
         AND tc.constraint_type = 'FOREIGN KEY'
         AND ccu.table_name = 'long_term_orders'`
    );
    const idxRows = await queryDb<{ indexname: string }>(
      `SELECT indexname
       FROM pg_indexes
       WHERE schemaname = 'public'
         AND tablename = 'orders'
         AND indexname ILIKE '%long_term_order_id%'`
    );
    return {
      columnName: col?.column_name || '',
      dataType: col?.data_type || '',
      isNullable: col?.is_nullable || '',
      fkConstraintName: fk?.constraint_name || '',
      fkDeleteRule: fk?.delete_rule || '',
      fkForeignTable: fk?.foreign_table || '',
      fkForeignColumn: fk?.foreign_column || '',
      indexNames: idxRows.map((r) => r.indexname),
    };
  }
}
