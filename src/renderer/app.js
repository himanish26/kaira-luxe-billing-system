const klbsBusinessDateFormatter = new Intl.DateTimeFormat(
    "en-CA",
    {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }
);

function getKLBSBusinessDate(value = new Date()) {
    return klbsBusinessDateFormatter.format(
        value instanceof Date ? value : new Date(value)
    );
}

async function refreshNewBillBusinessDayState() {
    const button = document.getElementById("newBillBtn");
    if (!button) return;

    try {
        const status = await window.electronAPI.getBusinessDayStatus();
        const unavailable = Boolean(status?.closed || status?.closing);

        button.disabled = unavailable;
        button.setAttribute("aria-disabled", String(unavailable));
        button.title = unavailable
            ? "Business Day must be open before creating a new bill."
            : "Create a new bill.";
    }
    catch (error) {
        console.error("New Bill Visual State Refresh Error:", error);
        button.disabled = true;
        button.setAttribute("aria-disabled", "true");
        button.title = "Business Day status is unavailable. New billing is temporarily blocked.";
    }
}

window.refreshNewBillBusinessDayState = refreshNewBillBusinessDayState;

/* =====================================
   SCREEN REFERENCES
===================================== */

function formatCurrency(value) {

    return new Intl.NumberFormat("en-IN", {

        style: "currency",

        currency: "INR",

        minimumFractionDigits: 2,

        maximumFractionDigits: 2

    }).format(Number(value) || 0);

}

    async function loadDashboardSummary() {

    try {

        const data =
            await window.electronAPI.getDashboardSummary();

        document.getElementById(
            "dashboardProducts"
        ).textContent =
            data.products ?? 0;

        document.getElementById(
            "dashboardCustomers"
        ).textContent =
            data.customers ?? 0;

        document.getElementById(
            "dashboardTodayBills"
        ).textContent =
            data.todayBills ?? 0;

        document.getElementById(
            "dashboardMTDBills"
        ).textContent =
            data.mtdBills ?? 0;

        document.getElementById(
            "dashboardCash"
        ).textContent =
            formatCurrency(
                data.cashToday || 0
            );

        document.getElementById(
            "dashboardUPI"
        ).textContent =
            formatCurrency(
                data.upiToday || 0
            );

        document.getElementById(
            "dashboardCard"
        ).textContent =
            formatCurrency(
                data.cardToday || 0
            );

        document.getElementById(
            "dashboardStoreCredit"
        ).textContent =
            formatCurrency(
                data.storeCreditToday || 0
            );

        document.getElementById(
            "dashboardGiftVoucher"
        ).textContent =
            formatCurrency(
                data.giftVoucherToday || 0
            );

        document.getElementById(
            "dashboardStoreCreditRow"
        ).style.display =
            Number(data.storeCreditToday || 0) > 0
                ? "flex"
                : "none";

        document.getElementById(
            "dashboardGiftVoucherRow"
        ).style.display =
            Number(data.giftVoucherToday || 0) > 0
                ? "flex"
                : "none";

        document.getElementById(
            "dashboardTotal"
        ).textContent =
            formatCurrency(
                (data.cashToday || 0)
                +
                (data.upiToday || 0)
                +
                (data.cardToday || 0)
                +
                (data.storeCreditToday || 0)
                +
                (data.giftVoucherToday || 0)
            );

        document.getElementById(
            "dashboardTodaySales"
        ).textContent =
            formatCurrency(
                data.todaySales || 0
            );

        document.getElementById(
            "dashboardBusinessTodayBills"
        ).textContent =
            data.todayBills || 0;

        document.getElementById(
            "dashboardTodayQty"
        ).textContent =
            data.todayQtySold || 0;

        document.getElementById(
            "dashboardMTDSales"
        ).textContent =
            formatCurrency(
                data.mtdSales || 0
            );

    }

    

    catch(err){

        console.error(
            err
        );

    }

    finally {
        await refreshNewBillBusinessDayState();
    }



};

/* =====================================
   SYSTEM STATUS
===================================== */

async function loadSystemStatus() {

    try {

        const status =
            await window.electronAPI.getSystemStatus();

        /* DATABASE */

        document.getElementById(
            "systemDatabase"
        ).textContent =

            status.database.healthy

                ? `🟢 Healthy (${status.database.latency} ms)`
                : "🔴 Error";

        /* INTERNET */

        document.getElementById(
            "systemInternet"
        ).textContent =

            status.internet.online

                ? "🟢 Online"
                : "🔴 Offline";

                
        /* PRINTER */

const printerElement =
    document.getElementById(
        "systemPrinter"
    );

const printerName =
    status.printer.name || "";

switch (status.printer.status) {

    case "Ready":

        printerElement.textContent =
            `🟢 ${printerName}`;

        printerElement.title =
            printerName;

        break;

    case "Offline":

        printerElement.textContent =
            `🔴 ${printerName}`;

        printerElement.title =
            printerName;

        break;

    case "No Default":

        printerElement.textContent =
            "🟡 No Default Printer";

        printerElement.title = "";

        break;

    case "No Printer":

        printerElement.textContent =
            "🔴 No Printer Installed";

        printerElement.title = "";

        break;

    default:

        printerElement.textContent =
            "🔴 Unavailable";

        printerElement.title = "";

}

        /* BACKUP */

        document.getElementById(
            "systemBackup"
        ).textContent =

        status.backup.status === "Never"
            ? "🟡 Never"
            : `🟢 ${status.backup.status}`;

    }

    catch (error) {

        console.error(

            "Unable to load system status:",

            error

        );

    }

}

"use strict";

history.scrollRestoration = "manual";

const dashboardScreen =
    document.getElementById("dashboardScreen");

const newBillScreen =
    document.getElementById("newBillScreen");

const paymentScreen =
    document.getElementById("paymentScreen");

const reportsScreen =
    document.getElementById("reportsScreen");    

const businessScreen = document.getElementById("businessScreen");
const customersScreen = document.getElementById("customersScreen");
const accountingDataScreen = document.getElementById("accountingDataScreen");

const billHistoryScreen =
    document.getElementById("billHistoryScreen");

const settingsScreen =
    document.getElementById("settingsScreen");

const storeCard =
    document.getElementById("storeCard");

const inventoryCard =
    document.getElementById("inventoryCard");

const systemStatusCard =
    document.getElementById("systemStatusCard");

const paymentSummaryCard =
    document.getElementById("paymentSummaryCard");

const storeOverviewCard =
    document.getElementById("storeOverviewCard");

const businessOverviewCard =
    document.getElementById("businessOverviewCard");

let businessOverviewVisible = false;

let f6Timer = null;

    if (inventoryCard) {

    inventoryCard.addEventListener("click", () => {
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   
    showInventory();

});

}
   
const deviceCard =
    document.getElementById("deviceCard");

    if (deviceCard) {

    deviceCard.addEventListener(
        "click",
        showDeviceSettings
    );

}

let lastUsableFocusTarget = null;

function isUsableFocusTarget(element) {
    return Boolean(
        element && element.isConnected && !element.disabled &&
        typeof element.focus === "function" &&
        element.getAttribute("aria-hidden") !== "true" &&
        element.getClientRects().length > 0
    );
}

function firstUsableControlWithinVisibleModal() {
    const selectors = [
        '[role="dialog"]', '.modal', '.modal-overlay',
        '[class*="modal"][style*="display: flex"]',
        '[class*="modal"][style*="display: block"]'
    ];
    for (const container of document.querySelectorAll(selectors.join(","))) {
        if (container.getClientRects().length === 0) continue;
        const control = container.querySelector("input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])");
        if (isUsableFocusTarget(control)) return control;
    }
    return null;
}

function restoreRendererFocusAfterNativeDialog() {
    const active = document.activeElement;
    const modalControl = firstUsableControlWithinVisibleModal();
    const target = modalControl ||
        (isUsableFocusTarget(active) && active !== document.body ? active : null) ||
        (isUsableFocusTarget(lastUsableFocusTarget) ? lastUsableFocusTarget : null);
    if (!target) return;
    requestAnimationFrame(() => {
        if (isUsableFocusTarget(target)) target.focus({ preventScroll: true });
    });
}

document.addEventListener("focusin", event => {
    if (isUsableFocusTarget(event.target) && event.target !== document.body) {
        lastUsableFocusTarget = event.target;
    }
});

window.electronAPI.onNativeDialogClosed(restoreRendererFocusAfterNativeDialog);

function showNativeAlert(message, preferredFocusTarget = null) {
    if (isUsableFocusTarget(preferredFocusTarget)) lastUsableFocusTarget = preferredFocusTarget;
    return window.electronAPI.showMessageBox({
        type: "info",
        buttons: ["OK"],
        message: String(message || "")
    });
}

function showNativeConfirm(message, preferredFocusTarget = null) {
    if (isUsableFocusTarget(preferredFocusTarget)) lastUsableFocusTarget = preferredFocusTarget;
    return window.electronAPI.showMessageBox({
        type: "question",
        buttons: ["Cancel", "OK"],
        defaultId: 1,
        cancelId: 0,
        message: String(message || "")
    }).then(result => result && result.response === 1);
}

/* Compatibility for legacy informational call sites: all alerts now use the
   parented asynchronous Electron dialog IPC instead of browser dialogs. */
window.alert = message => showNativeAlert(message);

const systemCard =
    document.getElementById("systemCard");

const aboutCard =
    document.getElementById("aboutCard");

const adminCard =
    document.getElementById("adminCard");

if (adminCard) {
    adminCard.addEventListener("click", showAdministratorSecurityPage);
}

let startupSecuritySetupActive = false;
let startupSecuritySetupToken = null;

async function continueAfterStartupSecuritySetup() {
    if (!startupSecuritySetupActive) return false;
    const status = await window.electronAPI.administratorSecurity.getStatus();
    if (!status.initialized || !status.managerPinConfigured) return false;
    const result = await window.electronAPI.completeStartupSecuritySetup();
    if (!result.success) throw new Error(result.error || "Security readiness could not be confirmed.");
    startupSecuritySetupActive = false;
    return true;
}

function bindSecurityEnterToButton(inputIds, button) {
    if (!button) return;

    inputIds.forEach(inputId => {
        const input = document.getElementById(inputId);
        if (!input) return;

        input.addEventListener("keydown", event => {
            if (event.key !== "Enter" || event.repeat) return;
            event.preventDefault();
            button.click();
        });
    });
}

async function showAdministratorSecurityPage() {
    const status = await window.electronAPI.administratorSecurity.getStatus();
    const savedPermissions = await window.electronAPI.administratorSecurity.getPermissions();
    const managerPermissionLabels = [
        ["familyFriendsDiscount", "Family & Friends Discount"], ["giftVoucher", "Gift Voucher"],
        ["stockInwardOutward", "Stock Inward / Outward"], ["dayReopen", "Day Reopen"],
        ["paymentCorrection", "Payment Correction"], ["productMasterImport", "Product Master Import"],
        ["inventoryReset", "Inventory Reset"], ["backupRestore", "Backup & Restore"],
        ["applicationUpdates", "Application Updates"], ["activityLogOperations", "Activity Log Protected Operations"],
        ["integrations", "All Integrations Configuration"], ["customers", "Customers"], ["suppliers", "Suppliers"],
        ["accountingData", "Accounting & Data"], ["customerReportExport", "Customer Report Export"],
        ["billSummaryReportExport", "Bill Summary Report Export"], ["receiptSettings", "Receipt Settings Modification"],
        ["backupLocation", "Backup Location Modification"], ["automaticBackupSettings", "Automatic Backup Settings Modification"],
        ["administratorPinRecovery", "Administrator PIN Recovery"], ["pinManagement", "PIN Management"],
        ["restoreDefaultPinSettings", "Restore Default PIN Settings"]
    ];
    const managerDescription = savedPermissions
        ? (() => {
            const assignments = managerPermissionLabels.filter(([key]) => savedPermissions[key]?.manager).map(([, label]) => label);
            return assignments.length
                ? `Manager authorization is required for ${assignments.slice(0, -1).join(", ")}${assignments.length > 1 ? `, and ${assignments[assignments.length - 1]}` : assignments[0]}.`
                : "No store operations currently require Manager PIN authorization.";
        })()
        : "Manager authorization settings could not be loaded.";
    const startupMasterVerification = startupSecuritySetupActive && !startupSecuritySetupToken
        ? `<section class="security-card security-initialize-card">
                <h2>VERIFY MASTER PIN</h2>
                <p>Verify once to configure every missing startup security PIN in this setup session.</p>
                <div class="security-form-grid"><label>Master PIN
                    <input id="startupSecurityMasterPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off">
                </label></div>
                <div id="startupSecurityMasterMessage" class="security-message"></div>
                <button id="startupSecurityVerifyBtn" class="dashboard-btn security-action-btn">Verify Master PIN</button>
            </section>`
        : "";
    const workflow = startupMasterVerification ? "" : status.initialized
        ? `
            <section class="security-card security-admin-card">
                <h2>ADMINISTRATOR PIN</h2>
                <div class="security-status-card"><span>Status</span><strong class="security-status-value security-status-success">Configured</strong></div>
                <div id="securityChangeStatusMessage" class="security-message" aria-live="polite"></div>
                <div class="security-pin-action-row"><button id="securityOpenChangePinBtn" type="button" class="dashboard-btn security-action-btn">Change Administrator PIN</button><button id="securityOpenPinManagementBtn" type="button" class="security-pin-management-btn">PIN Management</button></div>
                <div id="securityChangePinPanel" class="security-recovery-panel" hidden>
                    <h2>CHANGE ADMINISTRATOR PIN</h2>
                    <div class="security-form-grid">
                        <label>Current Administrator PIN
                            <input id="securityCurrentPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
                        </label>
                        <label>New Administrator PIN
                            <input id="securityNewPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
                        </label>
                        <label>Confirm Administrator PIN
                            <input id="securityConfirmPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
                        </label>
                    </div>
                    <div id="securityChangeMessage" class="security-message" aria-live="polite"></div>
                    <div class="security-button-row">
                        <button id="securityChangePinBtn" type="button" class="dashboard-btn security-action-btn">Save New PIN</button>
                        <button id="securityCancelChangePinBtn" type="button" class="security-secondary-btn">Cancel</button>
                    </div>
                </div>
            </section>
            <section class="security-card security-manager-card">
                <h2>MANAGER PIN</h2>
                <p id="managerPinDescription">${managerDescription}</p>
                <div class="security-status-card"><span>Status</span><strong class="security-status-value ${status.managerPinConfigured ? "security-status-success" : "security-status-pending"}">${status.managerPinConfigured ? "Configured" : "Not Configured"}</strong></div>
                <button id="securityOpenManagerPinBtn" class="dashboard-btn security-action-btn">${status.managerPinConfigured ? "Change Manager PIN" : "Set Manager PIN"}</button>
                <div id="securityManagerPinPanel" class="security-recovery-panel" hidden>
                    <div class="security-form-grid">
                        <label>New Manager PIN
                            <input id="securityManagerPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
                        </label>
                        <label>Confirm Manager PIN
                            <input id="securityManagerConfirmPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
                        </label>
                    </div>
                    <div id="securityManagerMessage" class="security-message"></div>
                    <button id="securitySaveManagerPinBtn" class="dashboard-btn security-action-btn">Save Manager PIN</button>
                </div>
            </section>
            <section class="security-recovery-card security-master-recovery-card">
                <h3>FORGOT ADMINISTRATOR PIN?</h3>
                <p>Use the Master PIN only to reset the Administrator PIN.</p>
                <button id="securityOpenRecoveryBtn" class="security-secondary-btn">Reset Using Master PIN</button>
                <div id="securityRecoveryPanel" class="security-recovery-panel" hidden>
                    <h2>MASTER RECOVERY</h2>
                    <div class="security-form-grid">
                        <label>Master PIN
                            <input id="securityMasterPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off">
                        </label>
                        <label>New Administrator PIN
                            <input id="securityRecoveryPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
                        </label>
                        <label>Confirm Administrator PIN
                            <input id="securityRecoveryConfirmPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
                        </label>
                    </div>
                    <div id="securityRecoveryMessage" class="security-message"></div>
                    <button id="securityRecoverBtn" class="dashboard-btn security-action-btn">Reset Administrator PIN</button>
                </div>
            </section>`
        : `
            <section class="security-card security-initialize-card">
                <h2>INITIALIZE SECURITY</h2>
                <p>Enter the provisioned Master PIN to create the store Administrator PIN.</p>
                <div class="security-form-grid">
                    ${startupSecuritySetupActive ? "" : `<label>Master PIN
                        <input id="securityMasterPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off">
                    </label>`}
                    <label>New Administrator PIN
                        <input id="securityRecoveryPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
                    </label>
                    <label>Confirm Administrator PIN
                        <input id="securityRecoveryConfirmPin" class="security-pin-input" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
                    </label>
                </div>
                <div id="securityRecoveryMessage" class="security-message"></div>
                <button id="securityRecoverBtn" class="dashboard-btn security-action-btn">Initialize Security</button>
            </section>`;

renderSettingsPage({
    title: "ADMINISTRATOR SECURITY",
    icon: "🔒",
    subtitle: "Manage separate Manager and Administrator credentials, with Master recovery for Administrator Security.",

    backText: "← Settings",

    backAction: () => {

        settingsPage.style.display = "none";
        settingsScreen.style.display = "block";

        resetScrollPosition();

    },

    content: `
            ${startupSecuritySetupActive ? `<section class="security-card security-initialize-card">
                <h2>SECURITY SETUP REQUIRED</h2>
                <p>Configure both the Administrator PIN and Manager PIN before KLBS can continue.</p>
            </section>` : ""}
            ${startupMasterVerification}
            <div class="administrator-security-page">
                <div class="security-status-grid">
                    <div class="security-status-card"><span>Status</span><strong class="security-status-value ${status.initialized ? "security-status-success" : "security-status-pending"}">${status.initialized ? "Configured" : "Not Configured"}</strong></div>
                    <div class="security-status-card"><span>Master Recovery</span><strong class="security-status-value ${status.masterRecoveryProvisioned ? "security-status-success" : "security-status-pending"}">${status.masterRecoveryProvisioned ? "Provisioned" : "Provisioning Required"}</strong></div>
                </div>
                ${workflow}
            </div>`
    });

    if (startupSecuritySetupActive) {
        hideAllScreens();
        settingsPage.style.display = "block";
        settingsPageBackBtn.hidden = true;
    }
    else {
        settingsPageBackBtn.hidden = false;
    }

    const openChangeButton = document.getElementById("securityOpenChangePinBtn");
    const pinManagementButton = document.getElementById("securityOpenPinManagementBtn");
    const changePanel = document.getElementById("securityChangePinPanel");
    const changeButton = document.getElementById("securityChangePinBtn");
    const cancelChangeButton = document.getElementById("securityCancelChangePinBtn");
    const clearAdministratorChangeFields = () => {
        ["securityCurrentPin", "securityNewPin", "securityConfirmPin"].forEach(id => {
            const input = document.getElementById(id);
            if (input) input.value = "";
        });
    };
    if (openChangeButton) openChangeButton.onclick = () => {
        changePanel.hidden = false;
        openChangeButton.hidden = true;
        document.getElementById("securityChangeStatusMessage").textContent = "";
        document.getElementById("securityChangeStatusMessage").classList.remove("success");
        document.getElementById("securityCurrentPin").focus();
    };
    if (pinManagementButton) pinManagementButton.onclick = async () => {
        let administratorGrant = null;
        let masterGrant = null;
        try {
            administratorGrant = await requestAdminAuthorization("PIN_MANAGEMENT_ADMIN");
            if (!administratorGrant) return;
            masterGrant = await requestAdminAuthorization("PIN_MANAGEMENT_MASTER");
            if (!masterGrant) {
                window.electronAPI.administratorSecurity.discardGrant(administratorGrant, "PIN_MANAGEMENT_ADMIN");
                return;
            }
            const session = await window.electronAPI.administratorSecurity.openPinManagement(administratorGrant, masterGrant);
            openPinManagementDrawer(session, pinManagementButton);
        } catch (error) {
            if (administratorGrant) window.electronAPI.administratorSecurity.discardGrant(administratorGrant, "PIN_MANAGEMENT_ADMIN");
            if (masterGrant) window.electronAPI.administratorSecurity.discardGrant(masterGrant, "PIN_MANAGEMENT_MASTER");
            await showNativeAlert(error.message || "PIN Management could not be opened.");
        }
    };
    if (cancelChangeButton) cancelChangeButton.onclick = () => {
        clearAdministratorChangeFields();
        document.getElementById("securityChangeMessage").textContent = "";
        document.getElementById("securityChangeMessage").classList.remove("success");
        changePanel.hidden = true;
        openChangeButton.hidden = false;
        openChangeButton.focus();
    };
    const startupVerifyButton = document.getElementById("startupSecurityVerifyBtn");
    if (startupVerifyButton) startupVerifyButton.onclick = async () => {
        const input = document.getElementById("startupSecurityMasterPin");
        const message = document.getElementById("startupSecurityMasterMessage");
        const result = await window.electronAPI.verifyStartupMasterPin(input.value);
        input.value = "";
        if (!result.success) {
            message.textContent = result.error;
            return;
        }
        startupSecuritySetupToken = result.setupToken;
        await showAdministratorSecurityPage();
    };
    if (changeButton) changeButton.onclick = async () => {
        const message = document.getElementById("securityChangeMessage");
        const result = await window.electronAPI.administratorSecurity.changePin({
            currentPin: document.getElementById("securityCurrentPin").value,
            newPin: document.getElementById("securityNewPin").value,
            confirmPin: document.getElementById("securityConfirmPin").value
        });
message.textContent =
    result.success
        ? "✓ Administrator PIN changed successfully."
        : result.error;

message.classList.toggle(
    "success",
    result.success
);

if (result.success) {

    document.getElementById(
        "securityCurrentPin"
    ).value = "";

    document.getElementById(
        "securityNewPin"
    ).value = "";

    document.getElementById(
        "securityConfirmPin"
    ).value = "";

    changePanel.hidden = true;
    openChangeButton.hidden = false;
    const statusMessage = document.getElementById("securityChangeStatusMessage");
    statusMessage.textContent = "✓ Administrator PIN changed successfully.";
    statusMessage.classList.add("success");
    openChangeButton.focus();

}
    };

    const openRecoveryButton = document.getElementById("securityOpenRecoveryBtn");
    if (openRecoveryButton) openRecoveryButton.onclick = () => {
        document.getElementById("securityRecoveryPanel").hidden = false;
        openRecoveryButton.hidden = true;
        document.getElementById("securityMasterPin").focus();
    };

    let managerManagementGrant = null;
    const openManagerButton = document.getElementById("securityOpenManagerPinBtn");
    if (openManagerButton) openManagerButton.onclick = async () => {
        if (!(startupSecuritySetupActive && startupSecuritySetupToken && !status.managerPinConfigured)) {
            managerManagementGrant = await requestAdminAuthorization("MANAGER_PIN_MANAGEMENT");
            if (!managerManagementGrant) return;
        }
        document.getElementById("securityManagerPinPanel").hidden = false;
        openManagerButton.hidden = true;
        document.getElementById("securityManagerPin").focus();
    };

    const saveManagerButton = document.getElementById("securitySaveManagerPinBtn");
    if (saveManagerButton) saveManagerButton.onclick = async () => {
        const pinInput = document.getElementById("securityManagerPin");
        const confirmInput = document.getElementById("securityManagerConfirmPin");
        const message = document.getElementById("securityManagerMessage");
        try {
            const data = {
                newPin: pinInput.value,
                confirmPin: confirmInput.value
            };
            const result = startupSecuritySetupActive && startupSecuritySetupToken && !status.managerPinConfigured
                ? await window.electronAPI.configureMissingStartupManagerPin({ ...data, setupToken: startupSecuritySetupToken })
                : await window.electronAPI.administratorSecurity.configureManagerPin(data, managerManagementGrant);
            managerManagementGrant = null;
            pinInput.value = "";
            confirmInput.value = "";
            message.textContent = result.success ? "Manager PIN saved successfully." : result.error;
            message.classList.toggle("success", result.success);
            if (!result.success && String(result.error || "").includes("authorization has expired")) {
                startupSecuritySetupToken = null;
                setTimeout(showAdministratorSecurityPage, 600);
            }
            if (result.success) {
                if (!await continueAfterStartupSecuritySetup()) {
                    setTimeout(showAdministratorSecurityPage, 600);
                }
            }
        }
        catch (error) {
            managerManagementGrant = null;
            pinInput.value = "";
            confirmInput.value = "";
            message.textContent = error.message || "Manager PIN could not be saved.";
            message.classList.remove("success");
        }
    };

    const recoveryButton = document.getElementById("securityRecoverBtn");
    if (recoveryButton) recoveryButton.onclick = async () => {
        const masterPinInput = document.getElementById("securityMasterPin");
        const newPinInput = document.getElementById("securityRecoveryPin");
        const confirmPinInput = document.getElementById("securityRecoveryConfirmPin");
        const message = document.getElementById("securityRecoveryMessage");
        const result = startupSecuritySetupActive && startupSecuritySetupToken && !status.initialized
            ? await window.electronAPI.configureMissingStartupAdministratorPin({
                setupToken: startupSecuritySetupToken,
                newPin: newPinInput.value,
                confirmPin: confirmPinInput.value
            })
            : await window.electronAPI.administratorSecurity.recover({
            masterPin: masterPinInput.value,
            newPin: newPinInput.value,
            confirmPin: confirmPinInput.value
        });
        if (masterPinInput) masterPinInput.value = "";
        newPinInput.value = "";
        confirmPinInput.value = "";
        message.textContent = result.success
            ? (status.initialized ? "Administrator PIN reset successfully." : "Administrator Security initialized successfully.")
            : result.error;
        message.classList.toggle("success", result.success);
        if (!result.success && String(result.error || "").includes("authorization has expired")) {
            startupSecuritySetupToken = null;
            setTimeout(showAdministratorSecurityPage, 600);
        }
        if (result.success) {
            if (!await continueAfterStartupSecuritySetup()) {
                setTimeout(showAdministratorSecurityPage, 600);
            }
        }
    };

    bindSecurityEnterToButton(
        ["startupSecurityMasterPin"],
        startupVerifyButton
    );
    bindSecurityEnterToButton(
        ["securityCurrentPin", "securityNewPin", "securityConfirmPin"],
        changeButton
    );
    bindSecurityEnterToButton(
        ["securityManagerPin", "securityManagerConfirmPin"],
        saveManagerButton
    );
    bindSecurityEnterToButton(
        ["securityMasterPin", "securityRecoveryPin", "securityRecoveryConfirmPin"],
        recoveryButton
    );
}

