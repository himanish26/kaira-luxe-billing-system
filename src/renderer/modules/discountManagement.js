"use strict";

function reviewImportedDiscounts(discounts) {
    const dialog = document.createElement("div");
    dialog.className = "klbs-drawer-overlay discount-drawer";
    dialog.hidden = true;
    dialog.innerHTML = `
        <div class="klbs-drawer-panel">
        <header class="klbs-drawer-header">
            <h2 class="klbs-drawer-title" id="importDiscountTitle">Review Excel Discounts</h2>
            <button type="button" class="klbs-drawer-exit" data-exit>Exit</button>
        </header>
        <div class="klbs-drawer-body">
            <p>KLBS keeps its current discounts by default. Tick a row to use its Excel discount instead.</p>
            <table><thead><tr><th scope="col">Use Excel</th><th scope="col">Product / SKU</th><th scope="col">KLBS</th><th scope="col">Excel</th></tr></thead>
            <tbody>${discounts.map(row => `<tr>
                <td><input type="checkbox" aria-label="Use Excel discount for ${escapeHtml(row.name)}" value="${escapeHtml(row.barcode)}"></td>
                <td>${escapeHtml(row.name)}<small>${escapeHtml(row.sku || row.barcode)}</small></td>
                <td>${row.currentDiscount}%</td><td>${row.excelDiscount}%</td></tr>`).join("")}</tbody>
            </table>
        </div>
        <footer class="klbs-drawer-footer"><button type="button" class="integration-button integration-button-secondary" data-cancel>Cancel Import</button>
            <button type="button" class="integration-button integration-button-primary" data-continue>Continue to Import</button></footer></div>`;
    document.body.append(dialog);
    return new Promise(resolve => {
        let approved = null;
        const drawer = window.KLBSDrawer.create({
            root: dialog,
            panel: dialog.querySelector(".klbs-drawer-panel"),
            labelledBy: "importDiscountTitle",
            exitButtons: [dialog.querySelector("[data-exit]"), dialog.querySelector("[data-cancel]")],
            protectOverlayEdits: true,
            onClosed: () => { dialog.remove(); resolve(approved); }
        });
        dialog.querySelector("[data-continue]").onclick = () => {
            approved = [...dialog.querySelectorAll("input:checked")].map(input => input.value);
            drawer.close();
        };
        drawer.open();
    });
}

