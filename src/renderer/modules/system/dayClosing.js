function formatDayClosingMoney(value) {
    if (value === null || value === undefined) return "—";

    return `₹${Math.round(Number(value)).toLocaleString("en-IN")}`;
}

function formatDayClosingDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value || "-");
}

function dayClosingRow(label, id, initial = "₹0.00", rowClass = "") {
    return `
        <div class="summary-row dc-row ${rowClass}">
            <span>${label}</span>
            <strong id="${id}">${initial}</strong>
        </div>
    `;
}

function dayClosingSection(title, rows, sectionClass = "", icon = "") {
    return `
        <section class="day-closing-section dc-section ${sectionClass}">
            <div class="dc-section-title">
                ${icon ? `<span class="dc-section-icon">${icon}</span>` : ""}
                <span>${title}</span>
            </div>

            <div class="dc-section-body">
                ${rows.join("")}
            </div>
        </section>
    `;
}

function renderDayClosingSummary(summary) {
    const text = (id, value) => {
        const element = document.getElementById(id);
        if (element) element.textContent = value;
    };
    text("dcBusinessDate", formatDayClosingDate(summary.businessDate));
    text("dcBills", summary.totalBills === null ? "—" : String(summary.totalBills || 0));
    text("dcQtySold", summary.qtySold === null ? "—" : String(summary.qtySold || 0));
    text("dcGross", formatDayClosingMoney(summary.grossSales));
    text("dcDiscount", formatDayClosingMoney(summary.totalDiscount));
    text("dcNetBilling", formatDayClosingMoney(summary.netBilling));
    text("dcCreditNotes", summary.creditNoteCount === null ? "—" : String(summary.creditNoteCount || 0));
    text("dcQtyReturned", summary.qtyReturned === null ? "—" : String(summary.qtyReturned || 0));
    text("dcReturnValue", formatDayClosingMoney(summary.returnCnValue));
    text("dcNetAfterReturns", formatDayClosingMoney(summary.netSalesAfterReturns));
    text("dcCash", formatDayClosingMoney(summary.cash));
    text("dcUPI", formatDayClosingMoney(summary.upi));
    text("dcCard", formatDayClosingMoney(summary.card));
    text("dcStoreCreditRedeemed", formatDayClosingMoney(summary.storeCreditRedeemed));
    text("dcGiftVoucherRedeemed", formatDayClosingMoney(summary.giftVoucherRedeemed));
    text("dcSettlementTotal", formatDayClosingMoney(summary.settlementTotal));
    text("dcActualMoney", formatDayClosingMoney(summary.actualMoneyCollection));
    text("dcStoreCreditIssued", formatDayClosingMoney(summary.storeCreditIssued));
    const settlementDifference =
    Number(summary.settlementDifference || 0);

text(
    "dcSettlementDifference",
    Math.abs(settlementDifference) < 0.005
        ? "₹0.00"
        : `${settlementDifference < 0 ? "-" : ""}₹${Math.abs(settlementDifference).toFixed(2)}`
);
    text(
        "dcPaymentCheck",
        summary.settlementDifference === null ||
            summary.settlementDifference === undefined
            ? "—"
            : "OK"
    );
    text("dcBackupStatus", summary.backupStatus || "PENDING");
    text("dcEmailStatus", summary.emailStatus || "PENDING");

        // ---------------------------------------------------------
    // RECONCILIATION VISUAL STATE
    // ---------------------------------------------------------

    const reconciliationCard =
        document.getElementById("dcReconciliationCard");

    if (reconciliationCard) {
        reconciliationCard.classList.remove(
            "dc-reconciliation-ok",
            "dc-reconciliation-error",
            "dc-reconciliation-neutral"
        );

        if (
            summary.settlementDifference === null ||
            summary.settlementDifference === undefined
        ) {
            reconciliationCard.classList.add(
                "dc-reconciliation-neutral"
            );
        }
        else if (Number.isFinite(Number(summary.settlementDifference))) {
            reconciliationCard.classList.add(
                "dc-reconciliation-ok"
            );
        }
    }

    const reconciliationIcon =
        document.getElementById("dcReconciliationIcon");

    if (reconciliationIcon) {
        if (
            summary.settlementDifference === null ||
            summary.settlementDifference === undefined
        ) {
            reconciliationIcon.textContent = "•";
        }
        else if (Number.isFinite(Number(summary.settlementDifference))) {
            reconciliationIcon.textContent = "✓";
        }
        else {
            reconciliationIcon.textContent = "⚠";
        }
    }

    // ---------------------------------------------------------
    // BACKUP / EMAIL VISUAL STATUS
    // ---------------------------------------------------------

    const applyStatusClass = (id, status) => {
        const element = document.getElementById(id);
        if (!element) return;

        element.classList.remove(
            "dc-status-pending",
            "dc-status-success",
            "dc-status-failed"
        );

        const normalized =
            String(status || "PENDING")
                .trim()
                .toLowerCase();

        if (normalized === "success" || normalized === "sent") {
            element.classList.add("dc-status-success");
        }
        else if (normalized === "failed") {
            element.classList.add("dc-status-failed");
        }
        else {
            element.classList.add("dc-status-pending");
        }
    };

    applyStatusClass(
        "dcBackupStatus",
        summary.backupStatus
    );

    applyStatusClass(
        "dcEmailStatus",
        summary.emailStatus
    );

    const notice = document.getElementById("dcSnapshotNotice");

    if (notice) {

        if (summary.legacy) {

            notice.textContent =
                "Legacy closing record — detailed accounting snapshot unavailable.";

            notice.style.display = "";

        }
        else if (summary.source === "SNAPSHOT") {

            notice.textContent =
                `Stored closing snapshot • Close #${summary.closeSequence}`;

            notice.style.display = "";

        }
        else {

            // Live preview needs no technical message.
            notice.textContent = "";
            notice.style.display = "none";

        }

    }
}