if (storeCard){

    storeCard.addEventListener("click", () => {

    settingsScreen.style.display = "none";

    settingsPage.style.display = "block";

    setSettingsPageBackToSettings();

    resetScrollPosition();
        
    settingsPageContent.innerHTML = `

<h1 class="settings-title">

🏪 Store Information

</h1>

<div class="store-info-card">

<div class="store-row">

<span class="store-label">Store Code</span>

<span class="store-value" id="storeCodeValue">Loading…</span>

</div>

<div class="store-row">

<span class="store-label">

Store Name

</span>

<span
class="store-value"
id="storeNameValue">

KAIRA LUXE

</span>

</div>

<div class="store-row">

<span class="store-label">Status</span>

<span class="store-value" id="storeStatusValue">Loading…</span>

</div>

<div class="store-row">

<span class="store-label">

GSTIN

</span>

<span
class="store-value"
id="storeGSTValue">

21BBLPP6327G1ZO

</span>

</div>

<div class="store-row">

    <span class="store-label">
        Phone
    </span>

    <span
        class="store-value"
        id="storePhoneValue">

        0680-3596443

    </span>

</div>

<div class="store-row">

<span class="store-label">

Email

</span>

<span
class="store-value"
id="storeEmailValue">

kairaluxe@gmail.com

</span>

</div>

<div class="store-row">

<span class="store-label">

Address

</span>

<span
class="store-value"
id="storeAddressValue">

Shop No.3<br>
Shree Towers<br>
Near Khallikote University<br>
Berhampur-760001

</span>

</div>

<div class="store-row receipt-row">

    <span class="store-label">

        Receipt Footer Message

    </span>

    <div class="receipt-value-area">

        <span
            class="store-value"
            id="storeMessageValue">

            Not Set

        </span>

        <button
            id="editReceiptBtn"
            class="edit-receipt-btn">

            ✏ Edit

        </button>

    </div>

</div>

<div
id="receiptEditor"
style="display:none;">

    <textarea
        id="receiptMessageInput"
        class="receipt-message-editor"
        rows="3"></textarea>

    <div class="receipt-actions">

        <button
            id="saveReceiptBtn"
            class="dashboard-btn klbs-primary-btn">

            💾 Save

        </button>

        <button
            id="cancelReceiptBtn"
            class="dashboard-btn secondary klbs-cancel-btn">

            ✖ Cancel

        </button>

    </div>

</div>

<div class="store-update-log">

    <div class="update-title">

        🕒 Last Updated

    </div>

    <div
    id="storeLastUpdated"
    class="update-time">

        Never

    </div>

</div>

<button
id="unlockSettingsBtn"
class="dashboard-btn">

🔒 Unlock Settings

</button>

</div>

`;

unlockBtn =
    document.getElementById("unlockSettingsBtn");

editReceiptBtn =
document.getElementById("editReceiptBtn");

receiptEditor =
document.getElementById("receiptEditor");

receiptMessage =
document.getElementById("storeMessageValue");

receiptMessageInput =
document.getElementById("receiptMessageInput");

saveReceiptBtn =
document.getElementById("saveReceiptBtn");

cancelReceiptBtn =
document.getElementById("cancelReceiptBtn");

function formatKLBSLastUpdated(value) {

    if (!value || value === "Never") {
        return "Never";
    }

    const date =
        new Date(value);

    if (Number.isNaN(date.getTime())) {
        return value;
    }

    const formattedDate =
        date.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        });

    const formattedTime =
        date.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true
        }).toUpperCase();

    return `${formattedDate} • ${formattedTime}`;
}

(async () => {

    try {

        const settings =
            await window.electronAPI.getSettings();

        try {
            const currentStore = await window.electronAPI.getCurrentStoreIdentity();
            document.getElementById("storeNameValue").textContent = currentStore.storeName;
            document.getElementById("storeCodeValue").textContent = currentStore.storeCode;
            document.getElementById("storeStatusValue").textContent = currentStore.status;
        } catch (identityError) {
            console.error("Current Store identity could not be loaded in Settings:", identityError);
        }

        receiptMessage.innerText =
            settings.receipt_message || "Not Set";

document.getElementById("storeLastUpdated").innerText =
    formatKLBSLastUpdated(
        settings.last_updated
    );

    }

    catch(err){

        console.error(err);

    }

})();

unlockBtn.addEventListener("click", () => {

    requireAdminAuthorization("RECEIPT_SETTINGS", grant => {

        receiptSettingsGrant = grant;

        unlockBtn.style.display = "none";

        receiptEditor.style.display = "none";

        editReceiptBtn.style.display = "inline-block";

    });

});

if (editReceiptBtn){

    editReceiptBtn.addEventListener("click", () => {

    receiptMessageInput.value =
    receiptMessage.textContent.trim() === "Not Set"
        ? ""
        : receiptMessage.textContent.trim();

    receiptEditor.style.display = "block";

    editReceiptBtn.style.display = "none";

});

}

if (saveReceiptBtn){

    saveReceiptBtn.addEventListener("click", async () => {

    try {

        const msg =
            receiptMessageInput.value
                .replace(/\s+/g, " ")
                .trim();

        const now = new Date();

        const formattedDate =
            now.toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric"
            });

        const formattedTime =
            now.toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: true
            }).toUpperCase();

        const lastUpdated =
            `${formattedDate} • ${formattedTime}`;

const saveResult = await window.electronAPI.saveSettings({

    receipt_message: msg,

    last_updated: lastUpdated

}, receiptSettingsGrant);

        receiptSettingsGrant = null;

        receiptMessage.innerText =
            msg || "Not Set";

        document.getElementById("storeLastUpdated").innerText =
            lastUpdated;

        receiptEditor.style.display = "none";

        editReceiptBtn.style.display = "inline-block";

        alert(
            "✅ Receipt Footer Message updated successfully." +
            (saveResult?.activityWarning
                ? `\n\nWarning: ${saveResult.activityWarning}`
                : "")
        );

    }

    catch(err){

        console.error(err);

        alert(err.message);

    }

});

}

if (cancelReceiptBtn){

    cancelReceiptBtn.addEventListener("click", () => {

        receiptEditor.style.display = "none";

        editReceiptBtn.style.display = "inline-block";

    });

}
    });

    
}

systemCard.addEventListener(
    "click",
    showSystemPage
);

    const settingsPage =
    document.getElementById("settingsPage");

const settingsPageContent =
    document.getElementById("settingsPageContent");

const settingsPageBackBtn =
    document.getElementById("settingsPageBackBtn");

const adminDialog =
    document.getElementById("adminDialog");

const adminPin =
    document.getElementById("adminPin");

const adminCancelBtn =
    document.getElementById("adminCancelBtn");

const adminUnlockBtn =
    document.getElementById("adminUnlockBtn");

const productNotFoundDialog =
    document.getElementById("productNotFoundDialog");

const productNotFoundMessage =
    document.getElementById("productNotFoundMessage");

const productNotFoundOkBtn =
    document.getElementById("productNotFoundOkBtn");  

const insufficientStockDialog =
    document.getElementById("insufficientStockDialog");

const insufficientStockMessage =
    document.getElementById("insufficientStockMessage");

const insufficientStockOkBtn =
    document.getElementById("insufficientStockOkBtn");

    let unlockBtn;

    let editReceiptBtn;
    let receiptEditor;
    let receiptMessage;
    let receiptMessageInput;

    let saveReceiptBtn;
    let cancelReceiptBtn;

    let isEditMode = false;

    let adminSuccessCallback = null;
    let adminCancelCallback = null;
    let receiptSettingsGrant = null;
    let adminAuthorizationPurpose = null;
    let adminAuthorizationRequestId = 0;
    let adminAuthorizationPreviousFocus = null;
    let adminAuthorizationPendingLookup = false;
    let adminAuthorizationCompleting = false;
    window.isAuthorizationPresentationPending = () => adminAuthorizationPendingLookup;

function showAuthorizationGranted({ button, modal, input, resetText, onComplete }) {
    button.innerText = "✔ Access Granted";
    button.classList.add("success");

    setTimeout(() => {
        modal.style.display = "none";
        input.value = "";
        button.innerText = resetText;
        button.classList.remove("success");
        onComplete();
    }, 500);
}
    
    if (settingsPageBackBtn){

    settingsPageBackBtn.addEventListener("click", () => {

        if (window.discardStockTransactionAuthorization) {
            window.discardStockTransactionAuthorization();
        }

        if (window.invalidateIntegrationConfigureRequests) {
            window.invalidateIntegrationConfigureRequests();
        }

        if (typeof settingsPageBackBtn.onclick !== "function") {
            settingsPage.style.display = "none";
            settingsScreen.style.display = "block";
        }

        if (settingsPage.dataset.integrationConfigure !== "true") {
            resetScrollPosition();
        }

    });

}

function openPinManagementDrawer(session, opener) {
    const authorizationExpiredMessage = "PIN Management authorization is unavailable or expired.";
    const confirmedSessionExpiredMessage = "Session expired. Reopen PIN Management.";
    const rows = [
        ["familyFriendsDiscount", "Family & Friends Discount"], ["giftVoucher", "Gift Voucher"],
        ["stockInwardOutward", "Stock Inward / Outward"], ["dayReopen", "Day Reopen"],
        ["paymentCorrection", "Payment Correction"], ["productMasterImport", "Product Master Import"],
        ["inventoryReset", "Inventory Reset"], ["backupRestore", "Backup & Restore"],
        ["applicationUpdates", "Application Updates"], ["activityLogOperations", "Activity Log Protected Operations"],
        ["integrations", "All Integrations Configuration"],
        ["customers", "Customers"], ["suppliers", "Suppliers"], ["accountingData", "Accounting & Data"],
        ["customerReportExport", "Customer Report Export"], ["billSummaryReportExport", "Bill Summary Report Export"],
        ["receiptSettings", "Receipt Settings Modification"], ["backupLocation", "Backup Location Modification"],
        ["automaticBackupSettings", "Automatic Backup Settings Modification"],
        ["administratorPinRecovery", "Administrator PIN Recovery", "MASTER ONLY"],
        ["pinManagement", "PIN Management", "ADMINISTRATOR + MASTER"],
        ["restoreDefaultPinSettings", "Restore Default PIN Settings", "ADMINISTRATOR ONLY"]
    ];
    const fixedRows = new Set(["pinManagement", "administratorPinRecovery", "restoreDefaultPinSettings"]);
    const managerConfigurableRows = new Set(["familyFriendsDiscount", "giftVoucher", "stockInwardOutward", "dayReopen", "customers", "suppliers", "accountingData"]);
    const visibleRows = rows.filter(([key]) => !fixedRows.has(key));
    const overlay = document.createElement("div");
    overlay.id = "pinManagementOverlay";
    overlay.className = "klbs-drawer-overlay pin-management-overlay";
    overlay.hidden = true;
    overlay.innerHTML = `<aside class="klbs-drawer-panel pin-management-drawer" role="dialog" aria-modal="true" aria-labelledby="pinManagementTitle" tabindex="-1">
        <header class="klbs-drawer-header"><div><h2 id="pinManagementTitle" class="klbs-drawer-title">PIN MANAGEMENT</h2><p>Configure Administrator and Manager access permissions.</p></div><button type="button" class="klbs-drawer-exit" id="pinManagementExit">EXIT</button></header>
        <div class="klbs-drawer-body"><div class="pin-management-table-wrap"><table class="pin-management-table"><thead><tr><th>FEATURE</th><th>ADMINISTRATOR</th><th>MANAGER</th></tr></thead><tbody>${visibleRows.map(([key,label,note]) => `<tr><th scope="row">${label}${note ? `<small class="pin-management-feature-note">${note}</small>` : ""}</th>${["administrator","manager"].map(role => `<td><input type="checkbox" data-permission="${key}" data-role="${role}" aria-label="${role} access: ${label}" ${session.permissions[key]?.[role] ? "checked" : ""} ${role === "administrator" || !managerConfigurableRows.has(key) || session.permissions[key]?.administrator || fixedRows.has(key) ? "disabled" : ""}></td>`).join("")}</tr>`).join("")}</tbody></table></div><div class="pin-management-notification-region"><p id="pinManagementMessage" class="security-message" role="status" aria-live="polite"></p></div></div>
        <footer class="klbs-drawer-footer pin-management-footer"><button type="button" id="pinManagementDefaults" class="security-secondary-btn">RESTORE DEFAULTS</button><button type="button" id="pinManagementClear" class="security-secondary-btn">CLEAR ALL</button><button type="button" id="pinManagementSave" class="dashboard-btn">SAVE CHANGES</button></footer>
    </aside>`;
    document.body.append(overlay);
    const readDraft = () => {
        const result = {};
        for (const [key] of rows) {
            result[key] = {};
            for (const role of ["administrator","manager"]) {
                result[key][role] = fixedRows.has(key)
                    ? Boolean(session.permissions[key]?.[role])
                    : Boolean(overlay.querySelector(`[data-permission="${key}"][data-role="${role}"]`)?.checked);
            }
        }
        return result;
    };
    const managerDraftFromPermissions = permissions => JSON.stringify(Object.fromEntries(
        [...managerConfigurableRows].map(key => [key, Boolean(permissions?.[key]?.manager)])
    ));
    const readManagerDraft = () => managerDraftFromPermissions(readDraft());
    let savedManagerDraft = managerDraftFromPermissions(session.permissions);
    let inactivityTimer = null;
    let inactivityDeadline = Number(session.expiresAt) || (Date.now() + 60 * 1000);
    let sessionExpired = false;
    let invalidationPromise = null;
    let closeStarted = false;
    const pageScrollRoot = document.documentElement;
    const pageScrollPosition = { x: window.scrollX, y: window.scrollY };
    const hadPinManagementScrollLock = pageScrollRoot.classList.contains("pin-management-scroll-locked");
    const releaseBackgroundScrollLock = () => {
        if (!hadPinManagementScrollLock) pageScrollRoot.classList.remove("pin-management-scroll-locked");
        const anotherScrollLockRemains = [pageScrollRoot, document.body].some(element => {
            const overflowY = window.getComputedStyle(element).overflowY;
            return overflowY === "hidden" || overflowY === "clip";
        });
        if (!anotherScrollLockRemains) window.scrollTo(pageScrollPosition.x, pageScrollPosition.y);
    };
    const editableRows = rows.filter(([key]) => !fixedRows.has(key)).map(([key]) => key);
    const isDirty = () => readManagerDraft() !== savedManagerDraft;
    const isDraftValid = () => editableRows.every(key => {
        const administrator = overlay.querySelector(`[data-permission="${key}"][data-role="administrator"]`).checked;
        const manager = overlay.querySelector(`[data-permission="${key}"][data-role="manager"]`).checked;
        if (administrator !== Boolean(session.permissions[key]?.administrator)) return false;
        if (!managerConfigurableRows.has(key)) return manager === Boolean(session.permissions[key]?.manager);
        return !(administrator && manager);
    });
    const updateSaveAvailability = () => {
        overlay.querySelector("#pinManagementSave").disabled = !isDraftValid() || !isDirty();
    };
    const message = (text, success = false) => {
        const target = overlay.querySelector("#pinManagementMessage");
        target.textContent = text || "";
        target.classList.toggle("success", success);
    };
    let drawer;
    const scheduleInactivityExpiry = expiresAt => {
        inactivityDeadline = Math.max(inactivityDeadline, Number(expiresAt) || 0);
        clearTimeout(inactivityTimer);
        inactivityTimer = window.setTimeout(() => { void invalidateSession(); }, Math.max(0, inactivityDeadline - Date.now()));
    };
    const invalidateSession = async () => {
        if (invalidationPromise) return invalidationPromise;
        sessionExpired = true;
        clearTimeout(inactivityTimer);
        invalidationPromise = window.electronAPI.administratorSecurity.closePinManagement(session.sessionToken).catch(() => false);
        return invalidationPromise;
    };
    const recordActivity = async () => {
        if (sessionExpired || closeStarted) return false;
        try {
            const result = await window.electronAPI.administratorSecurity.recordPinManagementActivity(session.sessionToken);
            if (!result?.active) {
                await invalidateSession();
                return false;
            }
            scheduleInactivityExpiry(result.expiresAt);
            return true;
        } catch (_) {
            await invalidateSession();
            return false;
        }
    };
    const handleExpiredAction = async error => {
        if (/PIN Management authorization has expired|authorization.*expired|expired.*authorization/i.test(String(error?.message || ""))) {
            await invalidateSession();
            message(confirmedSessionExpiredMessage);
            return true;
        }
        return false;
    };
    const close = async () => {
        if (drawer.isClosing() || closeStarted) return;
        closeStarted = true;
        if (isDirty()) {
            const confirmed = await showNativeConfirm("Discard unsaved PIN permission changes?", overlay.querySelector("#pinManagementExit"));
            if (!confirmed) {
                closeStarted = false;
                return;
            }
        }
        await invalidateSession();
        drawer.close();
    };
    drawer = window.KLBSDrawer.create({
        root: overlay,
        panel: overlay.querySelector(".pin-management-drawer"),
        labelledBy: "pinManagementTitle",
        initialFocus: () => overlay.querySelector("#pinManagementSave"),
        exitButtons: [overlay.querySelector("#pinManagementExit")],
        onExit: close,
        onEscape: () => { void close(); return true; },
        onClosed: () => {
            releaseBackgroundScrollLock();
            void invalidateSession();
            overlay.remove(); opener?.focus();
        }
    });
    overlay.querySelectorAll("input[data-permission]").forEach(input => input.addEventListener("change", () => {
        void recordActivity();
        if (input.dataset.role !== "manager" || !managerConfigurableRows.has(input.dataset.permission)) {
            input.checked = Boolean(session.permissions[input.dataset.permission]?.[input.dataset.role]);
        }
        message(isDraftValid() ? "" : "Invalid permission selection.");
        updateSaveAvailability();
    }));
    overlay.addEventListener("keydown", event => {
        if (event.target.matches(".pin-management-drawer input:not([disabled]), .pin-management-drawer button:not([disabled])") && event.key !== "Enter" && event.key !== " ") {
            void recordActivity();
        }
    }, true);
    overlay.querySelector("#pinManagementClear").onclick = () => {
        void recordActivity();
        overlay.querySelectorAll('input[data-role="manager"][data-permission]').forEach(input => {
            if (managerConfigurableRows.has(input.dataset.permission)) input.checked = false;
        });
        message("");
        updateSaveAvailability();
    };
    overlay.querySelector("#pinManagementSave").onclick = async () => {
        const button = overlay.querySelector("#pinManagementSave");
        button.disabled = true;
        drawer.setSaving(true);
        try {
            if (!(await recordActivity())) { message(authorizationExpiredMessage); return; }
            const proposed = readDraft();
            const result = await window.electronAPI.administratorSecurity.savePinPermissions(session.sessionToken, proposed);
            savedManagerDraft = managerDraftFromPermissions(result.permissions);
            const labels = rows.filter(([key]) => result.permissions?.[key]?.manager).map(([, label]) => label);
            const cardDescription = document.getElementById("managerPinDescription");
            if (cardDescription) cardDescription.textContent = labels.length
                ? `Manager authorization is required for ${labels.slice(0, -1).join(", ")}${labels.length > 1 ? `, and ${labels[labels.length - 1]}` : labels[0]}.`
                : "No store operations currently require Manager PIN authorization.";
            message(`PIN permissions saved successfully.${result.activityWarning ? ` ${result.activityWarning}` : ""}`, true);
        } catch (error) {
            if (!(await handleExpiredAction(error))) message("Unable to save PIN permissions.");
        }
        finally { drawer.setSaving(false); updateSaveAvailability(); }
    };
    overlay.querySelector("#pinManagementDefaults").onclick = async () => {
        if (!(await recordActivity())) { message(authorizationExpiredMessage); return; }
        const confirmed = await showNativeConfirm("Restore the approved default PIN permission matrix? Administrator, Manager, and Master credentials will not change.", overlay.querySelector("#pinManagementDefaults"));
        if (!confirmed) { await recordActivity(); return; }
        if (!(await recordActivity())) { message(authorizationExpiredMessage); return; }
        drawer.setSaving(true);
        try {
            const result = await window.electronAPI.administratorSecurity.restoreDefaultPinPermissions(session.sessionToken);
            for (const [key] of visibleRows) for (const role of ["administrator","manager"]) {
                overlay.querySelector(`[data-permission="${key}"][data-role="${role}"]`).checked = Boolean(result.permissions[key]?.[role]);
            }
            savedManagerDraft = managerDraftFromPermissions(result.permissions);
            const labels = rows.filter(([key]) => result.permissions?.[key]?.manager).map(([, label]) => label);
            const cardDescription = document.getElementById("managerPinDescription");
            if (cardDescription) cardDescription.textContent = labels.length
                ? `Manager authorization is required for ${labels.slice(0, -1).join(", ")}${labels.length > 1 ? `, and ${labels[labels.length - 1]}` : labels[0]}.`
                : "No store operations currently require Manager PIN authorization.";
            message(`Default PIN permissions restored.${result.activityWarning ? ` ${result.activityWarning}` : ""}`, true);
            updateSaveAvailability();
        } catch (error) {
            if (!(await handleExpiredAction(error))) message("Unable to restore default permissions.");
        } finally { drawer.setSaving(false); }
    };
    updateSaveAvailability();
    pageScrollRoot.classList.add("pin-management-scroll-locked");
    drawer.open({ opener, initialFocus: overlay.querySelector("#pinManagementSave") });
    inactivityTimer = window.setTimeout(() => { void invalidateSession(); }, Math.max(0, inactivityDeadline - Date.now()));
}

