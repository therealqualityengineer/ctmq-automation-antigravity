import { test, expect } from '../../fixtures/customFixtures';
import { postCreateViewModeData } from '../../test-data/postCreateViewModeData';

test.describe('CTMQ-90 - Temp & Client Post-Create View Mode & Action Buttons', { tag: ['@regression', '@CTMQ-90', '@module:common'] }, () => {
  test('TC-01 - Temp Create transitions to View mode and supports immediate Edit, Cancel, Update & Delete', { tag: '@smoke' }, async ({
    authenticatedTempDetailPage,
    cleanup,
    page,
  }) => {
    const { temp, httpStatus } = postCreateViewModeData;
    const { certification, specialty } = await authenticatedTempDetailPage.getActiveMappedCertAndSpecialtyViaApi();
    const payload = { ...temp.generateTemp('ctmq90-t1'), certification, specialty };

    // 1. Create mode initial state: editable fields and ONLY Save & Cancel (no Delete or Edit)
    await authenticatedTempDetailPage.gotoAddTemp();
    await expect(authenticatedTempDetailPage.pageHeading).toHaveText(temp.headings.create);
    await expect(authenticatedTempDetailPage.saveButton).toBeVisible();
    await expect(authenticatedTempDetailPage.cancelButton).toBeVisible();
    await expect(authenticatedTempDetailPage.editButton).toBeHidden();
    await expect(authenticatedTempDetailPage.deleteButton).toBeHidden();

    // 2. Create Temp -> transitions to /temp/:id in read-only View mode with banner and ONLY Edit & Delete
    await authenticatedTempDetailPage.fillForm(payload);
    const postRes = await authenticatedTempDetailPage.saveAndInterceptPostResponse();
    expect(postRes.status).toBe(httpStatus.created);
    const tempId = postRes.body.id;
    expect(tempId).toBeTruthy();
    cleanup.trackTemp(tempId);

    await expect(page).toHaveURL(temp.urls.detailPattern(tempId));
    await expect(authenticatedTempDetailPage.pageHeading).toHaveText(temp.headings.view);
    await expect(authenticatedTempDetailPage.createSuccessBanner).toBeVisible();
    await expect(authenticatedTempDetailPage.editButton).toBeVisible();
    await expect(authenticatedTempDetailPage.deleteButton).toBeVisible();
    await expect(authenticatedTempDetailPage.saveButton).toBeHidden();
    await expect(authenticatedTempDetailPage.cancelButton).toBeHidden();
    expect(await authenticatedTempDetailPage.areAllFieldsDisabled()).toBe(true);

    // 3. Edit mode shows ONLY Save & Cancel (Delete hidden), and Cancel restores read-only View mode
    await authenticatedTempDetailPage.clickEdit();
    await expect(authenticatedTempDetailPage.pageHeading).toHaveText(temp.headings.edit);
    await expect(authenticatedTempDetailPage.saveButton).toBeVisible();
    await expect(authenticatedTempDetailPage.cancelButton).toBeVisible();
    await expect(authenticatedTempDetailPage.editButton).toBeHidden();
    await expect(authenticatedTempDetailPage.deleteButton).toBeHidden();
    expect(await authenticatedTempDetailPage.areAllFieldsEnabled()).toBe(true);

    await authenticatedTempDetailPage.fillForm({ firstName: `${payload.firstName}${temp.editSuffixes.cancelled}` });
    await authenticatedTempDetailPage.clickCancel();
    await expect(authenticatedTempDetailPage.pageHeading).toHaveText(temp.headings.view);
    await expect(authenticatedTempDetailPage.firstNameInput).toHaveValue(payload.firstName);
    await expect(authenticatedTempDetailPage.editButton).toBeVisible();
    await expect(authenticatedTempDetailPage.deleteButton).toBeVisible();
    await expect(authenticatedTempDetailPage.saveButton).toBeHidden();
    await expect(authenticatedTempDetailPage.cancelButton).toBeHidden();
    expect(await authenticatedTempDetailPage.areAllFieldsDisabled()).toBe(true);

    // 4. Immediate post-create Update (PUT /api/temps/:id) persists & returns to View mode
    const updatedFirstName = `${payload.firstName}${temp.editSuffixes.updated}`;
    await authenticatedTempDetailPage.clickEdit();
    await authenticatedTempDetailPage.fillForm({ firstName: updatedFirstName });
    const putRes = await authenticatedTempDetailPage.saveAndInterceptPutResponse();
    expect(putRes.status).toBe(httpStatus.ok);

    await expect(authenticatedTempDetailPage.pageHeading).toHaveText(temp.headings.view);
    await expect(authenticatedTempDetailPage.saveSuccessBanner).toBeVisible();
    await expect(authenticatedTempDetailPage.firstNameInput).toHaveValue(updatedFirstName);
    await expect(authenticatedTempDetailPage.editButton).toBeVisible();
    await expect(authenticatedTempDetailPage.deleteButton).toBeVisible();
    await expect(authenticatedTempDetailPage.saveButton).toBeHidden();
    await expect(authenticatedTempDetailPage.cancelButton).toBeHidden();
    expect(await authenticatedTempDetailPage.areAllFieldsDisabled()).toBe(true);

    // 5. Immediate post-create Delete (DELETE /api/temps/:id) via confirmation modal
    await authenticatedTempDetailPage.clickDelete();
    await expect(authenticatedTempDetailPage.deleteModal).toBeVisible();
    await expect(authenticatedTempDetailPage.modalTitle).toBeVisible();
    await expect(authenticatedTempDetailPage.modalPrompt).toBeVisible();
    const deleteRes = await authenticatedTempDetailPage.deleteAndInterceptResponse();
    expect(deleteRes.status).toBe(httpStatus.ok);
    await expect(page).toHaveURL(temp.urls.listPattern);
  });

  test('TC-02 - Client Create transitions to View mode and supports immediate Edit, Cancel, Update & Delete', { tag: '@smoke' }, async ({
    authenticatedClientDetailPage,
    cleanup,
    page,
  }) => {
    const { client, httpStatus } = postCreateViewModeData;
    const payload = client.generateClient('ctmq90-c2');

    // 1. Create mode initial state: editable fields and ONLY Save & Cancel (no Delete or Edit)
    await authenticatedClientDetailPage.gotoAddClient();
    await expect(authenticatedClientDetailPage.pageHeading).toHaveText(client.headings.create);
    await expect(authenticatedClientDetailPage.saveButton).toBeVisible();
    await expect(authenticatedClientDetailPage.cancelButton).toBeVisible();
    await expect(authenticatedClientDetailPage.editButton).toBeHidden();
    await expect(authenticatedClientDetailPage.deleteButton).toBeHidden();

    // 2. Create Client -> transitions to /client/:id in read-only View mode with banner and ONLY Edit & Delete
    await authenticatedClientDetailPage.fillForm(payload);
    const postRes = await authenticatedClientDetailPage.saveAndInterceptPostResponse();
    expect(postRes.status).toBe(httpStatus.created);
    const clientId = postRes.body.id;
    expect(clientId).toBeTruthy();
    cleanup.trackClient(clientId);

    await expect(page).toHaveURL(client.urls.detailPattern(clientId));
    await expect(authenticatedClientDetailPage.pageHeading).toHaveText(client.headings.view);
    await expect(authenticatedClientDetailPage.createSuccessBanner).toBeVisible();
    await expect(authenticatedClientDetailPage.editButton).toBeVisible();
    await expect(authenticatedClientDetailPage.deleteButton).toBeVisible();
    await expect(authenticatedClientDetailPage.saveButton).toBeHidden();
    await expect(authenticatedClientDetailPage.cancelButton).toBeHidden();
    expect(await authenticatedClientDetailPage.areAllFieldsDisabled()).toBe(true);

    // 3. Edit mode shows ONLY Save & Cancel (Delete hidden), and Cancel restores read-only View mode
    await authenticatedClientDetailPage.clickEdit();
    await expect(authenticatedClientDetailPage.pageHeading).toHaveText(client.headings.edit);
    await expect(authenticatedClientDetailPage.saveButton).toBeVisible();
    await expect(authenticatedClientDetailPage.cancelButton).toBeVisible();
    await expect(authenticatedClientDetailPage.editButton).toBeHidden();
    await expect(authenticatedClientDetailPage.deleteButton).toBeHidden();
    expect(await authenticatedClientDetailPage.areAllFieldsEnabled()).toBe(true);

    await authenticatedClientDetailPage.fillForm({ fullName: `${payload.fullName}${client.editSuffixes.cancelled}` });
    await authenticatedClientDetailPage.clickCancel();
    await expect(authenticatedClientDetailPage.pageHeading).toHaveText(client.headings.view);
    await expect(authenticatedClientDetailPage.fullNameInput).toHaveValue(payload.fullName);
    await expect(authenticatedClientDetailPage.editButton).toBeVisible();
    await expect(authenticatedClientDetailPage.deleteButton).toBeVisible();
    await expect(authenticatedClientDetailPage.saveButton).toBeHidden();
    await expect(authenticatedClientDetailPage.cancelButton).toBeHidden();
    expect(await authenticatedClientDetailPage.areAllFieldsDisabled()).toBe(true);

    // 4. Immediate post-create Update (PUT /api/clients/:id) persists & returns to View mode
    const updatedFullName = `${payload.fullName}${client.editSuffixes.updated}`;
    await authenticatedClientDetailPage.clickEdit();
    await authenticatedClientDetailPage.fillForm({ fullName: updatedFullName });
    const putRes = await authenticatedClientDetailPage.saveAndInterceptPutResponse();
    expect(putRes.status).toBe(httpStatus.ok);

    await expect(authenticatedClientDetailPage.pageHeading).toHaveText(client.headings.view);
    await expect(authenticatedClientDetailPage.saveSuccessBanner).toBeVisible();
    await expect(authenticatedClientDetailPage.fullNameInput).toHaveValue(updatedFullName);
    await expect(authenticatedClientDetailPage.editButton).toBeVisible();
    await expect(authenticatedClientDetailPage.deleteButton).toBeVisible();
    await expect(authenticatedClientDetailPage.saveButton).toBeHidden();
    await expect(authenticatedClientDetailPage.cancelButton).toBeHidden();
    expect(await authenticatedClientDetailPage.areAllFieldsDisabled()).toBe(true);

    // 5. Immediate post-create Delete (DELETE /api/clients/:id) via confirmation modal
    await authenticatedClientDetailPage.clickDelete();
    await expect(authenticatedClientDetailPage.deleteModal).toBeVisible();
    await expect(authenticatedClientDetailPage.modalTitle).toBeVisible();
    await expect(authenticatedClientDetailPage.modalPrompt).toBeVisible();
    const deleteRes = await authenticatedClientDetailPage.deleteAndInterceptResponse();
    expect(deleteRes.status).toBe(httpStatus.ok);
    await expect(page).toHaveURL(client.urls.listPattern);
  });

  test('TC-03 - Existing Temp & Client View/Edit mode button visibility parity (Delete hidden in Edit mode)', async ({
    authenticatedTempDetailPage,
    clientDetailPage,
    cleanup,
  }) => {
    const { temp, client } = postCreateViewModeData;
    const { certification, specialty } = await authenticatedTempDetailPage.getActiveMappedCertAndSpecialtyViaApi();
    const createdTemp = await authenticatedTempDetailPage.createTempViaApi({
      ...temp.generateTemp('ctmq90-t3'),
      certification,
      specialty,
    });
    cleanup.trackTemp(createdTemp.id);

    const createdClient = await clientDetailPage.createClientViaApi(client.generateClient('ctmq90-c3'));
    cleanup.trackClient(createdClient.id);

    // Existing Temp: View -> Edit (Delete hidden) -> Cancel (View restored)
    await authenticatedTempDetailPage.gotoTempDetail(createdTemp.id);
    await expect(authenticatedTempDetailPage.pageHeading).toHaveText(temp.headings.view);
    await expect(authenticatedTempDetailPage.editButton).toBeVisible();
    await expect(authenticatedTempDetailPage.deleteButton).toBeVisible();
    await expect(authenticatedTempDetailPage.saveButton).toBeHidden();
    await expect(authenticatedTempDetailPage.cancelButton).toBeHidden();
    expect(await authenticatedTempDetailPage.areAllFieldsDisabled()).toBe(true);

    await authenticatedTempDetailPage.clickEdit();
    await expect(authenticatedTempDetailPage.pageHeading).toHaveText(temp.headings.edit);
    await expect(authenticatedTempDetailPage.saveButton).toBeVisible();
    await expect(authenticatedTempDetailPage.cancelButton).toBeVisible();
    await expect(authenticatedTempDetailPage.editButton).toBeHidden();
    await expect(authenticatedTempDetailPage.deleteButton).toBeHidden();
    expect(await authenticatedTempDetailPage.areAllFieldsEnabled()).toBe(true);

    await authenticatedTempDetailPage.clickCancel();
    await expect(authenticatedTempDetailPage.pageHeading).toHaveText(temp.headings.view);
    await expect(authenticatedTempDetailPage.editButton).toBeVisible();
    await expect(authenticatedTempDetailPage.deleteButton).toBeVisible();
    await expect(authenticatedTempDetailPage.saveButton).toBeHidden();
    await expect(authenticatedTempDetailPage.cancelButton).toBeHidden();
    expect(await authenticatedTempDetailPage.areAllFieldsDisabled()).toBe(true);

    // Existing Client: View -> Edit (Delete hidden) -> Cancel (View restored)
    await clientDetailPage.gotoClientDetail(createdClient.id);
    await expect(clientDetailPage.pageHeading).toHaveText(client.headings.view);
    await expect(clientDetailPage.editButton).toBeVisible();
    await expect(clientDetailPage.deleteButton).toBeVisible();
    await expect(clientDetailPage.saveButton).toBeHidden();
    await expect(clientDetailPage.cancelButton).toBeHidden();
    expect(await clientDetailPage.areAllFieldsDisabled()).toBe(true);

    await clientDetailPage.clickEdit();
    await expect(clientDetailPage.pageHeading).toHaveText(client.headings.edit);
    await expect(clientDetailPage.saveButton).toBeVisible();
    await expect(clientDetailPage.cancelButton).toBeVisible();
    await expect(clientDetailPage.editButton).toBeHidden();
    await expect(clientDetailPage.deleteButton).toBeHidden();
    expect(await clientDetailPage.areAllFieldsEnabled()).toBe(true);

    await clientDetailPage.clickCancel();
    await expect(clientDetailPage.pageHeading).toHaveText(client.headings.view);
    await expect(clientDetailPage.editButton).toBeVisible();
    await expect(clientDetailPage.deleteButton).toBeVisible();
    await expect(clientDetailPage.saveButton).toBeHidden();
    await expect(clientDetailPage.cancelButton).toBeHidden();
    expect(await clientDetailPage.areAllFieldsDisabled()).toBe(true);
  });

  test('TC-04 & TC-05 - Temp & Client validation and duplicate email (409) errors keep form in Create mode', async ({
    authenticatedTempDetailPage,
    clientDetailPage,
    cleanup,
    page,
  }) => {
    const { temp, client, httpStatus } = postCreateViewModeData;
    const { certification, specialty } = await authenticatedTempDetailPage.getActiveMappedCertAndSpecialtyViaApi();

    // Seed baseline records to guarantee deterministic 409 Conflict emails
    const seedTemp = await authenticatedTempDetailPage.createTempViaApi({
      ...temp.generateTemp('ctmq90-seed-t'),
      certification,
      specialty,
    });
    cleanup.trackTemp(seedTemp.id);

    const seedClient = await clientDetailPage.createClientViaApi(client.generateClient('ctmq90-seed-c'));
    cleanup.trackClient(seedClient.id);

    // Temp Create: empty submit + 409 duplicate email stay on /temp/new with editable fields & Save/Cancel only
    await authenticatedTempDetailPage.gotoAddTemp();
    await authenticatedTempDetailPage.clickSave();
    await expect(page).toHaveURL(new RegExp(`${temp.urls.create}$`));
    await expect(authenticatedTempDetailPage.saveButton).toBeVisible();
    await expect(authenticatedTempDetailPage.cancelButton).toBeVisible();
    await expect(authenticatedTempDetailPage.editButton).toBeHidden();
    await expect(authenticatedTempDetailPage.deleteButton).toBeHidden();

    const dupTempPayload = {
      ...temp.generateTemp('ctmq90-dup-t'),
      email: seedTemp.email,
      certification,
      specialty,
    };
    await authenticatedTempDetailPage.fillForm(dupTempPayload);
    const tempDupRes = await authenticatedTempDetailPage.saveAndInterceptPostResponse();
    expect(tempDupRes.status).toBe(httpStatus.conflict);

    await expect(page).toHaveURL(new RegExp(`${temp.urls.create}$`));
    await expect(authenticatedTempDetailPage.pageHeading).toHaveText(temp.headings.create);
    await expect(authenticatedTempDetailPage.duplicateEmailError).toBeVisible();
    await expect(authenticatedTempDetailPage.firstNameInput).toHaveValue(dupTempPayload.firstName);
    await expect(authenticatedTempDetailPage.saveButton).toBeVisible();
    await expect(authenticatedTempDetailPage.cancelButton).toBeVisible();
    await expect(authenticatedTempDetailPage.editButton).toBeHidden();
    await expect(authenticatedTempDetailPage.deleteButton).toBeHidden();
    expect(await authenticatedTempDetailPage.areAllFieldsEnabled()).toBe(true);

    // Client Create: empty submit + 409 duplicate email stay on /client/new with editable fields & Save/Cancel only
    await clientDetailPage.gotoAddClient();
    await clientDetailPage.clickSave();
    await expect(page).toHaveURL(new RegExp(`${client.urls.create}$`));
    await expect(clientDetailPage.saveButton).toBeVisible();
    await expect(clientDetailPage.cancelButton).toBeVisible();
    await expect(clientDetailPage.editButton).toBeHidden();
    await expect(clientDetailPage.deleteButton).toBeHidden();

    const dupClientPayload = {
      ...client.generateClient('ctmq90-dup-c'),
      email: seedClient.email,
    };
    await clientDetailPage.fillForm(dupClientPayload);
    const clientDupRes = await clientDetailPage.saveAndInterceptPostResponse();
    expect(clientDupRes.status).toBe(httpStatus.conflict);

    await expect(page).toHaveURL(new RegExp(`${client.urls.create}$`));
    await expect(clientDetailPage.pageHeading).toHaveText(client.headings.create);
    await expect(clientDetailPage.duplicateEmailError).toBeVisible();
    await expect(clientDetailPage.fullNameInput).toHaveValue(dupClientPayload.fullName);
    await expect(clientDetailPage.saveButton).toBeVisible();
    await expect(clientDetailPage.cancelButton).toBeVisible();
    await expect(clientDetailPage.editButton).toBeHidden();
    await expect(clientDetailPage.deleteButton).toBeHidden();
    expect(await clientDetailPage.areAllFieldsEnabled()).toBe(true);
  });

  test('TC-06 & TC-07 - Reload and browser Back/Forward on transitioned Temp & Client clear one-shot creation banner', async ({
    authenticatedTempPage,
    tempDetailPage,
    clientPage,
    clientDetailPage,
    navigationPage,
    cleanup,
    page,
  }) => {
    const { temp, client, httpStatus } = postCreateViewModeData;
    const { certification, specialty } = await tempDetailPage.getActiveMappedCertAndSpecialtyViaApi();

    // Temp flow: /temp -> + Add Temp -> Create -> /temp/:id -> Reload -> Back (/temp) -> Forward (/temp/:id)
    await authenticatedTempPage.clickAddTemp();
    await expect(page).toHaveURL(new RegExp(`${temp.urls.create}$`));
    const tempPayload = { ...temp.generateTemp('ctmq90-t67'), certification, specialty };
    await tempDetailPage.fillForm(tempPayload);
    const tempPost = await tempDetailPage.saveAndInterceptPostResponse();
    expect(tempPost.status).toBe(httpStatus.created);
    const tempId = tempPost.body.id;
    cleanup.trackTemp(tempId);

    await expect(page).toHaveURL(temp.urls.detailPattern(tempId));
    await expect(tempDetailPage.createSuccessBanner).toBeVisible();

    await navigationPage.reloadPage();
    await expect(page).toHaveURL(temp.urls.detailPattern(tempId));
    await expect(tempDetailPage.pageHeading).toHaveText(temp.headings.view);
    await expect(tempDetailPage.createSuccessBanner).toBeHidden();
    await expect(tempDetailPage.editButton).toBeVisible();
    await expect(tempDetailPage.deleteButton).toBeVisible();
    expect(await tempDetailPage.areAllFieldsDisabled()).toBe(true);

    await navigationPage.goBack();
    await expect(page).toHaveURL(temp.urls.listPattern);
    await navigationPage.goForward();
    await expect(page).toHaveURL(temp.urls.detailPattern(tempId));
    await expect(tempDetailPage.pageHeading).toHaveText(temp.headings.view);
    await expect(tempDetailPage.createSuccessBanner).toBeHidden();
    await expect(tempDetailPage.editButton).toBeVisible();
    await expect(tempDetailPage.deleteButton).toBeVisible();
    expect(await tempDetailPage.areAllFieldsDisabled()).toBe(true);

    // Client flow: /client -> + Add Client -> Create -> /client/:id -> Reload -> Back (/client) -> Forward (/client/:id)
    await clientPage.gotoClient();
    await clientPage.clickAddClient();
    await expect(page).toHaveURL(new RegExp(`${client.urls.create}$`));
    const clientPayload = client.generateClient('ctmq90-c67');
    await clientDetailPage.fillForm(clientPayload);
    const clientPost = await clientDetailPage.saveAndInterceptPostResponse();
    expect(clientPost.status).toBe(httpStatus.created);
    const clientId = clientPost.body.id;
    cleanup.trackClient(clientId);

    await expect(page).toHaveURL(client.urls.detailPattern(clientId));
    await expect(clientDetailPage.createSuccessBanner).toBeVisible();

    await navigationPage.reloadPage();
    await expect(page).toHaveURL(client.urls.detailPattern(clientId));
    await expect(clientDetailPage.pageHeading).toHaveText(client.headings.view);
    await expect(clientDetailPage.createSuccessBanner).toBeHidden();
    await expect(clientDetailPage.editButton).toBeVisible();
    await expect(clientDetailPage.deleteButton).toBeVisible();
    expect(await clientDetailPage.areAllFieldsDisabled()).toBe(true);

    await navigationPage.goBack();
    await expect(page).toHaveURL(client.urls.listPattern);
    await navigationPage.goForward();
    await expect(page).toHaveURL(client.urls.detailPattern(clientId));
    await expect(clientDetailPage.pageHeading).toHaveText(client.headings.view);
    await expect(clientDetailPage.createSuccessBanner).toBeHidden();
    await expect(clientDetailPage.editButton).toBeVisible();
    await expect(clientDetailPage.deleteButton).toBeVisible();
    expect(await clientDetailPage.areAllFieldsDisabled()).toBe(true);
  });
});
