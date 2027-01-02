const XLSX = require("xlsx");
const path = require("path");
const db = require("./database");
const { discountSellingPrice, validateRate } = require("./discountManagement");

const {

    logProductImport,
    logProductImportFailed

} = require("./logService");
const { normalizeBusinessSegment } = require("../shared/businessSegment");


const PRODUCT_MASTER_FIELDS = new Set([
    "barcode",
    "sku",
    "brand",
    "segment",
    "business_segment",
    "category",
    "season",
    "collection",
    "product_name",
    "style_code",
    "size",
    "colour",
    "mrp",
    "discount",
    "selling_price",
    "cost_price",
    "gst_rate",
    "hsn_code",
    "opening_stock",
    "opening_qty",
    "allocation_type",
    "reorder_level",
    "supplier",
    "active",
    "variable_value"
]);

function normalizeProductMasterHeader(header) {
    return String(header)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
}


function normalizeProductMasterRow(row) {

    const normalized = {};

    Object.entries(row).forEach(([header, value]) => {

        const field = normalizeProductMasterHeader(header);

        if (PRODUCT_MASTER_FIELDS.has(field)) {
            normalized[field] = value;
        }

    });

    return normalized;

}


function readProductMasterRows(workbook) {
    const sheetName = workbook.SheetNames.find(name =>
        normalizeProductMasterHeader(name) === "product_master") || workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return { products: [], hasVariableValueHeader: false };
    const header = XLSX.utils.sheet_to_json(sheet, { header: 1, range: 0, blankrows: false })[0] || [];
    const hasVariableValueHeader = header.some(value => normalizeProductMasterHeader(value) === "variable_value");
    const products = XLSX.utils.sheet_to_json(sheet, { defval: "" }).map((row, index) => ({
        ...normalizeProductMasterRow(row), __rowNumber: index + 2,
        __variableValueHeaderPresent: hasVariableValueHeader
    }));
    return { products, hasVariableValueHeader };
}

function workbookDiscount(value) {
    return value == null || (typeof value === "string" && !value.trim()) ? null : Number(value);
}

async function previewProductDiscounts(filePath) {
    const { products } = readProductMasterRows(XLSX.readFile(filePath));
    const existing = await new Promise((resolve, reject) => {
        db.all("SELECT barcode, sku, product_name, COALESCE(discount, 0) AS discount FROM products",
            (error, rows) => error ? reject(error) : resolve(rows));
    });
    const byBarcode = new Map(existing.map(product => [String(product.barcode), product]));
    return products.flatMap(product => {
        const barcode = String(product.barcode ?? "").trim();
        const saved = byBarcode.get(barcode);
        const excelDiscount = workbookDiscount(product.discount);
        if (!saved || !validateRate(excelDiscount) || Number(saved.discount) === excelDiscount) return [];
        return [{ barcode, sku: saved.sku, name: saved.product_name, currentDiscount: Number(saved.discount), excelDiscount }];
    });
}