async function requireAdminAuthorization(purpose, callback){

    if (typeof purpose === "function") {
        callback = purpose;
        purpose = "RECEIPT_SETTINGS";
    }

    const requestId = ++adminAuthorizationRequestId;
    adminSuccessCallback = callback;
    adminAuthorizationPurpose = purpose;
    adminAuthorizationPreviousFocus = document.activeElement;
    adminAuthorizationPendingLookup = true;
    adminAuthorizationCompleting = false;
    adminCancelBtn.disabled = false;

    let role;
    try {
        role = await window.electronAPI.administratorSecurity
            .getAuthorizationRole(purpose);
    } catch (error) {
        role = null;
    }
    adminAuthorizationPendingLookup = false;
    if (requestId !== adminAuthorizationRequestId) return;
    if (role !== "ADMINISTRATOR" && role !== "MANAGER" && role !== "MASTER") {
        adminSuccessCallback = null;
        adminAuthorizationPurpose = null;
        adminAuthorizationPreviousFocus = null;
        adminPin.value = "";
        adminCancelCallback?.(null);
        adminCancelCallback = null;
        showNativeAlert("This action cannot be authorized.");
        return;
    }

    const managerPurpose = role === "MANAGER";
    const pinLength = role === "MASTER" ? 6 : 4;
    const title = document.getElementById("authorizationDialogTitle");
    const roleLabel = managerPurpose ? "Manager" : role === "MASTER" ? "Master" : "Administrator";
    if (title) title.textContent = `${roleLabel} Access`;
    adminPin.placeholder = `Enter ${pinLength}-digit ${roleLabel} PIN`;
    adminPin.maxLength = pinLength;
    adminPin.pattern = `[0-9]{${pinLength}}`;
    adminPin.setAttribute("aria-label", `Enter ${pinLength}-digit ${roleLabel} PIN`);

    adminPin.value = "";

    document.getElementById("adminError").innerText = "";

    adminDialog.classList.toggle("authorization-role-manager", managerPurpose);
    adminDialog.classList.toggle("authorization-role-administrator", !managerPurpose);
    adminDialog.dataset.authorizationRole = role;
    adminDialog.style.display = "flex";

    requestAnimationFrame(() => {

        adminPin.focus();

        adminPin.select();

    });

}

function requestAdminAuthorization(purpose) {
    return new Promise(resolve => {
        requireAdminAuthorization(purpose, resolve);
        adminCancelCallback = value => resolve(value ?? null);
    });
}

async function requestOptionalManagerAuthorization(purpose) {
    const role = await window.electronAPI.administratorSecurity.getAuthorizationRole(purpose);
    if (role === null) return "";
    return requestAdminAuthorization(purpose);
}
window.requestOptionalManagerAuthorization = requestOptionalManagerAuthorization;

function showProcessingDialog(title = "Processing...") {

    document.getElementById("processingTitle").innerText = title;

    document.getElementById("processingStatus").innerText = "Preparing...";

    document.getElementById("progressFill").style.width = "0%";

    document.getElementById("progressPercent").innerText = "0%";

    document.getElementById("processingDialog").style.display = "flex";

}

function updateProgress(percent, status) {

    document.getElementById("progressFill").style.width =
        percent + "%";

    document.getElementById("progressPercent").innerText =
        percent + "%";

    document.getElementById("processingStatus").innerText =
        status;

}

function hideProcessingDialog(){

    document.getElementById("processingDialog").style.display =
        "none";

}

function showReturnReasonDialog() {
    return new Promise(resolve => {
        const dialog = document.getElementById("returnReasonDialog");
        const error = document.getElementById("returnReasonError");
        const cancel = document.getElementById("returnReasonCancelBtn");
        const confirm = document.getElementById("returnReasonConfirmBtn");
        const choices = Array.from(document.querySelectorAll('input[name="returnReason"]'));

        choices.forEach(choice => { choice.checked = false; });
        error.textContent = "";
        dialog.style.display = "flex";

        const finish = value => {
            dialog.style.display = "none";
            cancel.onclick = null;
            confirm.onclick = null;
            dialog.removeEventListener("keydown", handleEscape);
            resolve(value);
        };

        const handleEscape = event => {
            if (event.key !== "Escape") return;

            event.preventDefault();
            event.stopPropagation();
            cancel.click();
        };

        dialog.addEventListener("keydown", handleEscape);

        cancel.onclick = () => finish(null);
        confirm.onclick = () => {
            const selected = choices.find(choice => choice.checked)?.value || "";
            if (!selected) {
                error.textContent = "Select one reason before confirming the return.";
                return;
            }
            finish(selected);
        };
    });
}

let productNotFoundScannerOwner = null;
let productNotFoundModalCompletion = null;
let productNotFoundClearValue = null;
let insufficientStockScannerOwner = null;
let insufficientStockModalCompletion = null;
let insufficientStockClearValue = null;

function showProductNotFoundDialog(barcode, options = {}) {

    productNotFoundOpen = true;

    const barcodeInput =
        options.scannerInput || document.getElementById("barcodeInput");
    productNotFoundScannerOwner = barcodeInput;
    productNotFoundModalCompletion = options.onClose || null;
    productNotFoundClearValue = options.clearValue ?? null;

    if (barcodeInput) {

        barcodeInput.blur();

        barcodeInput.disabled = true;

    }

    productNotFoundMessage.innerText =
        "Barcode: " + barcode;

    productNotFoundDialog.style.display =
        "flex";

}

if (productNotFoundOkBtn) {

    productNotFoundOkBtn.addEventListener(
        "click",
        () => {

            productNotFoundOpen = false;

            productNotFoundDialog.style.display =
                "none";

            const barcodeInput = productNotFoundScannerOwner || document.getElementById("barcodeInput");
            const completion = productNotFoundModalCompletion;
            const clearValue = productNotFoundClearValue;
            productNotFoundScannerOwner = null;
            productNotFoundModalCompletion = null;
            productNotFoundClearValue = null;

            if (barcodeInput) {

                barcodeInput.disabled = false;
                if (clearValue !== null && barcodeInput.value.trim() === String(clearValue).trim()) barcodeInput.value = "";

                requestAnimationFrame(() => {

                    barcodeInput.focus();
                    if (barcodeInput.id === "barcodeInput") barcodeInput.select();

                });

            }
            completion?.();

        }
    );

}

/* =====================================
   INSUFFICIENT STOCK DIALOG
===================================== */

function showInsufficientStockDialog(
    productName,
    availableStock,
    currentBillQty,
    options = {}
) {

    const barcodeInput =
        options.scannerInput || document.getElementById("barcodeInput");
    insufficientStockScannerOwner = barcodeInput;
    insufficientStockModalCompletion = options.onClose || null;
    insufficientStockClearValue = options.clearValue ?? null;

    if (barcodeInput) {

        barcodeInput.blur();

        barcodeInput.disabled = true;

    }

    const addedLabel = options.addedLabel || "Already Added to Bill";
    insufficientStockMessage.innerText =
        `${productName}\n\n` +
        `Available Stock: ${availableStock}\n` +
        `${addedLabel}: ${currentBillQty}` +
        (options.requestedQuantity == null ? "" : `\nRequested Quantity: ${options.requestedQuantity}`);

    insufficientStockDialog.style.display =
        "flex";

}


if (insufficientStockOkBtn) {

    insufficientStockOkBtn.addEventListener(
        "click",
        () => {

            insufficientStockDialog.style.display =
                "none";

            const barcodeInput = insufficientStockScannerOwner || document.getElementById("barcodeInput");
            const completion = insufficientStockModalCompletion;
            const clearValue = insufficientStockClearValue;
            insufficientStockScannerOwner = null;
            insufficientStockModalCompletion = null;
            insufficientStockClearValue = null;

            if (barcodeInput) {

                barcodeInput.disabled = false;
                if (clearValue !== null && barcodeInput.value.trim() === String(clearValue).trim()) barcodeInput.value = "";

                requestAnimationFrame(() => {

                    barcodeInput.focus();

                    if (barcodeInput.id === "barcodeInput") barcodeInput.select();

                });

            }
            completion?.();

        }
    );

}

window.showStockOutwardProductNotFoundDialog = (barcode, scannerInput) => new Promise(resolve => {
    showProductNotFoundDialog(barcode, { scannerInput, onClose: resolve });
});
window.showStockOutwardInsufficientStockDialog = details => new Promise(resolve => {
    showInsufficientStockDialog(details.productName, details.available, details.alreadyAdded, {
        scannerInput: details.scannerInput,
        addedLabel: "Already Added to Outward",
        requestedQuantity: details.requested,
        onClose: resolve
    });
});
window.showStockOutwardInactiveWarning = (scannerInput) => showNativeAlert("This product is inactive. Contact ADMINISTRATOR.", scannerInput);

    if (adminCancelBtn){

    adminCancelBtn.addEventListener("click", () => {

        if (adminAuthorizationCompleting) return;

        ++adminAuthorizationRequestId;
        adminDialog.style.display = "none";
        adminUnlockBtn.disabled = false;
        adminAuthorizationPendingLookup = false;
        adminSuccessCallback = null;
        adminAuthorizationPurpose = null;
        adminPin.value = "";
        if (adminCancelCallback) {
            adminCancelCallback();
            adminCancelCallback = null;
        }
        const previousFocus = adminAuthorizationPreviousFocus;
        adminAuthorizationPreviousFocus = null;
        if (previousFocus && typeof previousFocus.focus === "function") {
            previousFocus.focus();
        }

    });

}

if (adminUnlockBtn){

    adminUnlockBtn.addEventListener("click", async () => {

        if (adminUnlockBtn.disabled || !adminAuthorizationPurpose) return;
        const requestId = adminAuthorizationRequestId;
        const purpose = adminAuthorizationPurpose;
        adminUnlockBtn.disabled = true;
        let authorization;
        try {
            authorization = await window.electronAPI.administratorSecurity
                .authorizePin(adminPin.value, purpose);
        } catch (error) {
            authorization = { success: false, error: "Unable to verify PIN." };
        }
        adminUnlockBtn.disabled = false;
        if (requestId !== adminAuthorizationRequestId || adminDialog.style.display !== "flex") {
            if (authorization?.success && authorization.grant) {
                window.electronAPI.administratorSecurity.discardGrant(
                    authorization.grant, purpose
                );
            }
            return;
        }

        if (authorization.success) {

    adminAuthorizationCompleting = true;
    adminCancelBtn.disabled = true;
    document.getElementById("adminError").innerText = "";

    showAuthorizationGranted({
        button: adminUnlockBtn,
        modal: adminDialog,
        input: adminPin,
        resetText: "Unlock",
        onComplete: () => {
            adminAuthorizationCompleting = false;
            adminCancelBtn.disabled = false;
            isEditMode = true;
            if (adminSuccessCallback) {
                adminSuccessCallback(authorization.grant);
                adminSuccessCallback = null;
                adminCancelCallback = null;
            }
            adminAuthorizationPurpose = null;
            adminAuthorizationPreviousFocus = null;
        }
    });

}
        else{

            document.getElementById("adminError").innerText =
                "❌ " + (authorization.error || "Authorization failed.");

            const dialog = adminDialog.querySelector(".modal-content");

dialog.classList.add("shake");

setTimeout(() => {

    dialog.classList.remove("shake");

},350);

            adminPin.value = "";

            adminPin.focus();

        }

    });

}

if (adminPin){

    adminPin.addEventListener("keypress", (event) => {

        if(event.key === "Enter"){

            adminUnlockBtn.click();

        }

    });

}

adminPin.addEventListener("paste", (event) => {

    event.preventDefault();

});

adminPin.addEventListener("drop", (event) => {

    event.preventDefault();

});

adminPin.addEventListener("focus", () => {

    adminPin.select();

});

document.addEventListener("keydown", (event) => {

    if(
        event.key === "Escape" &&
        (adminDialog.style.display === "flex" || adminAuthorizationPendingLookup)
    ){

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        if (!adminAuthorizationCompleting) adminCancelBtn?.click();

    }

});

const reportsBtn =
    document.getElementById("reportsBtn");

const settingsBtn =
    document.getElementById("settingsBtn");

if (reportsBtn) {

    reportsBtn.addEventListener("click", async () => {

    if (!(await guardBusyOperation())) {

        return;

    }

        closeProtectedWorkspaceSessions();
        hideAllScreens();

        businessScreen.style.display = "block";

    });

}

async function guardNewBillBusinessDay() {

    try {

        const status =
            await window.electronAPI.getBusinessDayStatus();

        if (status?.closing) {

            await window.electronAPI.showMessageBox({
                type: "warning",
                title: "Business Day Closing",
                message: "Business Day closing is in progress.",
                detail: "Please wait until Day Closing is completed before creating a new bill."
            });

            return false;

        }

        if (status?.closed) {

            await window.electronAPI.showMessageBox({
                type: "warning",
                title: "Business Day Closed",
                message: "The business day is closed.",
                detail: "Re-open the business day before creating a new bill."
            });

            return false;

        }

        return true;

    }
    catch (error) {

        console.error(
            "New Bill Business Day Check Error:",
            error
        );

        await window.electronAPI.showMessageBox({
            type: "error",
            title: "Business Day Status Unavailable",
            message: "Unable to verify the current business day status.",
            detail: "New billing has been blocked for safety. Please retry."
        });

        return false;

    }

}

window.guardNewBillBusinessDay = guardNewBillBusinessDay;

/* =====================================
   NEW BILL BUTTON
===================================== */

const newBillBtn =
    document.getElementById("newBillBtn");

if (newBillBtn) {

newBillBtn.addEventListener("click", async () => {

    if (!(await guardBusyOperation())) {

        return;

    }

    if (!(await guardNewBillBusinessDay())) {

        return;

    }

    const newBillWasVisible = newBillScreen.style.display === "block";
    const paymentWasVisible = paymentScreen.style.display === "block";
    closeProtectedWorkspaceSessions();
    hideAllScreens();

        if (billItems.length > 0 && (newBillWasVisible || paymentWasVisible)) {
            newBillScreen.style.display = "block";
            await revalidateCurrentBillProducts();
        }
        else {
            clearCurrentBill();
        }

        newBillScreen.style.display = "block";
        
        const barcodeInput =
            document.getElementById("barcodeInput");

        if (barcodeInput) {

            setTimeout(() => {

                barcodeInput.focus();

            }, 200);

        }

    });

}


/* =====================================
   SETTINGS
===================================== */

if (settingsBtn){

    settingsBtn.addEventListener("click", async () => {

    if (!(await guardBusyOperation())) {

        return;

    }

    closeProtectedWorkspaceSessions();
    hideAllScreens();

    settingsScreen.style.display = "block";

});

}

const settingsDashboardBtn =
    document.getElementById("settingsDashboardBtn");

if (settingsDashboardBtn){

    settingsDashboardBtn.addEventListener("click", async () => {

        closeProtectedWorkspaceSessions();
        hideAllScreens();
        dashboardScreen.style.display = "block";

        resetScrollPosition();

        await loadDashboardSummary();

    });
    

}

const reportsDashboardBtn =
    document.getElementById("reportsDashboardBtn");

if (reportsDashboardBtn){

    reportsDashboardBtn.addEventListener("click", returnFromReports);

}

let reportsParentScreen = businessScreen;

function showBusinessWorkspace() {
    closeProtectedWorkspaceSessions();
    hideAllScreens();
    businessScreen.style.display = "block";
}
function closeProtectedWorkspaceSessions() {
    window.electronAPI.administratorSecurity.closeProtectedWorkspace("customers");
    window.electronAPI.administratorSecurity.closeProtectedWorkspace("suppliers");
    window.electronAPI.administratorSecurity.closeProtectedWorkspace("accountingData");
}
async function authorizeWorkspaceEntry(purpose) {
    const grant = await requestOptionalManagerAuthorization(purpose);
    if (grant === null) return false;
    try { await window.electronAPI.administratorSecurity.openProtectedWorkspace(grant, purpose); return true; }
    catch (error) { await showNativeAlert(error.message || "Manager authorization could not be established."); return false; }
}
window.authorizeKlbsWorkspaceEntry = authorizeWorkspaceEntry;
window.returnToAccountingDataWorkspace = () => {
    hideAllScreens();
    accountingDataScreen.style.display = "block";
};

async function openExistingReportsFromBusiness() {
    if (!(await guardBusyOperation())) return;
    reportsParentScreen = businessScreen;
    hideAllScreens();
    reportsScreen.style.display = "block";
}

function returnFromReports() {
    hideAllScreens();
    reportsParentScreen.style.display = "block";
    resetScrollPosition();
}

async function returnToDashboard() {
    closeProtectedWorkspaceSessions();
    hideAllScreens();
    dashboardScreen.style.display = "block";
    resetScrollPosition();
    await loadDashboardSummary();
}

document.getElementById("businessDashboardBtn")?.addEventListener("click", returnToDashboard);
document.getElementById("businessReportsBtn")?.addEventListener("click", openExistingReportsFromBusiness);
document.getElementById("businessCustomersBtn")?.addEventListener("click", async () => {
    if (!(await authorizeWorkspaceEntry("CUSTOMERS_MODULE_ACCESS"))) return;
    hideAllScreens();
    customersScreen.style.display = "block";
    window.showCustomerDirectory?.();
});
document.getElementById("businessSuppliersBtn")?.addEventListener("click", () => window.openSupplierDirectory?.());
document.getElementById("businessAccountingBtn")?.addEventListener("click", async () => {
    if (!(await authorizeWorkspaceEntry("ACCOUNTING_DATA_MODULE_ACCESS"))) return;
    hideAllScreens();
    accountingDataScreen.style.display = "block";
});
document.getElementById("accountingExpenseTrackerBtn")?.addEventListener("click", () => window.openExpenseTracker?.());
document.getElementById("accountingManagementPLBtn")?.addEventListener("click", () => window.openManagementPnl?.());
document.getElementById("accountingSupplierAccountsBtn")?.addEventListener("click", () => window.openSupplierAccounts?.());
document.getElementById("customersBusinessBtn")?.addEventListener("click", showBusinessWorkspace);
document.getElementById("accountingBusinessBtn")?.addEventListener("click", showBusinessWorkspace);

const storeCreditBtn =
    document.getElementById("storeCreditBtn");

const storeCreditModal =
    document.getElementById("storeCreditModal");

const closeStoreCreditModalBtn =
    document.getElementById(
        "closeStoreCreditModalBtn"
    );

const cancelStoreCreditBtn =
    document.getElementById(
        "cancelStoreCreditBtn"
    );

const storeCreditNumberInput =
    document.getElementById(
        "storeCreditNumberInput"
    );

const storeCreditVerificationResult =
    document.getElementById(
        "storeCreditVerificationResult"
    );

const verifiedStoreCreditAmount =
    document.getElementById(
        "verifiedStoreCreditAmount"
    );

const verifiedStoreCreditStatus =
    document.getElementById(
        "verifiedStoreCreditStatus"
    );

const verifyStoreCreditBtn =
    document.getElementById(
        "verifyStoreCreditBtn"
    );

const applyStoreCreditBtn =
    document.getElementById(
        "applyStoreCreditBtn"
    );

const storeCreditAppliedAmount =
    document.getElementById(
        "storeCreditAppliedAmount"
    );

const storeCreditPaymentCard =
    document.getElementById(
        "storeCreditPaymentCard"
    );

const storeCreditAvailabilityText =
    document.getElementById(
        "storeCreditAvailabilityText"
    );

const storeCreditValidityText =
    document.getElementById(
        "storeCreditValidityText"
    );

const verifiedStoreCreditNumber =
    document.getElementById(
        "verifiedStoreCreditNumber"
    );

const verifiedStoreCreditValidity =
    document.getElementById(
        "verifiedStoreCreditValidity"
    );

let appliedStoreCredit = null;

let availableStoreCredit = null;
let availableStoreCreditLookupSequence = 0;

function getExactBillPayable() {

    return Number(
        document
            .getElementById("netAmount")
            .innerText
            .replace(/[^0-9.-]/g, "")
    );

}

if (storeCreditAppliedAmount) {

    storeCreditAppliedAmount.innerText =
        "₹0.00";

}

updateStoreCreditAvailabilityCard();

function formatStoreCreditDate(dateValue) {

    if (!dateValue) {
        return "-";
    }

    const parts =
        String(dateValue).split("-");

    if (parts.length !== 3) {
        return dateValue;
    }

    return (
        parts[2] +
        "/" +
        parts[1] +
        "/" +
        parts[0]
    );

}


function updateStoreCreditAvailabilityCard() {

    if (!storeCreditPaymentCard) {
        return;
    }

    if (!availableStoreCredit) {

        storeCreditPaymentCard.classList.remove(
            "store-credit-available"
        );

        storeCreditAvailabilityText.innerText =
            "No Store Credit Available";

        storeCreditValidityText.innerText =
            "";

        return;
    }

    const amount =
        Number(
            availableStoreCredit.remaining_balance ??
            availableStoreCredit.original_amount ??
            0
        );

    const status =
        availableStoreCredit.status === "ISSUED"
            ? "ACTIVE"
            : availableStoreCredit.status;

    storeCreditPaymentCard.classList.add(
        "store-credit-available"
    );

    storeCreditAvailabilityText.innerText =
        "₹" +
        amount.toFixed(2) +
        " AVAILABLE";

    storeCreditValidityText.innerText =
        "Status: " +
        status +
        "  |  Valid Until: " +
        formatStoreCreditDate(
            availableStoreCredit.valid_until
        );

}

const saveBillBtn =
    document.getElementById("saveBillBtn");
const printBillBtn =
    document.getElementById("printBillBtn");

if (storeCreditBtn) {

    storeCreditBtn.addEventListener(
        "click",
        () => {

            if (appliedStoreCredit) {
                appliedStoreCredit = null;

                storeCreditBtn.textContent =
                    "💳 STORE CREDIT";

                if (storeCreditAppliedAmount) {
                    storeCreditAppliedAmount.innerText =
                        "₹0.00";
                }

                updateStoreCreditAvailabilityCard();
                renderBill();
                loadPaymentSummary();
                calculatePayment();
                return;
            }

            storeCreditNumberInput.value =
                availableStoreCredit
                    ? availableStoreCredit.store_credit_no
                    : "";

            storeCreditVerificationResult.style.display =
                "none";

            verifiedStoreCreditNumber.innerText =
                "-";

            verifiedStoreCreditValidity.innerText =
                "-";

            verifiedStoreCreditAmount.innerText =
                "₹0.00";

            verifiedStoreCreditStatus.innerText =
                availableStoreCredit
                    ? availableStoreCredit.status
                    : "NOT VERIFIED";

            applyStoreCreditBtn.disabled = true;

            storeCreditModal.style.display =
                "flex";

            if (availableStoreCredit) {

                verifyStoreCreditBtn.focus();

            }
            else {

                storeCreditNumberInput.focus();

            }

        }
    );

}

if (closeStoreCreditModalBtn) {

    closeStoreCreditModalBtn.addEventListener(
        "click",
        () => {

            storeCreditModal.style.display =
                "none";

        }
    );

}

if (cancelStoreCreditBtn) {

    cancelStoreCreditBtn.addEventListener(
        "click",
        () => {

            storeCreditModal.style.display =
                "none";

        }
    );

}

if (storeCreditModal) {

    storeCreditModal.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;

        event.preventDefault();
        event.stopPropagation();
        cancelStoreCreditBtn?.click();
    });

}