async function showDayClosingPage() {
    renderSettingsPage({
        title: "DAY CLOSING",
        icon: "🌙",
        subtitle: "Accounting close and settlement reconciliation",
        backText: "← System",
        backAction: showSystemPage,
        content: `
            <div class="day-closing-container">

                <div
                    id="dcSnapshotNotice"
                    class="dc-preview-note">
                </div>


                <!-- =========================================
                     BUSINESS DATE
                     ========================================= -->

                <div class="dc-business-date">

                    <div class="dc-business-date-info">
                        <span class="dc-date-label">
                            BUSINESS DATE
                        </span>

                    <span class="dc-date-subtitle">
                        Daily accounting date
                    </span>
                    </div>

                    <strong
                        id="dcBusinessDate"
                        class="dc-date-value">
                        -
                    </strong>

                </div>


                <!-- =========================================
                     ACCOUNTING GRID
                     ========================================= -->

                <div class="dc-grid">

                    ${dayClosingSection(
                        "OPERATIONS",
                        [
                            dayClosingRow(
                                "Bills Generated",
                                "dcBills",
                                "0"
                            ),
                            dayClosingRow(
                                "Qty Sold",
                                "dcQtySold",
                                "0"
                            )
                        ],
                        "dc-card-operations",
                        "📋"
                    )}


                    ${dayClosingSection(
                        "BILLING",
                        [
                            dayClosingRow(
                                "Gross Sales",
                                "dcGross"
                            ),
                            dayClosingRow(
                                "Total Discount",
                                "dcDiscount"
                            ),
                            dayClosingRow(
                                "Net Billing",
                                "dcNetBilling",
                                "₹0.00",
                                "dc-total-row"
                            )
                        ],
                        "dc-card-billing",
                        "₹"
                    )}


                    ${dayClosingSection(
                        "RETURNS / CREDIT NOTES",
                        [
                            dayClosingRow(
                                "Credit Notes",
                                "dcCreditNotes",
                                "0"
                            ),
                            dayClosingRow(
                                "Qty Returned",
                                "dcQtyReturned",
                                "0"
                            ),
                            dayClosingRow(
                                "Return / CN Value",
                                "dcReturnValue"
                            ),
                            dayClosingRow(
                                "Net Sales After Returns",
                                "dcNetAfterReturns",
                                "₹0.00",
                                "dc-total-row"
                            )
                        ],
                        "dc-card-returns",
                        "↩"
                    )}


                    ${dayClosingSection(
                        "SETTLEMENT",
                        [
                            dayClosingRow(
                                "Cash",
                                "dcCash"
                            ),
                            dayClosingRow(
                                "UPI",
                                "dcUPI"
                            ),
                            dayClosingRow(
                                "Card",
                                "dcCard"
                            ),
                            dayClosingRow(
                                "Store Credit Redeemed",
                                "dcStoreCreditRedeemed"
                            ),
                            dayClosingRow(
                                "Gift Voucher Redeemed",
                                "dcGiftVoucherRedeemed"
                            ),
                            dayClosingRow(
                                "Settlement Total",
                                "dcSettlementTotal",
                                "₹0.00",
                                "dc-total-row"
                            )
                        ],
                        "dc-card-settlement",
                        "💳"
                    )}


                    ${dayClosingSection(
                        "COLLECTION",
                        [
                            dayClosingRow(
                                "Actual Money Collection",
                                "dcActualMoney",
                                "₹0.00",
                                "dc-highlight-row"
                            )
                        ],
                        "dc-card-collection",
                        "💰"
                    )}


                    ${dayClosingSection(
                        "CUSTOMER CREDIT ACTIVITY",
                        [
                            dayClosingRow(
                                "Store Credit Issued",
                                "dcStoreCreditIssued",
                                "₹0.00",
                                "dc-highlight-row"
                            )
                        ],
                        "dc-card-credit",
                        "🎫"
                    )}

                </div>


                <!-- =========================================
                     RECONCILIATION
                     ========================================= -->

                <section
                    id="dcReconciliationCard"
                    class="
                        dc-reconciliation
                        dc-reconciliation-neutral
                    ">

                    <div class="dc-reconciliation-title">

                        <span
                            id="dcReconciliationIcon"
                            class="dc-reconciliation-icon">
                            •
                        </span>

                        <span>
                            PAYMENT CHECK
                        </span>

                    </div>


                    <div class="dc-reconciliation-main">

                        <span>
                            Payment Round Off
                        </span>

                        <strong id="dcSettlementDifference">
                            ₹0.00
                        </strong>

                    </div>

                    <div class="dc-reconciliation-main">

                        <span>
                            Payment Check
                        </span>

                        <strong id="dcPaymentCheck">
                            OK
                        </strong>

                    </div>


                    <div class="dc-status-grid">

                        <div class="dc-status-item">

                            <span>
                                Backup
                            </span>

                            <strong
                                id="dcBackupStatus"
                                class="dc-status-pending">
                                PENDING
                            </strong>

                        </div>


                        <div class="dc-status-item">

                            <span>
                                Email
                            </span>

                            <strong
                                id="dcEmailStatus"
                                class="dc-status-pending">
                                PENDING
                            </strong>

                        </div>

                    </div>

                </section>

                <section class="dc-outbox-panel" aria-labelledby="dcOutboxTitle">
                    <div>
                        <h2 id="dcOutboxTitle">INTEGRATION OUTBOX</h2>
                        <p id="dcOutboxSummary">Loading delivery status…</p>
                    </div>
                    <div class="dc-outbox-counts">
                        <span>Pending <strong id="dcOutboxPending">—</strong></span>
                        <span>Failed <strong id="dcOutboxFailed">—</strong></span>
                    </div>
                    <button id="dcOutboxOpen" type="button" class="integration-button integration-button-secondary">VIEW DELIVERY DETAILS</button>
                </section>

            </div>


            <!-- =============================================
                 ACTIONS
                 ============================================= -->

            <div class="dc-actions">

                <button
                    id="startDayClosingBtn"
                    class="export-report-btn">

                    🌙 CLOSE BUSINESS DAY

                </button>


                <button
                    id="reopenDayBtn"
                    class="export-report-btn"
                    disabled>

                    🔓 DAY RE-OPEN

                </button>

                <button id="dayClosingHistoryBtn" class="export-report-btn">
                    DAY CLOSING HISTORY
                </button>

            </div>
        `
    });

    const startButton = document.getElementById("startDayClosingBtn");
    const reopenButton = document.getElementById("reopenDayBtn");
    const historyButton = document.getElementById("dayClosingHistoryBtn");
    const outboxButton = document.getElementById("dcOutboxOpen");
    startButton.addEventListener("click", startDayClosing);
    reopenButton.addEventListener("click", reopenBusinessDay);
    historyButton.addEventListener("click", () => showDayClosingHistoryPage());
    outboxButton.addEventListener("click", async () => {
        outboxButton.disabled=true;
        try {
            const outbox=await window.electronAPI.getIntegrationOutboxStatus();
            if(typeof window.openIntegrationOutboxDrawer==="function") window.openIntegrationOutboxDrawer(outbox);
            else document.getElementById("dcOutboxSummary").textContent="Delivery details are unavailable. Reopen System Health and refresh status.";
        } catch(error) {
            document.getElementById("dcOutboxSummary").textContent=error.message||"Delivery details could not be loaded.";
        } finally { outboxButton.disabled=false; }
    });

    try {
        const [summary, status] = await Promise.all([
            window.electronAPI.getDayClosingSummary(),
            window.electronAPI.getBusinessDayStatus()
        ]);
        renderDayClosingSummary(summary);
        try {
            const outbox=await window.electronAPI.getIntegrationOutboxStatus();
            document.getElementById("dcOutboxPending").textContent=String(outbox.pendingCount||0);
            document.getElementById("dcOutboxFailed").textContent=String(outbox.failedCount||0);
            document.getElementById("dcOutboxSummary").textContent=outbox.failedCount>0?"Failed deliveries need attention.":outbox.pendingCount>0?"One or more deliveries are pending.":"No pending or failed deliveries.";
        } catch(error) {
            document.getElementById("dcOutboxSummary").textContent=error.message||"Delivery status is unavailable.";
        }
        if (status.closed) {
            startButton.disabled = true;
            startButton.textContent = "✓ BUSINESS DAY CLOSED";
            reopenButton.disabled = false;
        }
        else if (status.closing) {
            startButton.disabled = true;
            startButton.textContent = "CLOSING IN PROGRESS";
            reopenButton.disabled = true;
        }
        else {
            startButton.disabled = false;
            reopenButton.disabled = true;
        }
    }
    catch (error) {
        console.error("Day Closing Summary Error:", error);
    }
}


