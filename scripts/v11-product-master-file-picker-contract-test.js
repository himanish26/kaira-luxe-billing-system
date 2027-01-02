const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const read = relative => fs.readFileSync(path.join(__dirname, "..", relative), "utf8");
const inventorySource = read("src/renderer/modules/inventory.js");
const preloadSource = read("src/main/preload.js");
const mainSource = read("src/main/main.js");
const importSource = read("src/database/importProducts.js");

const inventoryStart = inventorySource.indexOf("async function importProductMaster(){");
const inventoryEnd = inventorySource.indexOf("/* ===========================================\n   REFRESH", inventoryStart);
assert(inventoryStart >= 0 && inventoryEnd > inventoryStart, "Product Master import function must be found");
const importFunctionSource = inventorySource.slice(inventoryStart, inventoryEnd);

const pickerStart = mainSource.indexOf("ipcMain.handle(\n    'select-excel-file',");
const pickerEnd = mainSource.indexOf('\nipcMain.handle("startup:get-metadata"', pickerStart);
assert(pickerStart >= 0 && pickerEnd > pickerStart, "Excel picker IPC handler must be found");
const pickerHandlerSource = mainSource.slice(pickerStart, pickerEnd);

async function testPickerContract() {
    let pickerResult = { canceled: false, filePaths: ["/fixture/Product Master.xlsx"] };
    let showOptions;
    const handlers = new Map();
    const sender = { id: 1 };
    const context = {
        mainWindow: { webContents: sender },
        selectedProductWorkbook: null,
        ipcMain: { handle(channel, handler) { handlers.set(channel, handler); } },
        dialog: { async showOpenDialog(options) { showOptions = options; return pickerResult; } }
    };
    vm.runInNewContext(pickerHandlerSource, context);
    const picker = handlers.get("select-excel-file");
    assert.strictEqual(typeof picker, "function");
    assert.strictEqual(await picker({ sender: {} }), null, "untrusted senders cannot open the workbook picker");
    assert.strictEqual(await picker({ sender }), "/fixture/Product Master.xlsx");
    assert.strictEqual(context.selectedProductWorkbook.filePath, "/fixture/Product Master.xlsx");
    assert.deepStrictEqual(Array.from(showOptions.properties), ["openFile"]);
    assert.strictEqual(showOptions.filters[0].name, "Excel Files");
    pickerResult = { canceled: true, filePaths: [] };
    assert.strictEqual(await picker({ sender }), null, "cancelled picker returns null");
}

async function testImportPreviewContract() {
    const sender = { id: 1 };
    const filePath = "/fixture/Product Master.xlsx";
    const handlers = new Map();
    const writes = [];
    let restoring = false;
    let finishImport;
    const context = {
        mainWindow: { webContents: sender },
        selectedProductWorkbook: { senderId: sender.id, filePath, discounts: null },
        productMasterWritesInProgress: 0,
        databaseReady: Promise.resolve(),
        isRestoreInProgress: () => restoring,
        previewProductDiscounts: async () => [{ barcode: "00123", currentDiscount: 15, excelDiscount: 0 }],
        requireSecurityGrant(grant, purpose) {
            assert.strictEqual(grant, "admin-grant");
            assert.strictEqual(purpose, "PRODUCT_IMPORT");
        },
        importProducts(file, approvals) {
            writes.push({ file, approvals });
            return new Promise(resolve => { finishImport = resolve; });
        },
        ipcMain: { handle(channel, handler) { handlers.set(channel, handler); } },
        console: { error() {} }
    };
    const start = mainSource.indexOf("function requireDiscountRenderer(event)");
    const end = mainSource.indexOf('ipcMain.handle("discount-management:list"', start);
    assert(start >= 0 && end > start, "Product Master IPC handlers must be found");
    vm.runInNewContext(mainSource.slice(start, end), context);
    const preview = handlers.get("preview-product-discounts");
    const importSelected = handlers.get("import-products");
    assert.strictEqual((await importSelected({ sender }, filePath, "admin-grant")).success, false);
    assert.strictEqual((await preview({ sender }, "/fixture/Other.xlsx")).success, false);
    assert.strictEqual((await preview({ sender }, filePath)).success, true);
    assert.strictEqual((await importSelected({ sender }, filePath, "admin-grant", ["unknown"])).success, false);
    restoring = true;
    assert.strictEqual((await importSelected({ sender }, filePath, "admin-grant", ["00123"])).success, false);
    restoring = false;
    const result = importSelected({ sender }, filePath, "admin-grant", ["00123"]);
    await new Promise(resolve => setImmediate(resolve));
    assert.strictEqual(context.productMasterWritesInProgress, 1);
    assert.strictEqual(writes.length, 1);
    assert.strictEqual(writes[0].approvals.get("00123").excelDiscount, 0);
    finishImport({ success: true });
    assert.strictEqual((await result).success, true);
    assert.strictEqual(context.productMasterWritesInProgress, 0);
    assert.strictEqual((await importSelected({ sender }, filePath, "admin-grant", ["00123"])).success, false);
}