if (verifyStoreCreditBtn) {

    verifyStoreCreditBtn.addEventListener(
        "click",
        async () => {

            const storeCreditNo =
                storeCreditNumberInput.value.trim();

            const customerMobile =
                document
                    .getElementById("customerMobile")
                    .value
                    .trim();

            if (!customerMobile ||
                customerMobile.length !== 10) {

                alert(
                    "Please enter and verify the customer's 10-digit mobile number before using Store Credit."
                );

                document
                    .getElementById("customerMobile")
                    .focus();

                return;
            }

            if (!availableStoreCredit) {

                alert(
                    "No valid Store Credit is available for this customer's mobile number."
                );

                return;
            }

            if (
                storeCreditNo !==
                availableStoreCredit.store_credit_no
            ) {

                alert(
                    "This Store Credit does not belong to the current customer."
                );

                storeCreditNumberInput.value =
                    availableStoreCredit.store_credit_no;

                applyStoreCreditBtn.disabled = true;

                return;
            }

            verifyStoreCreditBtn.disabled = true;

            try {

                const storeCredit =
                    await window.electronAPI
                        .getStoreCreditDetails(
                            storeCreditNo
                        );

                storeCreditVerificationResult.style.display =
                    "block";

                if (!storeCredit) {

                    verifiedStoreCreditAmount.innerText =
                        "₹0.00";

                    verifiedStoreCreditStatus.innerText =
                        "NOT FOUND";

                    applyStoreCreditBtn.disabled = true;

                    return;
                }

                if (
                    storeCredit.customer_mobile !==
                    customerMobile
                ) {

                    verifiedStoreCreditAmount.innerText =
                        "₹0.00";

                    verifiedStoreCreditStatus.innerText =
                        "MOBILE NUMBER MISMATCH";

                    applyStoreCreditBtn.disabled = true;

                    alert(
                        "Store Credit verification failed. The Store Credit is not linked to the current customer's mobile number."
                    );

                    return;
                }

                const today = getKLBSBusinessDate();

const payable = getExactBillPayable();

const storeCreditAmount =
    Number(
        storeCredit.remaining_balance ??
        storeCredit.original_amount
    );

                const isExpired =
                    storeCredit.valid_until < today;

                const isIssued =
                    storeCredit.status === "ISSUED";

                verifiedStoreCreditAmount.innerText =
                    "₹" +
                    storeCreditAmount.toFixed(2);

                verifiedStoreCreditStatus.innerText =
                    storeCredit.status;

verifiedStoreCreditNumber.innerText =
    storeCredit.store_credit_no || "-";

verifiedStoreCreditValidity.innerText =
    formatStoreCreditDate(
        storeCredit.valid_until
    );

                if (isExpired) {

                    verifiedStoreCreditStatus.innerText =
                        "EXPIRED";

                    applyStoreCreditBtn.disabled = true;

                    return;
                }

                if (!isIssued) {

                    applyStoreCreditBtn.disabled = true;

                    return;
                }

if (
    paymentValueToPaise(storeCreditAmount) >
    paymentValueToPaise(payable)
) {

    verifiedStoreCreditStatus.innerText =
        "AMOUNT EXCEEDS PAYABLE";

    applyStoreCreditBtn.disabled = true;

    return;
}

                applyStoreCreditBtn.disabled = false;

            }
            catch (error) {

                console.error(
                    "Store Credit verification failed:",
                    error
                );

                storeCreditVerificationResult.style.display =
                    "block";

                verifiedStoreCreditAmount.innerText =
                    "₹0.00";

                verifiedStoreCreditStatus.innerText =
                    "ERROR";

                applyStoreCreditBtn.disabled = true;

            }
            finally {

                verifyStoreCreditBtn.disabled = false;

            }

        }
    );

}

if (applyStoreCreditBtn) {

    applyStoreCreditBtn.addEventListener(
        "click",
        () => {

            const storeCreditNo =
                storeCreditNumberInput.value.trim();

const storeCreditAmount =
    Number(
        verifiedStoreCreditAmount
            .innerText
            .replace(/[^0-9.-]/g, "")
    );

const payable = getExactBillPayable();

if (!storeCreditNo) {

    alert(
        "Please verify a valid Store Credit first."
    );

    return;
}

if (
    paymentValueToPaise(storeCreditAmount) >
    paymentValueToPaise(payable)
) {

    alert(
        "Store Credit amount cannot exceed the bill payable amount."
    );

    return;
}

            appliedStoreCredit = {
                storeCreditNo: storeCreditNo,
                amount: storeCreditAmount
            };

            storeCreditAppliedAmount.innerText =
                "₹" + storeCreditAmount.toFixed(2);

            storeCreditBtn.textContent =
                "💳 REMOVE STORE CREDIT";

            storeCreditModal.style.display =
                "none";

            calculatePayment();

        }
    );

}

function selectZeroPaymentValue(event) {
    const input = event.currentTarget;

    if (input.value === "0") {
        input.select();
    }
}

document.getElementById("cashAmount")
    ?.addEventListener("focus", selectZeroPaymentValue);

document.getElementById("upiAmount")
    ?.addEventListener("focus", selectZeroPaymentValue);

document.getElementById("cardAmount")
    ?.addEventListener("focus", selectZeroPaymentValue);

document.getElementById("cashAmount")
    ?.addEventListener("input", calculatePayment);

document.getElementById("upiAmount")
    ?.addEventListener("input", calculatePayment);

document.getElementById("cardAmount")
    ?.addEventListener("input", calculatePayment);
if (saveBillBtn) {

    saveBillBtn.addEventListener(
        "click",
        saveCurrentBill
    );

}

if (printBillBtn) {

    printBillBtn.addEventListener(
        "click",
        saveAndPrintBill
    );

}

async function saveAndPrintBill(){

    const billData =
        await saveCurrentBill();

    if(!billData){

        return;

    }

    const details =
        await window.electronAPI.getBillDetails(
            billData.bill_no
        );

    if(
        !details ||
        !details.bill ||
        !Array.isArray(details.items)
    ){

        await showNativeAlert(
            `Bill ${billData.bill_no} was saved successfully, but automatic printing could not be completed.\n\nPlease use Bill History → Reprint.`
        );

        return;

    }

    const persistedBillData = {
        ...details.bill,
        items: details.items
    };

    const result =
        await window.electronAPI.printBill(
            persistedBillData
        );

    if(result.success){

        await showNativeAlert(
            `Bill No.: ${billData.bill_no}\n\nPrinted Successfully.`,
        );

    }
    else{

        await showNativeAlert(result.error);

    }

}

async function saveCurrentBill(){

    saveBillBtn.disabled = true;
    printBillBtn.disabled = true;

    const now = new Date();

    const net =
    Number(
        document
            .getElementById("paymentNet")
            .innerText
            .replace(/[^0-9.-]/g, "")
    );

const discount =
    Number(
        document
            .getElementById("discountAmount")
            .innerText
            .replace(/[^0-9.-]/g, "")
    );

const gross =
    Number(
        document
            .getElementById("grossAmount")
            .innerText
            .replace(/[^0-9.-]/g, "")
    );

const gst =
    Number(
        document
            .getElementById("gstAmount")
            .innerText
            .replace(/[^0-9.-]/g, "")
    );

    const totalQty =
        billItems.reduce(
            (sum,item)=>sum+item.qty,
            0
        );

        const mobile =
    document.getElementById("customerMobile").value.trim();

if (mobile !== "" && mobile.length !== 10) {

    alert("Mobile Number must be exactly 10 digits.");

    document.getElementById("customerMobile").focus();

    saveBillBtn.disabled = false;
    printBillBtn.disabled = false;

    return null;

}

    const billData = {

        bill_no:
            document.getElementById("currentBillNo").innerText,

        bill_date:
            now.toLocaleDateString("en-CA"),

        bill_time:
    now.toLocaleTimeString(
        "en-IN",
        {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: true
        }
    ).toUpperCase(),

        customer_name:
            document.getElementById("customerName").value,

        customer_mobile:
            document.getElementById("customerMobile").value,

        customer_profile_id:
            document.getElementById("selectedCustomerProfileId")?.value || null,

        total_items:
            billItems.length,

        total_qty:
            totalQty,

        gross_amount:
    Math.round(gross),

discount_amount:
    Math.round(discount),

        taxable_amount:
            Math.round(net - gst),

        cgst_amount:
    Number((gst / 2).toFixed(2)),

sgst_amount:
    Number((gst / 2).toFixed(2)),

gst_amount:
    Number(gst.toFixed(2)),

        net_amount:
            Math.round(net),

        cash_amount:
            Number(
                document.getElementById("cashAmount").value
            ),

        upi_amount:
            Number(
                document.getElementById("upiAmount").value
            ),

        card_amount:
            Number(
                document.getElementById("cardAmount").value
            ),

            store_credit: appliedStoreCredit
    ? {
        store_credit_no:
            appliedStoreCredit.storeCreditNo,

        amount:
            Number(appliedStoreCredit.amount)
    }
    : null,

            gift_voucher_amount:
                Number(giftVoucherAppliedAmount) || 0,

            authorization: {
                ff: ffAuthorizationGrant,
                giftVoucher: giftVoucherAuthorizationGrant
            },

        items:
    billItems.map(item => {

        const gross =
            getSaleLineGross(item);

        const discountAmount =
            gross * item.discount / 100;

        const net =
            gross - discountAmount;

        return {

            ...item,

            gross_amount: gross,

            discount_amount: discountAmount,

            net_amount: Math.round(net)

        };

    })

    };

    const result =
        await window
            .electronAPI
            .saveBill(billData);

    if(result.success){

    alert("Bill Saved Successfully");

    billItems = [];

appliedStoreCredit = null;
ffAuthorizationGrant = null;

if (storeCreditBtn) {
    storeCreditBtn.textContent =
        "💳 STORE CREDIT";
}

giftVoucherAppliedAmount = 0;
giftVoucherAuthorizationGrant = null;

const giftVoucherAppliedAmountDisplay =
    document.getElementById(
        "giftVoucherAppliedAmount"
    );

if (giftVoucherAppliedAmountDisplay) {
    giftVoucherAppliedAmountDisplay.textContent =
        "₹0.00";
}

if (giftVoucherBtn) {
    giftVoucherBtn.classList.remove(
        "active"
    );
    giftVoucherBtn.textContent =
        giftVoucherBtn.dataset.defaultLabel || "GIFT VOUCHER";
}

availableStoreCredit = null;
availableStoreCreditLookupSequence += 1;

if (storeCreditAppliedAmount) {

    storeCreditAppliedAmount.innerText =
        "₹0.00";

}

    familyFriendsDiscountActive = false;

    ffPinVerified = false;

    if (familyFriendsBtn) {
        familyFriendsBtn.classList.remove("active");
    }

    renderBill();

    document.getElementById("customerName").value = "";

    document.getElementById("customerMobile").value = "";
    window.clearSelectedCustomerProfile?.();

    paymentScreen.style.display = "none";

    dashboardScreen.style.display = "block";

    resetScrollPosition();

    await loadDashboardSummary();

    loadNextBillNumber();
    return billData;
}
else{

    alert(result.error);
    calculatePayment();

    return null;

}

}

/* =====================================
   BACK BUTTON
===================================== */

const backBtn =
    document.getElementById("backBtn");

if (backBtn) {

    backBtn.addEventListener("click", async () => {

    if (billItems.length === 0){
    clearCurrentBill();

    newBillScreen.style.display = "none";

    dashboardScreen.style.display = "block";

    resetScrollPosition();

    loadDashboardSummary();

    return;

}

    const confirmDiscard = await showNativeConfirm(

        `Discard Current Bill?\n\n` +
        `This bill contains ${billItems.length} item(s).\n\n` +
        `All scanned items will be removed.`

    );

    if (!confirmDiscard){

        return;

    }

    clearCurrentBill();

    newBillScreen.style.display = "none";
    dashboardScreen.style.display = "block";
    resetScrollPosition();
    loadDashboardSummary();

});
}

/* =====================================
   IMPORT PRODUCTS
===================================== */
/*
const importProductsBtn =
    document.getElementById("importProductsBtn");

if (importProductsBtn) {

    importProductsBtn.addEventListener(
        "click",
        async () => {

            console.log(
                "Import Button Clicked"
            );

            const filePath =
                await window
                    .electronAPI
                    .selectExcelFile();

            if (!filePath) {
                return;
            }

const result =
    await window.electronAPI.importProducts(filePath);

if (result.success) {

    alert(
        `${result.count} Products Imported Successfully`
    );

} else {

    alert(result.error);

}

        }
    );

}

*/

/* =====================================
   GST CUSTOMER
===================================== */

const gstCustomer =
    document.getElementById("gstCustomer");

const gstFields =
    document.getElementById("gstFields");

if (gstCustomer && gstFields) {

    gstCustomer.addEventListener(
        "change",
        function () {

            gstFields.style.display =
                this.checked
                    ? "flex"
                    : "none";

        }
    );

}

/* =====================================
   BILL NUMBER
===================================== */

async function loadNextBillNumber() {

    try {

        const billNo =
            await window
                .electronAPI
                .getNextBillNumber();

        document.getElementById(
            "currentBillNo"
        ).innerText = billNo;

    }

    catch(err){

        console.error(err);

    }

}

/* =====================================
   PAYMENT BUTTON
===================================== */

const paymentBtn =
    document.getElementById("paymentBtn");

if (paymentBtn) {

paymentBtn.addEventListener("click", async () => {

    if (billItems.length === 0) {

        alert("Please select at least one product before proceeding.");

        return;

    }

    if (saleType === "SALE" && !(await revalidateCurrentBillProducts())) {
        return;
    }

const mobile =
    document.getElementById(
        "customerMobile"
    ).value.trim();

if (saleType === "RETURN") {

    if (!mobile) {

        alert(
            "Customer Mobile Number is mandatory for a return."
        );

        document.getElementById(
            "customerMobile"
        ).focus();

        return;

    }

    if (mobile.length !== 10) {

        alert(
            "Customer Mobile Number must be exactly 10 digits."
        );

        document.getElementById(
            "customerMobile"
        ).focus();

        return;

    }

} else if (
    mobile !== "" &&
    mobile.length !== 10
) {

    alert(
        "Mobile Number must be exactly 10 digits."
    );

    document.getElementById(
        "customerMobile"
    ).focus();

    return;

}

    /* =====================================
       RETURN → CREATE STORE CREDIT DIRECTLY
    ===================================== */

    if (saleType === "RETURN") {

        const originalBillNo =
            document.getElementById(
                "originalBillNo"
            ).value.trim();

        if (!originalBillNo) {

            alert(
                "Please load the original bill before processing the return."
            );

            return;

        }

        const activeReturnItems =
            billItems.filter(
                item => Number(item.qty || 0) > 0
            );

        if (activeReturnItems.length === 0) {

            alert(
                "Please enter a return quantity for at least one item."
            );

            return;

        }

        let dynamicMrpAuthorizationGrant = "";
        try {
            for (const item of activeReturnItems) {
                const options = await window.electronAPI.getDynamicMrpReturnCostOptions(item.original_bill_item_id);
                if (!options?.dynamicMrp) continue;
                if (!dynamicMrpAuthorizationGrant) {
                    dynamicMrpAuthorizationGrant = await requestOptionalManagerAuthorization("DYNAMIC_MRP_RETURN_COST");
                    if (!dynamicMrpAuthorizationGrant) return;
                }
                const selection = await chooseDynamicReturnCostLayers(options, Number(item.qty), item.product_name);
                if (!selection) return;
                item.mrpCostAllocations = selection;
            }
        } catch (error) {
            await showNativeAlert(error?.message || "Unable to prepare the return cost selection.");
            return;
        }

paymentBtn.disabled = true;
const returnReason = await showReturnReasonDialog();
if (!returnReason) {
    updateProceedToPaymentState();
    return;
}

const proceed =
    await showNativeConfirm(
        "RETURN CONFIRMATION\n\n" +
        "Please review the selected return quantities carefully.\n\n" +
        "This return will be processed against the original bill, and no further return or exchange can be made against this bill.\n\n" +
        "Press OK to continue or Cancel to review the return."
    );

if (!proceed) {
    updateProceedToPaymentState();
    return;
}

        try {

            paymentBtn.disabled = true;

const returnAmount =
    Math.round(
        activeReturnItems.reduce(
            (total, item) => {

                const gross =
                    Number(item.qty || 0) *
                    Number(item.mrp || 0);

                const discount =
                    Number(item.discount || 0);

                return total +
                    (
                        gross -
                        (gross * discount / 100)
                    );

            },
            0
        )
    );

            const returnNo =
                await window.electronAPI
                    .getNextReturnNumber();

            const result =
                await window.electronAPI.saveReturn({

                    return_no:
                        returnNo,

                    original_bill_no:
                        originalBillNo,

                    customer_name:
                        document.getElementById(
                            "customerName"
                        ).value.trim(),

                    customer_mobile:
                        mobile,

                    return_reason:
                        returnReason,

                    remarks:
                        "",

                    return_amount:
                        returnAmount,

                    dynamicMrpAuthorizationGrant,

                    items:
                        activeReturnItems.map(
                            item => {

                                const gross =
                                    Number(item.qty || 0) *
                                    Number(item.mrp || 0);

                                const discount =
                                    Number(item.discount || 0);

                                const returnValue =
                                    gross -
                                    (
                                        gross *
                                        discount /
                                        100
                                    );

                                return {

                                    product_id:
                                        item.product_id || null,

                                    barcode:
                                        item.barcode,

                                    product_name:
                                        item.product_name,

                                    original_bill_item_id:
                                        item.original_bill_item_id,

                                    quantity:
                                        Number(item.qty),

                                    mrpCostAllocations:
                                        Array.isArray(item.mrpCostAllocations) ? item.mrpCostAllocations : [],

                                    unit_value:
                                        Number(item.mrp || 0),

                                    return_value:
                                        returnValue,

                                    remarks:
                                        ""

                                };

                            }
                        )

                });

            if (!result || !result.success) {

                throw new Error(
                    result?.error ||
                    "Unable to save return."
                );

            }

let printResult = null;

try {

    printResult =
        await window.electronAPI.printStoreCredit({
            store_credit_no:
                result.store_credit_no,

            return_no:
                result.return_no,

            original_bill_no:
                originalBillNo,

            customer_name:
                document.getElementById(
                    "customerName"
                ).value.trim(),

            customer_mobile:
                mobile,

            amount:
                result.available_balance,

            issue_date:
                result.issue_date,

            valid_until:
                result.valid_until
        });

}
catch (printError) {

    console.error(
        "STORE CREDIT PRINT ERROR:",
        printError
    );

}

if (
    !printResult ||
    !printResult.success
) {

    alert(
        `Return processed successfully.\n\n` +
        `Store Credit: ${result.store_credit_no}\n` +
        `Valid Until: ${result.valid_until}\n\n` +
        `However, receipt printing failed.\n` +
        `The Store Credit has been created successfully and can be reprinted.`
    );

}
else {

    alert(
        `Return processed successfully.\n\n` +
        `Store Credit: ${result.store_credit_no}\n` +
        `Valid Until: ${result.valid_until}`
    );

}

clearCurrentBill();

        }

        catch (error) {

            console.error(
                "Return processing error:",
                error
            );

            alert(
                error.message ||
                "Unable to process return."
            );

        }

        finally {

            updateProceedToPaymentState();

        }

        return;

    }

    /* =====================================
       NORMAL SALE → PAYMENT SCREEN
    ===================================== */

    newBillScreen.style.display = "none";

    paymentScreen.style.display = "block";

    resetScrollPosition();

    document.getElementById("paymentBillNo").innerText =
    document.getElementById("currentBillNo").innerText;

    document.getElementById("cashAmount").value = 0;
    document.getElementById("upiAmount").value = 0;
    document.getElementById("cardAmount").value = 0;

    loadPaymentSummary();

    calculatePayment();

});

}

const paymentBackBtn =
    document.getElementById("paymentBackBtn");

if (paymentBackBtn) {

    paymentBackBtn.addEventListener("click", async () => {

const currentPayable =
    getExactBillPayable();

if (
    appliedStoreCredit &&
    paymentValueToPaise(appliedStoreCredit.amount) >
        paymentValueToPaise(currentPayable)
) {

    appliedStoreCredit = null;

    if (storeCreditBtn) {
        storeCreditBtn.textContent =
            "💳 STORE CREDIT";
    }

    if (storeCreditAppliedAmount) {

        storeCreditAppliedAmount.innerText =
            "₹0.00";

    }

}

        paymentScreen.style.display = "none";

        newBillScreen.style.display = "block";

        await revalidateCurrentBillProducts();

        resetScrollPosition();

    });

}

/* =====================================
   BILL HISTORY
===================================== */

const billHistoryBtn =
    document.getElementById("billHistoryBtn");

const historyBackBtn =
    document.getElementById("historyBackBtn");

if (historyBackBtn) {

    historyBackBtn.addEventListener(
        "click",
        () => {

        document.getElementById("billSearch").value = "";
        billHistoryKeyword = "";
        billHistoryPage = 1;

renderBillHistory(allBills);

billHistoryScreen.style.display = "none";

dashboardScreen.style.display = "block";

resetScrollPosition();

loadDashboardSummary();
        }
    );

}

const viewBillBackBtn =
    document.getElementById("viewBillBackBtn");

if (viewBillBackBtn) {

    viewBillBackBtn.addEventListener("click", () => {

        document.getElementById("viewBillScreen").style.display = "none";
        if (billDetailsReturnContext?.type === "customer-profile") {
            customersScreen.style.display = "block";
            window.restoreCustomerProfileContext?.(billDetailsReturnContext.customerId, billDetailsReturnContext.historyPage);
            billDetailsReturnContext = { type: "history" };
            return;
        }

        billHistoryScreen.style.display = "block";
        resetScrollPosition();

    });

}

const viewStoreCreditBackBtn =
    document.getElementById(
        "viewStoreCreditBackBtn"
    );

if (viewStoreCreditBackBtn) {

    viewStoreCreditBackBtn.addEventListener(
        "click",
        () => {

            document.getElementById(
                "viewStoreCreditScreen"
            ).style.display = "none";

            billHistoryScreen.style.display =
                "block";

            resetScrollPosition();

        }
    );

}

const reprintStoreCreditBtn =
    document.getElementById(
        "reprintStoreCreditBtn"
    );

if (reprintStoreCreditBtn) {

    reprintStoreCreditBtn.addEventListener(
        "click",
        async () => {

            const storeCreditNo =
                reprintStoreCreditBtn.dataset
                    .storeCreditNo;

            if (!storeCreditNo) {

                alert(
                    "Store Credit number is missing."
                );

                return;

            }

            await reprintStoreCredit(
                storeCreditNo
            );

        }
    );

}

if (billHistoryBtn) {

    billHistoryBtn.addEventListener("click", async () => {

        if (!(await guardBusyOperation())) {

            return;

        }

        hideAllScreens();

        billHistoryScreen.style.display = "block";

        billHistoryKeyword = "";
        billHistoryPage = 1;
        document.getElementById("billSearch").value = "";

        await loadBills();

    });

}

function openSettingsPage(title, html){

    settingsScreen.style.display = "none";

    settingsPage.style.display = "block";

    resetScrollPosition();

}

/* =====================================
   DATE & TIME
===================================== */

function updateDateTime() {

    const now = new Date();

    const currentDate =
        document.getElementById("currentDate");

    const currentTime =
        document.getElementById("currentTime");

    const billDate =
        document.getElementById("billDate");

    if (currentDate) {

        currentDate.innerText =
            now.toLocaleDateString(
                "en-IN",
                {
                    timeZone: "Asia/Kolkata",
                    weekday: "short",
                    day: "2-digit",
                    month: "short",
                    year: "numeric"
                }
            );

    }

    if (currentTime) {

        currentTime.innerText =
    now.toLocaleTimeString(
        "en-IN",
        {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: true
        }
    ).toUpperCase();

    }

    if (billDate) {

        billDate.innerText =
            now.toLocaleDateString(
                "en-IN",
                {
                    timeZone: "Asia/Kolkata",
                    day: "2-digit",
                    month: "short",
                    year: "numeric"
                }
            );

    }

}

updateDateTime();

setInterval(updateDateTime, 1000);

function formatTime(time){

    return new Date(
        "2000-01-01 " + time
    ).toLocaleTimeString(
        "en-IN",
        {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true
        }
    ).toUpperCase();

}

/* =====================================
   BILL ITEMS
===================================== */

let billItems = [];