let dayClosingLifecycleListenerBound = false;
let activeDayClosingAttemptId = null;
const dayClosingLifecycleState = window.createDayClosingLifecycleState();
const DAY_CLOSING_STAGE_ORDER = dayClosingLifecycleState.order;

function ensureDayClosingLifecycleOverlay() {
    let overlay = document.getElementById("dayClosingLifecycleOverlay");
    if (overlay) return overlay;

    overlay = document.createElement("div");
    overlay.id = "dayClosingLifecycleOverlay";
    overlay.className = "dc-lifecycle-overlay";
    overlay.setAttribute("aria-live", "polite");
    overlay.setAttribute("role", "presentation");
    overlay.innerHTML = `
        <section class="dc-lifecycle-shell" role="dialog" aria-modal="true" aria-labelledby="dcLifecycleTitle">
            <div class="dc-lifecycle-scroll">
                <div class="dc-lifecycle-brand">KAIRA LUXE</div>
                <div class="dc-lifecycle-kicker">DAY CLOSING</div>
                <h1 id="dcLifecycleTitle">Closing Business Day</h1>
                <p id="dcLifecycleSubtitle">Please keep KLBS open while the mandatory closing work completes.</p>
                <div class="dc-lifecycle-progress" aria-label="Day Closing progress">
                    <div class="dc-lifecycle-progress-track" role="progressbar" aria-labelledby="dcLifecycleStep" aria-valuemin="0" aria-valuemax="${DAY_CLOSING_STAGE_ORDER.length}" aria-valuenow="0">
                        <span id="dcLifecycleProgressFill" class="dc-lifecycle-progress-fill"></span>
                    </div>
                    <span id="dcLifecycleStep" class="dc-lifecycle-step">Step 1 of ${DAY_CLOSING_STAGE_ORDER.length}</span>
                </div>
                <div id="dcLifecycleStages" class="dc-lifecycle-stages">
                    ${DAY_CLOSING_STAGE_ORDER.map((stage, index) => `
                        <div class="dc-lifecycle-stage is-pending" data-stage="${stage}" aria-label="${stage}">
                            <span class="dc-lifecycle-stage-icon" aria-hidden="true">${index + 1}</span>
                            <span class="dc-lifecycle-stage-label"></span>
                            <span class="dc-lifecycle-stage-state">Waiting</span>
                        </div>
                    `).join("")}
                </div>
                <div id="dcLifecycleNotice" class="dc-lifecycle-notice" hidden></div>
            </div>
            <div class="dc-lifecycle-actions">
                <button id="dcLifecycleReturnBtn" class="klbs-cancel-btn" hidden>RETURN TO DAY CLOSING</button>
                <button id="dcLifecycleRetryBtn" class="klbs-primary-btn" hidden>RETRY FAILED TASKS</button>
                <button id="dcLifecycleCloseBtn" class="klbs-primary-btn" disabled>CLOSE KLBS</button>
            </div>
        </section>
    `;
    document.body.appendChild(overlay);

    document.getElementById("dcLifecycleReturnBtn").addEventListener("click", async () => {
        if (activeDayClosingAttemptId !== null) dayClosingLifecycleState.invalidate(activeDayClosingAttemptId);
        activeDayClosingAttemptId = null;
        overlay.classList.remove("is-visible");
        await showDayClosingPage();
    });

    document.getElementById("dcLifecycleCloseBtn").addEventListener("click", async event => {
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = "CLOSING KLBS...";
        const result = await window.electronAPI.closeAfterDayClosing();
        if (!result || result.success !== true) {
            button.disabled = false;
            button.textContent = "CLOSE KLBS";
            const notice = document.getElementById("dcLifecycleNotice");
            notice.hidden = false;
            notice.className = "dc-lifecycle-notice is-error";
            notice.textContent = result && result.error || "KLBS could not close safely.";
        }
    });

    document.getElementById("dcLifecycleRetryBtn").addEventListener("click", async event => {
        const button = event.currentTarget;
        const state = dayClosingLifecycleState.getCurrent();
        const snapshotId = state && state.finalContext && state.finalContext[0].snapshotId;
        if (!snapshotId || !state.retryVisible || button.disabled) return;
        button.disabled = true;
        button.textContent = "Retrying...";
        try {
            const result = await window.electronAPI.retryDayClosingDsrSync(snapshotId);
            if (!dayClosingLifecycleState.isCurrent(state.attemptId)) return;
            if (result.onlineDelivery) {
                for (const [stage, status, lastError] of [
                    ["EMAIL_RESULT", result.onlineDelivery.emailStatus, result.onlineDelivery.emailError],
                    ["DSR_RESULT", result.onlineDelivery.dsrStatus, result.onlineDelivery.dsrError]
                ]) updateDayClosingLifecycleStage(stage, state.attemptId, { status, lastError, durable: true, refresh: true });
            }
            if (!result.success) await window.electronAPI.showMessageBox({ type: "warning",
                title: "Retry Failed Tasks", message: result.error || result.dsrSyncWarning || "No failed task was requeued." });
        } catch (error) {
            await window.electronAPI.showMessageBox({ type: "error", title: "Retry Failed Tasks",
                message: error.message || "Failed tasks could not be requeued." });
        } finally {
            button.disabled = false;
            button.textContent = "RETRY FAILED TASKS";
        }
    });

    if (!dayClosingLifecycleListenerBound) {
        dayClosingLifecycleListenerBound = true;
        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && document.getElementById("dayClosingLifecycleOverlay")?.classList.contains("is-visible")) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        }, true);
        window.electronAPI.onDayClosingProgress(payload => {
            if (!payload || !payload.stage || payload.attemptId !== activeDayClosingAttemptId) return;
            updateDayClosingLifecycleStage(payload.stage, payload.attemptId, payload);
            if (payload.stage === "EMAIL_RESULT" && payload.status === "DELIVERED" && payload.refresh) {
                const emailStatus = document.getElementById("dcEmailStatus");
                if (emailStatus) {
                    emailStatus.textContent = "Sent";
                    emailStatus.classList.remove("dc-status-pending", "dc-status-failed");
                    emailStatus.classList.add("dc-status-success");
                }
            }
        });
        window.electronAPI.onDayClosingExitBlocked(attemptId => {
            if (attemptId !== activeDayClosingAttemptId) return;
            const notice = document.getElementById("dcLifecycleNotice");
            if (!notice) return;
            notice.hidden = false;
            notice.className = "dc-lifecycle-notice";
            notice.textContent = "Day Closing is still running. KLBS cannot be closed yet.";
        });
    }
    return overlay;
}

