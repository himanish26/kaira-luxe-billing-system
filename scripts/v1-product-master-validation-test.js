const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const XLSX = require("xlsx");

const headers = [
    "Barcode", "SKU", "Brand", "Segment", "Business Segment", "Category", "Season",
    "Collection", "Product Name", "Style Code", "Size", "Colour", "MRP",
    "Discount", "Selling Price", "Cost Price", "GST Rate", "HSN Code",
    "Opening Stock", "Reorder Level", "Supplier", "Active", "Variable Value"
];

function writeFixture(filePath, rows, fixtureHeaders = headers, allocations = null) {
    const selectedRows = rows.map(row => Object.fromEntries(
        fixtureHeaders.filter(header => Object.prototype.hasOwnProperty.call(row, header))
            .map(header => [header, row[header]])
    ));
    const sheet = XLSX.utils.json_to_sheet(selectedRows, { header: fixtureHeaders });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Product Master");
    if (allocations) {
        const allocationHeaders = ["Barcode", "MRP", "Opening Qty", "Allocation Type"];
        const allocationSheet = XLSX.utils.json_to_sheet(allocations, { header: allocationHeaders });
        XLSX.utils.book_append_sheet(workbook, allocationSheet, "Opening MRP Stock");
    }
    XLSX.writeFile(workbook, filePath);
}

function run(db, sql, params = []) {
    return new Promise((resolve, reject) => db.run(sql, params, function(error) {
        error ? reject(error) : resolve(this);
    }));
}

function get(db, sql, params = []) {
    return new Promise((resolve, reject) => db.get(sql, params, (error, row) => {
        error ? reject(error) : resolve(row);
    }));
}

function close(db) {
    return new Promise((resolve, reject) => db.close(error => error ? reject(error) : resolve()));
}

function baseRow(barcode, overrides = {}) {
    return {
        Barcode: barcode, SKU: `SKU-${barcode}`, Brand: "Test Brand", Segment: "Women", "Business Segment": "KL",
        Category: "Top", Season: "SS26", Collection: "Core", "Product Name": `Product ${barcode}`,
        "Style Code": "STYLE-1", Size: "M", Colour: "Blue", MRP: 100, Discount: 10,
        "Selling Price": 90, "Cost Price": 50, "GST Rate": 5, "HSN Code": "6109",
        "Opening Stock": 0, "Reorder Level": 1, Supplier: "Test Supplier", Active: true, "Variable Value": "NO",
        ...overrides
    };
}