let allBills = [];
const BILL_HISTORY_PAGE_SIZE = 100;
let billHistoryPage = 1;
let billHistoryKeyword = "";
let billHistoryTotalCount = 0;
let billHistoryTotalPages = 1;

let currentViewedBill = null;
let billDetailsReturnContext = { type: "history" };

let ffPinVerified = false;

let giftVoucherAppliedAmount = 0;

let ffAuthorizationGrant = null;
let managerAuthorizationPending = false;
let giftVoucherAuthorizationGrant = null;

let productNotFoundOpen = false;

let saleType = "SALE";

let familyFriendsDiscountActive = false;

let cartProductValidationBlocked = false;

function formatGstRate(value) {
    const rate = Number(value);
    return Number.isFinite(rate) ? `${rate}%` : "0%";
}

function updateProceedToPaymentState() {
    if (paymentBtn) {
        paymentBtn.disabled = cartProductValidationBlocked || billItems.length === 0;
    }
}

function setCartProductValidationBlocked(blocked) {
    cartProductValidationBlocked = Boolean(blocked);
    updateProceedToPaymentState();
}

updateProceedToPaymentState();

async function revalidateCurrentBillProducts() {
    if (saleType !== "SALE" || billItems.length === 0) {
        setCartProductValidationBlocked(false);
        return true;
    }

    const refreshedItems = [];
    const problems = [];

    for (const item of billItems) {
        let product;
        try {
            product = await window.electronAPI.getProduct(item.barcode);
        }
        catch (error) {
            console.error("Cart Product Master Revalidation Error:", error);
            problems.push(`${item.barcode}: Product Master lookup failed. Retry before payment.`);
            continue;
        }

        if (!product) {
            problems.push(`${item.barcode}: Product no longer exists in Product Master.`);
            continue;
        }

        if (Number(product.active) !== 1) {
            problems.push(`${item.barcode}: Product is inactive in Product Master.`);
            continue;
        }

        if ((Number(item.variable_value) === 1) !== (Number(product.variable_value) === 1)) {
            problems.push(`${item.barcode}: Variable Value setting changed in Product Master. Remove and rescan this line before payment.`);
            continue;
        }

        let mrp = Number(product.mrp);
        if (item.mrp_bucket_id != null) {
            let mrpOptions;
            try {
                mrpOptions = await window.electronAPI.getDynamicMrpBillingOptions(product.barcode);
            }
            catch (error) {
                console.error("Cart MRP Revalidation Error:", error);
                problems.push(`${item.barcode}: Could not verify the selected MRP stock. Retry before payment.`);
                continue;
            }

            if (mrpOptions.requiresReconciliation) {
                problems.push(`${item.barcode}: Complete Physical MRP Count before billing this product.`);
                continue;
            }

            const bucket = mrpOptions.choices.find(choice => choice.id === Number(item.mrp_bucket_id));
            if (!bucket || bucket.available < Number(item.qty)) {
                problems.push(`${item.barcode}: Insufficient stock at the selected MRP. Remove and rescan this line before payment.`);
                continue;
            }
            mrp = bucket.mrp;
        }

        const hasAuthorizedFfDiscount =
            item.ff_discount !== null && item.ff_discount !== undefined;

        refreshedItems.push({
            ...item,
            brand: product.brand,
            category: product.category,
            product_name: product.product_name,
            size: product.size,
            colour: product.colour,
            mrp,
            variable_value: Number(product.variable_value) === 1 ? 1 : 0,
            master_discount: Number(product.discount || 0),
            gst_rate: Number(product.gst_rate || 0),
            discount: hasAuthorizedFfDiscount
                ? Number(item.ff_discount)
                : Number(product.discount || 0)
        });
    }

    if (problems.length > 0) {
        setCartProductValidationBlocked(true);
        renderBill();
        await window.electronAPI.showMessageBox({
            type: "error",
            title: "Cart Requires Product Master Attention",
            message: "Payment is blocked until every cart product is resolved.",
            detail: problems.join("\n")
        });
        return false;
    }

    billItems = refreshedItems;
    setCartProductValidationBlocked(false);
    renderBill();
    loadPaymentSummary();
    calculatePayment();
    return true;
}

window.revalidateCurrentBillProducts = revalidateCurrentBillProducts;

const barcodeInput =
    document.getElementById(
        "barcodeInput"
    );

const customerName =
    document.getElementById("customerName");

const customerMobile =
    document.getElementById("customerMobile");

const saleReturnType =
    document.getElementById("saleTypeDropdown");

const familyFriendsBtn =
    document.getElementById("familyFriendsBtn");

const giftVoucherBtn =
    document.getElementById("giftVoucherBtn");

if (giftVoucherBtn && !giftVoucherBtn.dataset.defaultLabel) {
    giftVoucherBtn.dataset.defaultLabel = giftVoucherBtn.textContent;
}

function applyBillingMode(mode) {

    saleType = mode;

    if (saleReturnType) {

        saleReturnType.value = mode;

    }

    const newBillScreen =
        document.getElementById(
            "newBillScreen"
        );

    if (newBillScreen) {

        newBillScreen.classList.toggle(
            "return-mode",
            mode === "RETURN"
        );

    }


    const returnLookupPanel =
        document.getElementById(
            "returnLookupPanel"
        );

    if (returnLookupPanel) {

        returnLookupPanel.style.display =
            mode === "RETURN"
                ? "block"
                : "none";

    }


    const billingPageTitle =
        newBillScreen
            ? newBillScreen.querySelector(
                ".billing-page-title"
            )
            : null;

    if (billingPageTitle) {

        billingPageTitle.innerText =
            mode === "RETURN"
                ? "RETURN / EXCHANGE"
                : "NEW BILL";

    }


    const originalBillNo =
        document.getElementById(
            "originalBillNo"
        );

    if (
        mode === "RETURN" &&
        originalBillNo
    ) {

        setTimeout(() => {

            originalBillNo.focus();

        }, 100);

    }

}

if (saleReturnType) {

    saleReturnType.addEventListener(
        "change",
        async () => {

            const requestedMode =
                saleReturnType.value;

            if (requestedMode === saleType) {

                return;

            }

            if (billItems.length > 0) {

                const confirmed =
                    await showNativeConfirm(
                        `Switching to ${requestedMode} mode will discard the current bill items.\n\nContinue?`
                    );

                if (!confirmed) {

                    saleReturnType.value =
                        saleType;

                    return;

                }

                billItems = [];

            }

            // Clear customer details
            document.getElementById("customerName").value = "";
            document.getElementById("customerMobile").value = "";
            window.clearSelectedCustomerProfile?.();

            // Clear return lookup details
            const originalBillNo =
                document.getElementById("originalBillNo");

            const returnBillStatus =
                document.getElementById("returnBillStatus");

            if (originalBillNo) {
                originalBillNo.value = "";
            }

            if (returnBillStatus) {
                returnBillStatus.innerText = "";
            }

            applyBillingMode(
                requestedMode
            );

            renderBill();

        }
    );

}

/* =====================================
   RETURN BILL LOOKUP
===================================== */

const originalBillNo =
    document.getElementById("originalBillNo");

const loadReturnBillBtn =
    document.getElementById("loadReturnBillBtn");

const returnBillStatus =
    document.getElementById("returnBillStatus");


if (loadReturnBillBtn) {

    loadReturnBillBtn.addEventListener(
        "click",
        async () => {

            const billNo =
                originalBillNo.value.trim().toUpperCase();

            if (!billNo) {

                returnBillStatus.innerText =
                    "Enter the original bill number.";

                return;

            }


            loadReturnBillBtn.disabled = true;

            returnBillStatus.innerText =
                "Loading bill...";


            try {

                const result =
                    await window.electronAPI.getBillForReturn(
                        billNo
                    );


if (!result) {

    returnBillStatus.innerText =
        "Original bill not found.";

    return;

}

if (result.alreadyReturned) {

    billItems = [];

    renderBill();

    const returnedOn =
        result.returned_at
            ? new Date(
                result.returned_at
            ).toLocaleDateString("en-IN")
            : "-";

    alert(
        "RETURN COMPLETED / FURTHER RETURNS NOT ALLOWED\n\n" +
        "Bill No.: " + billNo + "\n" +
        "Return No.: " + result.return_no + "\n" +
        "Returned On: " + returnedOn + "\n\n" +
        "A return has already been processed against this bill. " +
        "No further return or exchange can be generated against this bill."
    );

    returnBillStatus.innerText =
        "RETURN ALREADY COMPLETED. Further returns are not allowed.";

    return;
}

if (!result.bill) {

    returnBillStatus.innerText =
        "Original bill not found.";

    return;

}


                document.getElementById(
                    "customerName"
                ).value =
                    result.bill.customer_name || "";

                document.getElementById(
                    "customerMobile"
                ).value =
                    result.bill.customer_mobile || "";

                billItems = result.items
                    .map((item) => {

                        const remainingQty =
                            Number(item.qty || 0) -
                            Number(
                                item.already_returned_qty || 0
                            );

                        if (remainingQty <= 0) {
                            return null;
                        }

return {
    ...item,

    original_qty:
        Number(item.qty || 0),

    already_returned_qty:
        Number(
            item.already_returned_qty || 0
        ),

    available_qty:
        remainingQty,

    qty: 0,

    mrp:
        Number(item.mrp || 0),

    discount:
        Number(
            item.discount_percent || 0
        ),

    discount_percent:
        Number(
            item.discount_percent || 0
        ),

    discount_amount:
        Number(
            item.discount_amount || 0
        ),

    original_bill_item_id:
        item.id
};

                    })
                    .filter((item) => item !== null);

                renderBill();

                returnBillStatus.innerText =
                    `Bill ${result.bill.bill_no} loaded successfully. ${billItems.length} item(s) available for return.`;

            }

            catch (error) {

                console.error(
                    "RETURN BILL LOOKUP ERROR:",
                    error
                );

                returnBillStatus.innerText =
                    "Unable to load the original bill.";

            }

            finally {

                loadReturnBillBtn.disabled = false;

            }

        }
    );

}

if (originalBillNo) {

    originalBillNo.addEventListener(
        "keydown",
        (event) => {

            if (event.key === "Enter") {

                event.preventDefault();

                if (loadReturnBillBtn) {

                    loadReturnBillBtn.click();

                }

            }

        }
    );

}

const giftVoucherDialog =
    document.getElementById(
        "giftVoucherDialog"
    );

const giftVoucherAmountInput =
    document.getElementById(
        "giftVoucherAmountInput"
    );

const giftVoucherBillValue =
    document.getElementById(
        "giftVoucherBillValue"
    );

const giftVoucherRemainingValue =
    document.getElementById(
        "giftVoucherRemainingValue"
    );

const giftVoucherError =
    document.getElementById(
        "giftVoucherError"
    );

const giftVoucherCancelBtn =
    document.getElementById(
        "giftVoucherCancelBtn"
    );

const giftVoucherApplyBtn =
    document.getElementById(
        "giftVoucherApplyBtn"
    );

if (familyFriendsBtn) {

    familyFriendsBtn.addEventListener(
        "click",
        async () => {

            /*
             * If F&F is already active for this bill,
             * switch it OFF and restore original discounts.
             */
            if (familyFriendsDiscountActive) {

                familyFriendsDiscountActive = false;

                ffPinVerified = false;

                familyFriendsBtn.classList.remove(
                    "active"
                );

                removeFamilyFriendsDiscount();

                return;

            }


            /*
             * Do not allow F&F without scanned products.
             */
            if (!billItems.length) {

                alert(
                    "Please add at least one product before applying Family & Friends Discount."
                );

                return;

            }
            if (managerAuthorizationPending) return;
            managerAuthorizationPending = true;
            try {
                const grant = await requestOptionalManagerAuthorization("FF");
                if (grant === null) return;
                ffAuthorizationGrant = grant;
                ffPinVerified = true;
                openFamilyFriendsDiscountDialog();
            } finally {
                managerAuthorizationPending = false;
            }

        }
    );

}


/* =====================================
   GIFT VOUCHER PIN AUTHORIZATION
===================================== */

if (giftVoucherBtn) {

    giftVoucherBtn.addEventListener(
        "click",
        async () => {

            if (giftVoucherAppliedAmount > 0) {
                giftVoucherAppliedAmount = 0;
                giftVoucherAuthorizationGrant = null;

                const giftVoucherAppliedAmountDisplay =
                    document.getElementById("giftVoucherAppliedAmount");
                if (giftVoucherAppliedAmountDisplay) {
                    giftVoucherAppliedAmountDisplay.textContent = "₹0.00";
                }

                giftVoucherBtn.classList.remove("active");
                giftVoucherBtn.textContent =
                    giftVoucherBtn.dataset.defaultLabel || "GIFT VOUCHER";
                if (giftVoucherDialog) {
                    giftVoucherDialog.style.display = "none";
                }

                renderBill();
                loadPaymentSummary();
                calculatePayment();
                return;
            }

            /*
             * Do not allow Gift Voucher
             * without billed products.
             */
            if (!billItems.length) {

                alert(
                    "Please add at least one product before applying a Gift Voucher."
                );

                return;

            }


            if (managerAuthorizationPending) return;
            managerAuthorizationPending = true;
            try {
                const grant = await requestOptionalManagerAuthorization("GIFT_VOUCHER");
                if (grant === null) return;
                giftVoucherAuthorizationGrant = grant;
                openGiftVoucherDialog();
            } finally {
                managerAuthorizationPending = false;
            }

        }
    );

}

function openGiftVoucherDialog() {

    /*
     * Safety check.
     */
    if (
        !giftVoucherDialog ||
        !giftVoucherAmountInput
    ) {

        return;

    }


    /*
     * Calculate current bill value.
     */
    const billValue =
        billItems.reduce(
            (total, item) => {

                const gross = getSaleLineGross(item);

                const discount =
                    Number(item.discount || 0);

                const itemValue = gross * (1 - discount / 100);

                return total + itemValue;

            },
            0
        );


    /*
     * Show bill value.
     */
    if (giftVoucherBillValue) {

        giftVoucherBillValue.textContent =
            `₹${billValue.toFixed(2)}`;

    }


    /*
     * Load existing applied amount, if any.
     */
    giftVoucherAmountInput.value =
        giftVoucherAppliedAmount > 0
            ? giftVoucherAppliedAmount.toFixed(2)
            : "";


    /*
     * Calculate remaining amount.
     */
    const remainingAmount =
        Math.max(
            0,
            billValue -
            giftVoucherAppliedAmount
        );

    if (giftVoucherRemainingValue) {

        giftVoucherRemainingValue.textContent =
            `₹${remainingAmount.toFixed(2)}`;

    }


    /*
     * Clear previous error.
     */
    if (giftVoucherError) {

        giftVoucherError.innerText = "";

    }


    /*
     * Open popup.
     */
    giftVoucherDialog.style.display =
        "flex";


    /*
     * Focus amount input.
     */
    setTimeout(() => {

        giftVoucherAmountInput.focus();

        giftVoucherAmountInput.select();

    }, 50);

}

/* =====================================
   GIFT VOUCHER LIVE AMOUNT PREVIEW
===================================== */

if (giftVoucherAmountInput) {

    giftVoucherAmountInput.addEventListener(
        "input",
        () => {

            const billValue =
                billItems.reduce(
                    (total, item) => {

                        const gross = getSaleLineGross(item);

                        const discount =
                            Number(
                                item.discount || 0
                            );

                        const itemValue = gross * (1 - discount / 100);

                        return total + itemValue;

                    },
                    0
                );


            let enteredAmount =
                Number(
                    giftVoucherAmountInput.value || 0
                );


            if (
                !Number.isFinite(
                    enteredAmount
                ) ||
                enteredAmount < 0
            ) {

                enteredAmount = 0;

            }


            const remainingAmount =
                Math.max(
                    0,
                    billValue -
                    enteredAmount
                );


            if (giftVoucherRemainingValue) {

                giftVoucherRemainingValue.textContent =
                    `₹${remainingAmount.toFixed(2)}`;

            }


            if (giftVoucherError) {

                giftVoucherError.innerText = "";

            }

        }
    );

}

/* =====================================
   GIFT VOUCHER CANCEL
===================================== */

if (giftVoucherCancelBtn) {

    giftVoucherCancelBtn.addEventListener(
        "click",
        () => {

            giftVoucherAmountInput.value = "";
            giftVoucherAuthorizationGrant = null;

            if (giftVoucherError) {

                giftVoucherError.innerText = "";

            }

            giftVoucherDialog.style.display =
                "none";

        }
    );

}

if (giftVoucherDialog) {

    giftVoucherDialog.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;

        event.preventDefault();
        event.stopPropagation();
        giftVoucherCancelBtn?.click();
    });

}


/* =====================================
   APPLY GIFT VOUCHER
===================================== */

if (giftVoucherApplyBtn) {

    giftVoucherApplyBtn.addEventListener(
        "click",
        () => {

            /*
             * Calculate current bill value.
             */
            const billValue =
                billItems.reduce(
                    (total, item) => {

                        const gross = getSaleLineGross(item);

                        const discount =
                            Number(
                                item.discount || 0
                            );

                        const itemValue = gross * (1 - discount / 100);

                        return total + itemValue;

                    },
                    0
                );


            const enteredAmount =
                Number(
                    giftVoucherAmountInput.value
                );


            /*
             * Validate amount.
             */
            if (
                !Number.isFinite(
                    enteredAmount
                ) ||
                enteredAmount <= 0
            ) {

                giftVoucherError.innerText =
                    "Enter a valid Gift Voucher amount.";

                giftVoucherAmountInput.focus();

                return;

            }


            /*
             * GV cannot exceed bill value.
             */
            if (enteredAmount > billValue) {

                giftVoucherError.innerText =
                    "Gift Voucher amount cannot exceed the bill value.";

                giftVoucherAmountInput.focus();

                return;

            }


            /*
             * Apply Gift Voucher amount.
             */
            giftVoucherAppliedAmount =
                Number(
                    enteredAmount.toFixed(2)
                );


            /*
             * Update existing GV display.
             */
            const giftVoucherAppliedAmountDisplay =
                document.getElementById(
                    "giftVoucherAppliedAmount"
                );

            if (
                giftVoucherAppliedAmountDisplay
            ) {

                giftVoucherAppliedAmountDisplay.textContent =
                    `₹${giftVoucherAppliedAmount.toFixed(2)}`;

            }


            /*
             * Mark button as active.
             */
            if (giftVoucherBtn) {

                giftVoucherBtn.classList.add(
                    "active"
                );
                giftVoucherBtn.dataset.defaultLabel =
                    giftVoucherBtn.dataset.defaultLabel ||
                    giftVoucherBtn.textContent;
                giftVoucherBtn.textContent =
                    "REMOVE GIFT VOUCHER";

            }


            /*
             * Close popup.
             */
            giftVoucherError.innerText = "";

            giftVoucherDialog.style.display =
                "none";


            /*
             * Refresh bill and payment calculations.
             */
            renderBill();

            loadPaymentSummary();

            calculatePayment();

        }
    );

}

const ffDiscountDialog =
    document.getElementById("ffDiscountDialog");

const ffDiscountError =
    document.getElementById("ffDiscountError");

const ffDiscountCancelBtn =
    document.getElementById("ffDiscountCancelBtn");

const ffDiscountApplyBtn =
    document.getElementById("ffDiscountApplyBtn");

const ffDiscountTableBody =
    document.getElementById(
        "ffDiscountTableBody"
    );

function escapeHtml(value) {

    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

}

function openFamilyFriendsDiscountDialog() {

    if (!ffDiscountTableBody) {
        return;
    }


    /*
     * Clear previous popup rows.
     */
    ffDiscountTableBody.innerHTML = "";


    /*
     * Add every currently billed item.
     */
    billItems.forEach((item, index) => {

        const productName =
            String(
                item.product_name || ""
            );

        const size =
            String(
                item.size || "-"
            );

        const brand =
            String(
                item.brand || "Other"
            );

        const qty =
            Number(
                item.qty || 0
            );

        const lineGross = getSaleLineGross(item);

        const currentDiscount =
            Number(
                item.master_discount || 0
            );

        const currentFinalDiscount =
            Number(
                item.discount || 0
            );

        const netAmount = lineGross * (1 - currentFinalDiscount / 100);


        const row =
            document.createElement("tr");


row.innerHTML = `

    <td>
        ${escapeHtml(productName)}
    </td>

    <td>
        ${escapeHtml(size)}
    </td>

    <td>
        ${escapeHtml(brand)}
    </td>

    <td class="ff-center-cell">
        ${qty}
    </td>

    <td class="ff-money-cell">
        ₹${(Number(item.variable_value) === 1 ? lineGross : Number(item.mrp || 0)).toFixed(2)}
    </td>

    <td class="ff-center-cell">
        ${currentDiscount}%
    </td>

    <td class="ff-discount-input-cell">

        <input
            type="number"
            class="ff-final-discount-input"
            data-index="${index}"
            min="0"
            max="30"
            step="1"
            value="${currentFinalDiscount}"
        >

        <span class="ff-percent-symbol">
            %
        </span>

    </td>

    <td
        class="ff-money-cell ff-net-preview"
        data-net-index="${index}"
    >
        ₹${netAmount.toFixed(2)}
    </td>

`;


        ffDiscountTableBody.appendChild(
            row
        );

        const discountInput =
    row.querySelector(
        ".ff-final-discount-input"
    );


const netPreview =
    row.querySelector(
        ".ff-net-preview"
    );


if (
    discountInput &&
    netPreview
) {

    discountInput.addEventListener(
        "input",
        function () {

            let finalDiscount =
                Number(
                    this.value
                );


            /*
             * Prevent invalid values
             * from affecting preview.
             */
            if (
                !Number.isFinite(
                    finalDiscount
                )
            ) {

                finalDiscount = 0;

            }


            /*
             * Keep preview calculation
             * within allowed F&F range.
             */
            finalDiscount =
                Math.max(
                    0,
                    Math.min(
                        30,
                        finalDiscount
                    )
                );


            /*
             * Calculate item Net using
             * F&F Final Discount.
             */
            const updatedNet = lineGross * (1 - finalDiscount / 100);


            netPreview.textContent =
                `₹${updatedNet.toFixed(2)}`;

        }
    );

}

    });


    /*
     * Clear previous error.
     */
    ffDiscountError.innerText = "";


    /*
     * Open dialog.
     */
    ffDiscountDialog.style.display =
        "flex";


    /*
     * Focus first discount field.
     */
    setTimeout(() => {

        const firstInput =
            document.querySelector(
                ".ff-final-discount-input"
            );

        if (firstInput) {

            firstInput.focus();

            firstInput.select();

        }

    }, 100);

}

if (ffDiscountCancelBtn) {

    ffDiscountCancelBtn.addEventListener(
        "click",
        () => {

            /*
             * Cancel means no changes.
             */
            ffDiscountDialog.style.display =
                "none";


            ffPinVerified = false;

            ffDiscountError.innerText = "";

        }
    );

}




function applyFamilyFriendsDiscountsFromDialog() {

    const inputs =
        document.querySelectorAll(
            ".ff-final-discount-input"
        );


    /*
     * Validate all discounts first.
     */
    for (const input of inputs) {

        const finalDiscount =
            Number(
                input.value
            );


        if (
            !Number.isFinite(
                finalDiscount
            ) ||
            finalDiscount < 0 ||
            finalDiscount > 30
        ) {

            ffDiscountError.innerText =
                "F&F Final Discount must be between 0% and 30%.";

            input.focus();

            return;
        }

    }


    /*
     * Apply item-wise FINAL discount.
     *
     * IMPORTANT:
     * F&F discount overrides the Product Master
     * discount.
     *
     * It NEVER stacks with it.
     */
    inputs.forEach(input => {

        const index =
            Number(
                input.dataset.index
            );


        const finalDiscount =
            Number(
                input.value
            );


        if (!billItems[index]) {
            return;
        }


        billItems[index].ff_discount =
            finalDiscount;


        billItems[index].discount =
            finalDiscount;

    });


    /*
     * Mark F&F active.
     */
    familyFriendsDiscountActive =
        true;


    ffPinVerified =
        true;


    /*
     * Update button state.
     */
    if (familyFriendsBtn) {

        familyFriendsBtn.classList.add(
            "active"
        );

    }


    /*
     * Close popup.
     */
    ffDiscountError.innerText =
        "";


    ffDiscountDialog.style.display =
        "none";


    /*
     * Refresh billing calculations.
     */
    renderBill();

    loadPaymentSummary();

    calculatePayment();

}