function renderDayClosingLifecycleState(state) {
    if (!state) return;
    const overlay = ensureDayClosingLifecycleOverlay();
    const title = document.getElementById("dcLifecycleTitle");
    title.textContent = state.title;
    title.className = state.outcome === "success" ? "is-success"
        : state.outcome === "pending" ? "is-warning"
            : state.outcome === "failure" || state.outcome === "attention" ? "is-error" : "";
    document.getElementById("dcLifecycleSubtitle").textContent = state.subtitle;
    const stageCount = state.stages.length;
    const activeIndex = state.stages.findIndex(stage => stage.status === "active");
    const resolvedCount = state.stages.filter(stage => ["complete", "warning", "error"].includes(stage.status)).length;
    const currentStep = state.outcome === "running"
        ? (activeIndex >= 0 ? activeIndex + 1 : Math.min(resolvedCount + 1, stageCount))
        : stageCount;
    const progressBar = overlay.querySelector(".dc-lifecycle-progress-track");
    progressBar.setAttribute("aria-valuemax", String(stageCount));
    progressBar.setAttribute("aria-valuenow", String(state.outcome === "running" ? Math.max(resolvedCount, currentStep - 1) : stageCount));
    document.getElementById("dcLifecycleProgressFill").style.width = `${state.outcome === "running" ? Math.max(resolvedCount, currentStep - 1) / stageCount * 100 : 100}%`;
    document.getElementById("dcLifecycleStep").textContent = `Step ${currentStep} of ${stageCount}`;
    const notice = document.getElementById("dcLifecycleNotice");
    notice.hidden = !state.notice;
    notice.className = `dc-lifecycle-notice${state.noticeType ? ` is-${state.noticeType}` : ""}`;
    notice.textContent = state.notice;
    const closeButton = document.getElementById("dcLifecycleCloseBtn");
    closeButton.disabled = !state.closeEnabled;
    closeButton.textContent = "CLOSE KLBS";
    document.getElementById("dcLifecycleReturnBtn").hidden = !state.returnVisible;
    document.getElementById("dcLifecycleRetryBtn").hidden = !state.retryVisible;
    overlay.classList.add("is-visible");
    overlay.tabIndex = -1;
    overlay.focus();
    state.stages.forEach((stage, index) => {
        const row = overlay.querySelector(`.dc-lifecycle-stage[data-stage="${stage.stage}"]`);
        if (!row) return;
        row.className = `dc-lifecycle-stage is-${stage.status}`;
        row.querySelector(".dc-lifecycle-stage-icon").textContent = stage.status === "complete" ? "✓" : stage.status === "active" ? "●" : stage.status === "warning" || stage.status === "error" ? "!" : String(index + 1);
        row.querySelector(".dc-lifecycle-stage-label").textContent = stage.label;
        row.querySelector(".dc-lifecycle-stage-state").textContent = stage.detail;
    });
}