async function testRendererContract() {
    const importButton = { disabled: false, textContent: "📥 Import Product Master" };
    const alerts = [];
    let selectedPath = null;
    let result = { success: true, imported: 2, skipped: 1, total: 3 };
    const imported = [];
    let refreshCount = 0;
    let approval = null;
    let conflicts = [];
    let grantRequests = 0;
    const grant = "existing-product-import-grant";
    const context = {
        document: { getElementById(id) {
            if (id === "importBtn") return importButton;
            return { disabled: false, textContent: "" };
        } },
        window: { electronAPI: {
            async selectExcelFile() { return selectedPath; },
            async previewProductDiscounts() { return { success: true, discounts: conflicts }; },
            async importProducts(...args) { imported.push(args); return result; }
        } },
        async reviewImportedDiscounts() { return approval; },
        async requestAdminAuthorization(purpose) { assert.strictEqual(purpose, "PRODUCT_IMPORT"); grantRequests++; return grant; },
        inventoryResetPending: false,
        alert(message) { alerts.push(String(message)); },
        async refreshInventory() { refreshCount += 1; }
    };
    vm.createContext(context);
    vm.runInContext(importFunctionSource, context);

    selectedPath = null;
    const alertCountBeforeCancel = alerts.length;
    await context.importProductMaster();
    assert.strictEqual(imported.length, 0, "cancel does not import");
    assert.strictEqual(alerts.length, alertCountBeforeCancel, "cancel does not show an erroneous import failure");
    assert.strictEqual(importButton.disabled, false, "cancel restores button");

    for (const malformed of [{ success: false, error: "wrong IPC contract" }, 42, "", "   "]) {
        selectedPath = malformed;
        await context.importProductMaster();
        assert.strictEqual(imported.length, 0, "malformed picker result does not import");
        assert.strictEqual(importButton.disabled, false, "malformed result restores button");
        assert(alerts.at(-1).includes("invalid file path"), "malformed result shows a safe error");
    }

    selectedPath = "/fixture/Product Master.xlsx";
    await context.importProductMaster();
    assert.strictEqual(imported[0][0], "/fixture/Product Master.xlsx");
    assert.strictEqual(imported[0][1], grant);
    assert.strictEqual(imported[0][2].length, 0);
    assert.strictEqual(refreshCount, 1);
    assert.strictEqual(importButton.disabled, false, "completed import restores button");

    conflicts = [{ barcode: "123" }];
    await context.importProductMaster();
    assert.strictEqual(imported.length, 1, "closing the discount review cancels the import");
    assert.strictEqual(grantRequests, 1, "cancel does not request authorization");
    approval = ["123"];
    await context.importProductMaster();
    assert.deepStrictEqual(imported[1], ["/fixture/Product Master.xlsx", grant, approval]);

    const filepathValidationIndex = importFunctionSource.indexOf('typeof filePath !== "string"');
    const importCallIndex = importFunctionSource.indexOf("electronAPI.importProducts(filePath, grant, approved)");
    assert(filepathValidationIndex >= 0 && importCallIndex > filepathValidationIndex,
        "filepath validation runs before importProducts");
    assert(importFunctionSource.includes("if (filePath === null)"), "null cancellation returns before import");
}

async function main() {
    await testPickerContract();
    await testImportPreviewContract();
    await testRendererContract();

    assert(preloadSource.includes('selectExcelFile: () =>') && preloadSource.includes('ipcRenderer.invoke("select-excel-file")'));
    assert(inventorySource.includes('await requestAdminAuthorization("PRODUCT_IMPORT")'));
    assert(inventorySource.includes("importBtn.onclick = importProductMaster;"));
    assert(mainSource.includes('requireSecurityGrant(grant, "PRODUCT_IMPORT");'));

    const dayClosingStart = mainSource.indexOf('"close-business-day"');
    const attemptValidation = mainSource.indexOf("if (!Number.isSafeInteger(attemptId) || attemptId <= 0)", dayClosingStart);
    assert(dayClosingStart >= 0 && attemptValidation > dayClosingStart,
        "Day Closing attempt validation remains in close-business-day");
    assert(!/Number\.isSafeInteger\(attemptId\)/.test(pickerHandlerSource),
        "generic Excel picker has no Day Closing attempt validation");

    assert(importSource.includes('"variable_value"'), "Product Master Variable Value field remains supported");
    assert(importSource.includes('if (normalized === "YES") return 1;'));
    assert(importSource.includes('if (normalized === "NO") return 0;'));

    const pickerCallers = [
        ...inventorySource.matchAll(/selectExcelFile\s*\(/g),
        ...read("src/renderer/app.js").matchAll(/selectExcelFile\s*\(/g)
    ];
    assert.strictEqual(pickerCallers.length, 2, "one live caller and one pre-existing commented legacy reference were found");

    console.log("Product Master file-picker IPC contract regression tests: PASS");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
