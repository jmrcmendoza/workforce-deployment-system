import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test, type TestContext } from "node:test";
import { devices, webkit, type Browser, type Locator, type Page } from "playwright";
import { allGrants, initialAdminUsername, staffPasswordEditGrant, type DashboardSummary, type Deployment, type Employee, type Grant, type Partner, type ReminderList, type StaffAccount } from "@wdms/shared";

const origin = "http://wdms.test";
const dist = new URL("../dist/", import.meta.url);
const phone = devices["iPhone 12"];
const employee: Employee = {
  id: "10000000-0000-4000-8000-000000000001", identifier: "0017" + "0".repeat(60),
  name: "Employee".repeat(10), email: "employee".repeat(10) + "@example.test", phone: null, status: "Active",
};
const partner: Partner = {
  id: "10000000-0000-4000-8000-000000000002", name: "BusinessPartner".repeat(12),
  contactName: null, email: employee.email, phone: null, status: "Active",
};
const placement: Deployment = {
  id: "10000000-0000-4000-8000-000000000003", employeeId: employee.id, partnerId: partner.id,
  employee: employee.name, partner: partner.name, start: "2026-11-15", end: "2026-11-23",
  completedOn: null, notes: null, status: "Active",
};
const dashboard: DashboardSummary = {
  asOf: "2026-11-22", checkedAt: "2026-11-22T11:56:00.000Z", activeEmployees: 18,
  activePartners: 6, activeDeployments: 9, unassignedEmployees: 9, expiring: 3, expired: 4,
};
const reminders: ReminderList = {
  kind: "expiring", status: "current", officeDate: dashboard.asOf, checkedAt: dashboard.checkedAt,
  rows: [{
    deploymentId: placement.id, employeeId: employee.id, partnerId: partner.id, employeeName: employee.name,
    employeeIdentifier: employee.identifier, partnerName: partner.name, end: placement.end, daysRemaining: 1,
  }],
};
const builtInAdmin: StaffAccount = {
  id: "10000000-0000-4000-8000-000000000005", username: initialAdminUsername, roleName: "administrator", active: true,
};
const staffAccount: StaffAccount = {
  id: "10000000-0000-4000-8000-000000000006", username: "office-staff", roleName: "administrator", active: true,
};

let browser: Browser;
before(async () => { browser = await webkit.launch(); });
after(async () => { await browser?.close(); });

async function fixturePage(t: TestContext, width: number, grants: Grant[] | null = allGrants) {
  const context = await browser.newContext(width < 768
    ? { ...phone, viewport: { ...phone.viewport, width } }
    : { viewport: { width, height: 850 } });
  context.setDefaultTimeout(5000);
  t.after(() => context.close());
  const requests: string[] = [];
  const session = { accountId: employee.id, username: "staff".repeat(24), grants };
  const role = { name: "Operations".repeat(6), grants: allGrants };
  const data: Record<string, unknown> = {
    "/api/session": session,
    "/api/dashboard": dashboard,
    "/api/reminders": reminders,
    "/api/partners": [partner],
    ["/api/partners/" + partner.id]: partner,
    ["/api/partners/" + partner.id + "/deployments"]: [{ ...placement, name: employee.name, identifier: employee.identifier }],
    "/api/employees": [employee],
    ["/api/employees/" + employee.id]: employee,
    ["/api/employees/" + employee.id + "/deployments"]: [placement],
    "/api/deployments": [placement, { ...placement, id: "10000000-0000-4000-8000-000000000004" }],
    ["/api/deployments/" + placement.id]: placement,
    "/api/roles": [role, { name: "administrator", grants: allGrants }],
    "/api/users": [builtInAdmin, staffAccount, { id: employee.id, username: session.username, roleName: role.name, active: true }],
  };
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/assets/")) {
      return route.fulfill({ path: fileURLToPath(new URL("." + url.pathname, dist)) });
    }
    if (!url.pathname.startsWith("/api/")) return route.fulfill({ path: fileURLToPath(new URL("index.html", dist)) });
    requests.push(url.pathname + url.search);
    if (url.pathname === "/api/session" && grants === null) {
      return route.request().method() === "GET"
        ? route.fulfill({ status: 401, json: { error: "Sign in required" } })
        : route.fulfill({ json: { ...session, grants: allGrants } });
    }
    if (url.pathname === "/api/reminders" && url.searchParams.get("kind") === "expired") {
      return route.fulfill({ json: { ...reminders, kind: "expired", rows: [] } });
    }
    const value = data[url.pathname];
    return value === undefined
      ? route.fulfill({ status: 404, json: { error: "Missing browser fixture" } })
      : route.fulfill({ json: value });
  });
  return { page: await context.newPage(), requests };
}