function resetDayClosingLifecycle() {
    const state = dayClosingLifecycleState.begin();
    activeDayClosingAttemptId = state.attemptId;
    renderDayClosingLifecycleState(state);
    return state.attemptId;
}

function updateDayClosingLifecycleStage(stage, attemptId, detail = {}) {
    const state = dayClosingLifecycleState.progress(attemptId, stage, detail);
    if (state) renderDayClosingLifecycleState(state);
}

function finishDayClosingLifecycle(result, printResult, warnings = [], attemptId = activeDayClosingAttemptId) {
    const state = dayClosingLifecycleState.finish(attemptId, result, printResult, warnings);
    if (state) renderDayClosingLifecycleState(state);
}

function failDayClosingLifecycle(message, dayClosed = false, attemptId = activeDayClosingAttemptId) {
    const state = dayClosingLifecycleState.fail(attemptId, message, dayClosed);
    if (state) renderDayClosingLifecycleState(state);
}

async function startDayClosing() {
    const closeButton = document.getElementById("startDayClosingBtn");
    try {
        const confirmation = await window.electronAPI.showMessageBox({
            type: "warning",
            title: "Close Business Day",
            buttons: ["Cancel", "Close Business Day"],
            defaultId: 1,
            cancelId: 0,
            message: "Close the authoritative current business day?",
            detail: "The day becomes CLOSED before the mandatory post-close backup is created and verified. Online DSR/email work will complete now when possible or remain safely queued for retry."
        });
        if (confirmation.response !== 1) return;

        closeButton.disabled = true;
        closeButton.textContent = "CLOSING IN PROGRESS";
        const attemptId = resetDayClosingLifecycle();
        const result = await window.electronAPI.closeBusinessDay(attemptId);
        if (!dayClosingLifecycleState.isCurrent(attemptId)) return;
        if (result.alreadyClosed || result.alreadyClosing) {
            dayClosingLifecycleState.invalidate(attemptId);
            activeDayClosingAttemptId = null;
            ensureDayClosingLifecycleOverlay().classList.remove("is-visible");
            await window.electronAPI.showMessageBox({
                type: "info",
                title: result.alreadyClosed ? "Business Day Already Closed" : "Day Closing In Progress",
                message: result.message || (result.alreadyClosed
                    ? "The business day is already closed."
                    : "Another Day Closing request is already running.")
            });
            await showDayClosingPage();
            return;
        }

        if (!result.success) {
            failDayClosingLifecycle(
                result.error || "Mandatory Day Closing work failed.",
                Boolean(result.dayClosed)
            );
            await window.refreshNewBillBusinessDayState?.();
            return;
        }

        if (!result.onlineDelivery || result.onlineDelivery.durable !== true) {
            failDayClosingLifecycle("Final online delivery state could not be confirmed.", true, attemptId);
            return;
        }
        // The returned verified result also reconciles any progress IPC events
        // that arrived after the invoke response.
        for (const stage of ["CLOSING_BUSINESS_DAY", "BUSINESS_DAY_CLOSED", "CREATING_BACKUP",
            "VERIFYING_BACKUP", "BACKUP_VERIFIED"]) {
            updateDayClosingLifecycleStage(stage, attemptId);
        }
        updateDayClosingLifecycleStage("SENDING_EMAIL", attemptId);
        updateDayClosingLifecycleStage("EMAIL_RESULT", attemptId, {
            status: result.onlineDelivery.emailStatus, lastError: result.onlineDelivery.emailError, durable: true
        });
        updateDayClosingLifecycleStage("UPDATING_DSR", attemptId);
        updateDayClosingLifecycleStage("DSR_RESULT", attemptId, {
            status: result.onlineDelivery.dsrStatus, lastError: result.onlineDelivery.dsrError, durable: true
        });
        updateDayClosingLifecycleStage("COMPLETING_DAY_CLOSING", attemptId);
        updateDayClosingLifecycleStage("DAY_CLOSING_COMPLETE", attemptId);
        updateDayClosingLifecycleStage("PRINTING_DAY_CLOSING_SUMMARY", attemptId);
        let printResult;
        try {
            printResult = await window.electronAPI.printDayClosing(result.snapshotId);
        } catch (error) {
            printResult = { success: false, error: error.message || "Printer unavailable." };
        }
        if (!dayClosingLifecycleState.isCurrent(attemptId)) return;
        if (printResult.onlineDelivery && printResult.onlineDelivery.durable === true) {
            result.onlineDelivery = { ...result.onlineDelivery, ...printResult.onlineDelivery };
            updateDayClosingLifecycleStage("DSR_RESULT", attemptId, {
                status: result.onlineDelivery.dsrStatus, durable: true, refresh: true
            });
            updateDayClosingLifecycleStage("EMAIL_RESULT", attemptId, {
                status: result.onlineDelivery.emailStatus, durable: true, refresh: true
            });
        }
        updateDayClosingLifecycleStage("PRINT_RESULT", attemptId, { success: printResult.success === true });

        const finalSnapshot = printResult.snapshot || result.snapshot;
        renderDayClosingSummary({
            ...finalSnapshot,
            emailStatus: result.onlineDelivery.emailStatus === "DELIVERED" ? "Sent"
                : /automatic .*email.*not configured/i.test(String(result.onlineDelivery.emailError || "")) ? "Configuration required"
                    : result.onlineDelivery.emailStatus === "PENDING" ? "Retry queued" : "Failed"
        });

        const warnings = [];
        if (!printResult.success) warnings.push("Receipt printing failed: " + (printResult.error || "Printer unavailable."));
        if (result.activityWarning) warnings.push("Activity Log warning: " + result.activityWarning);
        finishDayClosingLifecycle(result, printResult, warnings, attemptId);
        await window.refreshNewBillBusinessDayState?.();
    }
    catch (error) {
        console.error("Day Closing Error:", error);
        if (activeDayClosingAttemptId === null || !dayClosingLifecycleState.isCurrent(activeDayClosingAttemptId)) return;
        if (closeButton) closeButton.disabled = false;
        ensureDayClosingLifecycleOverlay();
        failDayClosingLifecycle(error.message, false);
    }
}