function importProductsAttempt(filePath, approvedDiscounts) {

    return new Promise((resolve, reject) => {

        try {

            /* ===========================================
               READ EXCEL FILE
            =========================================== */

            const workbook =
                XLSX.readFile(filePath);

            const { products, hasVariableValueHeader } = readProductMasterRows(workbook);

            if (approvedDiscounts.size) {
                const rates = new Map(products.map(product => [String(product.barcode ?? "").trim(), workbookDiscount(product.discount)]));
                for (const [barcode, approval] of approvedDiscounts) {
                    if (rates.get(barcode) !== approval.excelDiscount) {
                        throw new Error(`The workbook changed after preview for ${barcode}. Preview the workbook again.`);
                    }
                }
            }

            const openingMrpSheetName = workbook.SheetNames.find(name =>
                normalizeProductMasterHeader(name) === "opening_mrp_stock");
            const openingMrpAllocations = [];
            if (openingMrpSheetName) {
                const allocationSheet = workbook.Sheets[openingMrpSheetName];
                const allocationRows = XLSX.utils.sheet_to_json(allocationSheet, { defval: "" });
                allocationRows.forEach((row, index) => {
                    const normalized = normalizeProductMasterRow(row);
                    const allocation = {
                        barcode: String(normalized.barcode || "").trim(),
                        mrp: normalized.mrp,
                        quantity: normalized.opening_qty,
                        type: String(normalized.allocation_type || "").trim().toUpperCase().replace(/[\s-]+/g, "_"),
                        rowNumber: index + 2
                    };
                    if (!allocation.barcode && isAllocationRowBlank(row)) return;
                    openingMrpAllocations.push(allocation);
                });
            }


            /* ===========================================
               EMPTY FILE CHECK
            =========================================== */

            if (!products || products.length === 0) {

                resolve({
                    success: false,
                    error:
                        "The selected Product Master file is empty."
                });

                return;

            }


            /* ===========================================
               PRE-MUTATION PRODUCT VALIDATION

               All workbook rows are validated before any
               duplicate check or database transaction begins.
            =========================================== */

            const validationErrors = [];
                const requiredTextFields = [
                "barcode",
                "brand",
                "category",
                "product_name"
                ];

            function isBlank(value) {
                return value === undefined ||
                    value === null ||
                    String(value).trim() === "";
            }

            function isAllocationRowBlank(row) {
                return Object.values(row || {}).every(value => value === undefined || value === null || String(value).trim() === "");
            }

            function validateNonNegativeNumber(value, field, rowNumber) {
                if (isBlank(value)) {
                    validationErrors.push(
                        `Row ${rowNumber}: ${field} is required.`
                    );
                    return;
                }

                const numericValue = Number(value);
                if (!Number.isFinite(numericValue) || numericValue < 0) {
                    validationErrors.push(
                        `Row ${rowNumber}: ${field} must be numeric and >= 0.`
                    );
                }
            }

            function normalizeVariableValue(value, rowNumber) {
                if (value === undefined || value === null || String(value).trim() === "") {
                    return 0;
                }
                const normalized = String(value).trim().toUpperCase();
                if (normalized === "YES") return 1;
                if (normalized === "NO") return 0;
                validationErrors.push(
                    `Row ${rowNumber}: variable_value must be YES or NO.`
                );
                return 0;
            }

                products.forEach((product) => {
                const rowNumber = product.__rowNumber;

                product.variable_value = normalizeVariableValue(
                    product.variable_value,
                    rowNumber
                );

                    requiredTextFields.forEach((field) => {
                    if (isBlank(product[field])) {
                        validationErrors.push(
                            `Row ${rowNumber}: ${field} is required.`
                        );
                    }
                    });

                    const normalizedBusinessSegment = normalizeBusinessSegment(product.business_segment);
                    if (!normalizedBusinessSegment) {
                        validationErrors.push(
                            `Row ${rowNumber}: business_segment must be exactly KL, MENS, or KIDS (friendly labels are also accepted).`
                        );
                    }
                    else {
                        product.business_segment = normalizedBusinessSegment;
                    }

                const rate = workbookDiscount(product.discount);
                if (rate !== null && !validateRate(rate)) {
                    validationErrors.push(`Row ${rowNumber}: discount must be 0–100 with up to two decimal places.`);
                }
                validateNonNegativeNumber(product.mrp, "mrp", rowNumber);
                validateNonNegativeNumber(product.gst_rate, "gst_rate", rowNumber);

                if (!isBlank(product.opening_stock)) {
                    const openingStock = Number(product.opening_stock);
                    if (!Number.isFinite(openingStock) || openingStock < 0) {
                        validationErrors.push(
                            `Row ${rowNumber}: opening_stock must be numeric and >= 0.`
                        );
                    }
                }
            });

            if (validationErrors.length > 0) {
                resolve({
                    success: false,
                    error:
                        "Product Master validation failed:\n" +
                        validationErrors.slice(0, 50).join("\n") +
                        (validationErrors.length > 50 ? "\n..." : "")
                });
                return;
            }


            /* ===========================================
               DUPLICATE BARCODE CHECK

               Same barcode appearing twice in one Excel
               file is blocked before any database change.
            =========================================== */

            const seenBarcodes =
                new Set();

            const duplicateBarcodes =
                [];

            products.forEach((product) => {

                const barcode =
                    String(
                        product.barcode || ""
                    ).trim();

                if (!barcode) {

                    return;

                }

                if (seenBarcodes.has(barcode)) {

                    duplicateBarcodes.push(
                        barcode
                    );

                }

                else {

                    seenBarcodes.add(
                        barcode
                    );

                }

            });

            const productsByBarcode = new Map(products.map(product => [String(product.barcode || "").trim(), product]));
            const allocationTotals = new Map();
            const allocationGroups = new Map();
            const allocationKeys = new Set();
            openingMrpAllocations.forEach(allocation => {
                const row = allocation.rowNumber;
                if (!allocation.barcode) {
                    validationErrors.push(`Opening MRP Stock row ${row}: Barcode is required.`);
                    return;
                }
                const product = productsByBarcode.get(allocation.barcode);
                if (!product) {
                    validationErrors.push(`Opening MRP Stock row ${row}: barcode ${allocation.barcode} is not in the Product Master sheet.`);
                    return;
                }
                const quantity = Number(allocation.quantity);
                if (!Number.isSafeInteger(quantity) || quantity <= 0) {
                    validationErrors.push(`Opening MRP Stock row ${row}: Opening Qty must be a positive whole number.`);
                    return;
                }
                if (!new Set(["ASSIGNED", "UNASSIGNED"]).has(allocation.type)) {
                    validationErrors.push(`Opening MRP Stock row ${row}: Allocation Type must be ASSIGNED or UNASSIGNED.`);
                    return;
                }
                let mrpPaise = null;
                if (allocation.type === "ASSIGNED") {
                    const mrp = Number(allocation.mrp);
                    mrpPaise = Math.round((mrp + Number.EPSILON) * 100);
                    if (!Number.isFinite(mrp) || mrp <= 0 || !Number.isSafeInteger(mrpPaise) || mrpPaise <= 0) {
                        validationErrors.push(`Opening MRP Stock row ${row}: an ASSIGNED row needs a valid MRP greater than zero.`);
                        return;
                    }
                } else if (!isBlank(allocation.mrp)) {
                    validationErrors.push(`Opening MRP Stock row ${row}: leave MRP blank when Allocation Type is UNASSIGNED.`);
                    return;
                }
                if (Number(product.variable_value) === 1) {
                    validationErrors.push(`Opening MRP Stock row ${row}: variable-value products cannot have printed-MRP stock allocations.`);
                    return;
                }
                const key = `${allocation.barcode}|${allocation.type}|${mrpPaise ?? ""}`;
                if (allocationKeys.has(key)) {
                    validationErrors.push(`Opening MRP Stock row ${row}: duplicate allocation for barcode ${allocation.barcode} and ${allocation.type === "ASSIGNED" ? `MRP ₹${(mrpPaise / 100).toFixed(2)}` : "UNASSIGNED stock"}. Combine the quantities in one row.`);
                    return;
                }
                allocationKeys.add(key);
                allocation.quantity = quantity;
                allocation.mrpPaise = mrpPaise;
                allocationTotals.set(allocation.barcode, (allocationTotals.get(allocation.barcode) || 0) + quantity);
                if (!allocationGroups.has(allocation.barcode)) allocationGroups.set(allocation.barcode, []);
                allocationGroups.get(allocation.barcode).push(allocation);
            });

            allocationTotals.forEach((total, barcode) => {
                const product = productsByBarcode.get(barcode);
                const openingStock = Number(product?.opening_stock);
                if (!Number.isSafeInteger(openingStock) || openingStock < 0) {
                    validationErrors.push(`Product Master row ${product?.__rowNumber || "?"}: Opening Stock must be a whole number when Opening MRP Stock allocations are used.`);
                } else if (total !== openingStock) {
                    validationErrors.push(`Barcode ${barcode}: Opening MRP Stock quantities total ${total}, but Product Master Opening Stock is ${openingStock}. These totals must match exactly.`);
                }
            });

            if (validationErrors.length > 0) {
                resolve({
                    success: false,
                    error: "Product Master validation failed:\n" +
                        validationErrors.slice(0, 50).join("\n") +
                        (validationErrors.length > 50 ? "\n..." : "")
                });
                return;
            }


            if (duplicateBarcodes.length > 0) {

                resolve({

                    success: false,

                    error:
                        "Duplicate barcode(s) found in the Product Master: " +

                        duplicateBarcodes
                            .slice(0, 10)
                            .join(", ") +

                        (
                            duplicateBarcodes.length > 10
                                ? "..."
                                : ""
                        )

                });

                return;

            }


            let imported = 0;
            let updated = 0;
            let skipped = 0;

            let openingTransactionsCreated = 0;
            let openingQuantityCreated = 0;

            const now =
                new Date().toISOString();


            /* ===========================================
               START SAFE DATABASE TRANSACTION
            =========================================== */

            db.serialize(() => {

                db.run(
                    "BEGIN IMMEDIATE TRANSACTION",
                    (beginError) => {

                        if (beginError) {

                            reject(
                                beginError
                            );

                            return;

                        }


                        let completed = 0;
                        let resetPendingImport = false;

                        let transactionFailed =
                            false;


                        /* =======================================
                           ROLLBACK IMPORT
                        ======================================= */

                        function failImport(error) {

                            if (
                                transactionFailed
                            ) {

                                return;

                            }

                            transactionFailed =
                                true;

                            db.run(
                                "ROLLBACK",
                                () => {

                                    console.error(
                                        "Product Import Failed:",
                                        error
                                    );

                                    reject(
                                        error
                                    );

                                }
                            );

                        }


                        /* =======================================
                           COMPLETE IMPORT
                        ======================================= */

                        function completeImport() {

                            if (
                                transactionFailed ||
                                completed !== products.length
                            ) {

                                return;

                            }


                            /* ===================================
                               UPDATE IMPORT LOG
                            =================================== */

                            db.run(
                                `
                                INSERT OR REPLACE INTO
                                inventory_import_log
                                (
                                    id,
                                    file_name,
                                    imported_on,
                                    products_imported
                                )
                                VALUES
                                (
                                    1,
                                    ?,
                                    ?,
                                    ?
                                )
                                `,
                                [
                                    path.basename(
                                        filePath
                                    ),

                                    new Date()
                                        .toLocaleString(),

                                    imported +
                                    updated
                                ],

                                (logError) => {

                                    if (logError) {

                                        failImport(
                                            logError
                                        );

                                        return;

                                    }


                                    function commitImport() {

                                        /* =======================
                                           COMMIT EVERYTHING
                                        ======================= */

                                        db.run(
                                            "COMMIT",

                                        (
                                            commitError
                                        ) => {

                                            if (
                                                commitError
                                            ) {

                                                failImport(
                                                    commitError
                                                );

                                                return;

                                            }


                                            /* ===================
                                               ACTIVITY LOG

                                               Runs only after
                                               successful commit.
                                            =================== */

                                            Promise
                                                .resolve()
                                                .then(
                                                    async () => {

                                                        try {

                                                            await logProductImport(
                                                                path.basename(
                                                                    filePath
                                                                ),

                                                                {
                                                                    imported,
                                                                    updated,
                                                                    skipped,
                                                                    total:
                                                                        products.length
                                                                }
                                                            );

                                                        }

                                                        catch (
                                                            logError
                                                        ) {

                                                            console.error(
                                                                "Product Import Log Error:",
                                                                logError
                                                            );

                                                        }


                                                        resolve({

                                                            success:
                                                                true,

                                                            imported,

                                                            updated,

                                                            skipped,

                                                            total:
                                                                products.length

                                                        });

                                                    }
                                                );

                                        }
                                        );

                                    }


                                    if (
                                        openingTransactionsCreated === 0 && !resetPendingImport
                                    ) {

                                        commitImport();
                                        return;

                                    }


                                    db.run(
                                        `
                                        INSERT INTO inventory_initialization
                                        (
                                            initialization_type,
                                            status,
                                            initialized_at,
                                            initialized_by,
                                            remarks
                                        )
                                        VALUES
                                        (
                                            'OPENING_STOCK',
                                            'COMPLETED',
                                            ?,
                                            'Administrator',
                                            ?
                                        )
                                        ON CONFLICT(initialization_type)
                                        DO UPDATE SET
                                            status = excluded.status,
                                            initialized_at = excluded.initialized_at,
                                            initialized_by = excluded.initialized_by,
                                            remarks = excluded.remarks
                                        `,
                                        [
                                            now,
                                            `${resetPendingImport ? "Inventory rebaseline completed; " : ""}${openingTransactionsCreated} opening stock entries / ${openingQuantityCreated} units from Product Master import`
                                        ],
                                        (initializationError) => {

                                            if (initializationError) {

                                                failImport(
                                                    initializationError
                                                );
                                                return;

                                            }

                                            commitImport();

                                        }
                                    );

                                }
                            );

                        }


                        /* ===========================================
                           PROCESS EACH PRODUCT
                        =========================================== */

                        db.get(
                            "SELECT status FROM inventory_initialization WHERE initialization_type='OPENING_STOCK'",
                            [],
                            (stateError, initialization) => {
                                if (stateError) {
                                    failImport(stateError);
                                    return;
                                }
                                resetPendingImport = initialization?.status === "RESET_PENDING";
                                db.all(
                            "SELECT sku FROM products WHERE sku IS NOT NULL AND TRIM(sku) <> ''",
                            [],
                            (skuError, existingSkus) => {
                                if (skuError) {
                                    failImport(skuError);
                                    return;
                                }

                                const usedSkus = new Set((existingSkus || []).map(row => String(row.sku).trim()));
                                for (const product of products) {
                                    const suppliedSku = String(product.sku || "").trim();
                                    if (suppliedSku) usedSkus.add(suppliedSku);
                                }
                                const latestSequence = (existingSkus || []).reduce((max, row) => {
                                    const match = /^KL(\d+)$/i.exec(String(row.sku || "").trim());
                                    return match ? Math.max(max, Number(match[1])) : max;
                                }, 0);
                                let nextSkuSequence = latestSequence;
                                function allocateSku() {
                                    let candidate;
                                    do {
                                        nextSkuSequence += 1;
                                        candidate = `KL${String(nextSkuSequence).padStart(6, "0")}`;
                                    } while (usedSkus.has(candidate));
                                    usedSkus.add(candidate);
                                    return candidate;
                                }

                                const scheduledBarcodes = [...allocationGroups.keys()];
                                const processProducts = () => {
                        products.forEach(
                            (product) => {

                                const barcode =
                                    String(
                                        product.barcode ||
                                        ""
                                    ).trim();


                                /* ===============================
                                   MISSING BARCODE

                                   Skip the row safely.
                                =============================== */

                                if (!barcode) {

                                    skipped++;

                                    completed++;

                                    completeImport();

                                    return;

                                }


                                /* ===============================
                                   SAFE OPENING STOCK
                                =============================== */

                                const openingStock =
                                    Number(
                                        product.opening_stock
                                    );

                                const safeOpeningStock =
                                    Number.isFinite(
                                        openingStock
                                    )
                                        ? openingStock
                                        : 0;


                                /* ===============================
                                   NEGATIVE OPENING STOCK

                                   Do not allow negative opening
                                   stock from Product Master.
                                =============================== */

                                if (
                                    safeOpeningStock < 0
                                ) {

                                    skipped++;

                                    completed++;

                                    completeImport();

                                    return;

                                }


                                /* ===================================
                                   CHECK EXISTING PRODUCT
                                =================================== */

                                db.get(
                                    `
                                    SELECT
                                        id,
                                        sku,
                                        COALESCE(discount, 0) AS discount
                                    FROM products
                                    WHERE barcode = ?
                                    `,
                                    [
                                        barcode
                                    ],

                                    (
                                        findError,
                                        existingProduct
                                    ) => {

                                        if (
                                            findError
                                        ) {

                                            failImport(
                                                findError
                                            );

                                            return;

                                        }


                                        /* ===================================
                                           NEW PRODUCT

                                           A new product receives exactly
                                           ONE initial OPENING transaction.
                                        =================================== */

                                        if (
                                            !existingProduct
                                        ) {
                                            const sku = String(product.sku || "").trim() || allocateSku();
                                            usedSkus.add(sku);

                                            db.run(
                                                `
                                                INSERT INTO products
                                                (
                                                    barcode,
                                                    sku,
                                                    brand,
                                                    segment,
                                                    category,
                                                    season,
                                                    collection,
                                                    product_name,
                                                    style_code,
                                                    size,
                                                    colour,
                                                    mrp,
                                                    discount,
                                                    selling_price,
                                                    cost_price,
                                                    gst_rate,
                                                    hsn_code,
                                                    opening_stock,
                                                    reorder_level,
                                                    supplier,
                                                    active,
                                                    business_segment,
                                                    variable_value
                                                )
                                                VALUES
                                                (
                                                    ?,?,?,?,?,?,?,?,?,?,
                                                    ?,?,?,?,?,?,?,?,?,?,?,?,?
                                                )
                                                `,
                                                [
                                                    barcode,

                                                    sku,

                                                    product.brand,

                                                    product.segment ||
                                                    "Women",

                                                    product.category,

                                                    product.season ||
                                                    "All Season",

                                                    product.collection ||
                                                    "",

                                                    product.product_name,

                                                    product.style_code,

                                                    product.size,

                                                    product.colour,

                                                    product.mrp,

                                                    workbookDiscount(product.discount) ?? 0,

                                                    product.selling_price,

                                                    product.cost_price,

                                                    product.gst_rate,

                                                    product.hsn_code,

                                                    safeOpeningStock,

                                                    product.reorder_level,

                                                    product.supplier,

                                                    product.active ??
                                                    1,

                                                    product.business_segment,

                                                    product.variable_value
                                                ],

                                                function(
                                                    insertError
                                                ) {

                                                    if (
                                                        insertError
                                                    ) {

                                                        failImport(
                                                            insertError
                                                        );

                                                        return;

                                                    }


                                                    const productId =
                                                        this.lastID;


                                                    function finishNewProduct() {

                                                        imported++;

                                                        completed++;

                                                        completeImport();

                                                    }


                                                    /* =======================
                                                       ZERO OPENING STOCK

                                                       No inventory movement
                                                       is required.
                                                    ======================= */

                                                    if (
                                                        safeOpeningStock === 0
                                                    ) {

                                                        finishNewProduct();

                                                        return;

                                                    }


                                                    /* =======================
                                                       CREATE INITIAL OPENING
                                                       TRANSACTION

                                                       This is the ONLY
                                                       OPENING transaction
                                                       created by Product
                                                       Master import.
                                                    ======================= */

                                                const createOpeningTransaction = (quantity, bucketId = null, remarks = "Initial opening stock from Product Master import", done = finishNewProduct) => {
                                                        const columns = ["product_id", "barcode", "transaction_type", "quantity", "reference_type", "reference_id", "remarks", "created_by", "created_at"];
                                                        const values = [productId, barcode, "OPENING", quantity, "PRODUCT_IMPORT", path.basename(filePath), remarks, "Administrator", now];
                                                        if (bucketId) { columns.push("mrp_bucket_id"); values.push(bucketId); }
                                                        const placeholders = values.map(() => "?").join(",");
                                                        db.run(`INSERT INTO inventory_transactions(${columns.join(",")}) VALUES(${placeholders})`, values, stockError => {
                                                            if (stockError) { failImport(stockError); return; }
                                                            openingTransactionsCreated++;
                                                            openingQuantityCreated += quantity;
                                                            done();
                                                        });
                                                    };

                                                    const scheduledAllocations = allocationGroups.get(barcode);
                                                    if (scheduledAllocations?.length) {
                                                        const postAllocation = index => {
                                                            if (index >= scheduledAllocations.length) {
                                                                finishNewProduct();
                                                                return;
                                                            }
                                                            const allocation = scheduledAllocations[index];
                                                            if (allocation.type === "UNASSIGNED") {
                                                                createOpeningTransaction(allocation.quantity, null, "Opening stock intentionally left without a confirmed printed MRP", () => postAllocation(index + 1));
                                                                return;
                                                            }
                                                            const createdAt = new Date(now).toISOString();
                                                            db.run(`INSERT INTO product_mrp_buckets(product_id,mrp_paise,status,source,created_by,created_at)
                                                                VALUES(?,?,'ACTIVE','RECONCILIATION','PRODUCT_MASTER_IMPORT',?)`, [productId, allocation.mrpPaise, createdAt], function(bucketError) {
                                                                if (bucketError) { failImport(bucketError); return; }
                                                                const bucketId = this.lastID;
                                                                db.run(`INSERT INTO stock_receipt_layers(bucket_id,quantity_received,unit_cost_paise,cost_basis_status,cost_source,received_at,created_by)
                                                                    VALUES(?,?,NULL,'UNKNOWN',NULL,?,'PRODUCT_MASTER_IMPORT')`, [bucketId, allocation.quantity, createdAt], layerError => {
                                                                    if (layerError) { failImport(layerError); return; }
                                                                    createOpeningTransaction(allocation.quantity, bucketId, `Opening stock allocated to printed MRP ₹${(allocation.mrpPaise / 100).toFixed(2)}`, () => postAllocation(index + 1));
                                                                });
                                                            });
                                                        };
                                                        postAllocation(0);
                                                        return;
                                                    }

                                                    const openingMrpPaise = Math.round((Number(product.mrp) + Number.EPSILON) * 100);
                                                    if (Number(product.variable_value) === 1 || !Number.isSafeInteger(openingMrpPaise) || openingMrpPaise <= 0) {
                                                        createOpeningTransaction(safeOpeningStock);
                                                        return;
                                                    }
                                                    const createdAt = new Date(now).toISOString();
                                                    db.run(`INSERT INTO product_mrp_buckets(product_id,mrp_paise,status,source,created_by,created_at)
                                                        VALUES(?,?,'ACTIVE','LEGACY_VERIFIED','PRODUCT_MASTER_IMPORT',?)`, [productId, openingMrpPaise, createdAt], function(bucketError) {
                                                        if (bucketError) { failImport(bucketError); return; }
                                                        const bucketId = this.lastID;
                                                        db.run(`INSERT INTO stock_receipt_layers(bucket_id,quantity_received,unit_cost_paise,cost_basis_status,cost_source,received_at,created_by)
                                                            VALUES(?,?,NULL,'UNKNOWN',NULL,?,'PRODUCT_MASTER_IMPORT')`, [bucketId, safeOpeningStock, createdAt], layerError => {
                                                            if (layerError) { failImport(layerError); return; }
                                                        createOpeningTransaction(safeOpeningStock, bucketId);
                                                        });
                                                    });

                                                }
                                            );

                                            return;

                                        }


                                        /* ===================================
                                           EXISTING PRODUCT

                                           PRODUCT MASTER RULE:
                                           --------------------
                                           Update product details only.

                                           NEVER:
                                           - modify opening_stock
                                           - create another OPENING
                                           - create an ADJUSTMENT
                                             from a Product Master upload

                                           Inventory ledger is the
                                           permanent source of truth.
                                        =================================== */

                                        const sku = (resetPendingImport
                                            ? String(existingProduct.sku || "").trim() || String(product.sku || "").trim()
                                            : String(product.sku || "").trim() || String(existingProduct.sku || "").trim()) || allocateSku();
                                        usedSkus.add(sku);

                                        const uploadedDiscount = workbookDiscount(product.discount);
                                        const savedDiscount = Number(existingProduct.discount);
                                        const approval = approvedDiscounts.get(barcode);
                                        const discount = approval ? uploadedDiscount : savedDiscount;
                                        const sellingPrice = uploadedDiscount === savedDiscount ||
                                            (uploadedDiscount === null && savedDiscount === 0)
                                            ? product.selling_price
                                            : discountSellingPrice(product.mrp, discount);

                                        db.run(
                                            `
                                            UPDATE products
                                            SET

                                                sku = ?,

                                                brand = ?,

                                                segment = ?,

                                                category = ?,

                                                season = ?,

                                                collection = ?,

                                                product_name = ?,

                                                style_code = ?,

                                                size = ?,

                                                colour = ?,

                                                mrp = ?,

                                                discount = ?,

                                                selling_price = ?,

                                                cost_price = ?,

                                                gst_rate = ?,

                                                hsn_code = ?,

                                                reorder_level = ?,

                                                supplier = ?,

                                                active = ?,

                                                business_segment = ?,

                                                variable_value = CASE
                                                    WHEN ? = 1 THEN ?
                                                    ELSE variable_value
                                                END,

                                                opening_stock = CASE
                                                    WHEN ? = 1 THEN ?
                                                    ELSE opening_stock
                                                END

                                            WHERE barcode = ?
                                            `,
                                            [
                                                sku,

                                                product.brand,

                                                product.segment ||
                                                "Women",

                                                product.category,

                                                product.season ||
                                                "All Season",

                                                product.collection ||
                                                "",

                                                product.product_name,

                                                product.style_code,

                                                product.size,

                                                product.colour,

                                                product.mrp,

                                                discount,

                                                sellingPrice,

                                                product.cost_price,

                                                product.gst_rate,

                                                product.hsn_code,

                                                product.reorder_level,

                                                product.supplier,

                                                product.active ??
                                                1,

                                                product.business_segment,

                                                hasVariableValueHeader ? 1 : 0,

                                                product.variable_value,

                                                resetPendingImport ? 1 : 0,

                                                safeOpeningStock,

                                                barcode
                                            ],

                                            (
                                                updateError
                                            ) => {

                                                if (
                                                    updateError
                                                ) {

                                                    failImport(
                                                        updateError
                                                    );

                                                    return;

                                                }


                                                const finishExistingProduct = () => {
                                                    updated++;
                                                    completed++;
                                                    completeImport();
                                                };

                                                if (!resetPendingImport || safeOpeningStock === 0) {
                                                    finishExistingProduct();
                                                    return;
                                                }

                                                const productId = Number(existingProduct.id);
                                                const createdAt = new Date(now).toISOString();
                                                const createOpeningTransaction = (quantity, bucketId, remarks, done) => {
                                                    const columns = ["product_id", "barcode", "transaction_type", "quantity", "reference_type", "reference_id", "remarks", "created_by", "created_at"];
                                                    const values = [productId, barcode, "OPENING", quantity, "PRODUCT_IMPORT", path.basename(filePath), remarks, "Administrator", now];
                                                    if (bucketId) { columns.push("mrp_bucket_id"); values.push(bucketId); }
                                                    db.run(`INSERT INTO inventory_transactions(${columns.join(",")}) VALUES(${values.map(() => "?").join(",")})`, values, openingError => {
                                                        if (openingError) { failImport(openingError); return; }
                                                        openingTransactionsCreated++;
                                                        openingQuantityCreated += quantity;
                                                        done();
                                                    });
                                                };
                                                const createBucketOpening = (mrpPaise, quantity, source, done) => {
                                                    db.run(`INSERT INTO product_mrp_buckets(product_id,mrp_paise,status,source,created_by,created_at)
                                                        VALUES(?,?,'ACTIVE',?,'PRODUCT_MASTER_IMPORT',?)
                                                        ON CONFLICT(product_id,mrp_paise) DO UPDATE SET status='ACTIVE'`,
                                                        [productId, mrpPaise, source, createdAt], bucketError => {
                                                            if (bucketError) { failImport(bucketError); return; }
                                                            db.get("SELECT id FROM product_mrp_buckets WHERE product_id=? AND mrp_paise=?", [productId, mrpPaise], (findBucketError, bucket) => {
                                                                if (findBucketError || !bucket) { failImport(findBucketError || new Error("Could not find the Product Master opening MRP bucket.")); return; }
                                                                db.run(`INSERT INTO stock_receipt_layers(bucket_id,quantity_received,unit_cost_paise,cost_basis_status,cost_source,received_at,created_by)
                                                                    VALUES(?,?,NULL,'UNKNOWN',NULL,?,'PRODUCT_MASTER_IMPORT')`, [bucket.id, quantity, createdAt], layerError => {
                                                                        if (layerError) { failImport(layerError); return; }
                                                                        createOpeningTransaction(quantity, bucket.id, `Opening stock allocated to printed MRP ₹${(mrpPaise / 100).toFixed(2)}`, done);
                                                                    });
                                                            });
                                                        });
                                                };
                                                const scheduledAllocations = allocationGroups.get(barcode);
                                                if (scheduledAllocations?.length) {
                                                    const postAllocation = index => {
                                                        if (index >= scheduledAllocations.length) { finishExistingProduct(); return; }
                                                        const allocation = scheduledAllocations[index];
                                                        if (allocation.type === "UNASSIGNED") {
                                                            createOpeningTransaction(allocation.quantity, null, "Opening stock intentionally left without a confirmed printed MRP", () => postAllocation(index + 1));
                                                        } else {
                                                            createBucketOpening(allocation.mrpPaise, allocation.quantity, "RECONCILIATION", () => postAllocation(index + 1));
                                                        }
                                                    };
                                                    postAllocation(0);
                                                    return;
                                                }
                                                const openingMrpPaise = Math.round((Number(product.mrp) + Number.EPSILON) * 100);
                                                if (Number(product.variable_value) === 1 || !Number.isSafeInteger(openingMrpPaise) || openingMrpPaise <= 0) {
                                                    createOpeningTransaction(safeOpeningStock, null, "Opening stock from Product Master; printed MRP not assigned", finishExistingProduct);
                                                    return;
                                                }
                                                createBucketOpening(openingMrpPaise, safeOpeningStock, "LEGACY_VERIFIED", finishExistingProduct);

                                            }
                                        );

                                    }
                                );

                            }
                        );
                                };
                                const checkOpeningAllocations = () => {
                                    if (!scheduledBarcodes.length) {
                                        processProducts();
                                        return;
                                    }
                                    db.all(`SELECT barcode FROM products WHERE barcode IN (${scheduledBarcodes.map(() => "?").join(",")})`, scheduledBarcodes, (allocationError, existingAllocatedProducts) => {
                                        if (allocationError) { failImport(allocationError); return; }
                                        if ((existingAllocatedProducts || []).length && !resetPendingImport) {
                                            const existingBarcodes = existingAllocatedProducts.map(row => row.barcode).join(", ");
                                            failImport(new Error(`Opening MRP Stock can only be applied while creating a fresh inventory. These scheduled barcode(s) already exist in KLBS: ${existingBarcodes}. No stock was changed.`));
                                            return;
                                        }
                                        processProducts();
                                    });
                                };

                                if (!approvedDiscounts.size) {
                                    checkOpeningAllocations();
                                    return;
                                }
                                db.all("SELECT barcode, COALESCE(discount, 0) AS discount FROM products", (discountError, savedProducts) => {
                                    if (discountError) { failImport(discountError); return; }
                                    const savedRates = new Map(savedProducts.map(row => [String(row.barcode), Number(row.discount)]));
                                    for (const [barcode, approval] of approvedDiscounts) {
                                        if (savedRates.get(barcode) !== approval.currentDiscount) {
                                            failImport(new Error(`The discount for ${barcode} changed after preview. Preview the workbook again.`));
                                            return;
                                        }
                                    }
                                    checkOpeningAllocations();
                                });
                            }
                        );
                            }
                        );

                    }
                );

            });

        }

        catch (error) {

            console.error(
                "Product Import Read Error:",
                error
            );

            reject(
                error
            );

        }

    });

}

function safeImportFailureReason(error) {
    const raw = String(error?.message || error || "Unexpected import error")
        .split(/[\r\n]+/)[0]
        .replace(/(?:[A-Za-z]:\\|\/)[^\s|]+/g, "[PATH]")
        .replace(/\b(?:SQLITE|Error:).*?(?=\s{2,}|$)/i, "Import transaction failed")
        .trim();
    return raw.slice(0, 500) || "Unexpected import error";
}

function importProducts(filePath, approvedDiscounts = new Map()) {
    const fileName = path.basename(String(filePath || ""));
    const recordFailure = async error => {
        try {
            await logProductImportFailed(fileName, safeImportFailureReason(error));
        } catch (logError) {
            console.error("Product Import Failure Log Error:", logError);
        }
    };
    return importProductsAttempt(filePath, approvedDiscounts).then(async result => {
        if (!result || result.success !== true) {
            await recordFailure(result?.error);
        }
        return result;
    }).catch(async error => {
        await recordFailure(error);
        throw error;
    });
}


module.exports = {

    importProducts,
    previewProductDiscounts

};
