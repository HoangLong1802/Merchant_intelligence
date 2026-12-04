import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import ExcelJS from "exceljs";

const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({
  executablePath:
    process.env.CRM_BROWSER_PATH ?? (existsSync(edge) ? edge : undefined),
});
const base = "http://127.0.0.1:3000";
try {
  const page = await browser.newPage();
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(error.name));
  await page.goto(base);
  await page.getByRole("heading", { name: "Tổng quan" }).waitFor();
  const total = Number(
    (
      await page.locator(".pilot-metrics .metric strong").first().textContent()
    ).replace(/[^0-9]/g, ""),
  );
  assert.equal(await page.locator('input[type="password"]').count(), 0);
  const rejected = await page.request.post(base + "/api/merchant-export", {
    data: { scope: "all" },
    headers: { Origin: "https://example.invalid" },
  });
  assert.equal(rejected.status(), 403);

  await page.goto(base + "/imports");
  const upload = page.locator('input[type="file"]');
  if (process.env.CRM_BROWSER_REPLAY_AXIO) {
    await upload.setInputFiles(process.env.CRM_BROWSER_REPLAY_AXIO);
  } else {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Leads").addRows([
      ["Tên doanh nghiệp", "Danh mục", "Địa chỉ"],
      ["Fixture hư cấu", "Cà phê", "Khu mô phỏng"],
      ["Fixture hư cấu", "Cà phê", "Khu mô phỏng"],
    ]);
    await upload.setInputFiles({
      name: "fixture.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    });
  }
  await page
    .getByRole("heading", { name: "Kết quả kiểm tra", exact: true })
    .waitFor();
  await page
    .getByText(/Tên và địa chỉ/)
    .first()
    .waitFor();
  const confirm = page.getByRole("button", {
    name: "Xác nhận nhập",
    exact: true,
  });
  assert.equal(await confirm.isEnabled(), true);
  if (process.env.CRM_BROWSER_REPLAY_AXIO) {
    const [save] = await Promise.all([
      page.waitForResponse(
        (response) => response.url() === base + "/api/import",
      ),
      confirm.click(),
    ]);
    assert.equal(save.status(), 200);
    const result = await save.json();
    assert.equal(result.existing, true);
    console.log(
      JSON.stringify({
        axioReplay: save.status(),
        priorImported: result.imported,
        alreadySaved: result.existing,
      }),
    );
  }
  await page.goto(base + "/settings");
  await page.getByText(/Đã kết nối MongoDB Atlas/).waitFor();
  await page.getByRole("heading", { name: "Kiến thức AI" }).waitFor();
  assert.equal(await page.locator('input[type="password"]').count(), 0);
  await page
    .getByRole("heading", { name: "Bối cảnh SOLASO và kịch bản dự báo" })
    .waitFor();

  const code = process.env.CRM_BROWSER_APPROVED_MERCHANT_CODE;
  const requests = [];
  page.on("request", (request) => {
    if (request.url() === base + "/api/merchant-analyst")
      requests.push(request.postDataJSON()?.action);
  });
  const isMobile = (width) => width <= 900;
  const layout = [];
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + "/merchants");
    await page
      .getByRole("heading", { name: "Database", exact: true })
      .waitFor();
    if (total > 0) {
      const cards = page.locator(".merchant-card");
      const desktop = page.locator(".database-scroll");
      assert.equal(
        await cards.first().isVisible(),
        isMobile(width),
        "cards " + width,
      );
      assert.equal(
        await desktop.isVisible(),
        !isMobile(width),
        "table " + width,
      );
      if (!isMobile(width))
        assert.ok(
          await desktop.evaluate(
            (table) => table.scrollWidth <= table.clientWidth + 1,
          ),
          "desktop table overflow " + width,
        );
    }
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "document overflow " + width,
    );
    assert.equal(
      await page
        .getByRole("navigation", { name: "Điều hướng di động" })
        .isVisible(),
      isMobile(width),
    );
    layout.push(width);
  }
  assert.equal(requests.length, 0);

  if (total > 0) {
    assert.deepEqual(
      await page.locator(".database-scroll thead th").allTextContents(),
      [
        "Chọn",
        "Tên cửa hàng",
        "Khu vực / Đường",
        "Độ phù hợp SOLASO",
        "Tiềm năng gặp chủ/QL",
        "Tiềm năng ký kết",
        "Độ ưu tiên",
        "Rating / Review",
        "Thao tác",
      ],
    );
    const pageSize = page.getByLabel("Merchant mỗi trang");
    for (const size of [25, 50, 100, 10]) {
      await pageSize.selectOption(String(size));
      await page.waitForFunction((next) => {
        return (
          Number(new URL(location.href).searchParams.get("pageSize") ?? 10) ===
          next
        );
      }, size);
      assert.equal(
        await page.locator("tbody tr").count(),
        Math.min(total, size),
      );
    }
    if (total > 10) {
      await page.getByRole("link", { name: "Trang sau" }).click();
      await page.waitForURL(/page=2/);
      await page.getByRole("link", { name: "Trang trước" }).click();
      await page.waitForURL((url) => !url.searchParams.has("page"));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Lọc", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Bộ lọc cửa hàng" });
    await sheet
      .getByLabel("Quận / Khu vực quận cũ", { exact: true })
      .first()
      .click();
    const districtSearch = sheet.getByRole("searchbox", { name: /tìm quận/i });
    await districtSearch.fill("quan");
    const choice = sheet
      .locator("details[open] .filter-options button")
      .first();
    if (!(await choice.count())) await districtSearch.fill("");
    if (await choice.count()) {
      await choice.click();
      await page.waitForURL((url) => url.searchParams.has("district"));
    }
    await sheet
      .getByRole("button", { name: "Xem kết quả", exact: true })
      .click();
    assert.equal(await sheet.isVisible(), false);
    assert.equal(requests.length, 0);
  }

  if (code) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + "/merchants?q=" + encodeURIComponent(code));
    const row = page.locator("tbody tr").first();
    assert.equal(await page.locator("tbody tr").count(), 1);
    const readScore = async (col) =>
      Number(
        (
          await row
            .locator("td")
            .nth(col)
            .locator(".score-meter > span")
            .textContent()
        ).split("/")[0],
      );
    const score = await readScore(2);
    const contact = await readScore(3);
    const priority = ((await row.locator("td").nth(5).textContent()).match(
      /^P[1-5]/,
    ) ?? [null])[0];
    const source = await row
      .locator("td")
      .nth(5)
      .locator("small")
      .textContent();
    const drawer = page.locator(".merchant-drawer");
    const [saved] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/merchant-analyst") &&
          response.request().postDataJSON()?.action === "latest",
      ),
      row.getByRole("button", { name: "Xem kết quả", exact: true }).click(),
    ]);
    assert.equal(saved.status(), 200);
    const latest = (await saved.json()).result;
    await drawer.getByRole("heading", { name: "BD Quick Brief" }).waitFor();
    await drawer.locator(".quick-brief").waitFor();
    const [templateResponse] = await Promise.all([page.waitForResponse(r=>r.url().endsWith("/api/merchant-analyst") && r.request().postDataJSON()?.action==="playbook"), drawer.getByRole("button",{name:"Dùng mẫu BD",exact:true}).click()]);
    assert.equal(templateResponse.status(),200);
    await drawer.getByText("Gợi ý theo mẫu · BD xác minh tại cửa hàng",{exact:true}).waitFor();
    assert.ok((await templateResponse.json()).template.slug);
    assert.equal(requests.includes("analyze"), false);
    assert.ok(
      await drawer.evaluate(
        (e) =>
          e.getBoundingClientRect().width >= 480 &&
          e.getBoundingClientRect().width <= 560,
      ),
    );
    assert.equal(
      await drawer
        .locator(".merchant-accordion")
        .filter({ hasText: "Phân tích chuyên sâu và bằng chứng" })
        .getAttribute("open"),
      null,
    );
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await drawer
      .getByRole("button", { name: "Sao chép toàn bộ Quick Brief" })
      .click();
    await drawer.getByText("Đã sao chép toàn bộ Quick Brief.").waitFor();
    assert.match(
      await page.evaluate(() => navigator.clipboard.readText()),
      /BD Quick Brief/,
    );
    if (
      await drawer
        .getByRole("button", { name: "Sao chép nội dung tư vấn" })
        .isEnabled()
    ) {
      await drawer
        .getByRole("button", { name: "Sao chép nội dung tư vấn" })
        .click();
      await drawer.getByText("Đã sao chép lời tư vấn.").waitFor();
      assert.ok(
        (await page.evaluate(() => navigator.clipboard.readText())).trim()
          .length,
      );
    }
    const fullProfile = await drawer
      .getByRole("link", { name: "Xem hồ sơ đầy đủ" })
      .getAttribute("href");
    await drawer
      .getByRole("button", { name: "Đóng chi tiết", exact: true })
      .click();
    await row.locator('input[type="checkbox"]').check();
    for (const [label, expected] of [
      ["Xuất các dòng đã chọn", 1],
      ["Xuất theo bộ lọc", 1],
      ["Xuất toàn bộ", total],
    ]) {
      const menu = page
        .locator("details")
        .filter({ has: page.getByText("Xuất Excel", { exact: true }) });
      if ((await menu.getAttribute("open")) === null)
        await menu.locator("summary").click();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        menu.getByRole("button", { name: label, exact: true }).click(),
      ]);
      const book = new ExcelJS.Workbook();
      await book.xlsx.readFile(await download.path());
      const sheet = book.getWorksheet("Merchant");
      assert.equal(sheet.actualRowCount, expected + 1);
      if (expected === 1) {
        assert.equal(sheet.getCell("A2").value, code);
        assert.equal(Math.round(sheet.getCell("E2").value), score);
        assert.equal(Math.round(sheet.getCell("F2").value), contact);
        assert.equal(sheet.getCell("G2").value, priority);
        assert.equal(sheet.getCell("X2").value, source);
      }
    }

    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(base + fullProfile);
    await page.getByRole("heading", { name: "Chiến thuật BD" }).waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.equal(
      await page.locator(".merchant-profile > details[open]").count(),
      0,
    );
    const actions = page.locator(".merchant-profile-actions");
    assert.equal(
      await actions.evaluate((node) => getComputedStyle(node).position),
      "fixed",
    );
    const destinations = {};
    for (const [label, protocol] of [
      ["Gọi điện", /^tel:\+?\d+$/],
      ["Zalo", /^https:\/\/(?:www\.)?zalo\.me\//],
      ["Google Maps", /^https:\/\//],
    ]) {
      const link = actions.getByRole("link", { name: label, exact: true });
      if (await link.count()) {
        assert.match(await link.getAttribute("href"), protocol);
        await link.evaluate((node) =>
          node.addEventListener(
            "click",
            (event) => {
              event.preventDefault();
              node.dataset.checked = "yes";
            },
            { once: true },
          ),
        );
        await link.click();
        assert.equal(await link.getAttribute("data-checked"), "yes");
        destinations[label] = "checked";
      } else {
        assert.ok(
          await actions
            .getByRole("button", { name: label, exact: true })
            .isDisabled(),
        );
        destinations[label] = "missing";
      }
    }
    assert.equal(requests.includes("analyze"), false);

    const quickFixture = {
      quickSummary: "Xin lịch gặp trong khung giờ vắng.",
      targetDecisionMaker: "Hỏi quản lý phụ trách hợp tác.",
      approachStrategy: "Gọi trước để xin lịch.",
      opportunities: ["Thảo luận phương án voucher."],
      barriers: ["Chưa biết quy trình duyệt."],
      openingScript: "Anh chị có thể cho em lịch trao đổi ngắn?",
      discoveryQuestions: ["Ai duyệt chương trình?"],
      closingStrategy: ["Xin hẹn lần tiếp theo."],
      nextAction: "Xác nhận lịch gặp.",
    };
    await page.route("**/api/merchant-analyst", async (route) => {
      if (route.request().postDataJSON()?.action !== "analyze")
        return route.continue();
      await route.fulfill({
        json: {
          result: {
            ...latest,
            analysisResult: {
              ...latest.analysisResult,
              quickBrief: quickFixture,
            },
          },
          cached: false,
        },
      });
    });
    await page.goto(base + "/merchants?q=" + encodeURIComponent(code));
    await page.getByRole("button", { name: "Xem nhanh", exact: true }).click();
    await drawer.getByRole("heading", { name: "BD Quick Brief" }).waitFor();
    assert.ok(
      await drawer.evaluate((element) => element.clientWidth === innerWidth),
    );
    await drawer
      .getByRole("button", { name: "Phân tích AI", exact: true })
      .click();
    await drawer
      .getByText(quickFixture.quickSummary, { exact: true })
      .waitFor();
    await drawer
      .getByRole("button", { name: "Sao chép toàn bộ Quick Brief" })
      .click();
    await drawer.getByText("Đã sao chép toàn bộ Quick Brief.").waitFor();
    assert.ok(
      (await page.evaluate(() => navigator.clipboard.readText())).includes(
        quickFixture.openingScript,
      ),
    );
    assert.equal(requests.filter((action) => action === "analyze").length, 1);
    console.log(
      JSON.stringify({
        layout,
        destinations,
        analysisMocked: true,
        exportVerified: true,
      }),
    );
  }

  for (const [path, name] of [
    ["/", "Tổng quan"],
    ["/imports", "Nhập dữ liệu"],
    ["/settings", "Cài đặt"],
  ]) {
    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto(base + path);
    await page.getByRole("heading", { name, exact: true }).waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow " + path,
    );
  }
  assert.deepEqual(browserErrors, []);
  console.log(
    JSON.stringify({ dashboard: total, localhost: true, loginRequired: false }),
  );
} finally {
  await browser.close();
}