async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  assert.ok(box, `Expected a rendered box for ${locator}`);
  return box;
}

async function assertReflow(page: Page, width: number) {
  const layout = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
    scale: window.visualViewport?.scale,
  }));
  assert.equal(layout.client, width);
  assert.equal(layout.scale, 1);
  if (layout.scroll > width + 1) {
    const overflowing = await page.evaluate(limit => Array.from(document.querySelectorAll("main *"))
      .filter(element => element.getBoundingClientRect().right > limit + 1)
      .slice(0, 5).map(element => element.tagName + "." + element.className), width);
    assert.fail(`${new URL(page.url()).pathname} scroll width ${layout.scroll} exceeds ${width}: ${overflowing.join(", ")}`);
  }
}

for (const [width, columns] of [[320, 1], [359, 1], [360, 2], [390, 2]]) {
  test(`dashboard fits the ${width}px compact workspace`, async t => {
    const { page } = await fixturePage(t, width);
    await page.goto(origin + "/dashboard");
    const summary = page.getByRole("region", { name: "Office totals" });
    const followUp = page.getByRole("region", { name: "Assignments by expiration status" });
    await followUp.getByRole("link", { name: employee.name }).waitFor();
    await assertReflow(page, width);

    const heading = await bounds(page.getByRole("heading", { name: "Dashboard", exact: true }));
    const date = await bounds(page.getByText(/Manila office/));
    assert.ok(date.y >= heading.y + heading.height);
    const tiles = await summary.locator(".dashboard-tile").all();
    assert.deepEqual(await summary.locator("dd").allTextContents(), ["18", "6", "9", "9", "3", "4"]);
    const boxes = await Promise.all(tiles.map(bounds));
    assert.equal(new Set(boxes.map(box => box.x)).size, columns);
    assert.ok(boxes.every(box => box.x >= 16 && box.x + box.width <= width - 16 + 1));

    const fields = [followUp.getByLabel("Expiration status"), followUp.getByRole("searchbox"), followUp.getByLabel("Business partner")];
    const fieldBoxes = await Promise.all(fields.map(bounds));
    assert.ok(fieldBoxes.every(box => box.x === 16 && Math.abs(box.width - (width - 32)) <= 1 && box.height >= 44));
    assert.ok(fieldBoxes.slice(1).every((box, index) => box.y >= fieldBoxes[index].y + fieldBoxes[index].height));
    assert.ok(await fields[1].evaluate(input => Number.parseFloat(getComputedStyle(input).fontSize) >= 16));

    const menu = page.getByRole("button", { name: "Open navigation" });
    const target = await bounds(menu);
    assert.ok(target.width >= 44 && target.height >= 44 && target.x + target.width <= width - 16 + 1);
    await menu.tap();
    const nav = page.getByRole("navigation", { name: "Staff modules" });
    const current = nav.getByRole("link", { name: "Dashboard" });
    await current.waitFor();
    assert.equal(await current.getAttribute("aria-current"), "page");
    assert.ok(await current.evaluate(link => link === document.activeElement));
    await assertReflow(page, width);
    await page.keyboard.press("Escape");
    assert.ok(await menu.evaluate(button => button === document.activeElement));
    await nav.waitFor({ state: "hidden" });
  });
}