function requestDayReopenReason() {

    return new Promise(resolve => {

        // Remove any stale instance first.
        const existing =
            document.getElementById("dayReopenReasonModal");

        if (existing) {
            existing.remove();
        }


        const modal = document.createElement("div");

        modal.id = "dayReopenReasonModal";
        modal.className = "day-reopen-modal-overlay";

        modal.innerHTML = `
            <div class="day-reopen-modal">

                <div class="day-reopen-modal-header">
                    🔓 DAY RE-OPEN
                </div>

                <div class="day-reopen-modal-body">

                    <div class="day-reopen-modal-title">
                        Reason for Re-opening
                    </div>

                    <div class="day-reopen-modal-help">
                        Enter a reason for re-opening the current business day.
                        This will be preserved in the Day Closing audit history.
                    </div>

                    <select
                        id="dayReopenReasonInput"
                        class="day-reopen-reason-select"
                        required>
                        <option value="">Select Reopen Reason</option>
                        ${window.KLBS_DAY_REOPEN_REASONS
                            .map(reason => `<option value="${reason}">${reason}</option>`)
                            .join("")}
                    </select>

                    <div
                        id="dayReopenReasonError"
                        class="day-reopen-reason-error">
                    </div>

                </div>

                <div class="day-reopen-modal-actions">

                    <button
                        id="cancelDayReopenReasonBtn"
                        class="day-reopen-modal-btn secondary klbs-cancel-btn">

                        CANCEL

                    </button>

                    <button
                        id="continueDayReopenReasonBtn"
                        class="day-reopen-modal-btn primary klbs-primary-btn">

                        CONTINUE

                    </button>

                </div>

            </div>
        `;


        document.body.appendChild(modal);


        const input =
            document.getElementById("dayReopenReasonInput");

        const error =
            document.getElementById("dayReopenReasonError");

        const continueButton =
            document.getElementById(
                "continueDayReopenReasonBtn"
            );

        const cancelButton =
            document.getElementById(
                "cancelDayReopenReasonBtn"
            );


        const closeModal = value => {

            modal.remove();

            resolve(value);

        };


        const submitReason = () => {

            const reason =
                String(input.value || "").trim();

            if (!window.KLBS_isValidDayReopenReason(reason)) {

                error.textContent =
                    "Please select a reason for Day Re-open.";

                input.focus();

                return;

            }

            closeModal(reason);

        };


        continueButton.addEventListener(
            "click",
            submitReason
        );


        cancelButton.addEventListener(
            "click",
            () => closeModal(null)
        );


        input.addEventListener(
            "keydown",
            event => {

                if (
                    event.key === "Enter" &&
                    (event.ctrlKey || event.metaKey)
                ) {

                    event.preventDefault();

                    submitReason();

                }

                if (event.key === "Escape") {

                    event.preventDefault();
                    event.stopPropagation();

                    closeModal(null);

                }

            }
        );


        modal.addEventListener(
            "click",
            event => {

                if (event.target === modal) {

                    closeModal(null);

                }

            }
        );


        requestAnimationFrame(() => {

            input.focus();

        });

    });

}