/* APPLY F&F DISCOUNTS */

if (ffDiscountApplyBtn) {

    ffDiscountApplyBtn.addEventListener(
        "click",
        applyFamilyFriendsDiscountsFromDialog
    );

}


function removeFamilyFriendsDiscount() {

    billItems.forEach(item => {

        item.ff_discount = null;

        item.discount =
            Number(item.master_discount || 0);

    });

    renderBill();

    loadPaymentSummary();

    calculatePayment();

}

if (customerName) {

    customerName.addEventListener("input", function () {

        this.value = this.value
            .replace(/[^A-Za-z.' ]/g, "")
            .replace(/\s+/g, " ")
            .replace(/^\s/, "");

    });

}

if (customerMobile) {

    customerMobile.addEventListener(
        "input",
        async function () {

            this.value = this.value
                .replace(/\D/g, "")
                .slice(0, 10);

            const mobile =
                this.value.trim();
            const lookupSequence = ++availableStoreCreditLookupSequence;

availableStoreCredit = null;

updateStoreCreditAvailabilityCard();
window.updateNewBillCustomerStoreCredit?.(mobile, null);

if (mobile.length !== 10) {

    return;

}

            try {

                const storeCredit =
                    await window.electronAPI
                        .getAvailableStoreCreditByMobile(
                            mobile
                        );

if (lookupSequence !== availableStoreCreditLookupSequence || customerMobile.value.trim() !== mobile) {
    return;
}

if (!storeCredit) {

    updateStoreCreditAvailabilityCard();
    window.updateNewBillCustomerStoreCredit?.(mobile, null);

    return;

}

availableStoreCredit =
    storeCredit;

updateStoreCreditAvailabilityCard();
window.updateNewBillCustomerStoreCredit?.(mobile, storeCredit);

            }
catch (error) {

    if (lookupSequence !== availableStoreCreditLookupSequence || customerMobile.value.trim() !== mobile) {
        return;
    }

    availableStoreCredit = null;

    updateStoreCreditAvailabilityCard();
    window.updateNewBillCustomerStoreCredit?.(mobile, null);

    console.error(
        "Available Store Credit lookup failed:",
        error
    );

}

        }
    );

}

if (barcodeInput) {

    barcodeInput.addEventListener(
        "keypress",
        async (event) => {

            if (event.key !== "Enter") {
                return;
            }

            if (productNotFoundOpen) {
                return;
            }

            const scannedBarcode = barcodeInput.value;

            if (/[\u0000-\u001F\u007F-\u009F]/.test(scannedBarcode)) {
                return;
            }

            const barcode = scannedBarcode.trim();

            if (!barcode) {
                return;
            }

            const product =
                await window
                    .electronAPI
                    .getProduct(barcode);


if (!product) {

    barcodeInput.value = "";

    showProductNotFoundDialog(
        barcode
    );

    return;

}


            if (Number(product.variable_value) === 1) {
                const existingItem = billItems.find(item => item.barcode === product.barcode);
                const entry = await showVariableValueDialog(product, existingItem);
                if (entry) {
                    applyVariableValueEntry(product, entry, existingItem);
                }
            }
            else {
                try {
                    const mrpOptions = await window.electronAPI.getDynamicMrpBillingOptions(product.barcode, billItems);
                    if (mrpOptions?.mode === "DYNAMIC_MRP") {
                        if (mrpOptions.blockedReason === "MRP_RECONCILIATION_REQUIRED") {
                            await showDynamicMrpReconciliationDrawer(product, mrpOptions);
                        } else if (mrpOptions.action === "SELECT_MRP") {
                            await showDynamicMrpDrawer(product, mrpOptions.choices);
                        } else if (mrpOptions.action === "ADD_DIRECTLY") {
                            const bucket = mrpOptions.choices[0];
                            addProductToBill({ ...product, current_stock: bucket.available }, bucket);
                        } else {
                            await showNativeAlert("There is no available stock for this barcode.");
                        }
                    } else {
                        addProductToBill(product);
                    }
                } catch (error) {
                    console.error("Dynamic MRP billing lookup failed", error);
                    await showNativeAlert("Unable to verify MRP stock. Please ask a Manager before continuing.");
                }
            }

barcodeInput.value = "";

requestAnimationFrame(() => {

    barcodeInput.focus();

    barcodeInput.select();

});

}
);

}
function getSaleLineGross(item) {
    if (Number(item && item.variable_value) === 1) {
        return Number(item.gross_amount);
    }
    return Number(item && item.qty || 0) * Number(item && item.mrp || 0);
}

function validateVariableValueEntry(quantityValue, amountValue, availableStock) {
    const quantityText = String(quantityValue ?? "").trim();
    const amountText = String(amountValue ?? "").trim();
    const quantity = Number(quantityText);
    const grossAmount = Number(amountText);
    const stock = Number(availableStock);

    if (!/^\d+$/.test(quantityText) || !Number.isSafeInteger(quantity) || quantity < 1) {
        return {
            field: "quantity",
            error: "Enter a whole-number Quantity from 1 to 99."
        };
    }
    if (quantity > stock) {
        return {
            field: "quantity",
            error: `Insufficient stock. Available stock: ${stock}.`
        };
    }
    if (quantity > 99) {
        return {
            field: "quantity",
            error: "Maximum Quantity is 99."
        };
    }
    if (!/^\d+$/.test(amountText) || !Number.isSafeInteger(grossAmount) || grossAmount < 1 || grossAmount > 9999) {
        return {
            field: "amount",
            error: "Enter a whole-rupee Total Amount from ₹1 to ₹9,999."
        };
    }
    return { quantity, gross_amount: grossAmount };
}

function showVariableValueDialog(product, existingItem) {
    const dialog = document.getElementById("variableValueDialog");
    const qtyInput = document.getElementById("variableValueQuantity");
    const amountInput = document.getElementById("variableValueAmount");
    const productName = document.getElementById("variableValueProductName");
    const availableStockNode = document.getElementById("variableValueAvailableStock");
    const errorNode = document.getElementById("variableValueError");
    const availableStock = Number(product.current_stock ?? product.opening_stock ?? 0);

    productName.textContent = product.product_name || "Product";
    availableStockNode.textContent = `Available stock: ${availableStock}`;
    qtyInput.value = existingItem ? String(existingItem.qty) : "";
    amountInput.value = existingItem ? String(existingItem.gross_amount) : "";
    errorNode.textContent = "";
    dialog.style.display = "flex";

    return new Promise(resolve => {
        let settled = false;
        const submitButton = document.getElementById("variableValueConfirmBtn");
        const cancelButton = document.getElementById("variableValueCancelBtn");
        const finish = value => {
            if (settled) return;
            settled = true;
            dialog.style.display = "none";
            submitButton.removeEventListener("click", confirm);
            cancelButton.removeEventListener("click", cancel);
            dialog.removeEventListener("keydown", keyHandler);
            resolve(value);
        };
        const cancel = () => finish(null);
        const showValidationError = result => {
            errorNode.textContent = result.error;
            const invalidInput = result.field === "quantity" ? qtyInput : amountInput;
            invalidInput.focus();
            invalidInput.select();
        };
        const confirm = () => {
            const result = validateVariableValueEntry(qtyInput.value, amountInput.value, availableStock);
            if (result.error) {
                showValidationError(result);
                return;
            }
            finish(result);
        };
        const keyHandler = event => {
            if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                cancel();
            }
            else if (event.key === "Enter") {
                event.preventDefault();
                if (event.target === qtyInput) {
                    const quantityResult = validateVariableValueEntry(
                        qtyInput.value,
                        "1",
                        availableStock
                    );
                    if (quantityResult.error) {
                        showValidationError(quantityResult);
                        return;
                    }
                    errorNode.textContent = "";
                    amountInput.focus();
                    return;
                }
                confirm();
            }
        };
        submitButton.addEventListener("click", confirm);
        cancelButton.addEventListener("click", cancel);
        dialog.addEventListener("keydown", keyHandler);
        setTimeout(() => qtyInput.focus(), 0);
    });
}

document.addEventListener("keydown", event => {
    const dialog = document.getElementById("variableValueDialog");
    if (!dialog || dialog.style.display !== "flex") return;
    if (["F2", "F3", "F4", "F5", "F8", "F10", "F12"].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
    }
}, true);

function applyVariableValueEntry(product, entry, existingItem) {
    const availableStock = Number(product.current_stock ?? product.opening_stock ?? 0);
    const validated = validateVariableValueEntry(entry.quantity, entry.gross_amount, availableStock);
    if (validated.error) {
        showInsufficientStockDialog(product.product_name, availableStock, Number(entry.quantity) || 0);
        return false;
    }

    if (existingItem) {
        Object.assign(existingItem, {
            brand: product.brand,
            category: product.category,
            product_name: product.product_name,
            size: product.size,
            colour: product.colour,
            mrp: Number(product.mrp),
            variable_value: 1,
            qty: validated.quantity,
            gross_amount: validated.gross_amount,
            master_discount: Number(product.discount || 0),
            gst_rate: Number(product.gst_rate || 0),
            discount: existingItem.ff_discount === null || existingItem.ff_discount === undefined
                ? Number(product.discount || 0)
                : Number(existingItem.ff_discount)
        });
    }
    else {
        billItems.push({
            barcode: product.barcode,
            brand: product.brand,
            category: product.category,
            product_name: product.product_name,
            size: product.size,
            colour: product.colour,
            mrp: Number(product.mrp),
            variable_value: 1,
            gross_amount: validated.gross_amount,
            qty: validated.quantity,
            master_discount: Number(product.discount || 0),
            ff_discount: null,
            discount: Number(product.discount || 0),
            gst_rate: Number(product.gst_rate || 0)
        });
    }

    renderBill();
    loadPaymentSummary();
    document.getElementById("cashAmount").value = 0;
    document.getElementById("upiAmount").value = 0;
    document.getElementById("cardAmount").value = 0;
    calculatePayment();
    return true;
}

async function showDynamicMrpDrawer(product, choices) {
    const overlay = document.createElement("div");
    overlay.className = "klbs-drawer-overlay dynamic-mrp-overlay";
    overlay.style.display = "none";
    overlay.innerHTML = `<section class="klbs-drawer-panel" role="dialog" aria-modal="true" aria-labelledby="dynamicMrpTitle" tabindex="-1">
        <header class="klbs-drawer-header"><h2 id="dynamicMrpTitle" class="klbs-drawer-title">SELECT PRINTED MRP</h2><button type="button" class="klbs-drawer-exit" data-mrp-close>EXIT</button></header>
        <div class="klbs-drawer-body dynamic-mrp-body">
            <section class="dynamic-mrp-identity" aria-label="Product details">
                <h3>${escapeHtml(product.product_name || "Product")}</h3>
                <div class="dynamic-mrp-attributes">
                    <span><small>Category</small><strong>${escapeHtml(product.category || "Not recorded")}</strong></span>
                    <span><small>Size</small><strong>${escapeHtml(product.size || "Not recorded")}</strong></span>
                    <span><small>Colour</small><strong>${escapeHtml(product.colour || "Not recorded")}</strong></span>
                </div>
                <p class="dynamic-mrp-barcode">Barcode · ${escapeHtml(product.barcode || "")}</p>
            </section>
            <section class="dynamic-mrp-options" aria-label="Printed MRP choices">
                <div class="dynamic-mrp-options-heading">
                    <h3>SELECT THE PRINTED MRP</h3>
                    <p class="dynamic-mrp-instruction">Check the MRP printed on the item and choose the matching card.</p>
                </div>
                <div class="dynamic-mrp-choice-list">${choices.map(bucket => `<button type="button" class="dynamic-mrp-choice" data-bucket-id="${Number(bucket.id)}"><strong>₹${Number(bucket.mrp).toFixed(2)}</strong><span>${Number(bucket.availableToAdd)} available</span></button>`).join("")}</div>
            </section>
        </div></section>`;
    document.body.appendChild(overlay);
    const panel = overlay.querySelector(".klbs-drawer-panel");
    let selected = false;
    let settle;
    const result = new Promise(resolve => { settle = resolve; });
    const drawer = window.KLBSDrawer.create({ root: overlay, panel, labelledBy: "dynamicMrpTitle", initialFocus: () => overlay.querySelector("[data-bucket-id]"), exitButtons: [overlay.querySelector("[data-mrp-close]")], onExit: () => drawer.close(), onEscape: () => false, onClosed: () => { overlay.remove(); if (!selected) settle(null); } });
    panel.addEventListener("keydown", event => {
        if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) return;
        const buttons = [...panel.querySelectorAll(".dynamic-mrp-choice[data-bucket-id]")];
        const currentIndex = buttons.indexOf(document.activeElement);
        if (currentIndex < 0 || buttons.length < 2) return;
        const step = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1;
        event.preventDefault();
        buttons[(currentIndex + step + buttons.length) % buttons.length].focus();
    });

    overlay.querySelectorAll("[data-bucket-id]").forEach(button => button.addEventListener("click", () => {
        const bucket = choices.find(row => Number(row.id) === Number(button.dataset.bucketId));
        if (!bucket || selected) return;
        selected = true;
        addProductToBill({ ...product, current_stock: bucket.available }, bucket);
        settle(bucket);
        drawer.close();
    }));
    drawer.open({ opener: document.activeElement });
    return result;
}

async function showDynamicMrpReconciliationDrawer(product, detail) {
    const overlay = document.createElement("div");
    overlay.className = "klbs-drawer-overlay dynamic-mrp-overlay";
    overlay.innerHTML = `<section class="klbs-drawer-panel" role="dialog" aria-modal="true" aria-labelledby="dynamicMrpReconcileTitle" tabindex="-1">
        <header class="klbs-drawer-header"><h2 id="dynamicMrpReconcileTitle" class="klbs-drawer-title">MRP STOCK NEEDS A PHYSICAL CHECK</h2><button type="button" class="klbs-drawer-exit" data-mrp-close>EXIT</button></header>
        <div class="klbs-drawer-body">
            <p><strong>${escapeHtml(product.product_name || "Product")}</strong> · ${escapeHtml(product.barcode || "")}</p>
            <p>KLBS has <strong>${Number(detail.unallocatedQuantity) || 0} unit(s)</strong> whose printed MRP has not been recorded.</p>
            <p>MRP quantities already confirmed in KLBS:</p>
            <ul>${(detail.buckets || []).filter(bucket => Number(bucket.quantity) > 0).map(bucket => `<li>₹${(Number(bucket.mrpPaise) / 100).toFixed(2)} × ${Number(bucket.quantity)} unit(s)</li>`).join("") || "<li>No MRP quantities confirmed yet</li>"}</ul>
            <p>The same barcode can be on old and new packs. KLBS pauses billing so the cashier does not charge the wrong MRP.</p>
            <p><strong>Manager:</strong> open <em>Stock Inward → Physical MRP Count</em>, scan this barcode, and enter the physical quantity under each printed MRP. The total must match the unassigned KLBS quantity. This records the MRP split without adding or removing stock. Then scan the item again in Billing.</p>
        </div>
        <footer class="klbs-drawer-footer"><button type="button" class="klbs-primary-btn" data-mrp-close>UNDERSTOOD</button></footer></section>`;
    document.body.appendChild(overlay);
    const panel = overlay.querySelector(".klbs-drawer-panel");
    const closeButtons = [...overlay.querySelectorAll("[data-mrp-close]")];
    const drawer = window.KLBSDrawer.create({
        root: overlay,
        panel,
        labelledBy: "dynamicMrpReconcileTitle",
        initialFocus: () => closeButtons[1],
        exitButtons: [closeButtons[0]],
        onExit: () => drawer.close(),
        onEscape: () => false,
        onClosed: () => overlay.remove()
    });
    closeButtons[1].addEventListener("click", () => drawer.close());
    drawer.open({ opener: document.activeElement });
}

function chooseDynamicReturnCostLayers(options, quantity, productName) {
    return new Promise(resolve => {
        const overlay=document.createElement("div");overlay.className="klbs-drawer-overlay dynamic-mrp-overlay";
        overlay.innerHTML=`<section class="klbs-drawer-panel" role="dialog" aria-modal="true" aria-labelledby="dynamicReturnCostTitle" tabindex="-1"><header class="klbs-drawer-header"><h2 id="dynamicReturnCostTitle" class="klbs-drawer-title">SELECT RETURN COST</h2><button type="button" class="klbs-drawer-exit" data-close>EXIT</button></header><div class="klbs-drawer-body"><p>${escapeHtml(productName||options.barcode)} · returning ${Number(quantity)} unit(s)</p><p>Manager: choose which invoice cost layer(s) to put back into stock.</p><div data-layers>${options.options.map(row=>`<label class="dynamic-return-cost-row"><span>Invoice cost: ${row.costBasisStatus==="CAPTURED"?`₹${(Number(row.unitCostPaise)/100).toFixed(2)}`:"Unknown"} · ${Number(row.availableQuantity)} returnable</span><input type="number" min="0" max="${Number(row.availableQuantity)}" step="1" value="0" data-source="${Number(row.sourceAllocationId)}" aria-label="Return quantity from cost ${row.unitCostPaise==null?"unknown":`₹${(Number(row.unitCostPaise)/100).toFixed(2)}`}"></label>`).join("")}</div><p data-error role="alert"></p></div><footer class="klbs-drawer-footer"><button type="button" class="klbs-primary-btn" data-save>CONFIRM COST LAYERS</button></footer></section>`;
        document.body.appendChild(overlay);let chosen=false;
        const drawer=window.KLBSDrawer.create({root:overlay,panel:overlay.querySelector(".klbs-drawer-panel"),labelledBy:"dynamicReturnCostTitle",protectOverlayEdits:true,initialFocus:()=>overlay.querySelector("[data-source]"),exitButtons:[overlay.querySelector("[data-close]")],onExit:()=>drawer.close(),onEscape:()=>false,onClosed:()=>{overlay.remove();if(!chosen)resolve(null);}});
        overlay.querySelector("[data-save]").onclick=()=>{const rows=[...overlay.querySelectorAll("[data-source]")].map(input=>({sourceAllocationId:Number(input.dataset.source),quantity:Number(input.value||0)})).filter(row=>row.quantity>0);const error=overlay.querySelector("[data-error]");if(rows.reduce((sum,row)=>sum+row.quantity,0)!==Number(quantity)){error.textContent=`Selected quantities must total ${Number(quantity)}.`;return;}chosen=true;resolve(rows);drawer.close();};
        drawer.open({opener:document.activeElement});
    });
}

function addProductToBill(product, mrpBucket = null) {

    const availableStock =
        Number(
            product.current_stock ??
            product.opening_stock ??
            0
        );

    const existingItem =
        billItems.find(
            item =>
                item.barcode === product.barcode && Number(item.mrp_bucket_id || 0) === Number(mrpBucket?.id || 0)
        );

    const currentBillQty =
        existingItem
            ? Number(existingItem.qty)
            : 0;

if (currentBillQty >= availableStock) {

    showInsufficientStockDialog(
        product.product_name,
        availableStock,
        currentBillQty
    );

    return false;

}

    if (existingItem) {

        existingItem.qty++;
        existingItem.brand = product.brand;
        existingItem.category = product.category;
        existingItem.product_name = product.product_name;
        existingItem.size = product.size;
        existingItem.colour = product.colour;
        existingItem.mrp = Number(mrpBucket?.mrp ?? product.mrp);
        existingItem.master_discount = Number(product.discount || 0);
        existingItem.gst_rate = Number(product.gst_rate || 0);
        if (existingItem.ff_discount === null || existingItem.ff_discount === undefined) {
            existingItem.discount = Number(product.discount || 0);
        }

    }

    else {

        billItems.push({

            barcode: product.barcode,

            brand: product.brand,

            category: product.category,

            product_name: product.product_name,

            size: product.size,

            colour: product.colour,

            mrp: Number(mrpBucket?.mrp ?? product.mrp),
            mrp_bucket_id: mrpBucket ? Number(mrpBucket.id) : null,

qty: 1,

master_discount:
    Number(product.discount || 0),

ff_discount: null,

discount:
    Number(product.discount || 0),

gst_rate: Number(product.gst_rate)

        });

    }

    renderBill();

    loadPaymentSummary();

    document.getElementById("cashAmount").value = 0;
    document.getElementById("upiAmount").value = 0;
    document.getElementById("cardAmount").value = 0;

    calculatePayment();

    return true;
}

function renderBill(){

    const tbody =
        document.getElementById("billTableBody");

    tbody.innerHTML = "";

    const tableHead =
    document.getElementById("billTableHead");

if (tableHead) {

    if (saleType === "RETURN") {

        tableHead.innerHTML = `
            <tr>
                <th>Barcode</th>
                <th>Product</th>
                <th>Size</th>
                <th>Colour</th>
                <th>Brand</th>
                <th>Original Qty</th>
<!--
<th>Already Returned</th>
<th>Available Qty</th>
-->
                <th>Return Qty</th>
                <th>MRP</th>
                <th>Disc%</th>
                <th>Return Amount</th>
            </tr>
        `;

    } else {

        tableHead.innerHTML = `
            <tr>
                <th>Barcode</th>
                <th>Product</th>
                <th>Size</th>
                <th>Colour</th>
                <th>Brand</th>
                <th>Qty</th>
                <th>MRP</th>
                <th>Disc%</th>
                <th>GST%</th>
                <th>Net</th>
                <th>🗑️</th>
            </tr>
        `;

    }

}

    billItems.forEach((item,index)=>{

        const row =
            document.createElement("tr");

        const gross =
    saleType === "SALE" ? getSaleLineGross(item) : item.qty * item.mrp;

const net =
    gross -
    (gross * item.discount / 100);

if (saleType === "RETURN") {

    const variableValueReturnLine = Number(item.variable_value) === 1;

    row.innerHTML = `

<td>${item.barcode}</td>

<td>${item.product_name}</td>

<td>${item.size}</td>

<td>${item.colour || "-"}</td>

<td>${item.brand}</td>

<td>${Number(item.original_qty || 0)}</td>

<!--
<td>${Number(item.already_returned_qty || 0)}</td>

<td>${Number(item.available_qty || 0)}</td>
-->

<td>

<input
    type="number"
    min="0"
    max="${Number(item.available_qty || 0)}"
    value="${variableValueReturnLine ? 0 : item.qty}"
    class="qty-input return-qty-input"
    ${variableValueReturnLine ? "disabled" : ""}
    onchange="updateQuantity(${index}, this.value)"
>

</td>

<td>₹${Number(item.mrp || 0).toFixed(2)}</td>

<td>${Number(item.discount || 0)}%</td>

<td>₹${Math.round(net)}</td>

`;

} else {

    row.innerHTML = `

<td>${item.barcode}</td>

<td>${item.product_name}</td>

<td>${item.size}</td>

<td>${item.colour || "-"}</td>

<td>${item.brand}</td>

<td>${item.qty}</td>

<td>₹${item.mrp.toFixed(2)}</td>

<td>

<input
type="number"
min="0"
max="${Number(item.discount) > 0 ? Number(item.discount) : 10}"
value="${item.discount}"
class="discount-input"
${Number(item.discount) > 0 ? "disabled" : ""}
onchange="updateDiscount(${index}, this.value)"
>

</td>

<td>₹${Math.round(net)}</td>

<td>

<button
class="delete-btn"
onclick="removeItem(${index})">

🗑️

</button>

</td>

`;

}

        if (saleType === "SALE") {
            const cells = row.querySelectorAll("td");
            const gstCell = document.createElement("td");
            gstCell.textContent = formatGstRate(item.gst_rate);
            row.insertBefore(gstCell, cells[cells.length - 2]);
        }

        tbody.appendChild(row);

    });

    updateSummary();
    updateProceedToPaymentState();

}