test("dashboard filters and linked employee navigation on iPhone 12", async t => {
  const { page } = await fixturePage(t, 390);
  await page.goto(origin + "/dashboard");
  const followUp = page.getByRole("region", { name: "Assignments by expiration status" });
  const status = followUp.getByLabel("Expiration status");
  await status.selectOption("expired");
  await followUp.getByText("No expired assignments").waitFor();
  await status.selectOption("expiring");
  await followUp.getByRole("link", { name: employee.name }).tap();
  await page.getByRole("heading", { name: employee.name }).waitFor();
  await assertReflow(page, 390);
  await page.goBack();
  await followUp.getByRole("link", { name: employee.name }).waitFor();
});

test("dashboard-only navigation retains totals and limited access", async t => {
  const { page, requests } = await fixturePage(t, 390, ["dashboard.view"]);
  await page.goto(origin + "/dashboard");
  await page.getByText(/Last check/).waitFor();
  assert.equal(await page.getByRole("region", { name: "Assignments by expiration status" }).count(), 0);
  assert.deepEqual(requests.sort(), ["/api/dashboard", "/api/session"]);
  await page.getByRole("button", { name: "Open navigation" }).tap();
  const nav = page.getByRole("navigation", { name: "Staff modules" });
  assert.deepEqual((await nav.getByRole("link").allTextContents()).map(label => label.trim()), ["Dashboard"]);
  await page.getByRole("button", { name: "Close navigation" }).tap();
  assert.ok(await page.getByRole("button", { name: "Open navigation" }).evaluate(button => button === document.activeElement));
});

test("dashboard loading and retry preserve compact reflow", async t => {
  const { page } = await fixturePage(t, 320);
  const firstResponse = Promise.withResolvers<void>();
  let attempts = 0;
  await page.route("**/api/dashboard", async route => {
    if (++attempts !== 1) return route.fulfill({ json: { ...dashboard, checkedAt: null, expiring: null, expired: null } });
    await firstResponse.promise;
    return route.fulfill({ status: 500, json: { error: "Fixture dashboard error" } });
  });
  t.after(() => firstResponse.resolve());
  await page.goto(origin + "/dashboard");
  const summary = page.getByRole("region", { name: "Office totals" });
  await summary.locator(".tile-placeholder").first().waitFor();
  assert.equal(await summary.locator(".tile-placeholder").count(), 6);
  await assertReflow(page, 320);
  firstResponse.resolve();
  await page.getByRole("alert").getByRole("button", { name: "Retry" }).tap();
  await summary.getByText("Unavailable", { exact: true }).first().waitFor();
  assert.equal(await summary.getByText("Unavailable", { exact: true }).count(), 2);
  await assertReflow(page, 320);
});