async function child(tempRoot) {
    const { app } = require("electron");
    app.setPath("userData", path.join(tempRoot, "user data"));
    process.env.KLBS_DEV_DATABASE_PATH = path.join(tempRoot, "billing.db");
    const db = require("../src/database/database");
    await db.databaseReady;
    const productColumns = await new Promise((resolve, reject) => db.all("PRAGMA table_info(products)", (error, rows) => error ? reject(error) : resolve(rows)));
    const billItemColumns = await new Promise((resolve, reject) => db.all("PRAGMA table_info(bill_items)", (error, rows) => error ? reject(error) : resolve(rows)));
    assert(productColumns.some(column => column.name === "variable_value" && column.notnull === 1 && String(column.dflt_value) === "0"));
    assert(billItemColumns.some(column => column.name === "gross_amount"));
    const { importProducts } = require("../src/database/importProducts");
    const { readDiscountCatalogue, saveProductDiscounts } = require("../src/database/discountManagement");
    const { getProductByBarcode } = require("../src/database/productService");
    let sequence = 0;
    const importRows = async (rows, allocations = null) => {
        const filePath = path.join(tempRoot, `fixture-${++sequence}.xlsx`);
        writeFixture(filePath, rows, headers, allocations);
        return importProducts(filePath);
    };
    const productCount = async () => (await get(db, "SELECT COUNT(*) AS count FROM products")).count;
    const openingCount = async () => (await get(db, "SELECT COUNT(*) AS count FROM inventory_transactions WHERE transaction_type = 'OPENING'")).count;
    const invalidCases = [
        ["blank barcode", { Barcode: "" }, "barcode"],
        ["blank Brand", { Brand: "" }, "brand"],
        ["blank Category", { Category: "" }, "category"],
        ["blank Product Name", { "Product Name": "" }, "product_name"],
        ["missing MRP", { MRP: undefined }, "mrp"],
        ["nonnumeric MRP", { MRP: "abc" }, "mrp"],
        ["negative MRP", { MRP: -1 }, "mrp"],
        ["missing GST Rate", { "GST Rate": undefined }, "gst_rate"],
        ["nonnumeric GST Rate", { "GST Rate": "abc" }, "gst_rate"],
        ["negative GST Rate", { "GST Rate": -1 }, "gst_rate"],
        ["negative Opening Stock", { "Opening Stock": -1 }, "opening_stock"]
        , ["missing Business Segment", { "Business Segment": "" }, "business_segment"]
        , ["invalid Business Segment", { "Business Segment": "Men" }, "business_segment"]
        , ["SIS Business Segment", { "Business Segment": "SIS" }, "business_segment"]
        , ["invalid Variable Value Y", { "Variable Value": "Y" }, "variable_value"]
        , ["invalid Variable Value N", { "Variable Value": "N" }, "variable_value"]
        , ["invalid Variable Value TRUE", { "Variable Value": "TRUE" }, "variable_value"]
        , ["invalid Variable Value FALSE", { "Variable Value": "FALSE" }, "variable_value"]
        , ["invalid Variable Value 1", { "Variable Value": "1" }, "variable_value"]
        , ["invalid Variable Value 0", { "Variable Value": "0" }, "variable_value"]
        , ["invalid Variable Value VARIABLE", { "Variable Value": "VARIABLE" }, "variable_value"]
    ];
    const validationResults = [];
    for (const [name, overrides, field] of invalidCases) {
        const beforeProducts = await productCount();
        const beforeOpening = await openingCount();
        const result = await importRows([baseRow(`890990${String(sequence).padStart(4, "0")}`, overrides)]);
        assert.strictEqual(result.success, false, `${name} should reject`);
        assert(result.error.includes("Row 2") && result.error.includes(field), `${name} error should identify row and field`);
        assert.strictEqual(await productCount(), beforeProducts, `${name} mutated products`);
        assert.strictEqual(await openingCount(), beforeOpening, `${name} mutated opening ledger`);
        validationResults.push(name);
    }

    const valid = await importRows([
        baseRow("8909900001", { MRP: 0, "GST Rate": 0, "Opening Stock": 0, Active: true }),
        baseRow("8909900002", { MRP: 250, "GST Rate": 0, "Opening Stock": 4, Active: false })
    ]);
    assert.strictEqual(valid.success, true);
    assert.strictEqual(valid.imported, 2);
    const active = await getProductByBarcode("8909900001");
    const inactive = await getProductByBarcode("8909900002");
    assert.strictEqual(active.active, 1);
    assert.strictEqual(inactive.active, 0);
    assert.strictEqual(active.mrp, 0);
    assert.strictEqual(active.gst_rate, 0);
    assert.strictEqual(active.business_segment, "KL");
    assert.strictEqual(active.current_stock, 0);
    assert.strictEqual(inactive.current_stock, 4);
    assert.strictEqual(active.variable_value, 0);
    assert.strictEqual(inactive.variable_value, 0);
    assert.strictEqual(await openingCount(), 1);

    const generatedSkuImport = await importRows([
        baseRow("8909900020", { SKU: "" }),
        baseRow("8909900021", { SKU: "" })
    ]);
    assert.strictEqual(generatedSkuImport.success, true);
    const generatedSkuOne = await getProductByBarcode("8909900020");
    const generatedSkuTwo = await getProductByBarcode("8909900021");
    assert.match(generatedSkuOne.sku, /^KL\d{6}$/);
    assert.match(generatedSkuTwo.sku, /^KL\d{6}$/);
    assert.notStrictEqual(generatedSkuOne.sku, generatedSkuTwo.sku);

    const existingSku = (await getProductByBarcode("8909900001")).sku;
    assert.strictEqual((await importRows([baseRow("8909900001", { SKU: "", Brand: "Keep SKU" })])).success, true);
    assert.strictEqual((await getProductByBarcode("8909900001")).sku, existingSku);

    assert.strictEqual((await importRows([baseRow("8909900010", { "Variable Value": " yEs " })])).success, true);
    assert.strictEqual((await getProductByBarcode("8909900010")).variable_value, 1);
    assert.strictEqual((await importRows([baseRow("8909900011", { "Variable Value": " nO " })])).success, true);
    assert.strictEqual((await getProductByBarcode("8909900011")).variable_value, 0);
    assert.strictEqual((await importRows([baseRow("8909900012", { "Variable Value": " " })])).success, true);
    assert.strictEqual((await getProductByBarcode("8909900012")).variable_value, 0);

    assert.strictEqual((await importRows([baseRow("8909900013", { "Variable Value": "YES" })])).success, true);
    const legacyHeaders = headers.filter(header => header !== "Variable Value");
    const legacyWorkbookPath = path.join(tempRoot, `fixture-${++sequence}.xlsx`);
    writeFixture(legacyWorkbookPath, [baseRow("8909900013")], legacyHeaders);
    assert.strictEqual((await importProducts(legacyWorkbookPath)).success, true);
    assert.strictEqual((await getProductByBarcode("8909900013")).variable_value, 1);
    assert.strictEqual((await importRows([baseRow("8909900013", { "Variable Value": "" })])).success, true);
    assert.strictEqual((await getProductByBarcode("8909900013")).variable_value, 0);

    assert.strictEqual((await importRows([baseRow("8909900014", { "Variable Value": "NO" })])).success, true);
    assert.strictEqual((await importRows([baseRow("8909900014", { "Variable Value": "YES" })])).success, true);
    assert.strictEqual((await getProductByBarcode("8909900014")).variable_value, 1);

    const noHeaderNewPath = path.join(tempRoot, `fixture-${++sequence}.xlsx`);
    writeFixture(noHeaderNewPath, [baseRow("8909900015")], legacyHeaders);
    assert.strictEqual((await importProducts(noHeaderNewPath)).success, true);
    assert.strictEqual((await getProductByBarcode("8909900015")).variable_value, 0);

    assert.strictEqual((await importRows([baseRow("8909900016", { MRP: 1, "Variable Value": "NO" })])).success, true);
    assert.strictEqual((await getProductByBarcode("8909900016")).variable_value, 0);

    const templatePath = path.join(tempRoot, "product-master-template.xlsx");
    await require("../src/database/productMasterExporter").downloadProductMasterTemplate(templatePath);
    const templateWorkbook = XLSX.readFile(templatePath);
    const templateRows = XLSX.utils.sheet_to_json(templateWorkbook.Sheets["Product Master"], { defval: "" });
    assert.strictEqual(templateRows[0]["Variable Value"], "NO");
    assert(XLSX.utils.sheet_to_json(templateWorkbook.Sheets.Instructions, { header: 1 }).flat().some(value => String(value).includes("Variable Value") && String(value).includes("YES or NO")));
    assert(XLSX.utils.sheet_to_json(templateWorkbook.Sheets.Instructions, { header: 1 }).flat().some(value => String(value).includes("KLBS assigns the SKU during import")));
    assert.deepStrictEqual(XLSX.utils.sheet_to_json(templateWorkbook.Sheets["Opening MRP Stock"], { header: 1 })[0], ["Barcode", "MRP", "Opening Qty", "Allocation Type"]);
    assert(XLSX.utils.sheet_to_json(templateWorkbook.Sheets.Instructions, { header: 1 }).flat().some(value => String(value).includes("quantities must exactly equal Opening Stock")));

    const multiMrpImport = await importRows([
        baseRow("8909900030", { SKU: "", MRP: 150, "Selling Price": 135, "Opening Stock": 3 })
    ], [
        { Barcode: "8909900030", MRP: 100, "Opening Qty": 2, "Allocation Type": "ASSIGNED" },
        { Barcode: "8909900030", MRP: 150, "Opening Qty": 1, "Allocation Type": "ASSIGNED" }
    ]);
    assert.strictEqual(multiMrpImport.success, true);
    const multiMrpProduct = await getProductByBarcode("8909900030");
    assert.match(multiMrpProduct.sku, /^KL\d{6}$/);
    assert.strictEqual(multiMrpProduct.current_stock, 3);
    assert.strictEqual(multiMrpProduct.gst_rate, 5);
    assert.strictEqual(multiMrpProduct.discount, 10);
    await run(db, "UPDATE products SET discount = 'legacy-invalid' WHERE id = ?", [multiMrpProduct.id]);
    const invalidDiscountProduct = (await readDiscountCatalogue(db)).find(product => product.id === multiMrpProduct.id);
    assert.strictEqual(invalidDiscountProduct.discount, null, "malformed legacy discounts are surfaced as repairable values");
    assert.strictEqual(await saveProductDiscounts(db.databasePath, [
        { id: multiMrpProduct.id, currentDiscount: null, discount: 15 }
    ], "Repair malformed legacy discount"), 1);
    const repairedDiscount = await get(db, "SELECT discount, selling_price FROM products WHERE id = ?", [multiMrpProduct.id]);
    assert.strictEqual(repairedDiscount.discount, 15);
    assert.strictEqual(repairedDiscount.selling_price, 127.5);
    const multiMrpBalances = await new Promise((resolve, reject) => db.all(`
        SELECT b.mrp_paise, SUM(t.quantity) AS quantity
        FROM product_mrp_buckets b
        JOIN inventory_transactions t ON t.mrp_bucket_id = b.id
        WHERE b.product_id = ? AND t.transaction_type = 'OPENING'
        GROUP BY b.id ORDER BY b.mrp_paise
    `, [multiMrpProduct.id], (error, rows) => error ? reject(error) : resolve(rows)));
    assert.deepStrictEqual(multiMrpBalances.map(row => [row.mrp_paise, row.quantity]), [[10000, 2], [15000, 1]]);

    const partlyUnassigned = await importRows([
        baseRow("8909900031", { MRP: 150, "Opening Stock": 3 })
    ], [
        { Barcode: "8909900031", MRP: 100, "Opening Qty": 2, "Allocation Type": "ASSIGNED" },
        { Barcode: "8909900031", MRP: "", "Opening Qty": 1, "Allocation Type": "UNASSIGNED" }
    ]);
    assert.strictEqual(partlyUnassigned.success, true);
    const unassignedProduct = await getProductByBarcode("8909900031");
    const unassignedCount = await get(db, "SELECT COUNT(*) AS count FROM inventory_transactions WHERE product_id = ? AND transaction_type = 'OPENING' AND mrp_bucket_id IS NULL", [unassignedProduct.id]);
    assert.strictEqual(unassignedProduct.current_stock, 3);
    assert.strictEqual(unassignedCount.count, 1);

    const beforeBadScheduleProducts = await productCount();
    const beforeBadScheduleOpening = await openingCount();
    const badSchedule = await importRows([
        baseRow("8909900032", { "Opening Stock": 3 })
    ], [
        { Barcode: "8909900032", MRP: 100, "Opening Qty": 2, "Allocation Type": "ASSIGNED" }
    ]);
    assert.strictEqual(badSchedule.success, false);
    assert.match(badSchedule.error, /quantities total 2, but Product Master Opening Stock is 3/);
    assert.strictEqual(await productCount(), beforeBadScheduleProducts);
    assert.strictEqual(await openingCount(), beforeBadScheduleOpening);

    assert.strictEqual((await importRows([baseRow("8909900033", { "Opening Stock": 5 })])).success, true);
    const beforeDuplicateSchedule = await productCount();
    await assert.rejects(importRows([
        baseRow("8909900033", { "Opening Stock": 5 })
    ], [
        { Barcode: "8909900033", MRP: 100, "Opening Qty": 5, "Allocation Type": "ASSIGNED" }
    ]), /already exist in KLBS/);
    assert.strictEqual(await productCount(), beforeDuplicateSchedule);
    assert.strictEqual((await getProductByBarcode("8909900033")).current_stock, 5);

    const beforeAtomicProducts = await productCount();
    const beforeAtomicOpening = await openingCount();
    const atomic = await importRows([
        baseRow("8909900003", { "Opening Stock": 9 }),
        baseRow("8909900004", { Brand: "" })
    ]);
    assert.strictEqual(atomic.success, false);
    assert.strictEqual(await productCount(), beforeAtomicProducts);
    assert.strictEqual(await openingCount(), beforeAtomicOpening);
    assert.strictEqual(await getProductByBarcode("8909900003"), undefined);

    const duplicate = await importRows([
        baseRow("8909900005"),
        baseRow("8909900005")
    ]);
    assert.strictEqual(duplicate.success, false);
    assert.strictEqual(await getProductByBarcode("8909900005"), undefined);

    const existingFirst = await importRows([baseRow("8909900006", { "Opening Stock": 5, Active: true })]);
    assert.strictEqual(existingFirst.success, true);
    const openingBeforeUpdate = await openingCount();
    const existingUpdate = await importRows([baseRow("8909900006", { Brand: "Updated Brand", "Opening Stock": 99, Active: false })]);
    assert.strictEqual(existingUpdate.success, true);
    assert.strictEqual(existingUpdate.updated, 1);
    const updated = await getProductByBarcode("8909900006");
    assert.strictEqual(updated.brand, "Updated Brand");
    assert.strictEqual(updated.opening_stock, 5);
    assert.strictEqual(updated.current_stock, 5);
    assert.strictEqual(await openingCount(), openingBeforeUpdate);

    const labelImport = await importRows([
        baseRow("8909900007", { "Business Segment": "Mens Wear" }),
        baseRow("8909900008", { "Business Segment": "Kids Wear" })
    ]);
    assert.strictEqual(labelImport.success, true);
    assert.strictEqual((await getProductByBarcode("8909900007")).business_segment, "MENS");
    assert.strictEqual((await getProductByBarcode("8909900008")).business_segment, "KIDS");
    const reimported = await importRows([
        baseRow("8909900007", { "Business Segment": "KL" })
    ]);
    assert.strictEqual(reimported.success, true);
    assert.strictEqual((await getProductByBarcode("8909900007")).business_segment, "KL");

    const discountBarcode = "890-DISCOUNT";
    const otherBarcode = "890-EXCEPTION";
    const discountRows = [baseRow(discountBarcode, {
        MRP: 1000, Discount: 0, "Selling Price": 1000, "Opening Stock": 5
    }), baseRow(otherBarcode, { Discount: 0, "Selling Price": 100 })];
    const oldWorkbook = path.join(tempRoot, "old-discounts.xlsx");
    writeFixture(oldWorkbook, discountRows);
    assert.strictEqual((await importProducts(oldWorkbook)).success, true);
    const { exportInventory } = require("../src/database/inventoryExporter");
    const { getAllProducts } = require("../src/database/productService");
    const { previewProductDiscounts } = require("../src/database/importProducts");
    const { saveBill } = require("../src/database/billService");
    const before = await getProductByBarcode(discountBarcode);
    const exception = await getProductByBarcode(otherBarcode);
    assert((await readDiscountCatalogue(db)).some(product => product.id === before.id && product.supplier === "Test Supplier"));
    await assert.rejects(saveProductDiscounts(db.databasePath, [
        { id: before.id, currentDiscount: 0, discount: 15 },
        { id: exception.id, currentDiscount: 10, discount: 15 }
    ], "Stale batch test"), /changed since the preview/);
    assert.strictEqual((await getProductByBarcode(discountBarcode)).discount, 0, "stale batch rolls back previous rows");
    assert.strictEqual(await saveProductDiscounts(db.databasePath, [
        { id: before.id, currentDiscount: 0, discount: 15 }
    ], "Brand offer with exception"), 1);
    assert.strictEqual((await getProductByBarcode(otherBarcode)).discount, 0, "excluded product retains its discount");
    const changed = await getProductByBarcode(discountBarcode);
    assert.strictEqual(changed.discount, 15, "barcode lookup sees the current product discount");
    assert.strictEqual(changed.selling_price, 850);
    assert.strictEqual(changed.current_stock, before.current_stock, "discount changes do not alter stock");

    const activity = await get(db, "SELECT user_name, details, change_data FROM activities WHERE action = 'PRODUCT_DISCOUNT_UPDATED' AND details LIKE '%Brand offer with exception%'");
    assert.strictEqual(activity.user_name, "ADMINISTRATOR");
    assert.match(activity.details, /Brand offer with exception/);
    assert.deepStrictEqual(JSON.parse(activity.change_data).changes[0], {
        field: "discount", label: "Product discount", old: "0%", new: "15%"
    });

    const inventoryFile = path.join(tempRoot, "current-inventory.xlsx");
    await exportInventory(await getAllProducts(), inventoryFile);
    const inventoryRows = XLSX.utils.sheet_to_json(XLSX.readFile(inventoryFile).Sheets.Inventory);
    const inventoryLine = inventoryRows.find(product => product.Barcode === discountBarcode);
    assert.strictEqual(inventoryLine.Discount, 15);
    assert.strictEqual(inventoryLine["Selling Price"], 850);

    const bucket = await get(db, "SELECT id FROM product_mrp_buckets WHERE product_id=?", [before.id]);
    await saveBill({
        bill_no: "DISC-VERIFY", bill_time: "10:00:00 AM", customer_name: "", customer_mobile: "",
        cash_amount: 850, upi_amount: 0, card_amount: 0, gift_voucher_amount: 0,
        items: [{ barcode: discountBarcode, mrp_bucket_id: bucket.id, qty: 1, gross_amount: 1000, discount: 0 }]
    });
    assert.strictEqual((await get(db, "SELECT discount_percent FROM bill_items WHERE bill_no = 'DISC-VERIFY'")).discount_percent, 15,
        "the save path uses the database discount even if the renderer submits 0%");

    const conflicts = await previewProductDiscounts(oldWorkbook);
    assert.deepStrictEqual(conflicts.map(({ barcode, currentDiscount, excelDiscount }) => [barcode, currentDiscount, excelDiscount]),
        [[discountBarcode, 15, 0]]);
    assert.strictEqual((await importProducts(oldWorkbook)).success, true);
    assert.strictEqual((await getProductByBarcode(discountBarcode)).selling_price, 850);
    assert.strictEqual((await getProductByBarcode(discountBarcode)).discount, 15, "unapproved workbook keeps the current discount");
    await saveProductDiscounts(db.databasePath, [{ id: before.id, currentDiscount: 15, discount: 20 }], "Newer approved offer");
    const staleWorkbook = path.join(tempRoot, "stale-discounts.xlsx");
    writeFixture(staleWorkbook, [baseRow(otherBarcode, { "Product Name": "Do not update" }), discountRows[0]]);
    await assert.rejects(importProducts(staleWorkbook, new Map([[discountBarcode, conflicts[0]]])),
        /discount for .* changed after preview/);
    assert.strictEqual((await getProductByBarcode(otherBarcode)).product_name, exception.product_name);
    assert.strictEqual((await getProductByBarcode(discountBarcode)).discount, 20);
    const freshConflicts = await previewProductDiscounts(oldWorkbook);
    assert.strictEqual((await importProducts(oldWorkbook, new Map([[discountBarcode, freshConflicts[0]]]))).success, true);
    assert.strictEqual((await getProductByBarcode(discountBarcode)).discount, 0, "the explicitly selected Excel rate can replace the live rate");
    assert.strictEqual((await get(db, "SELECT discount_percent FROM bill_items WHERE bill_no = 'DISC-VERIFY'")).discount_percent, 15,
        "later changes do not alter a saved bill");

    console.log(JSON.stringify({
        result: "PASS",
        validationCases: validationResults.length,
        validActive: active.active,
        validInactive: inactive.active,
        atomicity: "PASS",
        duplicate: "PASS",
        existingUpdate: "PASS",
        openingTransactions: await openingCount(),
        tempRoot
    }));
    await close(db);
    fs.rmSync(tempRoot, { recursive: true, force: true });
    app.exit(0);
}

if (process.argv.includes("--node-child")) {
    const tempRoot = process.argv[process.argv.indexOf("--node-child") + 1];
    const Module = require("module");
    const originalLoad = Module._load;
    const app = {
        isPackaged: false,
        setPath() {},
        getPath: () => path.join(tempRoot, "user data"),
        exit: code => process.exit(code)
    };
    Module._load = function(request, parent, isMain) {
        if (request === "electron") return { app };
        return originalLoad.call(this, request, parent, isMain);
    };
    child(tempRoot).catch(error => {
        console.error(error.stack || error);
        process.exitCode = 1;
    });
} else {
    const tempRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "klbs-pm-validation-"));
    const result = spawnSync(
        process.execPath,
        [__filename, "--node-child", tempRoot],
        {
            cwd: path.resolve(__dirname, ".."),
            env: { ...process.env, KLBS_DEV_DATABASE_PATH: path.join(tempRoot, "billing.db") },
            encoding: "utf8",
            timeout: 120000,
            windowsHide: true
        }
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
        process.stdout.write(result.stdout || "");
        process.stderr.write(result.stderr || "");
        process.exit(result.status || 1);
    }
    process.stdout.write(result.stdout || "");
}