function clearCurrentBill(){

  billItems = [];
    cartProductValidationBlocked = false;

appliedStoreCredit = null;
ffPinVerified = false;
ffAuthorizationGrant = null;
managerAuthorizationPending = false;
giftVoucherAuthorizationGrant = null;

if (storeCreditBtn) {
    storeCreditBtn.textContent =
        "💳 STORE CREDIT";
}

giftVoucherAppliedAmount = 0;
giftVoucherAuthorizationGrant = null;

const giftVoucherAppliedAmountDisplay =
    document.getElementById(
        "giftVoucherAppliedAmount"
    );

if (giftVoucherAppliedAmountDisplay) {
    giftVoucherAppliedAmountDisplay.textContent =
        "₹0.00";
}

if (giftVoucherBtn) {
    giftVoucherBtn.classList.remove(
        "active"
    );
    giftVoucherBtn.textContent =
        giftVoucherBtn.dataset.defaultLabel || "GIFT VOUCHER";
}

availableStoreCredit = null;
availableStoreCreditLookupSequence += 1;

    if (storeCreditAppliedAmount) {

        storeCreditAppliedAmount.innerText =
            "₹0.00";

    }

    updateStoreCreditAvailabilityCard();

    applyBillingMode("SALE");

    renderBill();

    document.getElementById("customerName").value = "";

    document.getElementById("customerMobile").value = "";
    window.clearSelectedCustomerProfile?.();

    document.getElementById("barcodeInput").value = "";
    window.resetCustomerProfileDraft?.();
familyFriendsDiscountActive = false;

const originalBillNo =
    document.getElementById(
        "originalBillNo"
    );

if (originalBillNo) {

    originalBillNo.value = "";

}


const returnBillStatus =
    document.getElementById(
        "returnBillStatus"
    );

if (returnBillStatus) {

    returnBillStatus.innerText = "";

}

const familyFriendsBtn =
    document.getElementById("familyFriendsBtn");

if (familyFriendsBtn) {

    familyFriendsBtn.classList.remove("active");

}

for (const id of ["customerProfileModal", "variableValueDialog", "ffDiscountDialog", "giftVoucherDialog", "storeCreditModal", "returnReasonDialog", "productNotFoundDialog", "insufficientStockDialog"]) {
    const dialog = document.getElementById(id);
    if (dialog) dialog.style.display = "none";
}

for (const id of ["cashAmount", "upiAmount", "cardAmount", "paymentRemarks", "storeCreditNumberInput", "giftVoucherAmountInput"]) {
    const input = document.getElementById(id);
    if (input) input.value = id.endsWith("Amount") || ["cashAmount", "upiAmount", "cardAmount"].includes(id) ? "0" : "";
}

const paymentBillNumber = document.getElementById("paymentBillNo");
if (paymentBillNumber) paymentBillNumber.textContent = "";
paymentScreen.style.display = "none";

for (const id of ["customerProfileValidation", "variableValueError", "productNotFoundMessage", "insufficientStockMessage", "ffDiscountError", "giftVoucherError", "storeCreditVerificationResult", "returnReasonError"]) {
    const message = document.getElementById(id);
    if (message) message.textContent = "";
}

    loadPaymentSummary();

    calculatePayment();

    loadNextBillNumber();


}

window.abandonNewBillSession = clearCurrentBill;

function removeItem(index){

    billItems.splice(index,1);

    renderBill();
    loadPaymentSummary();calculatePayment();

}

function updateDiscount(index, value){

    const existingDiscount =
        Number(billItems[index].discount || 0);

    if(existingDiscount > 0){

        alert(
            `Maximum Discount Already Applied: ${existingDiscount}%`
        );

        renderBill();

        return;

    }

    let discount =
        Number(value);

    if(discount < 0){

        discount = 0;

    }

    if(discount > 10){

        alert(
            "Maximum Discount Allowed is 10%"
        );

        discount = 10;

    }

    billItems[index].discount =
        discount;

    renderBill();
    loadPaymentSummary();calculatePayment();

}

window.updateDiscount = updateDiscount;
window.updateQuantity = updateQuantity;
window.removeItem = removeItem;

function updateQuantity(index, value){

    if (saleType !== "RETURN") {

        return;

    }

    const item =
        billItems[index];

    if (!item) {

        return;

    }

    if (Number(item.variable_value) === 1) {

        item.qty = 0;
        renderBill();
        loadPaymentSummary();
        calculatePayment();
        return;

    }

const maxQty =
    Math.max(
        0,
        Number(item.available_qty || 0)
    );

    let qty =
        Number(value);

    if (!Number.isFinite(qty)) {

        qty = 0;

    }

    qty =
        Math.floor(qty);

    if (qty < 0) {

        qty = 0;

    }

    if (qty > maxQty) {

        qty = maxQty;

    }

    item.qty = qty;

    renderBill();

    loadPaymentSummary();

    calculatePayment();

}

function updateSummary(){

    let totalQty = 0;
    let gross = 0;
    let discount = 0;
    let gst = 0;

    billItems.forEach(item => {

        const qty =
            Number(item.qty || 0);

        const mrp =
            Number(item.mrp || 0);

        const discountPercent =
            Number(item.discount || 0);

        const gstRate =
            Number(item.gst_rate || 0);

        totalQty += qty;

        const lineGross =
            saleType === "SALE" ? getSaleLineGross(item) : qty * mrp;

        const lineDiscount =
            lineGross *
            discountPercent / 100;

        const net =
            lineGross - lineDiscount;

        const taxable =
            gstRate > 0
                ? net * 100 /
                  (100 + gstRate)
                : net;

        gross += lineGross;
        discount += lineDiscount;
        gst += net - taxable;

    });

    const activeItems =
        billItems.filter(
            item => Number(item.qty || 0) > 0
        );

    document.getElementById("itemCount").innerText =
        activeItems.length;

    document.getElementById("itemQty").innerText =
        totalQty;

    document.getElementById("grossAmount").innerText =
        "₹" + gross.toFixed(2);

    document.getElementById("discountAmount").innerText =
        "₹" + discount.toFixed(2);

    document.getElementById("gstAmount").innerText =
        "₹" + gst.toFixed(2);

    document.getElementById("netAmount").innerText =
        "₹" + (gross - discount).toFixed(2);

    const payableLabel =
        document.querySelector(".payable-label");

    if (payableLabel) {

        payableLabel.innerText =
            saleType === "RETURN"
                ? "STORE CREDIT TO ISSUE"
                : "AMOUNT PAYABLE";

    }

}


function loadPaymentSummary(){

    const gross =
        Number(
            document.getElementById("grossAmount")
                .innerText
                .replace(/[^0-9.-]/g, "")
        ) || 0;

    const discount =
        Number(
            document.getElementById("discountAmount")
                .innerText
                .replace(/[^0-9.-]/g, "")
        ) || 0;

    const gst =
        Number(
            document.getElementById("gstAmount")
                .innerText
                .replace(/[^0-9.-]/g, "")
        ) || 0;

    const net =
        Number(
            document.getElementById("netAmount")
                .innerText
                .replace(/[^0-9.-]/g, "")
        ) || 0;
        
    let totalQty = 0;

        billItems.forEach(item=>{

    totalQty += item.qty;

});

document.getElementById("paymentItems").innerText =
    billItems.length;

document.getElementById("paymentQty").innerText =
    totalQty;

    document.getElementById("paymentGross").innerText =
        "₹" + gross.toFixed(2);

    document.getElementById("paymentDiscount").innerText =
        "₹" + discount.toFixed(2);

    document.getElementById("paymentGST").innerText =
        "₹" + gst.toFixed(2);

    document.getElementById("paymentNet").innerText =
        "₹" + Math.round(net)

}


function paymentValueToPaise(value) {

    const amount = Number(value || 0);
    if (!Number.isFinite(amount) || amount < 0) return null;

    const paise = Math.round((amount + Number.EPSILON) * 100);
    return Number.isSafeInteger(paise) ? paise : null;

}

function formatPaymentPaise(paise) {

    return `₹${(Math.abs(paise) / 100).toFixed(2)}`;

}

function formatWholeRupeePaymentPaise(paise) {

    return `₹${Math.round(Math.abs(paise) / 100)}`;

}

function getPaymentSettlementState({
    roundedPayablePaise,
    storeCreditPaise,
    giftVoucherPaise,
    cashPaise,
    upiPaise,
    cardPaise
}) {

    const values = [
        roundedPayablePaise,
        storeCreditPaise,
        giftVoucherPaise,
        cashPaise,
        upiPaise,
        cardPaise
    ];

    if (!values.every(Number.isSafeInteger)) return null;

    const storedValuePaise = storeCreditPaise + giftVoucherPaise;
    const rawResidualPaise = roundedPayablePaise - storedValuePaise;
    const customerTenderRequiredPaise = rawResidualPaise <= 0
        ? 0
        : Math.round(rawResidualPaise / 100) * 100;
    const customerTenderPaise = cashPaise + upiPaise + cardPaise;
    const actualSettlementPaise = storedValuePaise + customerTenderPaise;

    return {
        customerTenderRequiredPaise,
        customerTenderPaise,
        actualSettlementPaise,
        paymentRoundOffPaise:
            roundedPayablePaise - actualSettlementPaise
    };

}

function calculatePayment(){

    const cash =
        document.getElementById("cashAmount").value;

    const upi =
        document.getElementById("upiAmount").value;

    const card =
        document.getElementById("cardAmount").value;

    const storeCreditAmount =
        appliedStoreCredit
            ? Number(appliedStoreCredit.amount)
            : 0;

    const giftVoucherAmount =
        Number(giftVoucherAppliedAmount) || 0;

    const roundedPayable = document
        .getElementById("paymentNet")
        .innerText
        .replace(/[^0-9.-]/g, "");

    const valuesPaise = [
        paymentValueToPaise(cash),
        paymentValueToPaise(upi),
        paymentValueToPaise(card),
        paymentValueToPaise(storeCreditAmount),
        paymentValueToPaise(giftVoucherAmount)
    ];

    const roundedPayablePaise = paymentValueToPaise(
        roundedPayable
    );

    const exactPayablePaise = paymentValueToPaise(
        getExactBillPayable()
    );

    const validAmounts =
        roundedPayablePaise !== null &&
        valuesPaise.every(value => value !== null);

    const settlement = validAmounts
        ? getPaymentSettlementState({
            roundedPayablePaise,
            cashPaise: valuesPaise[0],
            upiPaise: valuesPaise[1],
            cardPaise: valuesPaise[2],
            storeCreditPaise: valuesPaise[3],
            giftVoucherPaise: valuesPaise[4]
        })
        : null;

    const customerTendersWholeRupees = validAmounts &&
        valuesPaise.slice(0, 3).every(value => value % 100 === 0);

    const storedValueWithinExactPayable =
        exactPayablePaise !== null &&
        (
            valuesPaise[3] +
            valuesPaise[4]
        ) <= exactPayablePaise;

    const label =
        document.getElementById("balanceLabel");

    document.getElementById("totalReceived").innerText =
        formatPaymentPaise(settlement ? settlement.actualSettlementPaise : 0);

    const differencePaise = settlement
        ? settlement.customerTenderPaise - settlement.customerTenderRequiredPaise
        : 0;

    document.getElementById("balanceAmount").innerText =
        formatWholeRupeePaymentPaise(differencePaise);

    if (differencePaise < 0) {

        label.innerText =
            "Balance Due";

    }
    else if (differencePaise > 0) {

        label.innerText =
            "Change";

    }
    else {

        label.innerText =
            "Change";

    }

    const enable =
        Boolean(settlement) &&
        customerTendersWholeRupees &&
        storedValueWithinExactPayable &&
        differencePaise === 0;

    const paymentRoundOffRow =
        document.getElementById("paymentRoundOffRow");
    const paymentRoundOffAmount =
        document.getElementById("paymentRoundOffAmount");

    if (paymentRoundOffRow && paymentRoundOffAmount) {
        const showRoundOff = enable && settlement.paymentRoundOffPaise !== 0;
        paymentRoundOffRow.style.display = showRoundOff ? "flex" : "none";
        paymentRoundOffAmount.innerText = showRoundOff
            ? `${settlement.paymentRoundOffPaise > 0 ? "+" : "-"}` +
                formatPaymentPaise(settlement.paymentRoundOffPaise)
            : formatPaymentPaise(0);
    }

    document.getElementById("saveBillBtn").disabled =
        !enable;

    document.getElementById("printBillBtn").disabled =
        !enable;

}

function renderBillHistory(bills){

    const tbody =
        document.getElementById("historyTableBody");

    tbody.innerHTML = "";

    bills.forEach(bill => {

        const row =
            document.createElement("tr");

let actionView = "";
let actionPrint = "";

if (bill.category === "BILL") {

    actionView = `
        <button
            class="view-btn"
            onclick="viewBill('${bill.reference_no}')">
            👁 View
        </button>
    `;

    actionPrint = `
        <button
            class="print-btn"
            onclick="reprintBill('${bill.reference_no}')">
            🖨 Reprint
        </button>
    `;

}

else if (bill.category === "STORE CREDIT") {

    actionView = `
        <button
            class="view-btn"
            onclick="viewStoreCredit('${bill.reference_no}')">
            👁 View
        </button>
    `;

    actionPrint = `
        <button
            class="print-btn"
            onclick="reprintStoreCredit('${bill.reference_no}')">
            🖨 Reprint
        </button>
    `;

}

else if (bill.category === "RETURN") {

    actionView = `
        <button
            class="view-btn"
            onclick="viewReturn('${bill.reference_no}')">
            👁 View
        </button>
    `;

    actionPrint = "";

}

        row.innerHTML = `

<td>${bill.category}</td>

<td>${bill.reference_no}</td>

<td>${
    bill.transaction_date
        ? new Date(bill.transaction_date)
            .toLocaleDateString("en-GB")
            .replace(/\//g, "-")
        : "-"
} ${
    bill.transaction_time
        ? formatTime(bill.transaction_time)
        : ""
}</td>

<td>${bill.customer_name || "-"}</td>

<td>${bill.customer_mobile || "-"}</td>

<td>₹${Math.round(Number(bill.amount || 0))}</td>

<td>

<span class="status-paid">

${bill.status || "-"}

</span>

${
    bill.category === "BILL" &&
    bill.payment_corrected
        ? `
        <br>
        <span class="status-corrected">
            🟠 Payment Corrected
        </span>
        `
        : ""
}

</td>

<td>
${actionView}
</td>

<td>
${actionPrint}
</td>

`;

        tbody.appendChild(row);

    });

}

function updateBillHistoryPagination() {

    const pagination = document.getElementById("billHistoryPagination");
    const previous = document.getElementById("billHistoryPreviousPage");
    const next = document.getElementById("billHistoryNextPage");
    const pageLabel = document.getElementById("billHistoryPageLabel");
    const rangeLabel = document.getElementById("billHistoryRangeLabel");
    const jumpInput = document.getElementById("billHistoryPageJump");

    if (!pagination || !previous || !next || !pageLabel || !rangeLabel) {
        return;
    }

    const first = billHistoryTotalCount === 0
        ? 0
        : ((billHistoryPage - 1) * BILL_HISTORY_PAGE_SIZE) + 1;
    const last = Math.min(
        billHistoryPage * BILL_HISTORY_PAGE_SIZE,
        billHistoryTotalCount
    );

    pagination.style.display = billHistoryTotalCount === 0 ? "none" : "flex";
    previous.disabled = billHistoryPage <= 1;
    next.disabled = billHistoryPage >= billHistoryTotalPages;
    pageLabel.textContent =
        `Page ${billHistoryPage.toLocaleString("en-US")} of ${billHistoryTotalPages.toLocaleString("en-US")}`;
    if (jumpInput) {
        jumpInput.value = String(billHistoryPage);
        jumpInput.max = String(billHistoryTotalPages);
    }
    rangeLabel.textContent =
        `Showing ${first.toLocaleString("en-US")}\u2013${last.toLocaleString("en-US")} of ${billHistoryTotalCount.toLocaleString("en-US")} bills`;

}

async function goToBillHistoryPage(page) {

    const targetPage = Number.parseInt(page, 10);

    if (!Number.isFinite(targetPage)) return;

    billHistoryPage = Math.min(
        Math.max(targetPage, 1),
        billHistoryTotalPages
    );
    await loadBills();

}

function handleBillHistoryPageJump() {

    const input = document.getElementById("billHistoryPageJump");
    const rawValue = input?.value.trim() || "";

    if (!/^\d+$/.test(rawValue)) {
        if (input) input.value = String(billHistoryPage);
        return;
    }

    const targetPage = Number(rawValue);
    if (
        !Number.isSafeInteger(targetPage) ||
        targetPage < 1 ||
        targetPage > billHistoryTotalPages
    ) {
        if (input) input.value = String(billHistoryPage);
        return;
    }

    goToBillHistoryPage(targetPage);

}

async function loadBills(){

    try{

    const result =
        await window.electronAPI.getTransactionHistoryPage({
            page: billHistoryPage,
            pageSize: BILL_HISTORY_PAGE_SIZE,
            keyword: billHistoryKeyword
        });

    billHistoryPage = result.page;
    billHistoryTotalCount = result.totalCount;
    billHistoryTotalPages = result.totalPages;
    allBills = result.bills;

        renderBillHistory(allBills);
        updateBillHistoryPagination();

    }

    catch(error){

        console.error(error);

        alert("Unable to load bills.");

    }

}

/* =====================================
   VIEW STORE CREDIT
===================================== */