test("workspace switches from the compact header to the navigation rail", async t => {
  const { page } = await fixturePage(t, 767);
  await page.goto(origin + "/dashboard");
  const nav = page.getByRole("navigation", { name: "Staff modules" });
  await page.getByRole("button", { name: "Open navigation" }).tap();
  await nav.getByRole("link", { name: "Dashboard" }).waitFor();
  for (const width of [768, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    await page.getByRole("button", { name: /navigation/ }).waitFor({ state: "hidden" });
    await assertReflow(page, width);
    assert.equal(await nav.getByRole("link", { name: "Dashboard" }).getAttribute("aria-current"), "page");
    const boxes = await Promise.all((await page.locator(".dashboard-tile").all()).map(bounds));
    assert.equal(new Set(boxes.map(box => box.x)).size, 3);
  }
  await page.setViewportSize({ width: 390, height: phone.viewport.height });
  await page.getByRole("button", { name: "Open navigation" }).waitFor();
  await nav.waitFor({ state: "hidden" });
});

test("short touch viewports keep deployment filters and forms usable after resize", async t => {
  const { page } = await fixturePage(t, 390);
  await page.goto(origin + "/deployments");
  const filters = page.getByRole("button", { name: "Filters" });
  await filters.tap();
  const panel = page.getByRole("region", { name: "Filters" });
  await panel.getByLabel("From", { exact: true }).fill("2026-11-15");
  await page.setViewportSize({ width: 390, height: 270 });
  const calendarTrigger = panel.getByRole("button", { name: "Open calendar for From" });
  await calendarTrigger.tap();
  const calendar = page.getByRole("dialog", { name: "From calendar" });
  const calendarBox = await bounds(calendar);
  assert.ok(calendarBox.y >= 0 && calendarBox.y + calendarBox.height <= 271);
  await calendar.getByRole("button", { name: "Close calendar" }).click();
  await panel.getByRole("button", { name: "Close filters" }).tap();
  await filters.tap();
  assert.equal(await panel.getByLabel("From", { exact: true }).inputValue(), "");
  await panel.getByLabel("From", { exact: true }).fill("2026-11-15");
  await panel.getByRole("button", { name: "Apply filters" }).tap();
  assert.match(page.url(), /[?&]from=2026-11-15/);

  const booking = page.getByRole("button", { name: "Book deployment", exact: true });
  await booking.tap();
  const dialog = page.getByRole("dialog", { name: "Book deployment" });
  const picker = dialog.getByRole("combobox", { name: "Employee" });
  await picker.fill("Employee");
  const option = dialog.getByRole("option", { name: new RegExp(employee.identifier) });
  await option.waitFor();
  assert.ok(await dialog.locator(".suggestions").evaluate(list => list.scrollWidth <= list.clientWidth + 1));
  await option.tap();
  assert.equal(await picker.inputValue(), employee.identifier + " · " + employee.name);
  await page.setViewportSize({ width: 844, height: 270 });
  const start = await bounds(dialog.getByLabel("Start date", { exact: true }));
  const end = await bounds(dialog.getByLabel("Planned end", { exact: true }));
  assert.ok(end.y > start.y, "A short landscape touch viewport uses a single-column form");
  const footer = await bounds(dialog.getByRole("button", { name: "Book deployment" }));
  assert.ok(footer.y >= 0 && footer.y + footer.height <= 271);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await dialog.waitFor({ state: "hidden" });
  const focusTarget = await page.evaluate(() => Boolean(document.activeElement?.closest("main")));
  assert.ok(focusTarget);
});

test("registers, details and account administration reflow with long records", async t => {
  const { page } = await fixturePage(t, 390);
  const routes = [
    ["/employees", employee.name, "link"],
    ["/employees/" + employee.id, employee.name, "heading"],
    ["/partners", partner.name, "link"],
    ["/partners/" + partner.id, partner.name, "heading"],
    ["/deployments", employee.name, "link"],
    ["/deployments/" + placement.id, placement.employee + " · " + placement.partner, "heading"],
    ["/reminders", employee.name, "link"],
    ["/users", "Add staff account", "button"],
    ["/roles", "Add role group", "button"],
  ] as const;
  for (const [path, name, role] of routes) {
    await page.goto(origin + path);
    await page.getByRole(role, { name, exact: true }).first().waitFor();
    if (path === "/employees/" + employee.id) {
      await page.getByRole("button", { name: "Assignment history" }).tap();
      await page.getByText(partner.name, { exact: true }).waitFor();
    }
    if (path === "/partners/" + partner.id) {
      await page.locator(".partner-roster").getByRole("link", { name: employee.name }).waitFor();
      await page.getByText("Deployment history", { exact: true }).tap();
      await page.locator(".partner-history").getByRole("link", { name: employee.name }).waitFor();
    }
    await assertReflow(page, 390);
  }
});

test("desktop deployments keep the table and centered two-column dialog", async t => {
  const { page } = await fixturePage(t, 1280);
  await page.goto(origin + "/deployments");
  await page.getByRole("table").getByRole("link", { name: employee.name }).first().waitFor();
  const trigger = page.getByRole("button", { name: "Book deployment" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Book deployment" });
  const box = await bounds(dialog);
  const start = await bounds(dialog.getByLabel("Start date", { exact: true }));
  const end = await bounds(dialog.getByLabel("Planned end", { exact: true }));
  assert.ok(box.x > 0 && box.width < 1280 && end.x > start.x && end.y === start.y);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  assert.ok(await trigger.evaluate(button => button === document.activeElement));
  await assertReflow(page, 1280);
});

test("sign-in controls fit and stay usable on iPhone 12", async t => {
  const { page } = await fixturePage(t, 390, null);
  await page.route("**/api/session", route => route.request().method() === "POST" && route.request().postDataJSON().password === "wrong-password"
    ? route.fulfill({ status: 401, json: { error: "Invalid username or password." } })
    : route.fallback());
  await page.goto(origin + "/dashboard");
  const username = page.getByRole("textbox", { name: "Username" });
  await username.fill("fixture");
  assert.ok(await username.evaluate(input => Number.parseFloat(getComputedStyle(input).fontSize) >= 16));
  const password = page.getByLabel("Password", { exact: true });
  assert.equal(await password.getAttribute("type"), "password");
  assert.equal(await password.getAttribute("autocomplete"), "current-password");
  await password.fill("wrong-password");
  const eye = page.getByRole("button", { name: "Show password" });
  const { width, height } = await bounds(eye);
  assert.ok(width >= 44 && height >= 44);
  await eye.tap();
  assert.equal(await password.getAttribute("type"), "text");
  assert.equal(await password.inputValue(), "wrong-password");
  await password.press("Enter");
  await page.getByRole("alert").filter({ hasText: "Check your username and password" }).waitFor();
  assert.equal(await username.inputValue(), "fixture");
  assert.equal(await password.inputValue(), "");
  assert.equal(await password.getAttribute("type"), "password");
  await password.fill("fixture");
  await assertReflow(page, 390);
  await page.getByRole("button", { name: "Sign in", exact: true }).tap();
  await page.getByRole("heading", { name: "Dashboard", exact: true }).waitFor();
});

test("staff account controls protect admin and change a staff password on iPhone 12", async t => {
  const { page } = await fixturePage(t, 390);
  const writes: unknown[] = [];
  await page.route(`**/api/users/${staffAccount.id}`, async route => {
    assert.equal(route.request().method(), "PATCH");
    writes.push(route.request().postDataJSON());
    await route.fulfill({ json: { ...staffAccount, active: false } });
  });
  await page.route(`**/api/users/${staffAccount.id}/password`, async route => {
    assert.equal(route.request().method(), "PATCH");
    writes.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  await page.goto(origin + "/users");

  const adminRow = page.locator("tr").filter({ has: page.getByText(initialAdminUsername, { exact: true }) });
  await adminRow.getByText("Protected account", { exact: true }).waitFor();
  await adminRow.getByText("Administrator", { exact: true }).waitFor();
  await adminRow.getByText("Active", { exact: true }).waitFor();
  assert.equal(await adminRow.getByRole("button").count(), 0);

  await page.getByRole("button", { name: `Edit ${staffAccount.username}`, exact: true }).tap();
  const accountDialog = page.getByRole("dialog", { name: "Edit staff account" });
  await accountDialog.getByRole("checkbox", { name: "Active account" }).uncheck();
  await accountDialog.getByRole("button", { name: "Save changes" }).tap();
  await accountDialog.waitFor({ state: "hidden" });
  assert.deepEqual(writes, [{ active: false }]);

  await page.getByRole("button", { name: "Add staff account" }).tap();
  const createDialog = page.getByRole("dialog", { name: "Add staff account" });
  const createPassword = createDialog.getByLabel("Password", { exact: true });
  assert.equal(await createPassword.getAttribute("type"), "password");
  assert.equal(await createPassword.getAttribute("autocomplete"), "new-password");
  await createPassword.fill("new-staff-password");
  await createDialog.getByRole("button", { name: "Show password" }).tap();
  assert.equal(await createPassword.getAttribute("type"), "text");
  assert.equal(await createPassword.inputValue(), "new-staff-password");
  await createDialog.getByRole("button", { name: "Cancel" }).tap();
  await page.getByRole("button", { name: "Discard changes" }).tap();

  const trigger = page.getByRole("button", { name: `Change password for ${staffAccount.username}` });
  await trigger.tap();
  const dialog = page.getByRole("dialog", { name: "Change password" });
  await dialog.getByText(staffAccount.username, { exact: true }).waitFor();
  const password = dialog.getByLabel("New password", { exact: true });
  assert.equal(await password.getAttribute("type"), "password");
  await password.fill("staff-replacement-password");
  await dialog.getByRole("button", { name: "Show password" }).tap();
  assert.equal(await password.getAttribute("type"), "text");
  assert.equal(await password.inputValue(), "staff-replacement-password");
  await dialog.getByRole("button", { name: "Cancel" }).tap();
  await page.getByRole("button", { name: "Discard changes" }).tap();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(writes, [{ active: false }]);

  await trigger.tap();
  assert.equal(await password.inputValue(), "");
  assert.equal(await password.getAttribute("type"), "password");
  await password.fill("staff-replacement-password");
  await dialog.getByRole("button", { name: "Change password", exact: true }).tap();
  await page.getByRole("status").filter({ hasText: `Password changed for ${staffAccount.username}.` }).waitFor();
  assert.deepEqual(writes, [{ active: false }, { password: "staff-replacement-password" }]);
  assert.ok(await trigger.evaluate(button => button === document.activeElement));
  await assertReflow(page, 390);
});

test("desktop role and password controls follow their separate permissions", async t => {
  const { page } = await fixturePage(t, 1280, ["administration.manage"]);
  await page.goto(origin + "/users");
  await page.getByRole("button", { name: `Edit ${staffAccount.username}` }).waitFor();
  assert.equal(await page.getByRole("button", { name: /^Change password for/ }).count(), 0);

  await page.getByRole("link", { name: "Role groups" }).click();
  await page.getByRole("button", { name: "Edit Administrator" }).click();
  const pinned = page.getByRole("checkbox", { name: "Edit staff passwords" });
  assert.ok(await pinned.isChecked());
  assert.ok(await pinned.isDisabled());
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Add role group" }).click();
  assert.ok(await pinned.isEnabled());
  assert.ok(!(await pinned.isChecked()));
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.getByRole("link", { name: "Staff accounts" }).click();
  await page.getByRole("button", { name: "Add staff account" }).click();
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("staff-creation-password");
  const eye = page.getByRole("button", { name: "Show password" });
  await eye.focus();
  await page.keyboard.press("Space");
  assert.equal(await password.getAttribute("type"), "text");
  const hide = page.getByRole("button", { name: "Hide password" });
  assert.ok(await hide.evaluate(button => button === document.activeElement));
  await page.keyboard.press("Enter");
  assert.equal(await password.getAttribute("type"), "password");
  assert.equal(await password.inputValue(), "staff-creation-password");
});

test("deployment row actions fit when opened near the bottom edge", async t => {
  const { page } = await fixturePage(t, 390);
  await page.setViewportSize({ width: 390, height: 320 });
  await page.goto(origin + "/deployments");
  const action = page.locator(".deployment-record").last().getByRole("button", { name: /^Actions for / });
  await action.evaluate(button => {
    const viewport = window.visualViewport!;
    window.scrollBy(0, button.getBoundingClientRect().bottom - viewport.height + 8);
  });
  await action.tap();
  const box = await bounds(page.getByRole("menu"));
  assert.ok(box.y >= 0 && box.y + box.height <= 321, "The menu stays inside the visible viewport");
  await page.keyboard.press("Escape");
  assert.ok(await action.evaluate(button => button === document.activeElement));
});
