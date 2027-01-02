"use strict";

const sqlite3 = require("sqlite3");
const { appendActivityInTransaction } = require("./activityService");

function discountSellingPrice(mrp, discount) {
    const mrpPaise = Math.round((Number(mrp) + Number.EPSILON) * 100);
    const discountPoints = Math.round(discount * 100);
    return Math.round(mrpPaise * (10000 - discountPoints) / 10000) / 100;
}

function validateRate(rate) {
    return typeof rate === "number" && Number.isFinite(rate) && rate >= 0 && rate <= 100 &&
        Number(rate.toFixed(2)) === rate;
}

function normalizeStoredRate(value) {
    if (value === null || value === undefined || String(value).trim() === "") return 0;
    const rate = Number(value);
    return Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : null;
}

function readDiscountCatalogue(database) {
    return new Promise((resolve, reject) => {
        database.all(`SELECT id, barcode, sku, product_name, brand, segment, category, supplier, mrp,
            COALESCE(discount, 0) AS discount
            FROM products WHERE active = 1 AND COALESCE(variable_value, 0) = 0
            ORDER BY product_name COLLATE NOCASE, id`, (error, rows) => error ? reject(error) : resolve(rows.map(row => ({
                ...row,
                discount: normalizeStoredRate(row.discount)
            }))));
    });
}

async function saveProductDiscounts(databasePath, entries, reason) {
    if (!Array.isArray(entries) || !entries.length || entries.length > 10000) {
        throw new Error("Select between 1 and 10,000 product discount changes.");
    }
    const note = typeof reason === "string" ? reason.trim() : "";
    if (!note || note.length > 240) throw new Error("Enter a reason of up to 240 characters.");
    const ids = new Set();
    for (const entry of entries) {
        if (!entry || !Number.isSafeInteger(entry.id) || entry.id <= 0 || ids.has(entry.id) ||
            !validateRate(entry.discount) || (entry.currentDiscount !== null && !Number.isFinite(entry.currentDiscount))) {
            throw new Error("Each product must have one valid discount from 0% to 100%, with up to two decimal places.");
        }
        ids.add(entry.id);
    }

    const db = await new Promise((resolve, reject) => {
        const connection = new sqlite3.Database(databasePath, sqlite3.OPEN_READWRITE,
            error => error ? reject(error) : resolve(connection));
    });
    const get = (sql, params) => new Promise((resolve, reject) =>
        db.get(sql, params, (error, row) => error ? reject(error) : resolve(row)));
    const run = (sql, params = []) => new Promise((resolve, reject) =>
        db.run(sql, params, error => error ? reject(error) : resolve()));
    db.configure("busyTimeout", 5000);
    try {
        await run("BEGIN IMMEDIATE");
        let count = 0;
        try {
            const instant = new Date();
            for (const entry of entries) {
                const product = await get(`SELECT barcode, sku, product_name, COALESCE(discount, 0) AS discount, mrp
                    FROM products WHERE id = ? AND active = 1 AND COALESCE(variable_value, 0) = 0`, [entry.id]);
                const currentDiscount = product && normalizeStoredRate(product.discount);
                if (!product || currentDiscount !== entry.currentDiscount) {
                    throw new Error("A product changed since the preview. Reload Discount Management and review the discounts again.");
                }
                if (entry.discount === currentDiscount) continue;
                if (product.mrp == null || !Number.isFinite(Number(product.mrp)) || Number(product.mrp) < 0) {
                    throw new Error(`Invalid master MRP for ${product.sku || product.barcode}.`);
                }
                await run("UPDATE products SET discount = ?, selling_price = ? WHERE id = ?",
                    [entry.discount, discountSellingPrice(product.mrp, entry.discount), entry.id]);
                await appendActivityInTransaction(db, {
                    category: "INVENTORY",
                    action: "PRODUCT_DISCOUNT_UPDATED",
                    details: `${product.product_name} (${product.barcode}): ${currentDiscount === null ? "Invalid" : `${currentDiscount}%`} → ${entry.discount}%. Reason: ${note}`,
                    user_name: "ADMINISTRATOR",
                    status: "SUCCESS",
                    entity_type: "PRODUCT",
                    reference_no: product.sku || product.barcode,
                    change_data: { version: 1, changes: [
                        { field: "discount", label: "Product discount", old: currentDiscount === null ? "Invalid" : `${currentDiscount}%`, new: `${entry.discount}%` }
                    ] }
                }, instant);
                count++;
            }
            await run("COMMIT");
            return count;
        } catch (error) {
            await run("ROLLBACK").catch(() => {});
            throw error;
        }
    } finally {
        await new Promise((resolve, reject) => db.close(error => error ? reject(error) : resolve()));
    }
}

module.exports = { discountSellingPrice, normalizeStoredRate, readDiscountCatalogue, saveProductDiscounts, validateRate };