async function viewStoreCredit(storeCreditNo) {

    try {

        const details =
            await window.electronAPI.getStoreCreditDetails(
                storeCreditNo
            );

        if (!details) {

            alert(
                "Unable to load Store Credit details."
            );

            return;

        }

        billHistoryScreen.style.display = "none";

        document.getElementById(
            "viewStoreCreditScreen"
        ).style.display = "block";


        document.getElementById(
            "viewStoreCreditNo"
        ).innerText =
            details.store_credit_no || "-";


        document.getElementById(
            "viewStoreCreditStatus"
        ).innerText =
            details.status || "-";


        document.getElementById(
            "viewStoreCreditIssueDate"
        ).innerText =
            details.issue_date
                ? new Date(
                    details.issue_date + "T00:00:00"
                ).toLocaleDateString(
                    "en-GB"
                ).replace(/\//g, "-")
                : "-";


        document.getElementById(
            "viewStoreCreditValidUntil"
        ).innerText =
            details.valid_until
                ? new Date(
                    details.valid_until + "T00:00:00"
                ).toLocaleDateString(
                    "en-GB"
                ).replace(/\//g, "-")
                : "-";


        document.getElementById(
            "viewStoreCreditCustomer"
        ).innerText =
            details.customer_name || "-";


        document.getElementById(
            "viewStoreCreditMobile"
        ).innerText =
            details.customer_mobile || "-";


        document.getElementById(
            "viewStoreCreditOriginalBill"
        ).innerText =
            details.original_bill_no || "-";


        document.getElementById(
            "viewStoreCreditReturnNo"
        ).innerText =
            details.return_no || "-";


        document.getElementById(
            "viewStoreCreditOriginalAmount"
        ).innerText =
            Number(
                details.original_amount || 0
            ).toFixed(2);


const reprintStoreCreditBtn =
    document.getElementById(
        "reprintStoreCreditBtn"
    );

if (
    details.status === "ISSUED"
) {

    reprintStoreCreditBtn.style.display =
        "inline-block";

    reprintStoreCreditBtn.dataset.storeCreditNo =
        details.store_credit_no;

}

else {

    reprintStoreCreditBtn.style.display =
        "none";

    reprintStoreCreditBtn.dataset.storeCreditNo =
        "";

}


        resetScrollPosition();

    }

    catch (error) {

        console.error(error);

        alert(
            "Unable to load Store Credit details."
        );

    }

}

/* =====================================
   VIEW RETURN
===================================== */

async function viewReturn(returnNo) {

    try {

        const details =
            await window.electronAPI.getReturnDetails(
                returnNo
            );

        if (!details) {

            alert(
                "Unable to load Return details."
            );

            return;

        }

        billHistoryScreen.style.display = "none";

        document.getElementById(
            "viewReturnScreen"
        ).style.display = "block";


        document.getElementById(
            "viewReturnNo"
        ).innerText =
            details.return_no || "-";


        document.getElementById(
            "viewReturnOriginalBill"
        ).innerText =
            details.original_bill_no || "-";


        document.getElementById(
            "viewReturnCustomer"
        ).innerText =
            details.customer_name || "-";


        document.getElementById(
            "viewReturnMobile"
        ).innerText =
            details.customer_mobile || "-";


        document.getElementById(
            "viewReturnReason"
        ).innerText =
            details.return_reason || "-";


        document.getElementById(
            "viewReturnCreatedBy"
        ).innerText =
            details.created_by || "-";


        document.getElementById(
            "viewReturnAmount"
        ).innerText =
            Number(
                details.return_amount || 0
            ).toFixed(2);


        document.getElementById(
            "viewReturnDate"
        ).innerText =
            details.created_at
                ? new Date(
                    details.created_at
                ).toLocaleDateString(
                    "en-GB"
                ).replace(/\//g, "-")
                : "-";


        document.getElementById(
            "viewReturnStoreCreditNo"
        ).innerText =
            details.store_credit_no || "-";


        document.getElementById(
            "viewReturnStoreCreditStatus"
        ).innerText =
            details.store_credit_status || "-";


        document.getElementById(
            "viewReturnStoreCreditIssueDate"
        ).innerText =
            details.issue_date
                ? new Date(
                    details.issue_date +
                    "T00:00:00"
                ).toLocaleDateString(
                    "en-GB"
                ).replace(/\//g, "-")
                : "-";


        document.getElementById(
            "viewReturnStoreCreditValidUntil"
        ).innerText =
            details.valid_until
                ? new Date(
                    details.valid_until +
                    "T00:00:00"
                ).toLocaleDateString(
                    "en-GB"
                ).replace(/\//g, "-")
                : "-";

        const viewCreditNoteBtn = document.getElementById(
            "viewCreditNoteBtn"
        );
        const creditNoteUnavailableMessage = document.getElementById(
            "creditNoteUnavailableMessage"
        );
        const creditNoteAvailable =
            details.accounting_status === "COMPLETED" &&
            details.accounting_snapshot_version === 1 &&
            Boolean(String(details.credit_note_no || "").trim());

        viewCreditNoteBtn.style.display =
            creditNoteAvailable ? "inline-block" : "none";
        viewCreditNoteBtn.dataset.identifier =
            creditNoteAvailable ? details.credit_note_no : "";
        creditNoteUnavailableMessage.style.display =
            creditNoteAvailable ? "none" : "inline";


        const itemsBody =
            document.getElementById(
                "viewReturnItemsBody"
            );

        itemsBody.innerHTML = "";


        (details.items || []).forEach(
            item => {

                const row =
                    document.createElement("tr");


                row.innerHTML = `

<td>${item.product_name || "-"}</td>

<td>${item.barcode || "-"}</td>

<td>${Number(item.quantity || 0)}</td>

<td>₹${Number(
    item.unit_value || 0
).toFixed(2)}</td>

<td>₹${Number(
    item.return_value || 0
).toFixed(2)}</td>

<td>${item.remarks || "-"}</td>

                `;


                itemsBody.appendChild(row);

            }
        );


        resetScrollPosition();

    }

    catch (error) {

        console.error(
            "VIEW RETURN ERROR:",
            error
        );

        alert(
            "Unable to load Return details."
        );

    }

}

const viewReturnBackBtn =
    document.getElementById(
        "viewReturnBackBtn"
    );

if (viewReturnBackBtn) {

    viewReturnBackBtn.addEventListener(
        "click",
        () => {

            document.getElementById(
                "viewReturnScreen"
            ).style.display = "none";

            billHistoryScreen.style.display =
                "block";

            resetScrollPosition();

        }
    );

}

let currentCreditNoteIdentifier = "";

function formatCreditNoteViewDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
    return match ? `${match[3]}-${match[2]}-${match[1]}` : "-";
}

function formatCreditNoteViewMoney(value) {
    return `₹${Number(value || 0).toFixed(2)}`;
}

async function viewCreditNote(identifier) {
    try {
        const details = await window.electronAPI.getCreditNoteDetails(
            identifier
        );
        if (!details || details.success === false) {
            alert(
                details && details.error
                    ? details.error
                    : "Unable to load Credit Note."
            );
            return;
        }
        if (details.available !== true) {
            alert(
                details.reason ||
                "Credit Note is not available for this historical return."
            );
            return;
        }

        currentCreditNoteIdentifier = details.credit_note_no;
        document.getElementById("viewReturnScreen").style.display = "none";
        document.getElementById("viewCreditNoteScreen").style.display = "block";

        const values = {
            cnViewNo: details.credit_note_no,
            cnViewDate: formatCreditNoteViewDate(details.credit_note_date),
            cnViewReturnNo: details.return_no,
            cnViewBillNo: details.original_bill_no,
            cnViewBillDate: formatCreditNoteViewDate(details.original_bill_date),
            cnViewCustomer: details.customer_name,
            cnViewMobile: details.customer_mobile,
            cnViewReason: details.return_reason,
            cnViewRemarks: details.remarks
        };
        for (const [id, value] of Object.entries(values)) {
            document.getElementById(id).textContent = value || "-";
        }

        const itemsBody = document.getElementById("cnViewItemsBody");
        itemsBody.replaceChildren();
        (details.items || []).forEach(item => {
            const row = document.createElement("tr");
            const values = [
                item.product_name || "-",
                item.barcode || "-",
                String(item.quantity),
                formatCreditNoteViewMoney(item.mrp),
                formatCreditNoteViewMoney(item.gross_reversal),
                formatCreditNoteViewMoney(item.discount_reversal),
                formatCreditNoteViewMoney(item.taxable_reversal),
                `${Number(item.gst_rate || 0).toFixed(2)}%`,
                formatCreditNoteViewMoney(item.cgst_reversal),
                formatCreditNoteViewMoney(item.sgst_reversal),
                formatCreditNoteViewMoney(item.gst_reversal),
                formatCreditNoteViewMoney(item.net_reversal)
            ];
            values.forEach(value => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });
            itemsBody.appendChild(row);
        });

        for (const [id, field] of [
            ["cnViewGross", "gross_reversal"],
            ["cnViewDiscount", "discount_reversal"],
            ["cnViewTaxable", "taxable_reversal"],
            ["cnViewCgst", "cgst_reversal"],
            ["cnViewSgst", "sgst_reversal"],
            ["cnViewGst", "gst_reversal"],
            ["cnViewNet", "net_reversal"]
        ]) {
            document.getElementById(id).textContent =
                formatCreditNoteViewMoney(details[field]);
        }

        const settlementRow = document.getElementById("cnViewSettlementRow");
        settlementRow.style.display = details.store_credit_no ? "flex" : "none";
        document.getElementById("cnViewStoreCredit").textContent =
            details.store_credit_no || "";
        resetScrollPosition();
    }
    catch (error) {
        console.error("VIEW CREDIT NOTE ERROR:", error);
        alert("Unable to load Credit Note.");
    }
}

const viewCreditNoteBtn = document.getElementById("viewCreditNoteBtn");
if (viewCreditNoteBtn) {
    viewCreditNoteBtn.addEventListener("click", () => {
        viewCreditNote(viewCreditNoteBtn.dataset.identifier);
    });
}

document.getElementById("viewCreditNoteBackBtn").addEventListener(
    "click",
    () => {
        document.getElementById("viewCreditNoteScreen").style.display = "none";
        document.getElementById("viewReturnScreen").style.display = "block";
        resetScrollPosition();
    }
);

document.getElementById("printCreditNoteBtn").addEventListener(
    "click",
    async () => {
        const result = await window.electronAPI.printCreditNote(
            currentCreditNoteIdentifier
        );
        if (!result || result.success !== true) {
            alert(result && result.error ? result.error : "Credit Note printing failed.");
        }
    }
);

document.getElementById("saveCreditNotePdfBtn").addEventListener(
    "click",
    async () => {
        const result = await window.electronAPI.saveCreditNotePdf(
            currentCreditNoteIdentifier
        );
        if (result && result.canceled) {
            return;
        }
        if (!result || result.success !== true) {
            alert(result && result.error ? result.error : "Credit Note PDF could not be saved.");
        }
    }
);


/* =====================================
   REPRINT STORE CREDIT
===================================== */

async function reprintStoreCredit(storeCreditNo) {

    try {

const details =
    await window.electronAPI.getStoreCreditForReprint(
        storeCreditNo
    );

if (!details) {

    alert(
        "Store Credit cannot be reprinted because it is not currently ISSUED or has expired."
    );

    return;

}

const result =
    await window.electronAPI.reprintStoreCredit(
        storeCreditNo
    );

        if (result.success) {

            alert(
                `Store Credit No.: ${details.store_credit_no}\n\nPrinted Successfully.`
            );

        }

        else {

            alert(
                result.error ||
                "Unable to print Store Credit."
            );

        }

    }

    catch (error) {

        console.error(error);

        alert(
            "Unable to reprint Store Credit."
        );

    }

}

async function viewBill(billNo, returnContext = null){



    const details =
        await window.electronAPI.getBillDetails(billNo);

        billDetailsReturnContext = returnContext?.type === "customer-profile"
            ? {
                type: "customer-profile",
                customerId: Number(returnContext.customerId),
                historyPage: Number(returnContext.historyPage) || 1
            }
            : { type: "history" };

        const corrections =
    await window.electronAPI.getPaymentCorrections(
        billNo
    );

        currentViewedBill = {

    ...details.bill,

    items: details.items

};

        
    // Hide Bill History
    billHistoryScreen.style.display = "none";
    if (billDetailsReturnContext.type === "customer-profile") customersScreen.style.display = "none";

    // Show the existing Bill Details screen for its existing callers.
    const viewBillScreenElement = document.getElementById("viewBillScreen");
    viewBillScreenElement.style.display = "block";

    resetScrollPosition();

    // Bill Details
    document.getElementById("viewBillNo").innerText =
        details.bill.bill_no;

    document.getElementById("viewBillDate").innerText =
    new Date(details.bill.bill_date)
        .toLocaleDateString("en-GB")
        .replace(/\//g,"-");

    document.getElementById("viewBillTime").innerText =
        formatTime(details.bill.bill_time);

    document.getElementById("viewCustomer").innerText =
        details.bill.customer_name || "-";

    document.getElementById("viewMobile").innerText =
        details.bill.customer_mobile || "-";

    document.getElementById("viewGross").innerText =
        Number(details.bill.gross_amount).toFixed(2);

    document.getElementById("viewDiscount").innerText =
        Number(details.bill.discount_amount).toFixed(2);

    
    document.getElementById("viewNet").innerText =
Math.round(details.bill.net_amount);
    document.getElementById("viewItems").innerText =
        details.bill.total_items;

    document.getElementById("viewQty").innerText =
        details.bill.total_qty;

    document.getElementById("viewTaxable").innerText =
        Number(details.bill.taxable_amount).toFixed(2);
    
    document.getElementById("viewCash").innerText =
        Number(details.bill.cash_amount).toFixed(2);

    document.getElementById("viewUPI").innerText =
        Number(details.bill.upi_amount).toFixed(2);

    document.getElementById("viewCard").innerText =
        Number(details.bill.card_amount).toFixed(2);

    document.getElementById("viewStoreCredit").innerText =
    Number(details.bill.store_credit_amount || 0).toFixed(2);

document.getElementById("viewGiftVoucher").innerText =
    Number(details.bill.gift_voucher_amount || 0).toFixed(2);

        document.getElementById("viewTaxableGST").innerText =
    Number(details.bill.taxable_amount).toFixed(2);

document.getElementById("viewCGST").innerText =
    Number(details.bill.cgst_amount).toFixed(2);

document.getElementById("viewSGST").innerText =
    Number(details.bill.sgst_amount).toFixed(2);

document.getElementById("viewTotalGST").innerText =
    Number(details.bill.gst_amount).toFixed(2);
    
    const tbody =
        document.getElementById("viewBillItems");

    tbody.innerHTML = "";

details.items.forEach(item => {

    const row =
        document.createElement("tr");


    row.innerHTML = `

    <td>${item.barcode}</td>

    <td>${item.brand}</td>

    <td>${item.product_name}</td>

    <td>${item.size}</td>

    <td>${item.colour || "-"}</td>

    <td>${item.qty}</td>

    <td>₹${Math.round(
        Number(item.variable_value) === 1 && item.gross_amount != null
            ? Number(item.gross_amount)
            : Number(item.mrp) || 0
    )}</td>

    <td>₹${Math.round(item.net_amount)}</td>
`;

    tbody.appendChild(row);

});

const historySection =
    document.getElementById(
        "paymentCorrectionHistory"
    );

const historyList =
    document.getElementById(
        "paymentCorrectionList"
    );

historyList.innerHTML = "";

if (corrections.length === 0) {

    historySection.style.display = "none";

}
else {

    historySection.style.display = "block";

    corrections.forEach((correction, index) => {

});
        
corrections.forEach((correction, index) => {

    let html = `

<div class="payment-history-card">

    <div class="payment-history-title">

        🟠 PAYMENT CORRECTION #${corrections.length - index}

    </div>

`;

    if (
        Number(correction.old_cash) !==
        Number(correction.new_cash)
    ) {

        html += `

<div>

<b>Cash</b>

₹${Number(correction.old_cash).toFixed(2)}

→

₹${Number(correction.new_cash).toFixed(2)}

</div>

`;

    }

    if (
        Number(correction.old_upi) !==
        Number(correction.new_upi)
    ) {

        html += `

<div>

<b>UPI</b>

₹${Number(correction.old_upi).toFixed(2)}

→

₹${Number(correction.new_upi).toFixed(2)}

</div>

`;

    }

    if (
        Number(correction.old_card) !==
        Number(correction.new_card)
    ) {

        html += `

<div>

<b>Card</b>

₹${Number(correction.old_card).toFixed(2)}

→

₹${Number(correction.new_card).toFixed(2)}

</div>

`;

    }

    html += `

<div>

<b>Reason</b>

${correction.remarks}

</div>

<div>

<b>Updated By</b>

${correction.corrected_by}

</div>

<div>

<b>Correction Date</b>

${new Date(correction.corrected_at)
    .toLocaleDateString(
        "en-GB",
        {
            day: "2-digit",
            month: "short",
            year: "numeric"
        }
    )}

•

${new Date(correction.corrected_at)
    .toLocaleTimeString(
        "en-IN",
        {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true
        }
    ).toUpperCase()}

</div>

</div>

`;

    historyList.innerHTML += html;

});

}

}

window.viewBill = viewBill;

async function reprintBill(billNo){

    const details =
        await window.electronAPI.getBillDetails(billNo);

    if(!details){

        alert("Unable to load bill.");

        return;

    }

    const billData = {

        ...details.bill,

        items: details.items

    };

    const result =
        await window.electronAPI.printBill(billData);

        if(result.success){

    alert(
        `Bill No.: ${billData.bill_no}\n\nPrinted Successfully.`
    );

}
else{

    alert(result.error);

}

}

const billSearch =
    document.getElementById("billSearch");

const billHistoryPreviousPage =
    document.getElementById("billHistoryPreviousPage");

const billHistoryNextPage =
    document.getElementById("billHistoryNextPage");

const billHistoryPageJump =
    document.getElementById("billHistoryPageJump");

if (billSearch){

    billSearch.addEventListener("input", () => {

        billHistoryKeyword = billSearch.value.trim();
        billHistoryPage = 1;
        loadBills();

    });

}

if (billHistoryPreviousPage) {
    billHistoryPreviousPage.addEventListener("click", () => {
        goToBillHistoryPage(billHistoryPage - 1);
    });
}

if (billHistoryNextPage) {
    billHistoryNextPage.addEventListener("click", () => {
        goToBillHistoryPage(billHistoryPage + 1);
    });
}

if (billHistoryPageJump) {
    billHistoryPageJump.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            handleBillHistoryPageJump();
        }
    });
}

window.reprintBill = reprintBill;

const pdfInvoiceBtn =
    document.getElementById("pdfInvoiceBtn");

if (pdfInvoiceBtn) {

    pdfInvoiceBtn.disabled = false;

    pdfInvoiceBtn.addEventListener(
        "click",
        async () => {

            if (!currentViewedBill){

                return;

            }

            const result =
                await window.electronAPI.saveBillPdf(
                    currentViewedBill
                );

            if(result.success){

                alert(

                    `Bill No.: ${currentViewedBill.bill_no}\n\nPDF Saved Successfully.`

                );

            }

            else if(result !== false){

                alert(result.error);

            }

        }

    );

}

const printInvoiceBtn =
    document.getElementById("printInvoiceBtn");

if (printInvoiceBtn) {

    printInvoiceBtn.addEventListener(
        "click",
        async () => {

            if (!currentViewedBill){

                return;

            }

            const result =
                await window.electronAPI.printBill(
                    currentViewedBill
                );

            if(result.success){

                alert(

                    `Bill No.: ${currentViewedBill.bill_no}\n\nPrinted Successfully.`

                );

            }

            else{

                alert(result.error);

            }

        }

    );

}

document.addEventListener("keydown", (event) => {

    if (event.code !== "F6")
        return;

    if (window.isNewBillCustomerDrawerOpen?.()) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        return;
    }

    if (f6Timer)
        return;

    f6Timer = setTimeout(() => {

    if (window.isNewBillCustomerDrawerOpen?.()) {
        f6Timer = null;
        return;
    }

    systemStatusCard.style.display = "none";
    paymentSummaryCard.style.display = "block";

    storeOverviewCard.style.display = "none";
    businessOverviewCard.style.display = "block";

    f6Timer = null;

}, 2000);

});

document.addEventListener("keyup", (event) => {

    if (event.code !== "F6")
        return;

    if (window.isNewBillCustomerDrawerOpen?.()) {
        if (f6Timer) clearTimeout(f6Timer);
        f6Timer = null;
        return;
    }

    if (f6Timer) {

        clearTimeout(f6Timer);
        f6Timer = null;

    systemStatusCard.style.display = "block";
paymentSummaryCard.style.display = "none";

storeOverviewCard.style.display = "block";
businessOverviewCard.style.display = "none";

    }

});

const correctPaymentBtn =
    document.getElementById("correctPaymentBtn");

const paymentCorrectionModal =
    document.getElementById("paymentCorrectionModal");

const paymentBillNo =
    document.getElementById("correctionBillNo");

const paymentCash =
    document.getElementById("paymentCash");

const paymentUpi =
    document.getElementById("paymentUpi");

const paymentCard =
    document.getElementById("paymentCard");

const paymentRemarks =
    document.getElementById("paymentRemarks");

const paymentTotal =
    document.getElementById("paymentTotal");

const savePaymentCorrectionBtn =
    document.getElementById("savePaymentCorrectionBtn");

const cancelPaymentCorrectionBtn =
    document.getElementById("cancelPaymentCorrectionBtn");

let paymentCorrectionAuthorizationGrant = null;

correctPaymentBtn.onclick = () => {

    if (!currentViewedBill){

        return;

    }

    requireAdminAuthorization("PAYMENT_CORRECTION", grant => {

        paymentCorrectionAuthorizationGrant = grant;

        paymentBillNo.textContent =
            currentViewedBill.bill_no;

        paymentCash.value =
            currentViewedBill.cash_amount;

        paymentUpi.value =
            currentViewedBill.upi_amount;

        paymentCard.value =
            currentViewedBill.card_amount;

        paymentRemarks.value = "";

        paymentCorrectionModal.style.display =
            "flex";

        calculatePaymentTotal();

    });

};

function calculatePaymentTotalLegacy(){

const total =

        Number(paymentCash.value || 0)

        +

        Number(paymentUpi.value || 0)

        +

        Number(paymentCard.value || 0);

    if(!paymentTotal){

    return;

}

paymentTotal.textContent =

        "Total : ₹" +

        total.toFixed(2);

    if(

        Math.abs(

            total -

            currentViewedBill.net_amount

        ) > 0.01

    ){

        paymentTotal.style.color = "red";

        savePaymentCorrectionBtn.disabled = true;

    }

    else{

        paymentTotal.style.color = "green";

        savePaymentCorrectionBtn.disabled = false;

    }

}

function calculatePaymentTotal(){

    const cashPaise = paymentValueToPaise(paymentCash.value);
    const upiPaise = paymentValueToPaise(paymentUpi.value);
    const cardPaise = paymentValueToPaise(paymentCard.value);
    const roundedPayablePaise = paymentValueToPaise(
        currentViewedBill && currentViewedBill.net_amount
    );
    const storeCreditPaise = paymentValueToPaise(
        currentViewedBill && currentViewedBill.store_credit_amount
    );
    const giftVoucherPaise = paymentValueToPaise(
        currentViewedBill && currentViewedBill.gift_voucher_amount
    );

    const settlement = [
        cashPaise,
        upiPaise,
        cardPaise,
        roundedPayablePaise,
        storeCreditPaise,
        giftVoucherPaise
    ].every(value => value !== null)
        ? getPaymentSettlementState({
            roundedPayablePaise,
            storeCreditPaise,
            giftVoucherPaise,
            cashPaise,
            upiPaise,
            cardPaise
        })
        : null;

    if (!paymentTotal) return;

    const wholeRupeeTenders = [cashPaise, upiPaise, cardPaise]
        .every(value => value !== null && value % 100 === 0);
    const valid = Boolean(settlement) && wholeRupeeTenders &&
        settlement.customerTenderPaise === settlement.customerTenderRequiredPaise;

    paymentTotal.textContent = settlement
        ? `Customer Tender : ${formatPaymentPaise(settlement.customerTenderPaise)}`
        : "Customer Tender : Invalid";
    paymentTotal.style.color = valid ? "green" : "red";
    savePaymentCorrectionBtn.disabled = !valid;

}

if (

    paymentCorrectionModal &&

    paymentCash &&

    paymentUpi &&

    paymentCard &&

    paymentTotal &&

    savePaymentCorrectionBtn &&

    cancelPaymentCorrectionBtn

){

    paymentCash.oninput = calculatePaymentTotal;

    paymentUpi.oninput = calculatePaymentTotal;

    paymentCard.oninput = calculatePaymentTotal;

    cancelPaymentCorrectionBtn.onclick = () => {

        paymentCorrectionModal.style.display = "none";

    };

}

savePaymentCorrectionBtn.onclick =
async () => {

    if (!currentViewedBill){

    alert("No bill loaded.");

    return;

}

    if (paymentRemarks.value.trim() === "") {

    alert("Remarks are mandatory.");

    paymentRemarks.focus();

    return;

}

const cash =
    Number(paymentCash.value);

const upi =
    Number(paymentUpi.value);

const card =
    Number(paymentCard.value);

const correctionPaise = [cash, upi, card].map(paymentValueToPaise);
const correctionSettlement = correctionPaise.every(value => value !== null)
    ? getPaymentSettlementState({
        roundedPayablePaise: paymentValueToPaise(currentViewedBill.net_amount),
        storeCreditPaise: paymentValueToPaise(
            currentViewedBill.store_credit_amount
        ),
        giftVoucherPaise: paymentValueToPaise(
            currentViewedBill.gift_voucher_amount
        ),
        cashPaise: correctionPaise[0],
        upiPaise: correctionPaise[1],
        cardPaise: correctionPaise[2]
    })
    : null;

if (
    !correctionSettlement ||
    correctionPaise.some(value => value % 100 !== 0) ||
    correctionSettlement.customerTenderPaise !==
        correctionSettlement.customerTenderRequiredPaise
){

    alert("Payment total must equal the required whole-rupee customer tender.");

    return;

}

if (

    cash < 0 ||

    upi < 0 ||

    card < 0

){

    alert("Payment amounts cannot be negative.");

    return;

}

    const result =
        await window.electronAPI
        .updatePaymentAllocation({

            bill_no:
                currentViewedBill.bill_no,

            cash_amount:
                Number(paymentCash.value),

            upi_amount:
                Number(paymentUpi.value),

            card_amount:
                Number(paymentCard.value),

            remarks:
                paymentRemarks.value.trim(),

            corrected_by:
                "Administrator"

        }, paymentCorrectionAuthorizationGrant);

    paymentCorrectionAuthorizationGrant = null;

        

    if(result.success){

        paymentCorrectionModal.style.display =
            "none";

            paymentCash.value = "";

            paymentUpi.value = "";

            paymentCard.value = "";

            paymentRemarks.value = "";

            paymentTotal.innerText = "";

        await viewBill(
    currentViewedBill.bill_no
);

await loadBills();

alert(
    "Payment allocation updated successfully." +
    (result.activityWarning ? `\n\nWarning: ${result.activityWarning}` : "")
);

}

else{

    alert(result.error);

}

}

let operationalDashboardStarted = false;
let operationalRefreshTimer = null;
let restoreQuiescing = false;

window.electronAPI.onRestoreQuiescing(() => {
    restoreQuiescing = true;
    if (operationalRefreshTimer) {
        clearInterval(operationalRefreshTimer);
        operationalRefreshTimer = null;
    }
});

window.electronAPI.onRestoreResumed(() => {
    restoreQuiescing = false;
    if (operationalDashboardStarted && !operationalRefreshTimer) {
        operationalRefreshTimer = setInterval(() => {
            if (restoreQuiescing) return;
            loadDashboardSummary();
            loadSystemStatus();
        }, 10000);
    }
});

async function startOperationalDashboard() {

    if (operationalDashboardStarted) return;

    operationalDashboardStarted = true;

    const developmentGate = await window.electronAPI.getDevelopmentStartupGateStatus().catch(() => ({ active: false }));
    const developmentBanner = document.getElementById("developmentBusinessDayBypassBanner");
    if (developmentBanner) developmentBanner.hidden = developmentGate.active !== true;

    showScreen(dashboardScreen);

    await Promise.all([
        loadDashboardSummary(),
        loadSystemStatus()
    ]);

    initializeKeyboardShortcuts();

    operationalRefreshTimer = setInterval(() => {
        if (restoreQuiescing) return;
        loadDashboardSummary();
        loadSystemStatus();
    }, 10000);

    window.electronAPI.notifyDashboardReady();
}

window.electronAPI.onOperationalReady(startOperationalDashboard);

window.electronAPI.onSecuritySetupRequired(() => {
    startupSecuritySetupActive = true;
    startupSecuritySetupToken = null;
    showAdministratorSecurityPage();
});

/* =====================================
   SCREEN NAVIGATION
===================================== */

function resetScrollPosition() {

    window.scrollTo(0, 0);

    document.documentElement.scrollTop = 0;

    document.body.scrollTop = 0;

}

function hideAllScreens() {

    if (window.invalidateIntegrationConfigureRequests) {
        window.invalidateIntegrationConfigureRequests();
    }
    if (window.invalidateSystemHealthRequests) {
        window.invalidateSystemHealthRequests();
    }

    dashboardScreen.style.display = "none";

    newBillScreen.style.display = "none";

    paymentScreen.style.display = "none";

    reportsScreen.style.display = "none";

    businessScreen.style.display = "none";
    customersScreen.style.display = "none";
    accountingDataScreen.style.display = "none";
    document.getElementById("managementPnlScreen").style.display = "none";
    document.getElementById("managementAccountingEntriesScreen").style.display = "none";
    document.getElementById("supplierManagementScreen").style.display = "none";
    document.getElementById("expenseTrackerScreen").style.display = "none";
    document.getElementById("expenseHistoryScreen").style.display = "none";

    billHistoryScreen.style.display = "none";

    settingsScreen.style.display = "none";

    settingsPage.style.display = "none";

    document.getElementById("viewBillScreen").style.display = "none";

    document.getElementById("viewStoreCreditScreen").style.display = "none";

    document.getElementById("viewReturnScreen").style.display = "none";

    document.getElementById("viewCreditNoteScreen").style.display = "none";

    resetScrollPosition();

}

function showScreen(screen) {

    hideAllScreens();

    screen.style.display = "block";

}