async function reopenBusinessDay(options = {}) {

    const reason =

        await requestDayReopenReason();

    if (!reason) {

        return { success: false, cancelled: true };

    }

    const grant = await window.requestOptionalManagerAuthorization("DAY_REOPEN");
    if (grant === null) {
        return { success: false, cancelled: true };
    }

    try {
        const result = await window.electronAPI.reopenBusinessDay(grant, reason);
        if (!result.success) {
            await window.electronAPI.showMessageBox({
                type: "error",
                title: "Day Re-open Failed",
                message: result.message || result.error ||
                    "Business Day could not be re-opened."
            });
            return result;
        }
        await window.electronAPI.showMessageBox({
            type: result.activityWarning ? "warning" : "info",
            title: result.activityWarning
                ? "Business Day Re-opened With Warning"
                : "Business Day Re-opened",
            message: "Business Day re-opened successfully.",
            detail: result.activityWarning
                ? `The snapshot was preserved, but Activity Log failed: ${result.activityWarning}`
                : "The prior snapshot was preserved. Billing is available and the next close will create a new snapshot."
        });

        await window.refreshNewBillBusinessDayState?.();

        if (typeof options.afterSuccess === "function") {
            await options.afterSuccess(result);
        }
        else {
            await showDayClosingPage();
        }

        return result;
    }
    catch (error) {
        console.error("Day Re-open Error:", error);
        await window.electronAPI.showMessageBox({
            type: "error",
            title: "Day Re-open Failed",
            message: error.message
        });
        return { success: false, error: error.message };
    }
}
