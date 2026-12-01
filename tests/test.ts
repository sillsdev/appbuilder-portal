import { type Page, expect, test } from '@playwright/test';

test('auth shared to tests', async ({ page }) => {
  page.on('console', (msg) => {
    console.log(msg.text());
  });
  await page.goto('/'); // should redirect to /tasks
  // Wait for the page to load
  await expect(page.getByRole('heading', { name: 'My Tasks' })).toBeVisible();
});
test.describe('Create a Test Project', () => {
  // skip tests if earlier one fails
  test.describe.configure({ mode: 'serial' });
  let page: Page;
  let projectName: string;
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    projectName = `CI Test Project ${new Date().toLocaleString('en-US')}`;

    page.on('console', (msg) => {
      console.log(msg.text());
    });
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('Go to New Projects', async () => {
    // go to new projects page
    await page.goto('/projects/new/1');
    await expect(page.getByRole('heading', { name: 'New Project' })).toBeVisible();
  });

  test('LanguageCodeTypeahead', async () => {
    // type 'eng' into LanguageCodeTypeahead
    const typeaheadInput = page.getByPlaceholder('Language Code');
    await expect(typeaheadInput).toBeVisible();
    await expect(typeaheadInput).toHaveAttribute('data-typeahead-ready', 'true');
    await typeaheadInput.focus();
    await expect(typeaheadInput).toBeFocused();
    await typeaheadInput.fill('eng');
    await expect(typeaheadInput).toHaveValue(/^eng$/);
    // look for result with tag 'en'
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    const option = list.getByRole('option', { name: 'English en Code' });
    await expect(option).toBeVisible();
    // selecting option should hide it
    await option.click();
    await expect(option).toBeHidden();
    // selecting option should change language code to just be en
    await expect(typeaheadInput).toHaveValue(/^en$/);
  });

  test('Other fields', async () => {
    // submit button should be disabled until name is filled
    const submit = page.getByRole('button', { name: 'Save' });
    await expect(submit).toBeDisabled();
    // project group should be LSDEV
    await page
      .getByRole('combobox', { name: 'Project Group' })
      .selectOption('Language Software Development');
    // project type should already be SAB
    const typeDropdown = page
      .locator('summary')
      .filter({ has: page.getByText(/Scripture App Builder|Select/) })
      .first();
    await typeDropdown.click();
    const sabOption = page
      .locator('li')
      .filter({ has: page.getByText('Scripture App Builder').first() });
    await expect(sabOption).toBeVisible();
    await sabOption.click();
    // fill project name
    await page.getByLabel('Project Name').fill(projectName);
    // submit button should no longer be disabled
    await expect(submit).toBeEnabled();
  });

  test('Create Project', async () => {
    // submit button should be enabled at this point
    const submit = page.getByRole('button', { name: 'Save' });
    await expect(submit).toBeEnabled();
    // get project name and assert that it matches expecations
    await expect(page.getByLabel('Project Name')).toHaveValue(projectName);
    // submit project (should redirect to project page)
    await submit.click();
    await expect(page.getByRole('heading', { name: projectName })).toBeVisible();
    const id = parseInt(page.url().split('/').at(-1)!);
    console.log(`Created Project: Id = ${id}, Name = ${projectName}`);
  });

  test('Archive Project (Test SSE)', async ({ context }) => {
    // make sure we're on the same page
    await expect(page.getByRole('heading', { name: projectName })).toBeVisible();
    // open a separate tab
    const alt = await context.newPage();
    await alt.goto(page.url());
    await expect(alt.getByRole('heading', { name: projectName })).toBeVisible();
    await expect(alt.getByText(/Archived/)).toBeHidden();
    // find action menu and archive project
    const actMenu = page
      .getByRole('group')
      .filter({ hasText: /(Archive|Reactivate)/ })
      .first();
    await actMenu.click();
    const archive = actMenu.getByText('Archive');
    await expect(archive).toBeVisible();
    await archive.click();
    await expect(actMenu.getByText('Reactivate')).toBeVisible();
    await expect(archive).toBeHidden();
    // wait for the update to reach the alternate page before checking its menu
    await expect(alt.getByText(/Archived/)).toBeVisible();
    const act2 = alt
      .locator('details.dropdown')
      .filter({ hasText: /(Archive|Reactivate)/ })
      .first();
    await act2.locator('summary').click();
    await expect(act2.getByText('Archive')).toBeHidden();
    await expect(act2.getByText('Reactivate')).toBeVisible();
    await alt.close();
  });

  // TODO: test BuildEngine stuff
});