async function showDiscountManagement() {
    let products = [];
    const edits = new Map();
    const selected = new Set();
    let bulk = null;
    let page = 1;
    let saving = false;
    const pageSize = 60;

    renderSettingsPage({
        title: "DISCOUNT MANAGEMENT", icon: "", subtitle: "Update product discounts for future bills.",
        backText: "← Product Master",
        backAction: () => {
            if (saving) return;
            if (!pending().length || window.confirm("Discard the pending discount changes?")) showInventory();
        },
        content: `
        <div id="discountManagementPage" class="discount-page">
            <div class="discount-filters">
                <label>Search<input type="search" id="discountSearch" placeholder="Product name, SKU or barcode"></label>
                <label>Brand<select id="discountBrand"></select></label>
                <label>Supplier<select id="discountSupplier"></select></label>
                <label>Segment<select id="discountSegment"></select></label>
                <label>Category<select id="discountCategory"></select></label>
                <label>Current discount<select id="discountCurrent"><option value="">All discounts</option><option value="zero">No discount</option><option value="any">Has discount</option><option value="exact">Exact percentage</option></select></label>
                <label id="discountExactField" hidden>Exact discount (%)<input id="discountExact" type="number" min="0" max="100" step="0.01"></label>
                <label class="discount-check"><input id="discountPendingOnly" type="checkbox"> Pending changes only</label>
            </div>
            <div class="discount-workspace">
                <section class="discount-panel" aria-labelledby="discountBulkTitle">
                    <h2 id="discountBulkTitle">Bulk Update</h2>
                    <form id="discountBulkForm">
                        <label>Apply to<select id="discountScope"><option value="brand">Entire brand</option><option value="selected">Selected products</option></select></label>
                        <label id="discountBulkBrandField">Brand<select id="discountBulkBrand" required></select></label>
                        <label>New discount (%)<input id="discountBulkRate" type="number" min="0" max="100" step="0.01" required></label>
                        <button class="integration-button integration-button-secondary" type="submit">Preview Bulk Update</button>
                        <p id="discountBulkHelp">Includes all products in the brand. Uncheck exceptions in the preview.</p>
                    </form>
                    <p id="discountBulkFeedback" role="status"></p>
                </section>
                <section class="discount-panel discount-catalogue" aria-labelledby="discountTableTitle">
                    <h2 id="discountTableTitle">Products</h2>
                    <div id="discountBulkNotice" class="discount-bulk-notice" hidden>
                        <span id="discountBulkSummary"></span><button type="button" class="integration-button integration-button-secondary" id="discountCancelBulk">Cancel Bulk Preview</button>
                    </div>
                    <div class="discount-table-scroll" tabindex="0" aria-label="Product discounts">
                        <table><thead><tr><th scope="col"><input type="checkbox" id="discountSelectPage" aria-label="Select products on this page"></th>
                            <th scope="col">Product / SKU</th><th scope="col">Brand</th><th scope="col">Supplier</th><th scope="col">Master MRP</th>
                            <th scope="col">Current %</th><th scope="col">New %</th></tr></thead>
                            <tbody id="discountTableRows"></tbody>
                        </table>
                    </div>
                    <div class="discount-page-controls">
                        <span id="discountPageCount"></span>
                        <button type="button" class="integration-button integration-button-secondary" id="discountPrev">Previous</button>
                        <button type="button" class="integration-button integration-button-secondary" id="discountNext">Next</button>
                    </div>
                </section>
            </div>
            <footer class="discount-save-bar">
                <div><strong id="discountChangeCount">No pending changes</strong><p id="discountStatus" role="status"></p></div>
                <div>
                    <button type="button" id="discountDiscard" class="integration-button integration-button-secondary" disabled>Discard Changes</button>
                    <button type="button" id="discountReview" class="integration-button integration-button-primary" disabled>Save Changes</button>
                </div>
            </footer>
            <div class="klbs-drawer-overlay discount-drawer" id="discountReviewDrawer" hidden>
                <form id="discountSaveForm" class="klbs-drawer-panel">
                    <header class="klbs-drawer-header">
                        <div><h2 id="discountDrawerTitle" class="klbs-drawer-title">Confirm Discount Changes</h2><p id="discountReviewCount"></p></div>
                        <button type="button" id="discountDrawerExit" class="klbs-drawer-exit">Exit</button>
                    </header>
                    <div class="klbs-drawer-body">
                        <div class="discount-review-table" tabindex="0" role="region" aria-label="Discount changes">
                            <table><thead><tr><th scope="col">Product / SKU</th><th scope="col">Current</th><th scope="col">New</th></tr></thead>
                                <tbody id="discountReviewRows"></tbody></table>
                        </div>
                        <label>Reason for change<textarea id="discountReason" maxlength="240" required></textarea></label>
                        <p>The reason and discount changes will appear in Activity Log.</p>
                    </div>
                    <footer class="klbs-drawer-footer"><button type="submit" class="integration-button integration-button-primary">Confirm &amp; Save</button></footer>
                </form>
            </div>
        </div>`
    });
    const root = document.getElementById("discountManagementPage");
    const byId = id => root.querySelector(`#${id}`);
    const filters = ["brand", "supplier", "segment", "category"];
    const control = name => byId("discount" + name[0].toUpperCase() + name.slice(1));
    const formatMrp = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

    function setOptions(select, values, label) {
        const current = select.value;
        const options = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
        select.replaceChildren(new Option(label, ""), ...options.map(option => new Option(option, option)));
        if (options.includes(current)) select.value = current;
    }

    function rateFor(product) {
        if (bulk?.ids.has(product.id) && !bulk.exceptions.has(product.id)) return bulk.rate;
        return edits.has(product.id) ? edits.get(product.id) : (product.discount ?? "");
    }

    function hasPendingChange(product) {
        const rate = rateFor(product);
        return typeof rate === "number" && rate !== product.discount;
    }

    function pending() {
        return products.filter(hasPendingChange);
    }

    function catalogue() {
        const query = byId("discountSearch").value.trim().toLowerCase();
        const current = byId("discountCurrent").value;
        const exact = byId("discountExact").valueAsNumber;
        return products.filter(product => {
            if (bulk) {
                if (!bulk.ids.has(product.id)) return false;
            } else if (!filters.every(name => !control(name).value || product[name] === control(name).value)) {
                return false;
            }
            if (query && ![product.product_name, product.sku, product.barcode, product.brand, product.supplier]
                .some(text => String(text ?? "").toLowerCase().includes(query))) return false;
            if (byId("discountPendingOnly").checked && !hasPendingChange(product)) return false;
            return bulk || !current || (current === "zero" ? product.discount === 0
                : current === "any" ? product.discount > 0 : product.discount === exact);
        });
    }

    function visibleRows() {
        return catalogue().slice((page - 1) * pageSize, page * pageSize);
    }

    function included(product) {
        return bulk ? !bulk.exceptions.has(product.id) : selected.has(product.id);
    }

    function summarize() {
        const count = pending().length;
        byId("discountChangeCount").textContent = `${count} pending ${count === 1 ? "change" : "changes"}`;
        byId("discountReview").disabled = !count || saving;
        byId("discountDiscard").disabled = (!count && !bulk) || saving;
        const rows = visibleRows();
        const checked = rows.filter(included).length;
        byId("discountSelectPage").checked = rows.length > 0 && checked === rows.length;
        byId("discountSelectPage").indeterminate = checked > 0 && checked < rows.length;
        byId("discountSelectPage").disabled = !rows.length;
        for (const name of [...filters, "current", "exact"]) control(name).disabled = Boolean(bulk);
        byId("discountBulkNotice").hidden = !bulk;
        if (bulk) {
            byId("discountBulkSummary").textContent = `${bulk.label} at ${bulk.rate}% · ${bulk.ids.size - bulk.exceptions.size} included · ${bulk.exceptions.size} excluded`;
        }
    }

    function render() {
        const total = catalogue().length;
        const pages = Math.max(1, Math.ceil(total / pageSize));
        page = Math.min(page, pages);
        const rows = visibleRows();
        byId("discountTableRows").innerHTML = rows.map(product => {
            const exception = bulk?.exceptions.has(product.id);
            const rate = rateFor(product);
            const label = escapeHtml(product.product_name);
            return `<tr class="${exception ? "discount-exception" : hasPendingChange(product) ? "discount-pending" : ""}">
                <td><input type="checkbox" data-select="${product.id}" aria-label="${bulk ? "Include" : "Select"} ${label}" ${included(product) ? "checked" : ""}></td>
                <td><strong>${label}</strong><small>${escapeHtml(product.sku || product.barcode)}${exception ? " · Exception" : ""}</small></td>
                <td>${escapeHtml(product.brand || "—")}</td><td>${escapeHtml(product.supplier || "—")}</td>
                <td>${product.mrp == null ? "—" : formatMrp.format(product.mrp)}</td><td>${product.discount == null ? "Invalid" : `${product.discount}%`}</td>
                <td><input type="number" min="0" max="100" step="0.01" aria-label="New discount for ${label}" data-rate="${product.id}" value="${rate}" ${bulk ? "disabled" : ""}></td></tr>`;
        }).join("") || '<tr><td colspan="7">No products match these filters.</td></tr>';
        byId("discountPageCount").textContent = total
            ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} products` : "0 products";
        byId("discountPrev").disabled = page <= 1;
        byId("discountNext").disabled = page >= pages;
        summarize();
    }

    function filterChanged() {
        page = 1;
        byId("discountExactField").hidden = byId("discountCurrent").value !== "exact";
        setOptions(control("category"), products.filter(product =>
            ["brand", "supplier", "segment"].every(name => !control(name).value || product[name] === control(name).value))
            .map(product => product.category), "All categories");
        render();
    }

    function toggleSelection(id, checked) {
        const set = bulk ? bulk.exceptions : selected;
        if (checked !== Boolean(bulk)) set.add(id);
        else set.delete(id);
    }

    for (const name of [...filters, "current", "pendingOnly"]) control(name).addEventListener("change", filterChanged);
    for (const name of ["search", "exact"]) control(name).addEventListener("input", filterChanged);
    function changePage(offset) {
        page += offset;
        render();
        byId("discountTableRows").closest(".discount-table-scroll").scrollTop = 0;
    }
    byId("discountPrev").onclick = () => changePage(-1);
    byId("discountNext").onclick = () => changePage(1);

    byId("discountTableRows").addEventListener("change", event => {
        const input = event.target;
        if (input.dataset.select) {
            toggleSelection(Number(input.dataset.select), input.checked);
            if (bulk) {
                render();
                root.querySelector(`[data-select="${input.dataset.select}"]`)?.focus();
            } else summarize();
        } else if (input.dataset.rate) {
            const product = products.find(item => item.id === Number(input.dataset.rate));
            if (!input.value || !input.validity.valid) {
                byId("discountStatus").textContent = "Enter a discount between 0% and 100%, with up to two decimal places.";
                input.value = rateFor(product);
                return;
            }
            const rate = input.valueAsNumber;
            if (rate === product.discount) edits.delete(product.id);
            else edits.set(product.id, rate);
            byId("discountStatus").textContent = "";
            input.closest("tr").classList.toggle("discount-pending", rate !== product.discount);
            if (byId("discountPendingOnly").checked) render();
            else summarize();
        }
    });
    byId("discountSelectPage").onchange = event => {
        for (const product of visibleRows()) toggleSelection(product.id, event.target.checked);
        render();
    };

    byId("discountScope").onchange = () => {
        const brandScope = byId("discountScope").value === "brand";
        byId("discountBulkBrandField").hidden = !brandScope;
        byId("discountBulkBrand").required = brandScope;
        byId("discountBulkHelp").textContent = brandScope
            ? "Includes all products in the brand. Uncheck exceptions in the preview."
            : "Tick products in the table to include them in a bulk update.";
    };

    byId("discountBulkForm").onsubmit = event => {
        event.preventDefault();
        const brand = byId("discountBulkBrand").value;
        const brandScope = byId("discountScope").value === "brand";
        const ids = new Set(products.filter(product => brandScope ? product.brand === brand : selected.has(product.id)).map(product => product.id));
        if (!ids.size) {
            byId("discountBulkFeedback").textContent = "Select at least one product.";
            return;
        }
        bulk = { ids, rate: byId("discountBulkRate").valueAsNumber, label: brandScope ? brand : "Selected products", exceptions: new Set() };
        byId("discountSearch").value = "";
        byId("discountPendingOnly").checked = false;
        byId("discountBulkFeedback").textContent = "";
        page = 1;
        render();
    };
    byId("discountCancelBulk").onclick = () => { bulk = null; page = 1; render(); };
    byId("discountDiscard").onclick = () => {
        edits.clear();
        bulk = null;
        page = 1;
        const reason = byId("discountReason");
        reason.value = "";
        reason.setCustomValidity("");
        render();
    };

    const drawerRoot = byId("discountReviewDrawer");
    const reviewButton = byId("discountReview");
    const topBar = document.getElementById("settingsPageBackBtn").parentElement;
    const drawer = window.KLBSDrawer.create({
        root: drawerRoot,
        panel: byId("discountSaveForm"),
        labelledBy: "discountDrawerTitle",
        exitButtons: [byId("discountDrawerExit")],
        initialFocus: () => byId("discountReason"),
        background: () => [...root.children, topBar],
        protectOverlayEdits: true
    });
    reviewButton.onclick = () => {
        const updates = pending();
        byId("discountReviewCount").textContent = `${updates.length} ${updates.length === 1 ? "product" : "products"} to update`;
        byId("discountReviewRows").innerHTML = updates.map(product => `<tr>
            <td>${escapeHtml(product.product_name)}<small>${escapeHtml(product.sku || product.barcode)}</small></td>
            <td>${product.discount == null ? "Invalid" : `${product.discount}%`}</td><td>${rateFor(product)}%</td></tr>`).join("");
        drawer.open();
    };
    byId("discountReason").oninput = event => event.target.setCustomValidity("");
    byId("discountSaveForm").onsubmit = async event => {
        event.preventDefault();
        if (saving) return;
        const input = byId("discountReason");
        const reason = input.value.trim();
        if (!reason) {
            input.setCustomValidity("Enter a reason before saving.");
            input.reportValidity();
            return;
        }
            const entries = pending().map(product => ({ id: product.id, currentDiscount: product.discount, discount: Number(rateFor(product)) }));
        if (!entries.length) return;
        saving = true;
        drawer.dismiss();
        root.inert = true;
        summarize();
        let authorizationCancelled = false;
        try {
            const grant = await requestAdminAuthorization("PRODUCT_DISCOUNT_UPDATE");
            if (!grant) {
                authorizationCancelled = true;
                return;
            }
            const result = await window.electronAPI.saveProductDiscounts(grant, entries, reason);
            if (!result.success) throw new Error(result.error);
            const saved = new Map(entries.map(entry => [entry.id, entry.discount]));
            for (const product of products) if (saved.has(product.id)) product.discount = saved.get(product.id);
            edits.clear();
            selected.clear();
            bulk = null;
            input.value = "";
            byId("discountStatus").textContent = `Saved ${result.count} product ${result.count === 1 ? "discount" : "discounts"}.`;
        } catch (error) {
            byId("discountStatus").textContent = error.message || "Discounts could not be saved.";
        } finally {
            saving = false;
            root.inert = false;
            if (root.isConnected) {
                render();
                if (authorizationCancelled) drawer.open({ opener: reviewButton });
            }
        }
    };

    byId("discountStatus").textContent = "Loading Product Master…";
    byId("discountBulkForm").querySelector("button").disabled = true;
    try {
        const result = await window.electronAPI.listProductDiscounts();
        if (!root.isConnected) return;
        if (!result.success) throw new Error(result.error);
        products = result.products;
        byId("discountTableRows").closest(".discount-table-scroll").scrollTop = 0;
        for (const name of filters) setOptions(control(name), products.map(product => product[name]), `All ${name === "category" ? "categories" : name + "s"}`);
        setOptions(byId("discountBulkBrand"), products.map(product => product.brand), "Choose brand");
        byId("discountStatus").textContent = products.length ? "" : "No active fixed-price products are available.";
        byId("discountBulkForm").querySelector("button").disabled = !products.length;
        render();
    } catch (error) {
        if (root.isConnected) byId("discountStatus").textContent = error.message || "Product Master could not be loaded.";
    }
}
