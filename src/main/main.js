const {

    app,

    BrowserWindow,

    ipcMain,

    dialog,
    safeStorage,
    screen,

} = require("electron");

const path = require("path");
const fs = require("fs");
const packageInfo = require("../../package.json");

// Script-based Electron launches can otherwise report the Electron runtime version.
app.setVersion(packageInfo.version);

function configureQualificationUserData() {
    const qualificationMode = process.env.KLBS_QUALIFICATION_PROFILE;
    const requestedPath = process.env.KLBS_QUALIFICATION_USER_DATA_PATH;
    if (qualificationMode === undefined && requestedPath === undefined) return;

    if (qualificationMode !== "1" || !app.isPackaged ||
        typeof requestedPath !== "string" || !requestedPath.trim() ||
        !path.isAbsolute(requestedPath)) {
        throw new Error("The KLBS qualification profile settings are incomplete or invalid.");
    }

    const profilePath = path.resolve(requestedPath);
    const expectedProfilePath = path.resolve(
        path.dirname(process.execPath),
        "..",
        "..",
        "dev-data",
        "klbs-3.0.0",
        "qualification-profile"
    );
    const normalizePath = value => process.platform === "win32"
        ? path.resolve(value).toLowerCase()
        : path.resolve(value);
    if (normalizePath(profilePath) !== normalizePath(expectedProfilePath)) {
        throw new Error("The KLBS qualification profile must be inside this Windows qualification project.");
    }

    fs.mkdirSync(profilePath, { recursive: true });
    const projectRoot = fs.realpathSync(path.resolve(path.dirname(process.execPath), "..", ".."));
    const canonicalProfilePath = fs.realpathSync(profilePath);
    const canonicalExpectedPath = path.resolve(
        projectRoot,
        "dev-data",
        "klbs-3.0.0",
        "qualification-profile"
    );
    if (normalizePath(canonicalProfilePath) !== normalizePath(canonicalExpectedPath)) {
        throw new Error("The KLBS qualification profile resolves outside this Windows qualification project.");
    }

    app.setPath("userData", profilePath);
}

configureQualificationUserData();

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
    app.quit();
}
else {

let mainWindow;
let splashWindow = null;
let operationalWindowReady = false;
const nativeDialogQueue = [];
let nativeDialogActive = false;

function restoreWindowAfterNativeDialog(window) {
    if (!window || window.isDestroyed()) return false;
    if (window.isMinimized()) window.restore();
    if (!window.isVisible()) window.show();
    window.focus();
    window.webContents.focus();
    window.webContents.send("dialog:native-closed");
    return true;
}

function enqueueNativeDialog(owner, options) {
    return new Promise((resolve, reject) => {
        nativeDialogQueue.push({ owner, options, resolve, reject });
        pumpNativeDialogQueue();
    });
}

async function pumpNativeDialogQueue() {
    if (nativeDialogActive || nativeDialogQueue.length === 0) return;

    nativeDialogActive = true;
    const request = nativeDialogQueue.shift();
    try {
        if (!request.owner || request.owner.isDestroyed()) {
            throw new Error("Native dialog owner is no longer available.");
        }
        request.resolve(await dialog.showMessageBox(request.owner, request.options));
    }
    catch (error) {
        request.reject(error);
    }
    finally {
        nativeDialogActive = false;
        if (nativeDialogQueue.length === 0) {
            restoreWindowAfterNativeDialog(request.owner);
        }
        pumpNativeDialogQueue();
    }
}

app.on("second-instance", () => {
    if (
        splashWindow &&
        !splashWindow.isDestroyed() &&
        splashWindow.isVisible()
    ) {
        splashWindow.focus();
        return;
    }

    if (
        operationalWindowReady &&
        mainWindow &&
        !mainWindow.isDestroyed()
    ) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        if (!mainWindow.isVisible()) mainWindow.show();
        mainWindow.focus();
    }
});

const { calculateStartupSplashBounds } = require("./startupSplashGeometry");
const {
    isDevelopmentBusinessDayGateBypassEnabled,
    areStartupChecksBlocked
} = require("./developmentStartupGate");
// Capture before dotenv is loaded: activation must be explicit in the launch environment.
const developmentBusinessDayGateBypassActive = isDevelopmentBusinessDayGateBypassEnabled({
    isPackaged: app.isPackaged,
    env: process.env
});

if (!app.isPackaged) {
    require("dotenv").config({
        path: path.resolve(__dirname, "..", "..", ".env")
    });
}

const os = require("os");
const technicalLogger = require("../services/technicalLogger");
const { readAuthoritativeEula } = require("../services/eulaService");

technicalLogger.initialize({
    logDirectory: path.join(app.getPath("userData"), "logs"),
    appVersion: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged,
    sensitivePaths: [
        { value: app.getPath("userData"), label: "[USER_DATA]" },
        { value: app.getPath("temp"), label: "[TEMP]" },
        { value: os.homedir(), label: "[HOME]" }
    ]
});
technicalLogger.info("APPLICATION", "KLBS application session started", {
    version: app.getVersion(),
    platform: process.platform,
    packaged: app.isPackaged
});

let fatalHandling = false;
process.on("uncaughtException", error => {
    if (fatalHandling) return;
    fatalHandling = true;
    technicalLogger.fatal("UNCAUGHT_EXCEPTION", "Uncaught main-process exception", error);
    try { app.exit(1); } catch (_) { process.exitCode = 1; }
});
process.on("unhandledRejection", reason => {
    technicalLogger.error(
        "UNHANDLED_REJECTION",
        "Unhandled main-process promise rejection",
        reason instanceof Error ? reason : new Error(String(reason || "Unknown rejection"))
    );
});

const {
    verifyEmailConnection,
    sendTestEmail,
    sendEmail,
    setIntegrationConfigService
} = require("../services/emailService");
const { createIntegrationOutboxService } = require("../services/integrationOutboxService");
const { createIntegrationStatusService } = require("../services/integrationStatusService");
const { createRemoteDashboardService, IDENTITY: REMOTE_DASHBOARD_IDENTITY } = require("../services/remoteDashboardService");
const { readClosedDsrPayload } = require("../database/dayClosingDsrService");
const { getBackupFolder } = require("../services/backupService");
const { createIntegrationConfigService } = require("../services/integrationConfigService");
const { createBackupEncryptionService } = require("../services/backupEncryptionService");
const { createRestoreHistoryService } = require("../services/restoreHistoryService");
const { REPORTING_MODES, resolveReportingMode } = require("../services/reportingMode");
const {
    recordIntegrationActivity, emailSettingsEvent, dsrSettingsEvent,
    remoteDashboardSettingsEvent, remoteDashboardSecretEvent, remoteDashboardClearEvent,
    connectionEvent, emailTestMessageEvent
} = require("../services/integrationActivityService");

const {
    exportReport
} = require("../database/reportService");

const {
    exportInventory
} = require("../database/inventoryExporter");

const {
    downloadProductMasterTemplate
} = require("../database/productMasterExporter");

const {

    getProductByBarcode,
    getInventorySummary,
    getAllProducts,
    getProductPage,
    searchProductPage,
    searchProducts,
    getLastImport

} = require("../database/productService");

const resetInventory =
    require("../database/resetInventory");

const {
    getSystemStatus,
    getInternetStatus,
    getStartupCheck
} = require("./statusService");

const {
    isRestoreInProgress,
    setRestoreQuiesceHandler
} = require("../services/restoreState");

const database = require("../database/database");
const { databaseReady, closeDatabase } = database;
const { createDynamicMrpService } = require("../database/dynamicMrpService");
const dynamicMrpService = createDynamicMrpService(database);
const { createStyleFamilyService } = require("../database/styleFamilyService");
const styleFamilyService = createStyleFamilyService(database);
const masterRecoveryVerifier = require("../config/masterRecoveryVerifier");
const { createAdministratorSecurityService } = require("../services/administratorSecurityService");
const administratorSecurity = createAdministratorSecurityService(database, {
    masterVerifier: masterRecoveryVerifier
});
const { createManagementAccountingEntryService } = require("../database/managementAccountingEntryService");
const managementAccountingEntryService = createManagementAccountingEntryService(database, {
    security: administratorSecurity
});
const { createSupplierDistributorService } = require("../database/supplierDistributorService");
const supplierDistributorService = createSupplierDistributorService(database, {
    security: administratorSecurity
});
const integrationConfig = createIntegrationConfigService({
    safeStorage,
    storagePath: path.join(app.getPath("userData"), "integration-config.json")
});
setIntegrationConfigService(integrationConfig);
const backupEncryption = createBackupEncryptionService({
    safeStorage,
    storagePath: path.join(app.getPath("userData"), "backup-encryption.json")
});
const restoreHistory = createRestoreHistoryService(path.join(app.getPath("userData"), "restore-history.json"));
const { setBackupEncryptionService, setBackupIntegrationConfigService } = require("../services/backupService");
setBackupEncryptionService(backupEncryption);
setBackupIntegrationConfigService(integrationConfig);
const { createCustomerCrmSyncService } = require("../services/customerCrmSyncService");
const customerCrmSync = createCustomerCrmSyncService({ database, configProvider: () => integrationConfig.resolveCustomerCrmRuntime() });

function requireSecurityGrant(grant, purpose) {
    if (!administratorSecurity.consumeGrant(grant, purpose)) {
        throw new Error("Required authorization is missing, invalid, or has expired.");
    }
}

// A Manager-authorized Stock Inward workspace is scoped to this renderer
// process and is cleared whenever its main frame navigates or exits.
const stockInwardWorkspaceSessions = new Map();
const stockInwardReceiptTickets = new Map();
const stockOutwardWorkspaceSessions = new Map();
const supplierInvoiceConverterSessions = new Map();
function clearStockInwardReceiptTickets(senderId) { stockInwardReceiptTickets.delete(senderId); }
function requireStockInwardRenderer(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized renderer for Stock Inward.");
}
function requireStockInwardWorkspace(event, token) {
    requireStockInwardRenderer(event);
    const session = stockInwardWorkspaceSessions.get(event.sender.id);
    if (!session || !token || session.token !== token || session.purpose !== "INVENTORY_INWARD") {
        throw new Error("Manager authorization is required to access Stock Inward.");
    }
    return session;
}
function requireStockOutwardRenderer(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized renderer for Stock Outward.");
}
function requireCustomerCrmRenderer(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized renderer for Customer CRM.");
}
function requireStockOutwardWorkspace(event, token) {
    requireStockOutwardRenderer(event);
    const session = stockOutwardWorkspaceSessions.get(event.sender.id);
    if (!session || !token || session.token !== token || session.purpose !== "INVENTORY_OUTWARD") {
        throw new Error("Manager authorization is required to access Stock Outward.");
    }
    return session;
}

function requireIntegrationSession(grant, purpose) {
    if (!administratorSecurity.validateGrant(grant, purpose)) {
        throw new Error("Required authorization is missing, invalid, or has expired.");
    }
}

function requireProtectedWorkspace(event, feature) {
    if (!mainWindow || event.sender !== mainWindow.webContents ||
        !administratorSecurity.hasWorkspaceSession(event.sender.id, feature)) {
        throw new Error("Manager authorization is required to access this workspace.");
    }
}

const {

    saveBill,

    validateBillSettlement,

    getNextBillNumber,

    getBills,

    getTransactionHistory,
    getTransactionHistoryPage,

    getBillDetails,

    updatePaymentAllocation,

    getPaymentCorrections,

    getDashboardSummary

} = require("../database/billService");
const customerProfileService = require("../database/customerService");
customerProfileService.setCrmSyncWake(() => customerCrmSync.syncNow().catch(() => {}));

const {
    getBillForReturn,
    getNextReturnNumber,
    saveReturn,
    getStoreCreditDetails,
    getAvailableStoreCreditByMobile,
    getStoreCreditForReprint,
    getReturnDetails,
    getCreditNoteDetails
} = require("../database/returnService");

const {

    createBackup,

    getBackupHistory,

    validateBackup,
    validateDayClosingBackup,

    restoreBackup

} = require("../services/backupService");

const {

    getRendererSettings,

    saveSettings,
    saveStockDocumentPrintSettings,
    saveDevicePrintPreviewSettings

} = require("../database/settingsService");

const storeIdentityService = require("../database/storeIdentityService");
const expenseTrackerService = require("../database/expenseTrackerService");
const managementPnlService = require("../database/managementPnlService");
const { resolveManagementPnlPeriod } = require("../database/managementPnlPeriods");
const { getBusinessDate } = require("../database/businessDate");
const { CURRENT_DB_SCHEMA_VERSION } = require("../database/schemaVersion");
const {
    exportPostedExpenseBatch,
    exportExpenseHistory
} = require("../database/expenseExcelExporter");
const { exportManagementPnlFinancialYear, managementPnlFilename } = require("../database/managementPnlExcelExporter");

const {

    importProducts,
    previewProductDiscounts

} = require(
    "../database/importProducts"
);

const { readDiscountCatalogue, saveProductDiscounts } = require("../database/discountManagement");
let selectedProductWorkbook = null;
let productMasterWritesInProgress = 0;
let activityArchiveInProgress = false;

const inventoryTransactionService = require("../database/inventoryTransactionService");
const stockInwardService = require("../database/stockInwardService");
const stockInwardInvoiceWorkbook = require("../database/stockInwardInvoiceWorkbook");
const { createSupplierInvoiceFormatProfileService } = require("../database/supplierInvoiceFormatProfileService");
const supplierInvoiceFormatProfileService = createSupplierInvoiceFormatProfileService(database);
const stockOutwardService = require("../database/stockOutwardService");
const stockOutwardDeletionAuthorization = stockOutwardService.createStockOutwardDeletionAuthorization();

const {

    connectGoogleDrive

} = require(

    "../services/googleDriveService"

);

const {
    createUpdatePipeline
} = require("../services/updateService");
const updatePipeline = createUpdatePipeline({ currentVersion: app.getVersion() });

const {

    verifyInstalledVersion

} = require(

    "../services/updateVerifier"

);

const {

    getActivities,
    searchActivities,
    getActivityPage,
    archiveActivities,
    previewActivityArchive,
    readActivityArchiveRows,
    logActivity

} = require("../database/activityService");

const {

    exportActivityLog

} = require("../database/activityExporter");

const {

    logApplicationStarted,

    logApplicationClosed,

    logRestoreCompleted,
    logRestoreFailed,


    logDataExported,

    logAdministratorAction,
    logBusinessDayClosed,
    logBusinessDayReopened,
    logDsrSyncSucceeded,
    logDsrSyncFailed

} = require("../database/logService");

const {

    startBackupScheduler,
    stopBackupScheduler

} = require("../services/backupScheduler");

const {

    printBill,

    printStoreCredit,

    saveBillPdf,

    printTestReceipt,

    printDayClosingReceipt,
    printStockInwardReceipt,
    printStockOutwardReceipt,
    printCreditNote,
    saveCreditNotePdf,
    printLayoutPreview

} = require("./printer");


const {
    createDayClosingService
} = require("../database/dayClosingService");
const { createDayClosingHistoryService } = require("../database/dayClosingHistoryService");
const { createDsrSyncService } = require("../services/dsrSyncService");
const { createBusinessSegmentDsrOutboxService } = require("../services/businessSegmentDsrOutboxService");
const { createBusinessSegmentDsrSyncService } = require("../services/businessSegmentDsrSyncService");
const { createConsolidatedReportingPersistenceService } = require("../services/consolidatedReportingPersistenceService");
const { createConsolidatedSheetDeliveryWorker } = require("../services/consolidatedSheetDeliveryWorker");
const { createConsolidatedReportingEmailWorker } = require("../services/consolidatedReportingEmailWorker");
const { createDayClosingDeliveryCoordinator } = require("./dayClosingDeliveryCoordinator");
let activeDayClosingUiAttemptId = null;
let dayClosingFeedback = null;
const reportingMode = resolveReportingMode();
const dsrSyncService = createDsrSyncService({
    configProvider: () => integrationConfig.resolveDsrRuntime()
});
const integrationOutbox = createIntegrationOutboxService({
    database,
    reportingMode,
    logActivity,
    activityExists: event => new Promise((resolve, reject) => database.get(
        `SELECT 1 FROM activities
         WHERE category = ? AND action = ? AND status = ?
           AND reference_no = ? AND details = ? LIMIT 1`,
        [event.category, event.action, event.status, event.reference_no, event.details],
        (error, row) => error ? reject(error) : resolve(Boolean(row))
    )),
    sendEmail,
    syncDsr: payload => dsrSyncService.sync(payload),
    readDsrPayload: snapshotId => readClosedDsrPayload(database, snapshotId, app.getVersion()),
    getEmailConfiguration: () => integrationConfig.resolveEmailRuntime(),
    getBackupPath: async fileName => path.join(await getBackupFolder(), fileName)
});
const integrationStatus = createIntegrationStatusService({ database, legacyOutbox: integrationOutbox });
const businessSegmentDsrSyncService = createBusinessSegmentDsrSyncService({
    configProvider: () => integrationConfig.resolveDsrRuntime()
});
const segmentDsrOutbox = createBusinessSegmentDsrOutboxService({
    database,
    sendEmail,
    syncSheets: payload => businessSegmentDsrSyncService.sync(payload),
    getEmailConfiguration: () => integrationConfig.resolveEmailRuntime(),
    klbsVersion: app.getVersion()
});
const consolidatedReportingPersistence = createConsolidatedReportingPersistenceService({ database });
const consolidatedSheetDeliveryWorker = createConsolidatedSheetDeliveryWorker({
    database,
    integrationConfigProvider: () => integrationConfig.resolveDsrRuntime(),
    logActivity,
    technicalLogger,
    onOutcome: ({ jobId }) => {
        if (!dayClosingFeedback || dayClosingFeedback.jobId !== jobId) return;
        void dayClosingDeliveryCoordinator.readJob(jobId).then(job => {
            if (dayClosingFeedback && dayClosingFeedback.jobId === jobId && mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send("day-closing:progress", {
                    stage: "DSR_RESULT", attemptId: dayClosingFeedback.attemptId,
                    status: job.sheet_status, lastError: job.sheet_last_error, durable: true, refresh: true
                });
            }
        }).catch(() => {});
    }
});
const consolidatedReportingEmailWorker = createConsolidatedReportingEmailWorker({
    database,
    sendEmail,
    getEmailConfiguration: () => integrationConfig.resolveEmailRuntime(),
    getBackupPath: async fileName => path.join(await getBackupFolder(), fileName),
    validateBackup,
    logActivity,
    technicalLogger,
    onOutcome: ({ jobId }) => {
        if (!dayClosingFeedback || dayClosingFeedback.jobId !== jobId) return;
        void dayClosingDeliveryCoordinator.readJob(jobId).then(job => {
            if (dayClosingFeedback && dayClosingFeedback.jobId === jobId && mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send("day-closing:progress", {
                    stage: "EMAIL_RESULT", attemptId: dayClosingFeedback.attemptId,
                    status: job.email_status, lastError: job.email_last_error, durable: true, refresh: true
                });
            }
        }).catch(() => {});
    }
});
const dayClosingDeliveryCoordinator = createDayClosingDeliveryCoordinator({
    database,
    sheetWorker: consolidatedSheetDeliveryWorker,
    emailWorker: consolidatedReportingEmailWorker
});
const remoteDashboard = createRemoteDashboardService({
    database,
    configProvider: () => integrationConfig.resolveRemoteDashboardRuntime(),
    getStatus: async businessDate => {
        const query = (sql, params = []) => new Promise((resolve, reject) => database.get(sql, params, (error, row) => error ? reject(error) : resolve(row || null)));
        const [closing, backup, dsr] = await Promise.all([
            query("SELECT close_status, closed_at FROM day_closing_snapshots WHERE business_date=? ORDER BY close_sequence DESC LIMIT 1", [businessDate]),
            query("SELECT auto_backup_last_success_at FROM settings WHERE id=1"),
            query("SELECT dsr_sync_status, dsr_synced_at FROM day_closing_snapshots WHERE close_status='CLOSED' ORDER BY closed_at DESC LIMIT 1")
        ]);
        return {
            session_started_at: remoteDashboard._test.sessionStartedAt,
            day_closing: { status: closing && closing.close_status === "CLOSED" ? "CLOSED" : "OPEN" },
            backup: backup && backup.auto_backup_last_success_at
                ? { status: "SUCCESS", last_at: backup.auto_backup_last_success_at }
                : { status: "UNAVAILABLE" },
            dsr: dsr
                ? { status: dsr.dsr_sync_status || "UNAVAILABLE", ...(dsr.dsr_synced_at ? { last_at: dsr.dsr_synced_at } : {}) }
                : { status: "UNAVAILABLE" }
        };
    },
    log: (action, metadata) => {
        if (action !== "snapshot-accepted") technicalLogger.info("REMOTE_DASHBOARD", `Remote Dashboard ${action}`, metadata);
    },
    diagnostic: (operation, metadata) => {
        technicalLogger.development("REMOTE_DASHBOARD", operation, metadata);
    }
});
const {
    getDayClosingSummary,
    getDayClosingSnapshot,
    getBusinessDayState,
    ensureOperationalBusinessDay,
    closeBusinessDay,
    reopenBusinessDay,
    retryDsrSync
} = createDayClosingService({
    database,
    getEmailConfiguration: () => integrationConfig.resolveEmailRuntime(),
    dsrSyncService,
    integrationOutbox,
    segmentDsrOutbox,
    consolidatedReportingPersistence,
    reportingMode,
    klbsVersion: app.getVersion(),
    validateDayClosingBackup,
    onProgress: stage => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send("day-closing:progress", { stage, attemptId: activeDayClosingUiAttemptId });
        }
    },
    logBusinessDayClosed,
    logBusinessDayReopened,
    logDsrSyncSucceeded,
    logDsrSyncFailed
});
const dayClosingHistory = createDayClosingHistoryService({ database });

function dayClosingReceiptWithDelivery(snapshot, delivery) {
    if (!delivery) return snapshot;
    return {
        ...snapshot,
        emailStatus: delivery.emailStatus === "DELIVERED" ? "Sent"
            : delivery.emailStatus === "PENDING" ? "Retry queued" : "Failed",
        dsrDeliveryStatus: delivery.dsrStatus === "DELIVERED" ? "Complete"
            : delivery.dsrStatus === "PENDING" ? "Retry queued" : "Failed"
    };
}

let splashShownAt = 0;
let startupSecuritySetupInProgress = false;

let isAppQuitting = false;
let orderlyShutdownLogged = false;
let dayClosingCriticalInProgress = false;
let dayClosingPrintPending = null;

function attachWindowDiagnostics(window, component) {
    window.webContents.on("did-fail-load", (event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
        if (!isMainFrame) return;
        technicalLogger.error(component, "Window content failed to load", null, {
            errorCode,
            errorDescription
        });
    });
    window.webContents.on("render-process-gone", (event, details) => {
        technicalLogger.fatal(component, "Renderer process terminated unexpectedly", null, {
            reason: details && details.reason,
            exitCode: details && details.exitCode
        });
    });
}

app.on("before-quit", () => {
    customerCrmSync.stop();
    remoteDashboard.stop();
    stockInwardService.closeDefaultService().catch(error => technicalLogger.warn("DATABASE", "Stock Inward database connection close failed", { classification: String(error.message || "").slice(0, 200) }));
    stockOutwardService.closeDefaultService().catch(error => technicalLogger.warn("DATABASE", "Stock Outward database connection close failed", { classification: String(error.message || "").slice(0, 200) }));
    if (orderlyShutdownLogged) return;
    orderlyShutdownLogged = true;
    technicalLogger.info("APPLICATION", "KLBS application shutdown requested");
});

function createWindow() {

    mainWindow = new BrowserWindow({

        width: 1400,

        height: 900,

        show: false,

        title: "Kaira Luxe Billing System",

        webPreferences: {

            preload: path.join(
                __dirname,
                "preload.js"
            )

        }

    });

    mainWindow.loadFile(

        path.join(

            __dirname,

            "../renderer/index.html"

        )

    );
    attachWindowDiagnostics(mainWindow, "MAIN_WINDOW");
    mainWindow.webContents.on("did-start-navigation", (_event, _url, _isInPlace, isMainFrame) => {
        if (isMainFrame) {
            stockInwardWorkspaceSessions.delete(mainWindow.webContents.id);
            clearStockInwardReceiptTickets(mainWindow.webContents.id);
            stockOutwardWorkspaceSessions.delete(mainWindow.webContents.id);
            supplierInvoiceConverterSessions.delete(mainWindow.webContents.id);
        }
    });
    mainWindow.webContents.on("render-process-gone", () => {
        stockInwardWorkspaceSessions.delete(mainWindow.webContents.id);
        clearStockInwardReceiptTickets(mainWindow.webContents.id);
        stockOutwardWorkspaceSessions.delete(mainWindow.webContents.id);
        supplierInvoiceConverterSessions.delete(mainWindow.webContents.id);
    });

    mainWindow.on(

        "close",

        async (event) => {

            if (isAppQuitting) {

                return;

            }

            event.preventDefault();

            if (dayClosingCriticalInProgress || dayClosingPrintPending) {
                mainWindow.webContents.send("day-closing:exit-blocked",
                    activeDayClosingUiAttemptId || dayClosingPrintPending && dayClosingPrintPending.attemptId);
                return;
            }

            const result = await dialog.showMessageBox(

                mainWindow,

                {

                    type: "question",

                    buttons: [

                        "Cancel",

                        "Exit"

                    ],

                    defaultId: 1,

                    cancelId: 0,

                    title: "Exit KAIRA LUXE BILLING SYSTEM",

                    message: "Are you sure you want to exit KAIRA LUXE BILLING SYSTEM?"

                }

            );

            if (result.response === 1) {

                isAppQuitting = true;
                technicalLogger.info("APPLICATION", "Orderly application exit confirmed");

                try {

                    await logApplicationClosed();

                }

                catch (error) {

                    console.error(error);

                }

                mainWindow.close();

            }
            else {
                restoreWindowAfterNativeDialog(mainWindow);
            }

        }

    );

}

function createSplashWindow() {
    splashWindow = new BrowserWindow({
        // Hidden staging bounds; measured work-area bounds are applied before first show.
        width: 680,
        height: 590,
        frame: false,
        resizable: false,
        maximizable: false,
        minimizable: false,
        show: false,
        backgroundColor: "#ffffff",
        webPreferences: {
            preload: path.join(__dirname, "startupPreload.js")
        }
    });
    splashWindow.loadFile(path.join(__dirname, "../renderer/startupSplash.html"));
    attachWindowDiagnostics(splashWindow, "STARTUP_SPLASH");
    splashWindow.once("ready-to-show", async () => {
        const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
        await fitSplashToWorkArea(display);
        splashShownAt = Date.now();
        splashWindow.show();
        splashWindow.webContents.send("startup:splash-shown");
    });
    splashWindow.on("closed", () => { splashWindow = null; });
}

async function fitSplashToWorkArea(display = null) {
    if (!splashWindow || splashWindow.isDestroyed()) return null;

    const requiredSize = await splashWindow.webContents.executeJavaScript(
        "window.measureStartupSplashRequiredSize()",
        true
    );
    const targetDisplay = display || screen.getDisplayMatching(splashWindow.getBounds());
    const geometry = calculateStartupSplashBounds(requiredSize, targetDisplay.workArea);

    splashWindow.webContents.setZoomFactor(geometry.scale);
    splashWindow.setBounds({
        x: geometry.x,
        y: geometry.y,
        width: geometry.width,
        height: geometry.height
    }, false);
    return geometry;
}

let integrationOutboxTimer = null;
let integrationOutboxOnline = false;
let legacyReportingSuppressionLogged = false;
function stopIntegrationOutboxDrain() {
    if (integrationOutboxTimer) {
        clearInterval(integrationOutboxTimer);
        integrationOutboxTimer = null;
    }
}

setRestoreQuiesceHandler(() => {
    stopBackupScheduler();
    stopIntegrationOutboxDrain();
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("restore:quiescing");
    }
    return () => {
        startBackupScheduler();
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send("restore:resumed");
        }
        startIntegrationOutboxDrain();
    };
});

function startIntegrationOutboxDrain() {
    if (developmentBusinessDayGateBypassActive) return;
    if (integrationOutboxTimer) return;
    const poll = async () => {
        if (isRestoreInProgress() || dayClosingCriticalInProgress) return;
        try {
            const status = await getSystemStatus();
            const online = Boolean(status.internet && status.internet.online);
            if (dayClosingCriticalInProgress) return;
            if (online) {
                if (reportingMode === REPORTING_MODES.CONSOLIDATED_V2) {
                    try { await consolidatedReportingEmailWorker.processNext(); } catch (error) {
                        technicalLogger.warn("CONSOLIDATED_EMAIL", "Consolidated email drain failed", { classification: String(error.message || "").slice(0, 500) });
                    }
                    if (dayClosingCriticalInProgress) return;
                    try { await consolidatedSheetDeliveryWorker.drain(); } catch (error) {
                        technicalLogger.warn("CONSOLIDATED_SHEET", "Consolidated Sheet drain failed", { classification: String(error.message || "").slice(0, 500) });
                    }
                    if (!legacyReportingSuppressionLogged) {
                        const [legacyDsr, legacySegment] = await Promise.all([integrationOutbox.list(), segmentDsrOutbox.list()]);
                        const pendingDsr = legacyDsr.filter(row => row.delivery_type === "DSR_DAY_CLOSING" && row.status !== "SUCCESS").length;
                        const pendingSegment = legacySegment.filter(row => row.status !== "SUCCESS" || row.sheets_status !== "SUCCESS").length;
                        if (pendingDsr || pendingSegment) {
                            technicalLogger.warn("REPORTING_MODE", "Legacy reporting jobs suppressed in CONSOLIDATED_V2 mode", { pendingDsr, pendingSegment });
                        }
                        legacyReportingSuppressionLogged = true;
                    }
                }
                else {
                    try { await integrationOutbox.drain(); } catch (_) {}
                    try { await segmentDsrOutbox.drain(); } catch (error) {
                        technicalLogger.warn("SEGMENT_DSR", "Segment DSR startup drain failed", { classification: String(error.message || "").slice(0, 500) });
                    }
                }
            }
            integrationOutboxOnline = online;
        } catch (_) {}
    };
    poll();
    integrationOutboxTimer = setInterval(poll, 15000);
}

app.whenReady().then(async () => {

    try {

        await databaseReady;
        await administratorSecurity.initializePermissions();
        customerCrmSync.start();
        technicalLogger.info("DATABASE", "Database readiness checkpoint completed");

        const legacyDsrRetirement = await integrationOutbox.retireLegacyDsrBacklog();
        if (legacyDsrRetirement.retiredCount > 0) {
            technicalLogger.info("INTEGRATIONS", "Retired superseded legacy DSR backlog without delivery", { count: legacyDsrRetirement.retiredCount });
        }

        try {
            const legacySmtp = await new Promise((resolve, reject) => database.get(`
                SELECT smtp_host, smtp_port, smtp_secure, smtp_user, smtp_password, smtp_from
                FROM settings WHERE id = 1
            `, [], (error, row) => error ? reject(error) : resolve(row)));
            const migration = integrationConfig.migrateLegacyEmail(legacySmtp);
            if (migration.migrated) {
                await new Promise((resolve, reject) => database.run(
                    "UPDATE settings SET smtp_password = NULL WHERE id = 1",
                    [], error => error ? reject(error) : resolve()
                ));
                technicalLogger.info("INTEGRATIONS", "Legacy SMTP credential moved to Windows secure storage");
            }
        }
        catch (error) {
            technicalLogger.warn("INTEGRATIONS", "Legacy SMTP secure-storage migration was deferred", {
                classification: "SECURE_STORAGE_UNAVAILABLE"
            });
        }

        const restoreIndex =
            process.argv.indexOf(
                "--restore-completed"
            );

        const restoreFileName =
            restoreIndex !== -1 &&
            process.argv[restoreIndex + 1]
                ? path.basename(
                    process.argv[restoreIndex + 1]
                )
                : null;
        const restoreModeIndex = process.argv.indexOf("--restore-mode");
        const restoreMode = restoreModeIndex !== -1 && process.argv[restoreModeIndex + 1]
            ? process.argv[restoreModeIndex + 1]
            : "FULL";

        if (restoreFileName) {

            try {

                await restoreHistory.record({ fileName: restoreFileName, mode: restoreMode, status: "SUCCESS", actor: "ADMINISTRATOR" });
                await logRestoreCompleted(restoreFileName, restoreMode);

            }
            catch (error) {

                console.error(
                    "Restore Activity Log Error:",
                    error
                );

            }

        }

        try {

            await logApplicationStarted();

        }
        catch (error) {

            console.error(
                "Application Start Activity Log Error:",
                error
            );
        }

        createWindow();
        createSplashWindow();
        if (!developmentBusinessDayGateBypassActive) {
            startIntegrationOutboxDrain();
            remoteDashboard.start();
        }

    }

    catch (error) {

        technicalLogger.fatal(
            "APPLICATION_STARTUP",
            "KLBS startup failed before operational readiness",
            error
        );

        console.error(
            "✗ Kaira Luxe Billing System database initialization failed:",
            error
        );

        const newerSchema = error && error.code === "KLBS_DB_SCHEMA_NEWER";
        const restoreRecoveryBlocked = error && (
            error.code === "KLBS_RESTORE_RECOVERY_REQUIRED" ||
            error.code === "KLBS_RESTORE_STATE_INVALID"
        );
        await dialog.showMessageBox({

            type: "error",

            title: newerSchema
                ? "DATABASE VERSION NOT SUPPORTED"
                : restoreRecoveryBlocked ? "RESTORE RECOVERY REQUIRED" : "Database Initialization Failed",

            message:
                "Kaira Luxe Billing System could not initialize its database.",

            detail: newerSchema
                ? "This database was created by a newer version of Kaira Luxe Billing System.\n\nInstall the required newer KLBS version to continue."
                : restoreRecoveryBlocked
                    ? "An interrupted database restore could not be recovered safely. No blank database was created. Contact support before continuing."
                    : "Kaira Luxe Billing System could not initialize its database."

        });

        app.quit();

    }

});

ipcMain.handle(
    'select-excel-file',
    async event => {
        if (!mainWindow || event.sender !== mainWindow.webContents) return null;
        selectedProductWorkbook = null;

        const result =
            await dialog.showOpenDialog({

                properties: ['openFile'],

                filters: [
                    {
                        name: 'Excel Files',
                        extensions: [
                            'xlsx',
                            'xls'
                        ]
                    }
                ]

            });

        if (result.canceled) {

            return null;

        }

        const filePath = result.filePaths[0] || null;
        if (filePath) {
            selectedProductWorkbook = { filePath, senderId: event.sender.id, discounts: null };
        }
        return filePath;

    }
);

ipcMain.handle("startup:get-metadata", () => ({
    version: app.getVersion(),
    developer: "Himanish Patnaik",
    copyright: "© 2026 Himanish Patnaik",
    developmentBusinessDayGateBypassActive,
    managerDayReopenAuthorizationRequired: !administratorSecurity.isManagerAuthorizationDisabled("DAY_REOPEN")
}));

ipcMain.handle("startup:fit-splash", async event => {
    if (!splashWindow || event.sender !== splashWindow.webContents) {
        return { success: false, error: "Startup splash geometry request rejected." };
    }
    return fitSplashToWorkArea();
});

ipcMain.handle("startup:run-check", async (event, checkName) => {
    const check = await getStartupCheck(checkName, {
        getAdministratorSecurityStatus: () => administratorSecurity.getStatus(),
        getBusinessDayState
    });
    return developmentBusinessDayGateBypassActive
        ? { ...check, developmentBusinessDayGateBypassActive: true }
        : check;
});

ipcMain.handle("development:get-startup-gate-status", event => ({
    success: Boolean(mainWindow && event.sender === mainWindow.webContents),
    active: Boolean(mainWindow && event.sender === mainWindow.webContents && developmentBusinessDayGateBypassActive)
}));

ipcMain.handle("startup:retry-remote-dashboard", async event => {
    if (!splashWindow || event.sender !== splashWindow.webContents) {
        return { success: false, error: "Startup Remote Dashboard retry request rejected." };
    }
    if (developmentBusinessDayGateBypassActive) {
        return { success: false, error: "Automatic integration retry is disabled while Development Bypass is active." };
    }
    await remoteDashboard.drain({ force: true });
    return { success: true };
});

ipcMain.handle("startup:exit", () => {
    isAppQuitting = true;
    app.quit();
    return { success: true };
});

ipcMain.handle("startup:reopen-closed-day", async (event, data) => {
    if (!splashWindow || event.sender !== splashWindow.webContents) {
        return { success: false, error: "Startup recovery request rejected." };
    }
    const reason = String(data && data.reason || "").trim();
    const pin = String(data && data.pin || "");
    if (!reason) return { success: false, error: "Day Re-open reason is required." };
    const authorization = await administratorSecurity.authorizePin(pin, "DAY_REOPEN");
    if (!authorization.success) return authorization;
    requireSecurityGrant(authorization.grant, "DAY_REOPEN");
    return reopenBusinessDay(reason);
});

ipcMain.handle("startup:close-previous-day", async (event, data) => {
    if (!splashWindow || event.sender !== splashWindow.webContents) {
        return { success: false, error: "Startup recovery request rejected." };
    }
    if (developmentBusinessDayGateBypassActive) {
        return { success: false, error: "Day Closing is disabled while Development Bypass is active." };
    }
    const targetDate = String(data && data.businessDate || "");
    const pin = String(data && data.pin || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) ||
        (!administratorSecurity.isManagerAuthorizationDisabled("DAY_REOPEN") && !/^\d{4}$/.test(pin))) {
        return { success: false, error: "Enter the pending business date and valid 4-digit Manager PIN." };
    }
    const state = await getBusinessDayState();
    if (state.pendingPreviousBusinessDate !== targetDate) {
        return { success: false, error: "The pending previous business day has changed. Please retry checks." };
    }
    const authorization = await administratorSecurity.authorizePin(pin, "DAY_REOPEN");
    if (!authorization.success) return authorization;
    requireSecurityGrant(authorization.grant, "DAY_REOPEN");
    return closeBusinessDay(targetDate);
});

ipcMain.handle("startup:open-security-setup", async event => {
    if (!splashWindow || event.sender !== splashWindow.webContents) {
        return { success: false, error: "Startup security request rejected." };
    }
    const status = await administratorSecurity.getStatus();
    if (status.initialized && status.managerPinConfigured) {
        return { success: false, error: "Security setup is already complete." };
    }
    if (startupSecuritySetupInProgress) {
        return { success: true, alreadyOpen: true };
    }
    startupSecuritySetupInProgress = true;
    await dialog.showMessageBox(splashWindow, {
        type: "warning",
        title: "Security Setup Incomplete",
        message: "KLBS security setup is incomplete.",
        detail: "Both Administrator PIN and Manager PIN must be configured before normal operation can continue."
    });
    if (mainWindow.webContents.isLoadingMainFrame()) {
        await new Promise(resolve => mainWindow.webContents.once("did-finish-load", resolve));
    }
    mainWindow.webContents.send("startup:security-setup-required", status);
    mainWindow.maximize();
    mainWindow.show();
    mainWindow.focus();
    splashWindow.hide();
    return { success: true };
});

ipcMain.handle("startup:security-setup-complete", async event => {
    if (!mainWindow || event.sender !== mainWindow.webContents || operationalWindowReady) {
        return { success: false, error: "Startup security completion request rejected." };
    }
    const status = await administratorSecurity.getStatus();
    if (!status.initialized || !status.managerPinConfigured) {
        return { success: false, error: "Both Administrator PIN and Manager PIN must be configured." };
    }
    administratorSecurity.clearStartupSetupSessions();
    startupSecuritySetupInProgress = false;
    mainWindow.hide();
    if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.show();
        splashWindow.focus();
        splashWindow.webContents.send("startup:security-setup-completed");
    }
    return { success: true };
});

ipcMain.handle("startup:verify-master-pin", (event, masterPin) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || !startupSecuritySetupInProgress) {
        return { success: false, error: "Startup security setup request rejected." };
    }
    return administratorSecurity.beginStartupSetup(masterPin);
});

ipcMain.handle("startup:configure-missing-administrator-pin", (event, data) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || !startupSecuritySetupInProgress) {
        return { success: false, error: "Startup security setup request rejected." };
    }
    return administratorSecurity.configureMissingAdministratorPin(data);
});

ipcMain.handle("startup:configure-missing-manager-pin", (event, data) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || !startupSecuritySetupInProgress) {
        return { success: false, error: "Startup security setup request rejected." };
    }
    return administratorSecurity.configureMissingManagerPin(data);
});

ipcMain.handle("startup:ready", async event => {

    if (!splashWindow || event.sender !== splashWindow.webContents) {
        return { success: false };
    }

    const readinessDependencies = {
        getAdministratorSecurityStatus: () => administratorSecurity.getStatus(),
        getBusinessDayState
    };
    const readinessChecks = await Promise.all([
        "database", "databaseIntegrity", "productInventory",
        "administratorSecurity", "businessDay"
    ].map(checkName => getStartupCheck(checkName, readinessDependencies)));
    if (areStartupChecksBlocked(readinessChecks, developmentBusinessDayGateBypassActive)) {
        return { success: false, error: "System readiness conditions are not satisfied." };
    }

    if (mainWindow && !mainWindow.isDestroyed()) {

        if (mainWindow.webContents.isLoadingMainFrame()) {
            await new Promise(resolve => {
                mainWindow.webContents.once(
                    "did-finish-load",
                    resolve
                );
            });
        }

        /*
         * Keep the splash visible until the hidden
         * operational Dashboard confirms that its
         * initial data/status initialization is complete.
         */

        const dashboardReady = new Promise(resolve => {

            const onDashboardReady = dashboardEvent => {

                if (
                    !mainWindow ||
                    mainWindow.isDestroyed() ||
                    dashboardEvent.sender !== mainWindow.webContents
                ) {
                    return;
                }

                ipcMain.removeListener(
                    "startup:dashboard-ready",
                    onDashboardReady
                );

                resolve();
            };

            ipcMain.on(
                "startup:dashboard-ready",
                onDashboardReady
            );
        });

        /*
         * Tell the hidden renderer to initialize
         * the operational Dashboard.
         */

        mainWindow.webContents.send(
            "startup:operational-ready"
        );

        /*
         * Wait until app.js confirms that the Dashboard,
         * System Status and operational initialization
         * have completed.
         */

        await dashboardReady;

        // Persist OPEN only after the operational renderer has completed readiness.
        // Security/setup and blocked previous-day screens never reach this point.
        await ensureOperationalBusinessDay();

        // Scheduled backups begin only after database and operational renderer readiness.
        startBackupScheduler();

/*
 * Keep the splash visible for a minimum of 8 seconds
 * from the moment it was actually shown.
 *
 * If Dashboard initialization itself takes longer than
 * 8 seconds, no additional delay is added.
 */

const minimumSplashDuration = 8000;

const splashElapsed =
    splashShownAt > 0
        ? Date.now() - splashShownAt
        : minimumSplashDuration;

const remainingSplashTime =
    Math.max(
        0,
        minimumSplashDuration - splashElapsed
    );

if (remainingSplashTime > 0) {
    await new Promise(resolve =>
        setTimeout(resolve, remainingSplashTime)
    );
}

/*
 * Only now reveal KLBS.
 */

operationalWindowReady = true;
mainWindow.maximize();
mainWindow.show();
mainWindow.focus();
    }

    /*
     * Close the splash LAST, after the operational
     * application is already ready and visible.
     */

    if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.close();
    }

    return { success: true };
});

ipcMain.handle("security:get-status", () => administratorSecurity.getStatus());
ipcMain.handle("security:get-permissions", (event) =>
    mainWindow && event.sender === mainWindow.webContents
        ? administratorSecurity.getPermissionMatrix()
        : null);
ipcMain.handle("security:get-authorization-role", (event, purpose) =>
    mainWindow && event.sender === mainWindow.webContents
        ? administratorSecurity.getAuthorizationRole(purpose)
        : null);
ipcMain.handle("security:authorize-pin", (event, pin, purpose) =>
    administratorSecurity.authorizePin(pin, purpose));
ipcMain.handle("security:pin-management-open", (event, administratorGrant, masterGrant) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("PIN Management request rejected.");
    return administratorSecurity.openPinManagementSession(administratorGrant, masterGrant, event.sender.id);
});
ipcMain.handle("security:pin-permissions-save", async (event, sessionToken, permissions) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("PIN Management request rejected.");
    return administratorSecurity.savePinPermissions(sessionToken, permissions, event.sender.id);
});
ipcMain.handle("security:pin-management-close", (event, sessionToken) =>
    mainWindow && event.sender === mainWindow.webContents
        ? administratorSecurity.closePinManagementSession(sessionToken, event.sender.id)
        : false);
ipcMain.handle("security:pin-management-activity", (event, sessionToken) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return { active: false };
    return administratorSecurity.recordPinManagementActivity(sessionToken, event.sender.id);
});
ipcMain.handle("security:pin-permissions-restore-defaults", async (event, sessionToken) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("PIN Management request rejected.");
    return administratorSecurity.restoreDefaultPermissionMatrix(sessionToken, event.sender.id);
});
ipcMain.handle("security:workspace-open", (event, grant, purpose) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Protected workspace request rejected.");
    if (!["CUSTOMERS_MODULE_ACCESS", "SUPPLIERS_MODULE_ACCESS", "ACCOUNTING_DATA_MODULE_ACCESS"].includes(purpose)) {
        throw new Error("Unsupported protected workspace.");
    }
    return administratorSecurity.openWorkspaceSession(grant, purpose, event.sender.id);
});
ipcMain.handle("security:workspace-has", (event, feature) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return false;
    if (!["customers", "suppliers", "accountingData"].includes(feature)) return false;
    return administratorSecurity.hasWorkspaceSession(event.sender.id, feature);
});
ipcMain.handle("security:workspace-close", (event, feature) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return false;
    if (!["customers", "suppliers", "accountingData"].includes(feature)) return false;
    return administratorSecurity.closeWorkspaceSession(event.sender.id, feature);
});
ipcMain.handle("security:discard-grant", (event, grant, purpose) =>
    mainWindow && event.sender === mainWindow.webContents
        ? administratorSecurity.discardGrant(grant, purpose)
        : false);
ipcMain.handle("security:change-pin", (event, data) =>
    administratorSecurity.changePin(data.currentPin, data.newPin, data.confirmPin));
ipcMain.handle("security:recover", (event, data) =>
    administratorSecurity.recoverPin(data));
ipcMain.handle("security:recover-manager-pin", (event, data) =>
    administratorSecurity.recoverManagerPin(data || {}));
ipcMain.handle("security:configure-manager-pin", (event, data, grant) => {
    requireSecurityGrant(grant, "MANAGER_PIN_MANAGEMENT");
    const managerPinData = data || {};
    return administratorSecurity.configureManagerPin(
        managerPinData.newPin,
        managerPinData.confirmPin,
        "ADMINISTRATOR"
    );
});

function requireDiscountRenderer(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized Product Master request.");
    if (isRestoreInProgress()) throw new Error("Product Master is unavailable during database restore.");
}

function productWorkbookSelection(event, filePath) {
    requireDiscountRenderer(event);
    if (selectedProductWorkbook?.senderId !== event.sender.id || selectedProductWorkbook.filePath !== filePath) {
        throw new Error("Choose the Product Master workbook again.");
    }
    return selectedProductWorkbook;
}

ipcMain.handle("preview-product-discounts", async (event, filePath) => {
    try {
        const selection = productWorkbookSelection(event, filePath);
        await databaseReady;
        const discounts = await previewProductDiscounts(filePath);
        if (productWorkbookSelection(event, filePath) !== selection) {
            throw new Error("The selected workbook changed. Preview it again.");
        }
        selection.discounts = new Map(discounts.map(row => [row.barcode, row]));
        return { success: true, discounts };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

ipcMain.handle(
    'import-products',
    async (event, filePath, grant, approvedBarcodes = []) => {
        try {
            await databaseReady;
            const selection = productWorkbookSelection(event, filePath);
            if (!selection.discounts || !Array.isArray(approvedBarcodes) || approvedBarcodes.length > selection.discounts.size ||
                approvedBarcodes.some(barcode => !selection.discounts.has(barcode))) {
                throw new Error("Choose discount changes from the current workbook preview.");
            }
            requireSecurityGrant(grant, "PRODUCT_IMPORT");
            selectedProductWorkbook = null;
            const approved = new Map(approvedBarcodes.map(barcode => [barcode, selection.discounts.get(barcode)]));
            productMasterWritesInProgress++;
            try {
                return await importProducts(filePath, approved);
            } finally {
                productMasterWritesInProgress--;
            }
        } catch (error) {
            console.error(error);
            return { success: false, error: error.message };
        }
    }
);

ipcMain.handle("discount-management:list", async event => {
    try {
        requireDiscountRenderer(event);
        await databaseReady;
        requireDiscountRenderer(event);
        return { success: true, products: await readDiscountCatalogue(database) };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

ipcMain.handle("discount-management:save", async (event, grant, entries, reason) => {
    try {
        requireDiscountRenderer(event);
        requireSecurityGrant(grant, "PRODUCT_DISCOUNT_UPDATE");
        await databaseReady;
        requireDiscountRenderer(event);
        productMasterWritesInProgress++;
        try {
            return { success: true, count: await saveProductDiscounts(database.databasePath, entries, reason) };
        } finally {
            productMasterWritesInProgress--;
        }
    } catch (error) {
        return { success: false, error: error.message };
    }
});

ipcMain.handle(
    'get-product',
    async (event, barcode) => {

        try {

            const product =
                await getProductByBarcode(
                    barcode
                );

            return product;

        } catch (error) {

            console.error(error);

            return null;

        }

    }
);

function requireCustomerProfileRenderer(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
        throw new Error("Customer profile request rejected.");
    }
}
function requireCustomersWorkspace(event) {
    requireCustomerProfileRenderer(event);
    requireProtectedWorkspace(event, "customers");
}

ipcMain.handle("customers:find-by-mobile", async (event, mobile) => {
    requireCustomerProfileRenderer(event);
    return customerProfileService.findCustomersByMobile(mobile);
});
ipcMain.handle("customers:get-profile", async (event, customerId) => {
    requireCustomerProfileRenderer(event);
    return customerProfileService.getCustomerProfile(customerId);
});
ipcMain.handle("customers:create-profile", async (event, data) => {
    requireCustomerProfileRenderer(event);
    return customerProfileService.createCustomerProfile(data || {});
});
ipcMain.handle("customers:create-management-profile", async (event, data) => {
    requireCustomersWorkspace(event);
    return customerProfileService.createCustomerProfile(data || {});
});
ipcMain.handle("customers:update-profile", async (event, customerId, data) => {
    requireCustomerProfileRenderer(event);
    return customerProfileService.updateCustomerProfile(customerId, data || {});
});
ipcMain.handle("customers:update-management-profile", async (event, customerId, data) => {
    requireCustomersWorkspace(event);
    return customerProfileService.updateCustomerProfile(customerId, data || {});
});
ipcMain.handle("customers:purchase-history", async (event, customerId) => {
    requireCustomerProfileRenderer(event);
    return customerProfileService.getCustomerPurchaseHistory(customerId);
});
ipcMain.handle("customers:purchase-history-page", async (event, customerId, options) => {
    requireCustomerProfileRenderer(event);
    return customerProfileService.getCustomerPurchaseHistoryPage(customerId, options || {});
});
ipcMain.handle("customers:list-directory", async (event, search) => {
    requireCustomersWorkspace(event);
    return customerProfileService.listCustomerDirectory(search);
});
ipcMain.handle("customers:get-management-profile", async (event, customerId) => {
    requireCustomersWorkspace(event);
    return customerProfileService.getCustomerManagementProfile(customerId);
});

function requireSupplierRenderer(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Supplier request rejected.");
    if (!administratorSecurity.hasWorkspaceSession(event.sender.id, "suppliers") &&
        !administratorSecurity.hasWorkspaceSession(event.sender.id, "accountingData")) {
        throw new Error("Manager authorization is required to access Suppliers.");
    }
}
function requireSupplierAccountingRenderer(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Supplier Accounts request rejected.");
    requireProtectedWorkspace(event, "accountingData");
}
ipcMain.handle("suppliers:options", async event => { requireSupplierRenderer(event); return supplierDistributorService.getOptions(); });
ipcMain.handle("suppliers:brand-create", async (event, value) => { requireSupplierRenderer(event); return supplierDistributorService.createSupplierBrand(value); });
ipcMain.handle("suppliers:product-segment-create", async (event, value) => { requireSupplierRenderer(event); return supplierDistributorService.createSupplierProductSegment(value); });
ipcMain.handle("suppliers:list", async (event, options) => { requireSupplierRenderer(event); return supplierDistributorService.listSuppliers(options || {}); });
ipcMain.handle("suppliers:accounts-list", async (event, options) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.listSupplierAccounts(options || {}); });
ipcMain.handle("suppliers:get", async (event, code) => { requireSupplierRenderer(event); return supplierDistributorService.getSupplierByCode(code); });
ipcMain.handle("suppliers:payment-context", async (event, code, amountPaise) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.getSupplierPaymentContext(code, amountPaise); });
ipcMain.handle("suppliers:create", async (event, input) => { requireSupplierRenderer(event); return supplierDistributorService.createSupplier(input || {}); });
ipcMain.handle("suppliers:update", async (event, code, input) => { requireSupplierRenderer(event); return supplierDistributorService.updateSupplier(code, input || {}); });
ipcMain.handle("suppliers:relationship-add", async (event, code, input) => { requireSupplierRenderer(event); return supplierDistributorService.addSupplierRelationship(code, input || {}); });
ipcMain.handle("suppliers:relationship-update", async (event, code, previous, input) => { requireSupplierRenderer(event); return supplierDistributorService.updateSupplierRelationship(code, previous || {}, input || {}); });
ipcMain.handle("suppliers:relationship-remove", async (event, code, input) => { requireSupplierRenderer(event); return supplierDistributorService.removeSupplierRelationship(code, input || {}); });
ipcMain.handle("suppliers:relationship-end", async (event, code, relationshipCode, effectiveTo) => { requireSupplierRenderer(event); return supplierDistributorService.endSupplierRelationship(code, relationshipCode, effectiveTo); });
ipcMain.handle("suppliers:brand-search", async (event, value) => { requireSupplierRenderer(event); return supplierDistributorService.searchSuppliersByBrand(value); });
ipcMain.handle("suppliers:post-invoice", async (event, input) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.postInvoice(input || {}, administratorSecurity.issueWorkspaceGrant(event.sender.id, "SUPPLIER_INVOICE_POST")); });
ipcMain.handle("suppliers:post-payment", async (event, input, grant) => {
    requireSupplierAccountingRenderer(event);
    try { return await supplierDistributorService.postPayment(input || {}, administratorSecurity.issueWorkspaceGrant(event.sender.id, "SUPPLIER_PAYMENT_POST")); }
    catch (error) {
        if (error.code === "SUPPLIER_PAYMENT_EXCEEDS_OUTSTANDING") return { success: false, error: error.message, code: error.code };
        throw error;
    }
});
ipcMain.handle("suppliers:post-opening", async (event, input) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.postOpeningBalance(input || {}, administratorSecurity.issueWorkspaceGrant(event.sender.id, "SUPPLIER_OPENING_BALANCE_POST")); });
ipcMain.handle("suppliers:openings", async (event, supplierCode) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.listOpeningBalances(supplierCode); });
ipcMain.handle("suppliers:post-credit-note", async (event, input) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.postCreditNote(input || {}, administratorSecurity.issueWorkspaceGrant(event.sender.id, "SUPPLIER_CREDIT_NOTE_POST")); });
ipcMain.handle("suppliers:credit-notes", async (event, supplierCode) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.listCreditNotes(supplierCode); });
ipcMain.handle("suppliers:liabilities", async (event, supplierCode) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.listOpenLiabilities(supplierCode); });
ipcMain.handle("suppliers:statement", async (event, supplierCode) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.listSupplierStatement(supplierCode); });
ipcMain.handle("suppliers:invoices", async (event, supplierId) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.listInvoices(supplierId); });
ipcMain.handle("suppliers:invoice", async (event, code) => { requireSupplierAccountingRenderer(event); const invoice=await supplierDistributorService.getInvoice(code);return invoice?{...invoice,lines:await supplierDistributorService.listInvoiceLines(code)}:null; });
ipcMain.handle("suppliers:payments", async (event, supplierId) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.listPayments(supplierId); });
ipcMain.handle("suppliers:history", async (event, supplierId) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.listAccountHistory(supplierId); });
ipcMain.handle("suppliers:invoice-lines", async (event, code) => { requireSupplierAccountingRenderer(event); return supplierDistributorService.listInvoiceLines(code); });
ipcMain.handle("suppliers:export-account", async (event, supplierId) => {
    requireSupplierAccountingRenderer(event);
    try {
        const data = await supplierDistributorService.getSupplierExportData(supplierId);
        const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
            defaultPath: `${data.store.storeCode}_${data.supplier.supplier_code}_Supplier_Account.xlsx`,
            filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }]
        });
        if (canceled) return { success: false, cancelled: true };
        const { exportSupplierAccount } = require("../database/supplierExcelExporter");
        return await exportSupplierAccount(data, filePath);
    } catch (error) { return { success: false, error: error.message }; }
});

/* ============================================================
   INVENTORY TRANSACTION HANDLERS
============================================================ */

ipcMain.handle("inventory:style-search", async (event, input) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
        throw new Error("Unauthorized renderer for Product Search.");
    }
    await databaseReady;
    return styleFamilyService.resolveStyleFamily(input);
});
ipcMain.handle("dynamic-mrp:billing-options", async (event, barcode, currentCart) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized Dynamic MRP request.");
    await databaseReady;
    return dynamicMrpService.getBillingOptions(barcode, currentCart);
});
ipcMain.handle("dynamic-mrp:return-cost-options", async (event, billItemId, grant) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized Dynamic MRP request.");
    await databaseReady;
    return dynamicMrpService.getReturnCostOptions(billItemId);
});

function stockInwardInput(input) {
    const value = { ...(input || {}) };
    delete value.authorizationGrant;
    value.actor = "MANAGER";
    return value;
}
ipcMain.handle("stock-outward:enter", async (event, grant) => {
    requireStockOutwardRenderer(event);
    requireSecurityGrant(grant, "INVENTORY_OUTWARD");
    const token = require("crypto").randomBytes(32).toString("hex");
    stockOutwardWorkspaceSessions.set(event.sender.id, { token, purpose: "INVENTORY_OUTWARD", actorRole: "MANAGER" });
    return { token };
});
ipcMain.handle("stock-outward:exit", async (event, token) => {
    requireStockOutwardWorkspace(event, token);
    stockOutwardWorkspaceSessions.delete(event.sender.id);
    return { success: true };
});
function stockOutwardIpcError(error) {
    if (typeof error?.code === "string" && error.code.startsWith("STOCK_OUTWARD_")) {
        return new Error(`KLBS_STOCK_OUTWARD_ERROR:${JSON.stringify({
            code: error.code,
            ...(Number.isSafeInteger(error.available) ? { available: error.available } : {}),
            ...(Number.isSafeInteger(error.alreadyAdded) ? { alreadyAdded: error.alreadyAdded } : {}),
            ...(Number.isSafeInteger(error.requested) ? { requested: error.requested } : {}),
            ...(typeof error.productName === "string" ? { productName: error.productName } : {})
        })}`);
    }
    return error;
}
const stockOutwardCalls = {
    "stock-outward:resume-list": () => stockOutwardService.listResumable(),
    "stock-outward:history": (_event, input) => stockOutwardService.listHistory(input || {}),
    "stock-outward:create": (_event, input) => stockOutwardService.createDraft(input || {}, "MANAGER"),
    "stock-outward:load": (_event, id) => stockOutwardService.load(id),
    "stock-outward:update-context": (_event, input) => stockOutwardService.updateContext(input || {}),
    "stock-outward:save-draft": (_event, input) => stockOutwardService.saveDraft(input || {}),
    "stock-outward:mrp-buckets": (_event, barcode) => dynamicMrpService.getBuckets(barcode),
    "stock-outward:mrp-allocations": (_event, id) => dynamicMrpService.getMovementAllocations(id),
    "stock-outward:mrp-allocate": (_event, input) => dynamicMrpService.configureMovementAllocations({ ...(input || {}), actor: "MANAGER" }),
    "stock-outward:scan": async (_event, input) => {
        try { return await stockOutwardService.scan(input || {}); }
        catch (error) {
            if (typeof error?.code === "string" && error.code.startsWith("STOCK_OUTWARD_")) {
                return { success: false, error: {
                    code: error.code,
                    ...(Number.isSafeInteger(error.available) ? { available: error.available } : {}),
                    ...(Number.isSafeInteger(error.alreadyAdded) ? { alreadyAdded: error.alreadyAdded } : {}),
                    ...(Number.isSafeInteger(error.requested) ? { requested: error.requested } : {}),
                    ...(typeof error.productName === "string" ? { productName: error.productName } : {})
                } };
            }
            throw error;
        }
    },
    "stock-outward:edit-line": async (_event, input) => {
        try { return await stockOutwardService.editLine(input || {}); }
        catch (error) { throw stockOutwardIpcError(error); }
    },
    "stock-outward:remove-line": (_event, input) => stockOutwardService.removeLine(input || {}),
    "stock-outward:cancel": (_event, input) => stockOutwardService.cancelDraft(input?.movementId, "MANAGER")
};
for (const [channel, operation] of Object.entries(stockOutwardCalls)) {
    ipcMain.handle(channel, async (event, token, ...args) => {
        requireStockOutwardWorkspace(event, token);
        await databaseReady;
        return operation(event, ...args);
    });
}
ipcMain.handle("stock-outward:post", async (event, token, input) => {
    requireStockOutwardWorkspace(event, token);
    await databaseReady;
    try {
        return await stockOutwardService.post({ ...(input || {}), actor: "MANAGER" });
    } catch (error) {
        technicalLogger.error("INVENTORY", "Stock Outward document posting failed", error, { movementId: input?.movementId });
        throw error;
    }
});
ipcMain.handle("stock-outward:delete", async (event, token, input) => {
    const session = requireStockOutwardWorkspace(event, token);
    await databaseReady;
    try {
        return await stockOutwardService.deleteDocument({
            movementId: input?.movementId,
            emptyOnly: input?.emptyOnly === true,
            actor: session.actorRole,
            authorization: stockOutwardDeletionAuthorization
        });
    } catch (error) {
        technicalLogger.error("INVENTORY", "Stock Outward document deletion failed", error, { movementId: input?.movementId });
        throw error;
    }
});
ipcMain.handle("stock-outward:print-receipt", async (event, token, input) => {
    requireStockOutwardWorkspace(event, token);
    await databaseReady;
    try {
        const detail = await stockOutwardService.load(input?.movementId);
        if (!detail || detail.document.status !== "COMPLETE" || !detail.lines.length || detail.lines.some(line => line.posting_state !== "POSTED")) {
            return { success: false, error: "Receipt is available only after Stock Outward has been posted." };
        }
        const { formatBusinessDateDisplay } = require("../database/businessDate");
        const receipt = {
            storeName: detail.document.store_name_snapshot || "KAIRA LUXE",
            movementNo: detail.document.movement_no,
            businessDate: formatBusinessDateDisplay(detail.document.business_date),
            reason: detail.document.reason,
            remarks: detail.document.remarks || "—",
            items: detail.lines.map(line => ({
                barcode: line.barcode,
                product: line.product_name_snapshot || "Product",
                brand: line.brand || "—",
                sku: line.sku_snapshot || "—",
                colour: line.colour_snapshot || "—",
                size: line.size_snapshot || "—",
                quantity: Number(line.posted_quantity)
            })),
            totalItems: detail.summary.totalItems,
            totalUnits: detail.summary.totalUnits,
            printedAt: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true })
        };
        return await printStockOutwardReceipt(receipt);
    } catch (error) {
        technicalLogger.error("PRINTER", "Stock Outward thermal receipt failed", error, { movementId: input?.movementId });
        return { success: false, error: "Receipt could not be printed. Check the printer and retry." };
    }
});
ipcMain.handle("stock-inward:enter", async (event, grant) => {
    requireStockInwardRenderer(event);
    requireSecurityGrant(grant, "INVENTORY_INWARD");
    const token = require("crypto").randomBytes(32).toString("hex");
    stockInwardWorkspaceSessions.set(event.sender.id, { token, purpose: "INVENTORY_INWARD" });
    return { token };
});
ipcMain.handle("stock-inward:exit", async (event, token) => {
    requireStockInwardWorkspace(event, token);
    stockInwardWorkspaceSessions.delete(event.sender.id);
    clearStockInwardReceiptTickets(event.sender.id);
    return { success: true };
});
const stockInwardCalls = {
    "stock-inward:invoice-template": async () => {
        const result = await dialog.showSaveDialog(mainWindow, { defaultPath: "KLBS_Stock_Inward_Template.xlsx", filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }] });
        if (result.canceled || !result.filePath) return { canceled: true };
        await fs.promises.writeFile(result.filePath, await stockInwardInvoiceWorkbook.createTemplateBuffer());
        return { canceled: false, filePath: result.filePath };
    },
    "stock-inward:invoice-import": async (_e, input) => {
        const result = await dialog.showOpenDialog(mainWindow, { properties: ["openFile"], filters: [{ name: "Supplier Invoice or KLBS Workbook", extensions: ["xlsx", "xls", "csv"] }] });
        if (result.canceled || !result.filePaths?.[0]) return { canceled: true };
        let rows;
        const filePath = result.filePaths[0];
        const extension = path.extname(filePath).toLowerCase();
        const buffer = await fs.promises.readFile(filePath);
        try {
            if (extension === ".xlsx") {
                try { rows = await stockInwardInvoiceWorkbook.parseInvoiceWorkbook(buffer); }
                catch (_) { rows = stockInwardInvoiceWorkbook.parseSupplierInvoiceWorkbook(buffer); }
            } else rows = stockInwardInvoiceWorkbook.parseSupplierInvoiceWorkbook(buffer);
        }
        catch (error) { throw new Error(`Could not convert this supplier invoice: ${error.message}`); }
        const imported = await stockInwardService.importInvoiceLines({ movementId: input?.movementId, rows });
        return { ...imported, importedRowCount: rows.length, sourceName: path.basename(filePath), sourceType: extension.slice(1).toUpperCase() };
    },
    "stock-inward:resume-list": () => stockInwardService.listResumable(),
    "stock-inward:history": (_e, input) => stockInwardService.listRecentHistory(input || {}),
    "stock-inward:suppliers": () => stockInwardService.getSuppliers(),
    "stock-inward:create": (_e, input) => stockInwardService.createDraft(input || {}, "USER"),
    "stock-inward:load": (_e, id) => stockInwardService.load(id),
    "stock-inward:update-context": (_e, input) => stockInwardService.updateContext(input || {}),
    "stock-inward:resolve-barcode": (_e, barcode) => stockInwardService.resolveBarcode(barcode),
    "stock-inward:scan": (_e, input) => stockInwardService.scan(input || {}),
    "stock-inward:create-product-from-invoice": async (_e, input) => {
        requireSecurityGrant(input?.authorizationGrant, "PRODUCT_IMPORT");
        return stockInwardService.createProductFromInvoice(input || {});
    },
    "stock-inward:edit-line": (_e, input) => stockInwardService.editLine(input || {}),
    "stock-inward:remove-line": (_e, input) => stockInwardService.removeLine(input || {}),
    "stock-inward:bulk-remove-lines": (_e, input) => stockInwardService.removeUnresolvedLines(input || {}),
    "stock-inward:retry-matching": (_e, id) => stockInwardService.retryMatching(id),
    "stock-inward:cancel": (_e, input) => stockInwardService.cancelDraft(input?.movementId, "USER"),
    "stock-inward:abandon-empty": (_e, id) => stockInwardService.abandonEmptyDraft(id),
    "stock-inward:invoices": (_e, supplierId) => stockInwardService.getSupplierInvoices(supplierId),
    "stock-inward:duplicate-invoice": (_e, input) => stockInwardService.findDuplicateInvoice(input || {}),
    "stock-inward:current-master-unresolved": (_e, id) => stockInwardService.currentMasterForUnresolved(id),
    "stock-inward:mrp-buckets": (_e, barcode) => dynamicMrpService.getBuckets(barcode),
    "stock-inward:mrp-reconcile": (_e, input) => dynamicMrpService.reconcileExistingStock({ ...(input || {}), actor: "MANAGER" }),
    "stock-inward:mrp-allocations": (_e, id) => dynamicMrpService.getMovementAllocations(id),
    "stock-inward:mrp-allocate": (_e, input) => dynamicMrpService.configureMovementAllocations({ ...(input || {}), actor: "MANAGER" })
};
ipcMain.handle("supplier-invoice-converter:suppliers", async event => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized supplier invoice converter request.");
    await databaseReady;
    return stockInwardService.getSuppliers();
});
ipcMain.handle("supplier-invoice-converter:profile", async (event, supplierId) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized supplier invoice converter request.");
    await databaseReady;
    const id = Number(supplierId);
    const supplier = (await stockInwardService.getSuppliers()).find(row => Number(row.id) === id && String(row.status || "ACTIVE").toUpperCase() === "ACTIVE");
    if (!supplier) throw new Error("Select an active supplier before choosing an invoice.");
    const profile = await supplierDistributorService.getSupplierByCode(supplier.supplier_code);
    if (!profile) throw new Error("The selected supplier profile could not be loaded.");
    const layouts = await supplierInvoiceFormatProfileService.listForSupplier(id);
    const seasons = await new Promise((resolve, reject) => database.all(
        "SELECT DISTINCT TRIM(season) AS season FROM products WHERE supplier=? AND TRIM(COALESCE(season,''))<>'' ORDER BY season COLLATE NOCASE",
        [profile.name], (error, rows) => error ? reject(error) : resolve((rows || []).map(row => row.season))));
    return {
        supplierId: id, supplierCode: profile.supplier_code, supplierName: profile.name,
        supplierType: profile.supplier_type,
        relationships: (profile.relationships || []).map(row => ({ brand: row.brand, productSegment: row.productSegment, businessSegment: row.businessSegment })),
        seasons,
        layouts: layouts.map(row => ({ sheetName: row.sheetName, headerRow: row.headerRow, headings: row.headers }))
    };
});
ipcMain.handle("supplier-invoice-converter:profiles", async (event, supplierId) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized supplier invoice converter request.");
    await databaseReady;
    return supplierInvoiceFormatProfileService.listForSupplier(supplierId);
});
ipcMain.handle("supplier-invoice-converter:profile-layouts-edit", async (event, supplierCode) => {
    requireSupplierRenderer(event);
    await databaseReady;
    const supplier = (await stockInwardService.getSuppliers()).find(row => row.supplier_code === String(supplierCode || "").toUpperCase());
    if (!supplier) throw new Error("Select a valid supplier before viewing its invoice columns.");
    return supplierInvoiceFormatProfileService.listForSupplier(supplier.id);
});
ipcMain.handle("supplier-invoice-converter:profile-layout-inspect", async (event, supplierIdValue) => {
    requireSupplierRenderer(event);
    await databaseReady;
    const supplier = (await stockInwardService.getSuppliers()).find(row => row.supplier_code === String(supplierIdValue || "").toUpperCase());
    if (!supplier) throw new Error("Select a valid supplier before mapping its invoice columns.");
    const supplierId = Number(supplier.id);
    const source = await dialog.showOpenDialog(mainWindow, { properties: ["openFile"], filters: [{ name: "Supplier Invoice", extensions: ["xlsx", "xls", "csv"] }] });
    if (source.canceled || !source.filePaths?.[0]) return { canceled: true };
    const sourcePath = source.filePaths[0];
    const stats = await fs.promises.stat(sourcePath);
    if (stats.size > 25 * 1024 * 1024) throw new Error("The selected file is larger than the 25 MB conversion limit.");
    const buffer = await fs.promises.readFile(sourcePath);
    const inspection = stockInwardInvoiceWorkbook.inspectSupplierInvoiceWorkbook(buffer);
    const token = require("crypto").randomBytes(32).toString("hex");
    supplierInvoiceConverterSessions.set(event.sender.id, { token, sourceName: path.basename(sourcePath), supplierId, supplierCode: supplier.supplier_code, supplierName: supplier.name, buffer, expiresAt: Date.now() + 10 * 60 * 1000 });
    return { canceled: false, token, supplierId, supplierCode: supplier.supplier_code, supplierName: supplier.name, sourceName: path.basename(sourcePath), inspection };
});
ipcMain.handle("supplier-invoice-converter:profile-layout-save", async (event, request = {}) => {
    requireSupplierRenderer(event);
    await databaseReady;
    const session = supplierInvoiceConverterSessions.get(event.sender.id);
    if (!session || session.token !== request.token || session.expiresAt < Date.now()) {
        supplierInvoiceConverterSessions.delete(event.sender.id);
        throw new Error("This invoice layout session expired. Select the invoice again.");
    }
    const options = request.mappingOptions || {};
    const inspection = stockInwardInvoiceWorkbook.inspectSupplierInvoiceWorkbook(session.buffer);
    const worksheet = inspection.worksheets.find(sheet => sheet.name === String(options.sheetName || ""));
    const candidate = worksheet?.rows.find(row => row.rowNumber === Number(options.headerRow));
    if (!candidate) throw new Error("Select the worksheet and row containing this invoice’s headings.");
    await supplierInvoiceFormatProfileService.save({ supplierId: session.supplierId, formatSignature: candidate.formatSignature, sheetName: worksheet.name, headerRow: candidate.rowNumber, headers: candidate.headers, mapping: options.mapping || {} });
    supplierInvoiceConverterSessions.delete(event.sender.id);
    return { saved: true, sheetName: worksheet.name, headerRow: candidate.rowNumber, formatSignature: candidate.formatSignature };
});
ipcMain.handle("supplier-invoice-converter:profile-layout-default", async (event, input = {}) => {
    requireSupplierRenderer(event);
    await databaseReady;
    const supplier = (await stockInwardService.getSuppliers()).find(row => row.supplier_code === String(input.supplierCode || "").toUpperCase());
    if (!supplier) throw new Error("Select a valid supplier before changing its default invoice layout.");
    return supplierInvoiceFormatProfileService.setDefault({ ...input, supplierId: supplier.id });
});
ipcMain.handle("supplier-invoice-converter:profile-layout-delete", async (event, input = {}) => {
    requireSupplierRenderer(event);
    await databaseReady;
    const supplier = (await stockInwardService.getSuppliers()).find(row => row.supplier_code === String(input.supplierCode || "").toUpperCase());
    if (!supplier) throw new Error("Select a valid supplier before deleting its invoice format.");
    return supplierInvoiceFormatProfileService.deleteLayout(supplier.id, input.formatSignature);
});
ipcMain.handle("supplier-invoice-converter:profile-layout-reorder", async (event, input = {}) => {
    requireSupplierRenderer(event);
    await databaseReady;
    const supplier = (await stockInwardService.getSuppliers()).find(row => row.supplier_code === String(input.supplierCode || "").toUpperCase());
    if (!supplier) throw new Error("Select a valid supplier before arranging its invoice tabs.");
    return supplierInvoiceFormatProfileService.reorderLayouts(supplier.id, input.formatSignatures);
});
ipcMain.handle("supplier-invoice-converter:profile-layouts-reset", async (event, supplierCode) => {
    requireSupplierRenderer(event);
    await databaseReady;
    const supplier = (await stockInwardService.getSuppliers()).find(row => row.supplier_code === String(supplierCode || "").toUpperCase());
    if (!supplier) throw new Error("Select a valid supplier before resetting its invoice layouts.");
    return supplierInvoiceFormatProfileService.resetForSupplier(supplier.id);
});

ipcMain.handle("supplier-invoice-converter:convert", async (event, request = {}) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Unauthorized supplier invoice conversion request.");
    try {
    await databaseReady;
    let sourceName, rows, supplierName, supplierContext, supplierCode, supplierId, buffer;
    if (request?.token) {
        const session = supplierInvoiceConverterSessions.get(event.sender.id);
        if (!session || session.token !== request.token || session.expiresAt < Date.now()) {
            supplierInvoiceConverterSessions.delete(event.sender.id);
            throw new Error("This invoice conversion session expired. Select the invoice again.");
        }
        sourceName = session.sourceName;
        supplierName = session.supplierName;
        supplierCode = session.supplierCode;
        supplierId = session.supplierId;
        supplierContext = session.supplierContext;
        try {
            rows = stockInwardInvoiceWorkbook.parseSupplierInvoiceWorkbook(session.buffer, request.mappingOptions || {});
            const mappingOptions = request.mappingOptions || {};
            const inspection = stockInwardInvoiceWorkbook.inspectSupplierInvoiceWorkbook(session.buffer);
            const layout = inspection.worksheets.find(sheet => sheet.name === mappingOptions.sheetName)?.rows
                .find(row => row.rowNumber === Number(mappingOptions.headerRow));
            if (layout) await supplierInvoiceFormatProfileService.save({
                supplierId: session.supplierId,
                formatSignature: layout.formatSignature,
                sheetName: mappingOptions.sheetName,
                headerRow: mappingOptions.headerRow,
                headers: layout.headers,
                mapping: mappingOptions.mapping
            });
        } catch (error) {
            throw new Error(`Could not convert this supplier invoice: ${error.message}`);
        }
    } else {
        supplierInvoiceConverterSessions.delete(event.sender.id);
        supplierId = Number(request?.supplierId);
        const suppliers = await stockInwardService.getSuppliers();
        const selectedSupplier = suppliers.find(supplier => Number(supplier.id) === supplierId && String(supplier.status || "ACTIVE").toUpperCase() === "ACTIVE");
        if (!Number.isSafeInteger(supplierId) || !selectedSupplier) {
            throw new Error("Select an active supplier before choosing an invoice.");
        }
        supplierName = selectedSupplier.name;
        supplierCode = selectedSupplier.supplier_code;
        const supplierProfile = await supplierDistributorService.getSupplierByCode(supplierCode);
        const selectedScope = request?.supplierContext || {};
        const validScope = (supplierProfile?.relationships || []).find(row =>
            row.productSegment === String(selectedScope.segment || "") &&
            row.businessSegment === String(selectedScope.businessSegment || "") &&
            row.brand === String(selectedScope.brand || ""));
        if (!validScope) throw new Error("Confirm a valid Brand, Segment and Business Segment from this supplier’s active profile before choosing the invoice.");
        const selectedSeason = String(selectedScope.season || "").trim();
        if (selectedSeason) {
            const seasonExists = await new Promise((resolve, reject) => database.get(
                "SELECT 1 AS found FROM products WHERE supplier=? AND TRIM(season)=? LIMIT 1",
                [supplierName, selectedSeason], (error, row) => error ? reject(error) : resolve(Boolean(row))));
            if (!seasonExists) throw new Error("Choose a Season already recorded for this supplier, or leave it blank for invoice mapping/review.");
        }
        supplierContext = { brand: validScope.brand, segment: validScope.productSegment, businessSegment: validScope.businessSegment };
        supplierContext.season = selectedSeason;
        let extension;
        try {
            if (request?.sourceBytes != null) {
                const suppliedName = String(request.sourceName || "").trim().replace(/\\/g, "/");
                sourceName = path.basename(suppliedName).replace(/[\x00-\x1f]/g, "_");
                extension = path.extname(sourceName).toLowerCase();
                if (!sourceName || ![".xlsx", ".xls", ".csv"].includes(extension)) throw new Error("Choose an Excel (.xlsx or .xls) or CSV invoice.");
                if (!(request.sourceBytes instanceof Uint8Array)) throw new Error("The dropped invoice file could not be read. Try choosing it again.");
                if (!request.sourceBytes.byteLength || request.sourceBytes.byteLength > 25 * 1024 * 1024) throw new Error("The selected file is empty or larger than the 25 MB conversion limit.");
                buffer = Buffer.from(request.sourceBytes);
            } else {
                const source = await dialog.showOpenDialog(mainWindow, {
                    properties: ["openFile"],
                    filters: [{ name: "Supplier Invoice", extensions: ["xlsx", "xls", "csv"] }]
                });
                if (source.canceled || !source.filePaths?.[0]) return { canceled: true };
                const sourcePath = source.filePaths[0];
                extension = path.extname(sourcePath).toLowerCase();
                sourceName = path.basename(sourcePath);
                if (![".xlsx", ".xls", ".csv"].includes(extension)) throw new Error("Choose an Excel (.xlsx or .xls) or CSV invoice.");
                const stats = await fs.promises.stat(sourcePath);
                if (!stats.isFile()) throw new Error("Choose a single invoice file.");
                if (stats.size > 25 * 1024 * 1024) throw new Error("The selected file is larger than the 25 MB conversion limit.");
                buffer = await fs.promises.readFile(sourcePath);
            }
            if (!request.forceMapping && extension === ".xlsx") {
                try { rows = await stockInwardInvoiceWorkbook.parseInvoiceWorkbook(buffer); }
                catch (_) { /* Supplier invoice format: resolve against the selected supplier's saved or inferred layout. */ }
            }
            if (!rows) {
                const inspection = stockInwardInvoiceWorkbook.inspectSupplierInvoiceWorkbook(buffer);
                const profiles = await supplierInvoiceFormatProfileService.listForSupplier(supplierId);
                for (const worksheet of inspection.worksheets) {
                    for (const candidate of worksheet.rows) {
                        const saved = profiles.find(item => item.formatSignature === candidate.formatSignature);
                        if (saved) candidate.savedMapping = saved.mapping;
                    }
                }
                let parseError = null;
                let appliedLayout = null;
                for (const worksheet of request.forceMapping ? [] : inspection.worksheets) {
                    for (const candidate of worksheet.rows) {
                        const profile = profiles.find(item => item.formatSignature === candidate.formatSignature);
                        // A suggested mapping is only a guess. Require the first layout for each
                        // supplier to be reviewed and explicitly saved before it can auto-convert.
                        if (!profile) continue;
                        const mapping = profile.mapping;
                        if (!["barcode", "quantity", "mrp", "unitCost"].every(field => Number.isSafeInteger(Number(mapping?.[field])))) continue;
                        try {
                            rows = stockInwardInvoiceWorkbook.parseSupplierInvoiceWorkbook(buffer, {
                                sheetName: worksheet.name,
                                headerRow: candidate.rowNumber,
                                mapping
                            });
                            appliedLayout = { worksheet, candidate, mapping };
                            break;
                        } catch (error) { parseError = error; }
                    }
                    if (rows) break;
                }
                if (rows && appliedLayout) {
                    await supplierInvoiceFormatProfileService.save({
                        supplierId,
                        formatSignature: appliedLayout.candidate.formatSignature,
                        sheetName: appliedLayout.worksheet.name,
                        headerRow: appliedLayout.candidate.rowNumber,
                        headers: appliedLayout.candidate.headers,
                        mapping: appliedLayout.mapping
                    });
                } else if (!rows || request.forceMapping) {
                    if (parseError) throw parseError;
                    const token = require("crypto").randomBytes(32).toString("hex");
                    supplierInvoiceConverterSessions.set(event.sender.id, { token, sourceName, supplierId, supplierCode, supplierName, supplierContext, buffer, expiresAt: Date.now() + 10 * 60 * 1000 });
                    return { canceled: false, needsMapping: true, token, supplierId, supplierCode, supplierName, supplierContext, sourceName, inspection };
                }
            }
        } catch (error) {
            throw new Error(`Could not convert ${sourceName}: ${error.message}`);
        }
    }
    const barcodes = [...new Set(rows.map(row => String(row.barcode || "").trim()).filter(Boolean))];
    const existingProducts = new Map();
    for (let offset = 0; offset < barcodes.length; offset += 400) {
        const batch = barcodes.slice(offset, offset + 400);
        const products = await new Promise((resolve, reject) => database.all(
            `SELECT barcode,brand,segment,business_segment,category,season,collection,product_name,style_code,size,colour,discount,selling_price,cost_price,gst_rate,hsn_code,reorder_level,supplier,active,variable_value
             FROM products WHERE TRIM(CAST(barcode AS TEXT)) IN (${batch.map(() => "?").join(",")}) ORDER BY id`, batch,
            (error, result) => error ? reject(error) : resolve(result || [])));
        for (const product of products) {
            const key = String(product.barcode || "").trim();
            if (!existingProducts.has(key)) existingProducts.set(key, []);
            existingProducts.get(key).push(product);
        }
    }
    rows = rows.map(row => {
        const products = existingProducts.get(String(row.barcode || "").trim()) || [];
        if (products.length > 1) throw new Error(`Barcode ${row.barcode} matches multiple Product Master records. Resolve the duplicate before converting this invoice.`);
        const product = products[0];
        if (product) {
            return { ...row, brand: product.brand, segment: product.segment, businessSegment: product.business_segment,
                category: product.category, season: product.season, collection: product.collection, productName: product.product_name,
                styleCode: product.style_code, size: product.size, colour: product.colour, discount: product.discount,
                sellingPricePaise: product.selling_price == null ? null : Math.round(Number(product.selling_price) * 100),
                gstRate: product.gst_rate, hsnCode: product.hsn_code, reorderLevel: product.reorder_level,
                supplier: product.supplier || supplierName, active: product.active == null ? null : Boolean(product.active),
                variableValue: product.variable_value == null ? null : Boolean(product.variable_value) };
        }
        return { ...row, brand: row.brand || supplierContext.brand, segment: row.segment || supplierContext.segment,
            businessSegment: row.businessSegment || supplierContext.businessSegment, season: row.season || supplierContext.season,
            supplier: row.supplier || supplierName };
    });
    const destination = await dialog.showSaveDialog(mainWindow, {
        defaultPath: `${path.basename(sourceName, path.extname(sourceName))}_KLBS_Stock_Inward.xlsx`,
        filters: [{ name: "KLBS Stock Inward Workbook", extensions: ["xlsx"] }]
    });
    if (destination.canceled || !destination.filePath) return { canceled: true, sourceName, rowCount: rows.length };
    await fs.promises.writeFile(destination.filePath, await stockInwardInvoiceWorkbook.createConvertedWorkbookBuffer(rows));
    supplierInvoiceConverterSessions.delete(event.sender.id);
    return {
        canceled: false,
        sourceName,
        supplierName,
        filePath: destination.filePath,
        rowCount: rows.length,
        quantityTotal: rows.reduce((total, row) => total + row.quantity, 0)
    };
    } catch (error) {
        return { failed: true, error: String(error?.message || "The supplier invoice could not be converted.") };
    }
});
for (const [channel, operation] of Object.entries(stockInwardCalls)) {
    ipcMain.handle(channel, async (event, token, ...args) => {
        requireStockInwardWorkspace(event, token);
        await databaseReady;
        return operation(event, ...args);
    });
}
ipcMain.handle("stock-inward:discard-line", async (event, token, input) => {
    requireStockInwardWorkspace(event, token);
    requireSecurityGrant(input?.authorizationGrant, "INVENTORY_INWARD");
    await databaseReady;
    return stockInwardService.discardLine(stockInwardInput(input));
});
ipcMain.handle("stock-inward:archive-cancelled", async (event, token, input) => {
    requireStockInwardWorkspace(event, token);
    await databaseReady;
    return stockInwardService.archiveCancelled(input?.movementId, "MANAGER");
});
ipcMain.handle("stock-inward:print-receipt", async (event, token, input) => {
    requireStockInwardWorkspace(event, token);
    await databaseReady;
    let consumeImmediateTicket = false;
    let ticketStore = null;
    let movementId = 0;
    try {
        movementId=Number(input?.movementId);
        const mode=input?.mode;
        const requestedIds=Array.isArray(input?.postedLineIds)?input.postedLineIds.map(Number):[];
        if(!Number.isSafeInteger(movementId)||movementId<=0||!["immediate","history"].includes(mode)) {
            return {success:false,error:"Receipt could not be prepared."};
        }
        let ticket=null;
        if(mode==="immediate") {
            ticketStore=stockInwardReceiptTickets.get(event.sender.id);
            ticket=ticketStore?.get(movementId);
            if(!ticket||ticket.token!==token||!requestedIds.length||
                requestedIds.some(id=>!Number.isSafeInteger(id)||id<=0)||
                requestedIds.slice().sort((a,b)=>a-b).join(",")!==ticket.lineIds.slice().sort((a,b)=>a-b).join(",")) {
                return {success:false,error:"Receipt is available only immediately after a successful Stock Inward posting."};
            }
            consumeImmediateTicket=true;
        }
        const loaded=await stockInwardService.load(movementId);
        if(!loaded || !["COMPLETE","PARTIALLY_POSTED"].includes(loaded.document.status)) return {success:false,error:"Receipt is available after stock has been posted."};
        const requestedSet=new Set(requestedIds);
        const postedLines=loaded.lines.filter(line=>(mode==="history"||requestedSet.has(Number(line.id)))&&line.posting_state==="POSTED"&&Number(line.posted_quantity)>0);
        if(mode==="immediate"&&postedLines.length!==requestedSet.size)return {success:false,error:"Posted receipt items could not be verified."};
        if(!postedLines.length)return {success:false,error:"No posted items are available to print."};
        const businessDate=String(loaded.document.business_date||"");
        const match=/^(\d{4})-(\d{2})-(\d{2})/.exec(businessDate);
        const invoiceDate=String(loaded.document.invoice_date||"");
        const invoiceMatch=/^(\d{4})-(\d{2})-(\d{2})/.exec(invoiceDate);
        const monthNames=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        const displayDate=match?`${match[3]}-${monthNames[Number(match[2])-1]||match[2]}-${match[1]}`:businessDate;
        const displayInvoiceDate=invoiceMatch?`${invoiceMatch[3]}-${monthNames[Number(invoiceMatch[2])-1]||invoiceMatch[2]}-${invoiceMatch[1]}`:invoiceDate||"—";
        const movementAllocations=await dynamicMrpService.getMovementAllocations(movementId);
        const allocationsByLine=new Map();
        for(const allocation of movementAllocations) {
            const key=Number(allocation.movement_line_id);
            if(!allocationsByLine.has(key))allocationsByLine.set(key,[]);
            allocationsByLine.get(key).push(allocation);
        }
        const receiptItems=await Promise.all(postedLines.map(async line=>{
            const allocations=(allocationsByLine.get(Number(line.id))||[])
                .filter(row=>row.posting_state==="POSTED"&&Number(row.posted_quantity)>0);
            const mrpAllocations=allocations.map(row=>({mrp:Number(row.mrp_paise)/100,quantity:Number(row.posted_quantity||row.quantity),
                referenceMrp:row.reference_mrp_paise==null?null:Number(row.reference_mrp_paise)/100,status:row.mrp_change_status}));
            const changed=mrpAllocations.some(row=>row.status==="CHANGED");
            const referenceMrp=mrpAllocations.find(row=>row.referenceMrp!=null)?.referenceMrp;
            const assignedMrps=mrpAllocations.map(row=>`₹${row.mrp.toFixed(2)} × ${row.quantity}`).join(", ");
            const mrpStatus=mrpAllocations.length===0?"MRP NOT ASSIGNED":changed
                ?`MRP CHANGE · MASTER ₹${referenceMrp.toFixed(2)} → INWARD ${assignedMrps}`
                :referenceMrp==null?`MRP ASSIGNED ${assignedMrps} · COMPARISON NOT RECORDED`
                    :`SAME AS MASTER ₹${referenceMrp.toFixed(2)} · INWARD ${assignedMrps}`;
            return {barcode:line.barcode,product:line.product_name_snapshot||"Product",brand:line.brand||"—",sku:line.sku_snapshot||"—",colour:line.colour_snapshot||"—",size:line.size_snapshot||"—",quantity:Number(line.posted_quantity),mrpStatus,mrpAllocations};
        }));
        const receipt={
            receiptMode:mode==="history"?"HISTORY":"IMMEDIATE",
            storeName:"KAIRA LUXE",
            movementNo:loaded.document.movement_no,
            businessDate:displayDate,
            supplierName:loaded.document.supplier_name||"—",
            supplierCode:loaded.document.supplier_code_snapshot||"—",
            invoiceNumber:loaded.document.invoice_number_snapshot||loaded.document.invoice_no||"—",
            invoiceDate:displayInvoiceDate,
            items:receiptItems,
            postedNowSkuCount:mode==="immediate"?postedLines.length:null,
            postedNowQuantity:mode==="immediate"?postedLines.reduce((sum,line)=>sum+Number(line.posted_quantity),0):null,
            totalPostedSkuCount:loaded.lines.filter(line=>line.posting_state==="POSTED"&&Number(line.posted_quantity)>0).length,
            totalPostedQuantity:loaded.summary.postedUnits,
            scannedQuantity:loaded.summary.scannedQty,
            invoiceQuantity:loaded.document.invoice_total_quantity,
            unresolvedQuantity:loaded.summary.unresolvedUnits,
            reconciliationState:loaded.summary.reconciliation.state,
            reconciliation:loaded.summary.reconciliation.text,
            documentStatus:loaded.document.status,
            printedAt:new Date().toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:true})
        };
        return await printStockInwardReceipt(receipt);
    } catch(error) {
        technicalLogger.error("PRINTER","Stock Inward thermal receipt failed",error,{documentType:"STOCK_INWARD"});
        return {success:false,error:"Receipt could not be printed. Check the printer and retry."};
    } finally {
        if(consumeImmediateTicket) {
            ticketStore?.delete(movementId);
            if(ticketStore?.size===0)stockInwardReceiptTickets.delete(event.sender.id);
        }
    }
});
ipcMain.handle("stock-inward:post", async (event, token, input) => {
    requireStockInwardWorkspace(event, token);
    await databaseReady;
    try {
        const result=await stockInwardService.post(stockInwardInput(input));
        if(result?.posted&&Array.isArray(result.postedLineIds)&&result.postedLineIds.length){
            let tickets=stockInwardReceiptTickets.get(event.sender.id);
            if(!tickets){tickets=new Map();stockInwardReceiptTickets.set(event.sender.id,tickets);}
            tickets.set(Number(input?.movementId),{token,lineIds:result.postedLineIds.map(Number)});
        }
        return result;
    } catch (error) {
        technicalLogger.error("INVENTORY", "Stock Inward posting failed", error, { movementId: input?.movementId });
        throw error;
    }
});
ipcMain.handle("stock-inward:export-unknown", async (event, token, movementId) => {
    requireStockInwardWorkspace(event, token);
    await databaseReady;
    const rows = await stockInwardService.getUnknownExportRows(movementId);
    if (!rows.length) return { success: false, empty: true };
    const movementNo = rows[0].movement_no;
    const today = String(rows[0].business_date || "").split("-").reverse().join("_") || "Unknown_Date";
    const result = await dialog.showSaveDialog(mainWindow, { defaultPath: `KL_Stock_Inward_Unknown_Barcodes_${movementNo}_${today}.xlsx`, filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }] });
    if (result.canceled || !result.filePath) return { success: false, cancelled: true };
    return require("../database/stockInwardExcelExporter").exportUnknownBarcodes(rows, result.filePath);
});


/* GET PRODUCT FOR STOCK INWARD / OUTWARD */

ipcMain.handle(
    "get-inventory-product",

    async (event, barcode) => {

        try {

            return await inventoryTransactionService
                .getInventoryProductByBarcode(barcode);

        }

        catch (error) {

            console.error(
                "GET INVENTORY PRODUCT ERROR:",
                error
            );

            throw error;

        }

    }
);


/* STOCK INWARD */

ipcMain.handle(
    "stock-inward",

    async (event, data) => {

        try {
            if (!mainWindow || event.sender !== mainWindow.webContents) {
                throw new Error("Stock inward request rejected.");
            }
            requireSecurityGrant(data && data.authorizationGrant, "INVENTORY_INWARD");
            const operationData = { ...(data || {}), createdBy: "MANAGER" };
            delete operationData.authorizationGrant;
            return await inventoryTransactionService
                .stockInward(operationData);

        }

        catch (error) {

            console.error(
                "STOCK INWARD ERROR:",
                error
            );

            throw error;

        }

    }
);


/* ===========================================
   INVENTORY SUMMARY
=========================================== */

ipcMain.handle(
    "get-inventory-summary",
    async () => {

        return await getInventorySummary();

    }
);


/* ===========================================
   GET ALL PRODUCTS
=========================================== */

ipcMain.handle(
    "get-products",
    async (event, options) => {

        return await getProductPage(options);

    }
);


/* ===========================================
   SEARCH PRODUCTS
=========================================== */

ipcMain.handle(
    "search-products",
    async (event, keyword, options) => {

        return await searchProductPage(
            keyword,
            options || {}
        );

    }
);

ipcMain.handle(
    "get-last-import",
    async () => {

        return await getLastImport();

    }
);

ipcMain.handle(
    "reset-inventory",
    async (event, grant) => {

        try{

            requireSecurityGrant(grant, "INVENTORY_RESET");

            return await resetInventory();

        }

        catch(error){

            console.error(error);

            return{

                success:false,

                error:error.message

            };

        }

    }
);

ipcMain.handle(
    "save-bill",
    async (event, billData) => {
        let authorizationReserved = false;
        let authorizationRequirements = [];

        try {

            const usedFamilyFriendsAuthorization = (billData.items || []).some(item =>
                item.ff_discount !== null && item.ff_discount !== undefined
            );
            const usedGiftVoucherAuthorization = Number(billData.gift_voucher_amount || 0) > 0;
            if (usedFamilyFriendsAuthorization) {
                authorizationRequirements.push({
                    token: billData.authorization && billData.authorization.ff,
                    purpose: "FF"
                });
            }
            if (usedGiftVoucherAuthorization) {
                authorizationRequirements.push({
                    token: billData.authorization && billData.authorization.giftVoucher,
                    purpose: "GIFT_VOUCHER"
                });
            }
            if (
                authorizationRequirements.length &&
                !administratorSecurity.reserveGrants(authorizationRequirements)
            ) {
                throw new Error("Required authorization is missing, invalid, or has expired.");
            }
            authorizationReserved = authorizationRequirements.length > 0;
            delete billData.authorization;

            const dayState =
                await getBusinessDayState();

            if (dayState.pendingPreviousBusinessDate || dayState.closed || dayState.closing) {

                if (authorizationReserved) {
                    administratorSecurity.releaseGrants(authorizationRequirements);
                    authorizationReserved = false;
                }

                return {

                    success: false,

                    businessDayClosed:
                        dayState.closed,

                    previousBusinessDayPending: Boolean(dayState.pendingPreviousBusinessDate),
                    pendingPreviousBusinessDate: dayState.pendingPreviousBusinessDate || null,
                    businessDayClosing:
                        dayState.closing,

                    error:
                        dayState.pendingPreviousBusinessDate
                            ? `Previous business day closing is required for ${dayState.pendingPreviousBusinessDate}.`
                            : dayState.closing
                            ? "Business Day closing is in progress. Please retry after it completes."
                            : "Business Day is already closed. No further billing is allowed today."

                };

            }


            await saveBill(billData);

            try { await remoteDashboard.queueBillSaved(billData); }
            catch (_) { technicalLogger.warn("REMOTE_DASHBOARD", "BILL_SAVED event could not be queued", { classification: "OUTBOX_QUEUE_FAILED" }); }

            if (authorizationReserved) {
                // saveBill has committed. Do not let any finalization failure
                // return this authorization to the available grant pool.
                authorizationReserved = false;
                const committed = administratorSecurity.commitGrants(authorizationRequirements);
                if (!committed) {
                    console.error("Authorization finalization failed closed after the bill was saved.");
                }
            }

            const activityWarnings = [];
            if (usedFamilyFriendsAuthorization) {
                try {
                    await logAdministratorAction(
                        "BILLING", "FAMILY_FRIENDS_DISCOUNT_APPLIED", billData.bill_no,
                        `Family & Friends Discount applied to bill ${billData.bill_no}`,
                        "SUCCESS", "MANAGER"
                    );
                }
                catch (logError) {
                    activityWarnings.push("Family & Friends authorization audit could not be recorded.");
                    console.error("Family & Friends authorization activity logging failed:", logError.message);
                }
            }
            if (usedGiftVoucherAuthorization) {
                try {
                    await logAdministratorAction(
                        "GIFT VOUCHER", "GIFT_VOUCHER_APPLIED", billData.bill_no,
                        `Gift Voucher applied to bill ${billData.bill_no}`,
                        "SUCCESS", "MANAGER"
                    );
                }
                catch (logError) {
                    activityWarnings.push("Gift Voucher authorization audit could not be recorded.");
                    console.error("Gift Voucher authorization activity logging failed:", logError.message);
                }
            }

            return {

                success: true,
                activityWarning: activityWarnings.length ? activityWarnings.join(" ") : null

            };

        }

        catch (error) {

            if (authorizationReserved) {
                administratorSecurity.releaseGrants(authorizationRequirements);
            }

            if (error.message === "KLBS_BUSINESS_DAY_CLOSING") {
                return {
                    success: false,
                    businessDayClosing: true,
                    error: "Business Day closing is in progress. Please retry after it completes."
                };
            }

            if (error.message === "KLBS_BUSINESS_DAY_CLOSED") {
                return {
                    success: false,
                    businessDayClosed: true,
                    error: "Business Day is already closed. No further billing is allowed today."
                };
            }

            console.error(error);

            return {

                success: false,

                error: error.message

            };

        }

    }
);

ipcMain.handle(
    "get-next-bill-number",
    async () => {

        try {

            return await getNextBillNumber();

        } catch (error) {

            console.error(error);

            return null;

        }

    }
);
ipcMain.handle(
    "get-bills",
    async () => {

        return await getBills();

    }
);

ipcMain.handle(
    "get-transaction-history",
    async () => {

        return await getTransactionHistory();

    }
);

ipcMain.handle(
    "get-store-credit-details",
    async (event, storeCreditNo) => {

        return await getStoreCreditDetails(
            storeCreditNo
        );

    }
);

ipcMain.handle(
    "get-return-details",
    async (event, returnNo) => {

        return await getReturnDetails(
            returnNo
        );

    }
);

ipcMain.handle(
    "get-credit-note-details",
    async (event, identifier) => {
        try {
            return await getCreditNoteDetails(identifier);
        }
        catch (error) {
            console.error("GET CREDIT NOTE ERROR:", error);
            return { success: false, error: error.message };
        }
    }
);

ipcMain.handle(
    "print-credit-note",
    async (event, identifier) => {
        try {
            const details = await getCreditNoteDetails(identifier);
            if (!details || details.available !== true) {
                return {
                    success: false,
                    error: details && details.reason
                        ? details.reason
                        : "Credit Note is not available."
                };
            }
            return await printCreditNote(details);
        }
        catch (error) {
            console.error("PRINT CREDIT NOTE ERROR:", error);
            return { success: false, error: error.message };
        }
    }
);

ipcMain.handle(
    "save-credit-note-pdf",
    async (event, identifier) => {
        try {
            const details = await getCreditNoteDetails(identifier);
            if (!details || details.available !== true) {
                return {
                    success: false,
                    error: details && details.reason
                        ? details.reason
                        : "Credit Note is not available."
                };
            }
            return await saveCreditNotePdf(details);
        }
        catch (error) {
            console.error("SAVE CREDIT NOTE PDF ERROR:", error);
            return { success: false, error: error.message };
        }
    }
);

ipcMain.handle(
    "get-available-store-credit-by-mobile",
    async (event, customerMobile) => {

        return await getAvailableStoreCreditByMobile(
            customerMobile
        );

    }
);

ipcMain.handle(
    "get-store-credit-for-reprint",
    async (event, storeCreditNo) => {

        return await getStoreCreditForReprint(
            storeCreditNo
        );

    }
);

ipcMain.handle(
    "get-bill-details",
    async (event, billNo) => {

        return await getBillDetails(billNo);

    }
);

/* ===========================================
   RETURN MANAGEMENT
=========================================== */

ipcMain.handle(
    "get-bill-for-return",
    async (event, billNo) => {

        return await getBillForReturn(billNo);

    }
);


ipcMain.handle(
    "get-next-return-number",
    async () => {

        return await getNextReturnNumber();

    }
);


ipcMain.handle(
    "save-return",
    async (event, returnData) => {

        try {

            let hasDynamicMrpReturn=false;
            for (const item of Array.isArray(returnData?.items) ? returnData.items : []) {
                const options = await dynamicMrpService.getReturnCostOptions(item?.original_bill_item_id);
                if (options.dynamicMrp) hasDynamicMrpReturn=true;
            }
            if(hasDynamicMrpReturn)requireSecurityGrant(returnData?.dynamicMrpAuthorizationGrant, "DYNAMIC_MRP_RETURN_COST");

            return await saveReturn(
                returnData
            );

        }

        catch (error) {

            console.error(
                "Save return error:",
                error
            );

            return {

                success: false,

                error:
                    error.message

            };

        }

    }
);

ipcMain.handle(
    "get-payment-corrections",
    async (event, billNo) => {

        return await getPaymentCorrections(billNo);

    }
);

ipcMain.handle(
    "update-payment-allocation",
    async (event, data, grant) => {

        try {

            requireSecurityGrant(grant, "PAYMENT_CORRECTION");

            return await updatePaymentAllocation(data);

        }

        catch(error){

            console.error(error);

            return {

                success: false,

                error: error.message

            };

        }

    }
);

ipcMain.handle(
    "print-bill",
    async (event, billData) => {

        try{

            await printBill(billData);

            return {
                success:true
            };

        }

        catch(error){

            console.error(error);

            return{
                success:false,
                error:error.message
            };

        }

    }
);

/* =====================================
   PRINT STORE CREDIT - INITIAL ISSUE
===================================== */

ipcMain.handle(
    "print-store-credit",
    async (event, storeCreditData) => {

        try {

            await printStoreCredit(
                storeCreditData
            );

            return {
                success: true
            };

        }

        catch (error) {

            console.error(
                "STORE CREDIT INITIAL PRINT ERROR:",
                error
            );

            return {
                success: false,
                error: error.message
            };

        }

    }
);


/* =====================================
   REPRINT STORE CREDIT
===================================== */

ipcMain.handle(
    "reprint-store-credit",
    async (event, storeCreditNo) => {

        try {

            const storeCreditData =
                await getStoreCreditForReprint(
                    storeCreditNo
                );

            if (!storeCreditData) {

                return {
                    success: false,
                    error:
                        "Store Credit cannot be reprinted because it is not currently valid for reprint."
                };

            }

            await printStoreCredit(
                storeCreditData
            );

            return {
                success: true
            };

        }

        catch (error) {

            console.error(
                "STORE CREDIT REPRINT ERROR:",
                error
            );

            return {
                success: false,
                error: error.message
            };

        }

    }
);

ipcMain.handle(

    "print-day-closing",

    async (

        event,

        snapshotId

    ) => {

        let dayClosingData = null;
        let onlineDelivery = null;
        let ownsPrint = false;
        try {

            if (!dayClosingPrintPending || dayClosingPrintPending.snapshotId !== snapshotId ||
                dayClosingPrintPending.printStarted) {
                throw new Error("Day Closing printing is unavailable before final delivery results.");
            }
            dayClosingPrintPending.printStarted = true;
            ownsPrint = true;

            if (dayClosingPrintPending.jobId) {
                onlineDelivery = await dayClosingDeliveryCoordinator.observeForPrint(dayClosingPrintPending.jobId);
            }
            dayClosingData = await getDayClosingSnapshot(snapshotId);

            if (
                !dayClosingData ||
                dayClosingData.closeStatus !== "CLOSED" ||
                dayClosingData.backupStatus !== "SUCCESS"
            ) {
                throw new Error("A CLOSED Day Closing snapshot with verified backup is required for printing.");
            }

            await printDayClosingReceipt(dayClosingReceiptWithDelivery(dayClosingData, onlineDelivery));

            return {

                success: true,
                snapshot: dayClosingData,
                onlineDelivery

            };

        }

        catch (error) {

            console.error(error);

            return {

                success: false,
                error: error.message,
                snapshot: dayClosingData,
                onlineDelivery

            };

        }
        finally {
            if (ownsPrint && dayClosingPrintPending && dayClosingPrintPending.snapshotId === snapshotId) {
                dayClosingPrintPending = null;
            }
        }

    }

);


/* ===========================================
   TEST PRINTER
=========================================== */

ipcMain.handle(

    "printer:test",

    async (event, printerName) => {

        try {

            return await printTestReceipt(printerName);

        }

        catch (error) {

            console.error(error);

            return {

                success: false,

                error: error.message

            };

        }

    }

);

ipcMain.handle("printer:print-layout-preview", async (event, previewType, previewSettings) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
        throw new Error("Unauthorized renderer for print preview.");
    }
    try {
        return await printLayoutPreview(previewType, previewSettings);
    } catch (error) {
        return { success: false, error: error.message || "The sample could not be printed." };
    }
});

ipcMain.handle(
    "save-bill-pdf",
    async (event, billData) => {

        try{

            return await saveBillPdf(billData, mainWindow);

        }

        catch(error){

            console.error(error);

            return{
                success:false,
                error:error.message
            };

        }

    }
);

ipcMain.handle(

    "get-settings",

    async () => {

        return await getRendererSettings();

    }

);

ipcMain.handle("store-identity:get-current", async () => {
    const store = await storeIdentityService.getCurrentStore();
    return {
        storeCode: store.storeCode,
        storeName: store.storeName,
        status: store.status
    };
});

function requireManagementPnlRenderer(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
        throw new Error("Management P&L request rejected.");
    }
    requireProtectedWorkspace(event, "accountingData");
}

ipcMain.handle("management-pnl:resolve-period", (event, options) => {
    requireManagementPnlRenderer(event);
    try {
        const request = options && typeof options === "object" && !Array.isArray(options) ? options : {};
        const period = resolveManagementPnlPeriod({
            preset: request.preset,
            month: request.month,
            financialYear: request.financialYear,
            fromDate: request.fromDate,
            toDate: request.toDate
        });
        return { success: true, period, businessDate: getBusinessDate() };
    }
    catch (error) {
        return { success: false, error: error.message || "The selected P&L period is invalid." };
    }
});

ipcMain.handle("management-pnl:get", async (event, options) => {
    requireManagementPnlRenderer(event);
    try {
        if (!options || typeof options !== "object" || Array.isArray(options)) {
            throw new Error("Management P&L filters are required.");
        }
        const { fromDate, toDate, comparison, businessSegment } = options;
        if (typeof fromDate !== "string" || typeof toDate !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
            throw new Error("Select a valid P&L date range.");
        }
        if (!new Set(["NONE", "PREVIOUS_PERIOD", "PREVIOUS_MONTH", "SAME_MONTH_PREVIOUS_YEAR", "PREVIOUS_FYTD", "PREVIOUS_FY"]).has(comparison)) {
            throw new Error("Select a supported P&L comparison.");
        }
        if (!new Set(["ALL", "KL", "MENS", "KIDS"]).has(businessSegment)) {
            throw new Error("Select ALL, KL, MENS, or KIDS for the P&L Business Segment.");
        }
        return { success: true, result: await managementPnlService.getManagementPnl({ fromDate, toDate, comparison, businessSegment }) };
    }
    catch (error) {
        return { success: false, error: error.message || "Management P&L could not be loaded." };
    }
});

ipcMain.handle("management-pnl:get-financial-year", async (event, options) => {
    requireManagementPnlRenderer(event);
    try {
        if (!options || typeof options !== "object" || Array.isArray(options) ||
            !Number.isInteger(Number(options.financialYearStart)) ||
            !new Set(["ALL", "KL", "MENS", "KIDS"]).has(options.businessSegment)) {
            throw new Error("Select a valid Financial Year and Business Segment.");
        }
        return { success: true, result: await managementPnlService.getManagementPnlFinancialYear({
            financialYearStart: Number(options.financialYearStart), businessSegment: options.businessSegment
        }) };
    }
    catch (error) {
        return { success: false, error: error.message || "Management P&L Financial Year could not be loaded." };
    }
});

ipcMain.handle("management-pnl:export-financial-year", async (event, options) => {
    requireManagementPnlRenderer(event);
    try {
        if (!options || typeof options !== "object" || Array.isArray(options) ||
            !Number.isInteger(Number(options.financialYearStart)) ||
            !new Set(["ALL", "KL", "MENS", "KIDS"]).has(options.businessSegment)) {
            throw new Error("Select a valid Financial Year and Business Segment for export.");
        }
        const report = await managementPnlService.getManagementPnlFinancialYear({
            financialYearStart: Number(options.financialYearStart), businessSegment: options.businessSegment
        });
        const storeCode = report.metadata.store?.storeCode;
        if (!storeCode) throw new Error("Current Store identity is unavailable. Management P&L export was stopped.");
        const defaultPath = managementPnlFilename(storeCode, report.metadata.financialYearLabel, getBusinessDate());
        const selected = await dialog.showSaveDialog(mainWindow, {
            defaultPath,
            filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }]
        });
        if (selected.canceled) return { success: false, cancelled: true };
        const exported = await exportManagementPnlFinancialYear(report, selected.filePath, {
            version: app.getVersion(), schemaVersion: CURRENT_DB_SCHEMA_VERSION
        });
        let activityWarning = null;
        try {
            await logDataExported("MANAGEMENT_PNL_EXPORTED", "MANAGEMENT_PNL",
                `Management P&L ${report.metadata.financialYearLabel} · ${report.metadata.businessSegment} exported`, "OPERATOR");
        }
        catch (_logError) {
            activityWarning = "Management P&L was exported, but its Activity Log event could not be recorded.";
        }
        return { ...exported, activityWarning };
    }
    catch (error) {
        return { success: false, error: error.message || "Management P&L export failed." };
    }
});

ipcMain.handle("management-accounting-entries:validate", async (event, input) => {
    requireManagementPnlRenderer(event);
    try { return { success: true, entry: await managementAccountingEntryService.validateEntry(input) }; }
    catch (error) { return { success: false, error: error.message, code: error.code || null }; }
});

ipcMain.handle("management-accounting-entries:options", event => {
    requireManagementPnlRenderer(event);
    return { success: true, ...managementAccountingEntryService.getOptions() };
});

ipcMain.handle("management-accounting-entries:post", async (event, input) => {
    requireManagementPnlRenderer(event);
    try { return { success: true, entry: await managementAccountingEntryService.postEntry(input, administratorSecurity.issueWorkspaceGrant(event.sender.id, "P_AND_L_ENTRY_POST")) }; }
    catch (error) { return { success: false, error: error.message, code: error.code || null }; }
});

ipcMain.handle("management-accounting-entries:get", async (event, entryCode) => {
    requireManagementPnlRenderer(event);
    try { return { success: true, entry: await managementAccountingEntryService.getEntryByCode(entryCode) }; }
    catch (error) { return { success: false, error: error.message, code: error.code || null }; }
});

ipcMain.handle("management-accounting-entries:list", async (event, filters) => {
    requireManagementPnlRenderer(event);
    try { return { success: true, entries: await managementAccountingEntryService.listEntries(filters || {}) }; }
    catch (error) { return { success: false, error: error.message, code: error.code || null }; }
});

ipcMain.handle("management-accounting-entries:reverse", async (event, entryCode, details) => {
    requireManagementPnlRenderer(event);
    try { return { success: true, entry: await managementAccountingEntryService.reverseEntry(entryCode, details || {}, administratorSecurity.issueWorkspaceGrant(event.sender.id, "P_AND_L_ENTRY_REVERSE")) }; }
    catch (error) { return { success: false, error: error.message, code: error.code || null }; }
});

ipcMain.handle("management-accounting-entries:data-quality", async (event, filters) => {
    requireManagementPnlRenderer(event);
    try { return { success: true, ...await managementAccountingEntryService.getEntryDataQuality(filters || {}) }; }
    catch (error) { return { success: false, error: error.message, code: error.code || null }; }
});

ipcMain.handle(
    "get-transaction-history-page",
    async (event, options) => {

        return await getTransactionHistoryPage(options);

    }
);

ipcMain.handle("integrations:get-config", async () => {
    const config = integrationConfig.getPublicConfig();
    config.customerCrmStatus = await customerCrmSync.getStatus();
    technicalLogger.info("REMOTE_DASHBOARD", "Remote Dashboard configuration loaded", {
        configured: Boolean(config.remoteDashboard && config.remoteDashboard.configured),
        secretConfigured: Boolean(config.remoteDashboard && config.remoteDashboard.secretConfigured)
    });
    const [latest, status] = await Promise.all([
        new Promise((resolve, reject) => database.get(`
        SELECT closed_at, email_status
        FROM day_closing_snapshots
        WHERE close_status = 'CLOSED'
        ORDER BY closed_at DESC LIMIT 1
    `, [], (error, row) => error ? reject(error) : resolve(row || null))),
        integrationStatus.getStatusView()
    ]);
    config.email.lastEmailBackup = latest ? {
        at: latest.closed_at, status: latest.email_status
    } : null;
    config.dsr.lastSync = status.lastDsrSync;
    return config;
});
ipcMain.handle("integrations:get-outbox-status", async () => {
    const view = await integrationStatus.getStatusView();
    const system = await getSystemStatus();
    const online = Boolean(system.internet && system.internet.online);
    const email = integrationConfig.resolveEmailRuntime();
    const dsr = integrationConfig.resolveDsrRuntime();
    const emailReady = Boolean(email.automaticEmailBackup && email.recipients?.length && email.host && email.user && email.password && email.from);
    const dsrReady = Boolean(dsr.endpoint && dsr.secret);
    const items = (view.items || []).map(item => ({...item,retryable:online && item.status === "FAILED" &&
        (item.channel === "EMAIL" ? emailReady : item.source === "LEGACY" ? reportingMode !== REPORTING_MODES.CONSOLIDATED_V2 && dsrReady : dsrReady)}));
    return { online, ...view, items };
});
ipcMain.handle("integrations:retry-outbox-item", async (_event, input = {}) => {
    const system = await getSystemStatus();
    if (!system.internet || !system.internet.online) throw new Error("The system is offline. Retry when a connection is available.");
    const source = String(input.source || "").toUpperCase();
    const channel = String(input.channel || "").toUpperCase();
    const id = Number(input.id);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error("A valid delivery item is required.");
    if (source === "LEGACY") {
        const legacy = await new Promise((resolve,reject) => database.get("SELECT delivery_type FROM integration_outbox WHERE id=? AND status='PENDING'",[id],(error,row)=>error?reject(error):resolve(row||null)));
        if (!legacy) throw new Error("This delivery is no longer eligible for retry.");
        if (legacy.delivery_type === "EMAIL_DAY_CLOSING") {
            const config = integrationConfig.resolveEmailRuntime();
            if (!config.automaticEmailBackup || !config.recipients?.length || !config.host || !config.user || !config.password || !config.from) throw new Error("Automatic email delivery is not configured.");
        } else {
            const config = integrationConfig.resolveDsrRuntime();
            if (reportingMode === REPORTING_MODES.CONSOLIDATED_V2 || !config.endpoint || !config.secret) throw new Error("Legacy DSR delivery is retired or not configured.");
        }
        return integrationOutbox.retryItem(id);
    }
    if (source !== "CONSOLIDATED" || !["SHEET","EMAIL"].includes(channel)) throw new Error("This delivery cannot be retried from the outbox.");
    const job = await new Promise((resolve,reject) => database.get("SELECT id,closing_id,sheet_status,email_status,sheet_last_error,email_last_error,sheet_delivered_at,email_delivered_at FROM consolidated_reporting_jobs WHERE id=?",[id],(error,row)=>error?reject(error):resolve(row||null)));
    if (!job) throw new Error("This consolidated delivery no longer exists.");
    const status = channel === "SHEET" ? job.sheet_status : job.email_status;
    const lastError = channel === "SHEET" ? job.sheet_last_error : job.email_last_error;
    const deliveredAt = channel === "SHEET" ? job.sheet_delivered_at : job.email_delivered_at;
    if (status !== "FAILED" || deliveredAt || String(lastError||"").startsWith("STALE_SUPERSEDED:")) throw new Error("This delivery is no longer eligible for retry.");
    if (channel === "EMAIL") {
        const config = integrationConfig.resolveEmailRuntime();
        if (!config.automaticEmailBackup || !config.recipients?.length || !config.host || !config.user || !config.password || !config.from) throw new Error("Automatic email delivery is not configured.");
    } else {
        const config = integrationConfig.resolveDsrRuntime();
        if (!config.endpoint || !config.secret) throw new Error("Daily Sales Report integration is not configured.");
    }
    const queued = channel === "SHEET"
        ? await consolidatedSheetDeliveryWorker.retryForClosing(Number(job.closing_id))
        : await consolidatedReportingEmailWorker.retryForClosing(Number(job.closing_id));
    if (!queued.requeued) throw new Error("This delivery changed before it could be retried.");
    const result = channel === "SHEET" ? await consolidatedSheetDeliveryWorker.processForJob(id) : await consolidatedReportingEmailWorker.processForJob(id);
    return { success:true, source, channel, id, result };
});
ipcMain.handle("integrations:get-details", (event, kind, grant) => {
    if (kind === "customerCrm") {
        requireCustomerCrmRenderer(event);
        return integrationConfig.getConfigurationDetails().customerCrm;
    }
    const purpose = kind === "email" ? "INTEGRATION_EMAIL_SETTINGS" :
        kind === "dsr" ? "INTEGRATION_DSR_SETTINGS" :
        kind === "remoteDashboard" ? "INTEGRATION_REMOTE_DASHBOARD_SETTINGS" : null;
    if (!purpose) throw new Error("Unsupported integration configuration.");
    requireIntegrationSession(grant, purpose);
    const details = integrationConfig.getConfigurationDetails()[kind];
    return kind === "remoteDashboard"
        ? {
            ...details,
            identity: {
                merchant: REMOTE_DASHBOARD_IDENTITY.merchant_id,
                store: REMOTE_DASHBOARD_IDENTITY.store_code,
                terminal: REMOTE_DASHBOARD_IDENTITY.terminal_id
            }
        }
        : details;
});
ipcMain.handle("integrations:save-customer-crm", async (event, data) => {
    requireCustomerCrmRenderer(event);
    const result = integrationConfig.saveCustomerCrm(data || {});
    technicalLogger.info("CUSTOMER_CRM", "Customer CRM configuration saved", {
        configured: result.configured,
        enabled: result.enabled,
        connectionTestRequired: result.lastTestResult !== "SUCCESS"
    });
    return result;
});
ipcMain.handle("integrations:test-customer-crm", async event => {
    requireCustomerCrmRenderer(event);
    const result = await customerCrmSync.testConnection();
    integrationConfig.recordCustomerCrmTest(result.success);
    return result;
});
ipcMain.handle("integrations:sync-customer-crm", async event => {
    requireCustomerCrmRenderer(event);
    return customerCrmSync.syncNow();
});
ipcMain.handle("integrations:sync-existing-customer-crm", async event => {
    requireCustomerCrmRenderer(event);
    return customerCrmSync.syncExisting();
});
ipcMain.handle("integrations:save-email", async (event, data, grant) => {
    requireIntegrationSession(grant, "INTEGRATION_EMAIL_SETTINGS");
    const result = integrationConfig.saveEmail(data || {});
    const activityWarning = await recordIntegrationActivity(logActivity, emailSettingsEvent(result));
    return { ...result, activityWarning };
});
ipcMain.handle("integrations:save-dsr", async (event, data, grant) => {
    requireIntegrationSession(grant, "INTEGRATION_DSR_SETTINGS");
    const result = integrationConfig.saveDsr(data || {});
    const activityWarning = await recordIntegrationActivity(logActivity, dsrSettingsEvent(result));
    return { ...result, activityWarning };
});
ipcMain.handle("integrations:test-email", async (event, grant) => {
    requireIntegrationSession(grant, "INTEGRATION_EMAIL_SETTINGS");
    const result = await verifyEmailConnection();
    integrationConfig.recordTest("email", result.success);
    const activityWarning = await recordIntegrationActivity(logActivity, connectionEvent("email", result));
    return { ...result, activityWarning };
});
ipcMain.handle("integrations:send-test-email", async (event, recipient, grant) => {
    requireIntegrationSession(grant, "INTEGRATION_EMAIL_SETTINGS");
    try {
        const result = await sendTestEmail(String(recipient || ""));
        if (!result.success) return result;
        const activityWarning = await recordIntegrationActivity(logActivity, emailTestMessageEvent());
        return { ...result, activityWarning };
    }
    catch (_) { return { success: false, error: "TEST EMAIL FAILED" }; }
});
ipcMain.handle("integrations:test-dsr", async (event, grant) => {
    requireIntegrationSession(grant, "INTEGRATION_DSR_SETTINGS");
    const result = await dsrSyncService.testConnection(app.getVersion());
    integrationConfig.recordTest("dsr", result.success);
    const activityWarning = await recordIntegrationActivity(logActivity, connectionEvent("dsr", result));
    return { ...result, activityWarning };
});
ipcMain.handle("integrations:save-remote-dashboard", async (event, data, grant) => {
    requireIntegrationSession(grant, "INTEGRATION_REMOTE_DASHBOARD_SETTINGS");
    try {
        const result = integrationConfig.saveRemoteDashboard(data || {});
        technicalLogger.development("REMOTE_DASHBOARD", "CONFIG_SAVE", {
            operation: "CONFIG_SAVE",
            configurationAction: result.configurationAction,
            secretAction: result.secretAction,
            enabled: result.enabled,
            configurationState: result.enabled ? "CONFIGURED" : "DISABLED",
            merchant: REMOTE_DASHBOARD_IDENTITY.merchant_id, store: REMOTE_DASHBOARD_IDENTITY.store_code, terminal: REMOTE_DASHBOARD_IDENTITY.terminal_id
        });
        const activityWarning = await recordIntegrationActivity(logActivity, remoteDashboardSettingsEvent(result));
        if (result.secretAction === "CONFIGURED" || result.secretAction === "REPLACED") {
            const secretActivityWarning = await recordIntegrationActivity(logActivity, remoteDashboardSecretEvent(result));
            return { ...result, activityWarning: activityWarning || secretActivityWarning };
        }
        return { ...result, activityWarning };
    }
    catch (error) {
        technicalLogger.error("REMOTE_DASHBOARD", "Remote Dashboard configuration save failed", error);
        throw error;
    }
});
ipcMain.handle("integrations:test-remote-dashboard", async (event, grant) => {
    requireIntegrationSession(grant, "INTEGRATION_REMOTE_DASHBOARD_SETTINGS");
    const result = await remoteDashboard.testConnection();
    integrationConfig.recordTest("remoteDashboard", result.success);
    const activityWarning = await recordIntegrationActivity(logActivity, connectionEvent("remoteDashboard", result));
    return { ...result, activityWarning };
});
ipcMain.handle("integrations:clear-remote-dashboard", async (event, grant) => {
    requireIntegrationSession(grant, "INTEGRATION_REMOTE_DASHBOARD_SETTINGS");
    try {
        const result = integrationConfig.clearRemoteDashboard();
        technicalLogger.development("REMOTE_DASHBOARD", "CONFIG_CLEAR", {
            operation: "CONFIG_CLEAR",
            cleared: Boolean(result.cleared)
        });
        const activityWarning = await recordIntegrationActivity(logActivity, remoteDashboardClearEvent());
        return { ...result, activityWarning };
    }
    catch (error) {
        technicalLogger.error("REMOTE_DASHBOARD", "Remote Dashboard configuration clear failed", error);
        throw error;
    }
});

ipcMain.handle(

    "save-settings",

    async (event, settings, grant) => {

        if (Object.prototype.hasOwnProperty.call(settings, "receipt_message")) {
            requireSecurityGrant(grant, "RECEIPT_SETTINGS");
        }
        else if (Object.prototype.hasOwnProperty.call(settings, "backup_location")) {
            requireSecurityGrant(grant, "BACKUP_LOCATION");
        }
        else if (
            Object.prototype.hasOwnProperty.call(settings, "auto_backup_time") ||
            Object.prototype.hasOwnProperty.call(settings, "auto_backup_enabled") ||
            Object.prototype.hasOwnProperty.call(settings, "auto_backup_frequency")
        ) {
            requireSecurityGrant(grant, "AUTO_BACKUP_SETTINGS");
        }

        return await saveSettings(settings);

    }

);

ipcMain.handle("stock-document-print-settings:save", async (event, settings) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
        throw new Error("Stock document printer settings request rejected.");
    }
    return saveStockDocumentPrintSettings(settings || {});
});

ipcMain.handle("device-print-preview-settings:save", async (event, input) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
        throw new Error("Print preview settings request rejected.");
    }
    return saveDevicePrintPreviewSettings(input || {});
});

ipcMain.handle(
    "export-inventory",
    async () => {

        try {

            const products =
                await getAllProducts();
            const mrpBuckets = await dynamicMrpService.getInventoryExportRows();

            const result =
                await dialog.showSaveDialog({

                    defaultPath:
                        `Inventory_${new Date().toISOString().slice(0,10)}.xlsx`

                });

            if(result.canceled){

                return {
                    success:false
                };

            }

            await exportInventory(
                products,
                result.filePath,
                { mrpBuckets }
            );

            let activityWarning = null;
            try {
                await logDataExported(
                    "INVENTORY_EXPORTED", "INVENTORY",
                    "Inventory exported", "OPERATOR"
                );
            }
            catch (logError) {
                activityWarning = "Inventory exported, but its Activity Log event could not be recorded.";
                console.error("Inventory export activity logging failed:", logError.message);
            }

            return{

                success:true,
                activityWarning

            };

        }

        catch(error){

            console.error(error);

            return{

                success:false,

                error:error.message

            };

        }

});

ipcMain.handle(
    "download-product-master-template",
    async () => {

        try {

            const result =
                await dialog.showSaveDialog({

                    defaultPath: "Kaira_Luxe_Product_Master_Template.xlsx",

                    filters: [

                        {

                            name: "Excel Workbook",

                            extensions: ["xlsx"]

                        }

                    ]

                });

            if (result.canceled) {

                return {

                    success: false,

                    cancelled: true

                };

            }

            await downloadProductMasterTemplate(
                result.filePath
            );

            return {

                success: true

            };

        }

        catch (error) {

            console.error(error);

            return {

                success: false,

                error: error.message

            };

        }

    }
);

ipcMain.handle(

    "expenses:get-options",

    async event => { requireProtectedWorkspace(event, "accountingData"); return { success: true, ...expenseTrackerService.getExpenseTrackerOptions() }; }
);

ipcMain.handle(

    "expenses:validate-entry",

    async (event, entry) => {
        try {
            requireProtectedWorkspace(event, "accountingData");
            return { success: true, entry: await expenseTrackerService.validateEntry(entry || {}) };
        }
        catch (error) {
            return { success: false, error: error.message, code: error.code || null };
        }
    }
);

ipcMain.handle("expenses:find-duplicates", async (event, entries) => {
    try {
        requireProtectedWorkspace(event, "accountingData");
        if (!Array.isArray(entries)) throw new Error("Expense entries must be a list.");
        return { success: true, duplicates: await expenseTrackerService.findPostedDuplicates(entries) };
    }
    catch (error) {
        return { success: false, error: error.message, code: error.code || null };
    }
});

ipcMain.handle("expenses:post-batch", async (event, entries, duplicateAcknowledged) => {
    try {
        requireProtectedWorkspace(event, "accountingData");
        const batch = await expenseTrackerService.postExpenseBatch(entries, { duplicateAcknowledged: duplicateAcknowledged === true });
        return { success: true, batch };
    }
    catch (error) {
        return { success: false, error: error.message, code: error.code || null, duplicates: error.duplicates || [] };
    }
});

ipcMain.handle("expenses:history", async (event, options) => {
    try {
        requireProtectedWorkspace(event, "accountingData");
        return { success: true, ...(await expenseTrackerService.listPostedExpenses(options || {})) };
    }
    catch (error) {
        return { success: false, error: error.message, code: error.code || null };
    }
});

ipcMain.handle("expenses:summary-by-header", async (event, options) => {
    try {
        requireProtectedWorkspace(event, "accountingData");
        return { success: true, rows: await expenseTrackerService.getExpenseSummaryByHeader(options || {}) };
    }
    catch (error) {
        return { success: false, error: error.message, code: error.code || null };
    }
});

ipcMain.handle("expenses:details", async (event, expenseCode) => {
    try {
        requireProtectedWorkspace(event, "accountingData");
        const expense = await expenseTrackerService.getPostedExpenseDetails(expenseCode);
        return expense ? { success: true, expense } : { success: false, error: "Posted expense was not found." };
    }
    catch (error) {
        return { success: false, error: error.message, code: error.code || null };
    }
});

ipcMain.handle("expenses:export-batch", async (event, batchCode) => {
    try {
        requireProtectedWorkspace(event, "accountingData");
        const batch = await expenseTrackerService.getPostedExpenseBatch(batchCode);
        if (!batch) throw new Error("Posted expense batch was not found.");
        const result = await dialog.showSaveDialog(mainWindow, {
            defaultPath: `KL_Expense_Batch_${batch.batch_code}.xlsx`,
            filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }]
        });
        if (result.canceled) return { success: false, cancelled: true };
        const exported = await exportPostedExpenseBatch(batch, result.filePath);
        let activityWarning = null;
        try {
            await logDataExported("EXPENSE_BATCH_EXPORTED", "EXPENSE_BATCH", `Expense Batch ${batch.batch_code} exported`, "OPERATOR");
        }
        catch (logError) {
            activityWarning = "Expense batch exported, but its Activity Log event could not be recorded.";
        }
        return { ...exported, activityWarning };
    }
    catch (error) {
        return { success: false, error: error.message, code: error.code || null };
    }
});

ipcMain.handle("expenses:export-history", async (event, options) => {
    try {
        requireProtectedWorkspace(event, "accountingData");
        const filters = options || {};
        const [data, store] = await Promise.all([
            expenseTrackerService.getPostedExpensesForExport(filters),
            storeIdentityService.getCurrentStore()
        ]);
        const result = await dialog.showSaveDialog(mainWindow, {
            defaultPath: `KL_Expense_History_${store.storeCode}_${filters.month}.xlsx`,
            filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }]
        });
        if (result.canceled) return { success: false, cancelled: true };
        const exported = await exportExpenseHistory(data, filters, store, result.filePath);
        let activityWarning = null;
        try {
            await logDataExported("EXPENSE_HISTORY_EXPORTED", "EXPENSE_HISTORY", `Expense History ${filters.month} exported: ${data.totalCount} expenses`, "OPERATOR");
        }
        catch (logError) {
            activityWarning = "Expense history exported, but its Activity Log event could not be recorded.";
        }
        return { ...exported, activityWarning };
    }
    catch (error) {
        return { success: false, error: error.message, code: error.code || null };
    }
});

ipcMain.handle(

    "export-report",

    async (event, request, grant) => {

        try {

            if (request.reportType === "customer") {
                requireSecurityGrant(grant, "CUSTOMER_REPORT_EXPORT");
            }
            else if (request.reportType === "billSummary") {
                requireSecurityGrant(grant, "BILL_SUMMARY_REPORT_EXPORT");
            }
            const today = new Date();

const dd = String(today.getDate()).padStart(2, "0");
const mm = String(today.getMonth() + 1).padStart(2, "0");
const yyyy = today.getFullYear();

const formattedDate = `${dd}_${mm}_${yyyy}`;

let fileName;

switch (request.reportType) {

    case "business":

        fileName =
            `KL_Business_Report_${formattedDate}.xlsx`;

        break;

    case "gst":

        fileName =
            `KL_GST_Report_${formattedDate}.xlsx`;

        break;

    case "product":

        fileName =
            `KL_Product_Sales_Report_${formattedDate}.xlsx`;

        break;

    case "customer":

        fileName =
            `KL_Customer_Purchase_Report_${formattedDate}.xlsx`;

        break;

    case "billSummary":

        fileName =
            `KL_Bill_Summary_Report_${formattedDate}.xlsx`;

        break;

    case "supplierAccounts":
        fileName = `KL_Supplier_Accounts_Report_${formattedDate}.xlsx`;
        break;

    default:

        fileName =
            `KL_Report_${formattedDate}.xlsx`;

}

const result =
    await dialog.showSaveDialog({

        defaultPath: fileName,

        filters: [

            {

                name: "Excel Workbook",

                extensions: ["xlsx"]

            }

        ]

    });

if (result.canceled) {

    return {

        success: false,

        cancelled: true

    };

}

const exportResult = await exportReport(

    request,

    result.filePath

);

const auditByReportType = {
    business: ["BUSINESS_REPORT_EXPORTED", "BUSINESS_REPORT", "Business Report exported", "OPERATOR"],
    gst: ["GST_REPORT_EXPORTED", "GST_REPORT", "GST Report exported", "OPERATOR"],
    product: ["PRODUCT_SALES_REPORT_EXPORTED", "PRODUCT_SALES_REPORT", "Product Sales Report exported", "OPERATOR"],
    customer: ["CUSTOMER_PURCHASE_REPORT_EXPORTED", "CUSTOMER_PURCHASE_REPORT", "Customer Purchase Report exported", "ADMINISTRATOR"],
    billSummary: ["BILL_SUMMARY_REPORT_EXPORTED", "BILL_SUMMARY_REPORT", "Bill Summary Report exported", "ADMINISTRATOR"],
    supplierAccounts: ["SUPPLIER_ACCOUNTS_REPORT_EXPORTED", "SUPPLIER_ACCOUNTS_REPORT", "Supplier Accounts Report exported", "OPERATOR"]
};
let activityWarning = null;
try {
    await logDataExported(...auditByReportType[request.reportType]);
}
catch (logError) {
    activityWarning = "Report exported, but its Activity Log event could not be recorded.";
    console.error("Report export activity logging failed:", logError.message);
}
return { ...(exportResult || {}), success: true, activityWarning };

        }

        catch (error) {

            console.error(error);

            return {

                success: false,

                error: error.message

            };

        }

    }

);

ipcMain.handle(

    "get-dashboard-summary",

    async () => {

        if (isRestoreInProgress()) {
            return {
                products: 0, customers: 0, todayBills: 0, todaySales: 0,
                mtdBills: 0, mtdSales: 0, cashToday: 0, upiToday: 0, cardToday: 0,
                restoreInProgress: true
            };
        }

        try {

            return await getDashboardSummary();

        }

        catch (error) {

            if (!isRestoreInProgress()) {
                console.error(
                    "Dashboard Summary Error:",
                    error
                );
            }

            return {

                products: 0,
                customers: 0,

                todayBills: 0,
                todaySales: 0,

                mtdBills: 0,
                mtdSales: 0,

                cashToday: 0,
                upiToday: 0,
                cardToday: 0

            };

        }

    }

);

ipcMain.handle("get-app-info", async () => {

    return {

        appName: packageInfo.productName || packageInfo.description,

        version: packageInfo.version,

        author: packageInfo.author,

        license: packageInfo.license,

        electron: process.versions.electron,

        node: process.versions.node,

        chrome: process.versions.chrome,

        platform: process.platform,

        architecture: process.arch,

        database: "SQLite",

        schema: "v1"

    };

});

/* ===========================================
   SYSTEM STATUS
=========================================== */

ipcMain.handle(

    "get-system-status",

    async () => {

        if (isRestoreInProgress()) {
            return {
                database: { healthy: false, status: "Restore in progress", latency: null },
                internet: { online: false, status: "Restore in progress" },
                printer: { status: "Unavailable" },
                backup: { status: "Unavailable" },
                restoreInProgress: true
            };
        }

        try {

            return await getSystemStatus();

        }

        catch (error) {

            console.error(

                "System Status Error:",

                error

            );

            return {

                database: {

                    healthy: false,

                    status: "Error",

                    latency: null

                },

                internet: {

                    online: false,

                    status: "Offline"

                },

                printer: {

                    status: "Unknown"

                },

                backup: {

                    status: "Unknown"

                }

            };

        }

    }

);

ipcMain.handle(

    "backup:create",

    async () => {

        try {

            return await createBackup();

        }

        catch (error) {

            console.error(error);

            return {

                success: false,

                message: error.message

            };

        }

    }

);

ipcMain.handle("backup-encryption:get-status", event => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return null;
    return backupEncryption.getStatus();
});

ipcMain.handle("backup-encryption:configure", async (event, grant, password, confirmation) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Backup encryption settings request rejected.");
    requireSecurityGrant(grant, "BACKUP_ENCRYPTION_SETTINGS");
    if (String(password || "") !== String(confirmation || "")) throw new Error("The recovery password entries do not match.");
    const result = backupEncryption.configureRecoveryPassword(password);
    await logAdministratorAction("BACKUP", "BACKUP_ENCRYPTION_CONFIGURED", "BACKUP_ENCRYPTION", "AES-256 ZIP backup protection enabled");
    return result;
});

ipcMain.handle(

    "backup:getHistory",

    async () => {

        try {

            return await getBackupHistory();

        }

        catch (error) {

            console.error(error);

            return [];

        }

    }

);

ipcMain.handle(

    "backup:selectFolder",

    async () => {

        const result =
            await dialog.showOpenDialog({

                properties: [

                    "openDirectory"

                ]

            });

        if (result.canceled) {

            return null;

        }

        return result.filePaths[0];

    }

);

ipcMain.handle(

    "backup:validate",

    async (event, zipPath, password, verificationMode) => {

        if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Backup validation request rejected.");
        if (verificationMode === "password" && (typeof password !== "string" || !password)) {
            return { success: false, message: "Enter a recovery password to verify it against this ZIP." };
        }
        const result = await validateBackup(zipPath, password, verificationMode);
        if (verificationMode === "password" || verificationMode === "backup") {
            const { success, needsPassword, code, message, encrypted } = result;
            return { success, needsPassword, code, message, encrypted };
        }
        return result;

    }

);

ipcMain.handle(

    "backup:restore",

    async (

        event,

        zipPath,
        grant,
        password,
        mode = "FULL"

    ) => {

        requireSecurityGrant(grant, "RESTORE");
        if (activityArchiveInProgress) {
            return { success: false, error: "Wait for the Activity Log archive to finish, then retry the restore." };
        }
        if (productMasterWritesInProgress) {
            return { success: false, error: "Wait for Product Master to finish saving, then retry the restore." };
        }

        const normalizedMode = ["FULL", "DATABASE_ONLY", "INTEGRATIONS_ONLY"].includes(mode) ? mode : "FULL";
        let result;
        try {
            result = await restoreBackup(zipPath, password, normalizedMode);
        } catch (error) {
            try { await restoreHistory.record({ fileName: zipPath, mode: normalizedMode, status: "FAILED", actor: "ADMINISTRATOR" }); } catch (_) {}
            try { await logRestoreFailed(error.message); } catch (_) {}
            throw error;
        }

        if (!result?.success) {
            try { await restoreHistory.record({ fileName: zipPath, mode: normalizedMode, status: "FAILED", actor: "ADMINISTRATOR" }); } catch (_) {}
        }

        if (result?.success && normalizedMode === "INTEGRATIONS_ONLY") {
            await restoreHistory.record({ fileName: zipPath, mode: normalizedMode, status: "SUCCESS", actor: "ADMINISTRATOR" });
            await logRestoreCompleted(path.basename(zipPath), normalizedMode);
            return result;
        }

        if (result && result.success === true) {
            const existingArgs = process.argv.slice(1);
            const relaunchArgs = [];
            for (let index = 0; index < existingArgs.length; index += 1) {
                const argument = existingArgs[index];
                if (argument === "--restore-completed" || argument === "--restore-mode") {
                    index += 1;
                    continue;
                }
                relaunchArgs.push(argument);
            }
            relaunchArgs.push(
                "--restore-completed",
                path.basename(zipPath),
                "--restore-mode",
                normalizedMode
            );

            technicalLogger.info(
                "RESTORE",
                "Restore installed at authoritative path; restarting for startup verification"
            );

            app.relaunch({ args: relaunchArgs });
            app.exit(0);

            return {
                success: true,
                restartRequired: true,
                message: "Database restored successfully. KLBS is restarting."
            };
        }

        return result;

    }

);

ipcMain.handle("restore:getLastCompleted", async (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return null;
    try {
        const portableHistory = restoreHistory.getLastCompleted();
        if (portableHistory) return portableHistory;
        await databaseReady;
        return await new Promise((resolve, reject) => {
            database.get(
                `SELECT activity_date, activity_time
                 FROM activities
                 WHERE category = 'RESTORE'
                   AND action = 'RESTORE_COMPLETED'
                   AND status = 'SUCCESS'
                 ORDER BY id DESC
                 LIMIT 1`,
                [],
                (error, row) => error ? reject(error) : resolve(row || null)
            );
        });
    }
    catch (error) {
        console.error("Unable to retrieve last restore record:", error);
        return null;
    }
});

ipcMain.handle(
    "app:restart",
    (
        event,
        restoreFileName
    ) => {

        const relaunchArgs = [
            ...process.argv.slice(1)
        ];

        if (restoreFileName) {

            relaunchArgs.push(
                "--restore-completed",
                restoreFileName
            );

        }

        app.relaunch({
            args: relaunchArgs
        });

        app.exit(0);

    }
);

ipcMain.handle(

    "restore:selectFile",

    async () => {

        const { canceled, filePaths } =
            await dialog.showOpenDialog({

                title: "Select Backup",

                properties: [

                    "openFile"

                ],

                filters: [

                    {

                        name: "Backup ZIP",

                        extensions: [

                            "zip"

                        ]

                    }

                ]

            });

        return {

            canceled,

            filePath:

                filePaths[0]

        };

    }

);
/* ===========================================
   SHOW MESSAGE BOX
=========================================== */

/* ===========================================
   GET INSTALLED PRINTERS
=========================================== */

ipcMain.handle(

    "printer:getAll",

    async () => {

        try {

            const printers =
                await mainWindow.webContents.getPrintersAsync();

            return {

                success: true,

                printers

            };

        }

        catch (error) {

            console.error(error);

            return {

                success: false,

                message: error.message

            };

        }

    }

);

ipcMain.handle(

    "dialog:showMessageBox",

    async (event, options) => {
        const owner = BrowserWindow.fromWebContents(event.sender);
        if (!owner || owner !== mainWindow || owner.isDestroyed()) {
            throw new Error("Native dialog request rejected.");
        }
        return await enqueueNativeDialog(owner, options);

    }

);

ipcMain.on("dialog:restore-focus", event => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (owner === mainWindow) restoreWindowAfterNativeDialog(owner);
});



ipcMain.handle(

    "updates:check",

    async () => {

        return await updatePipeline.checkForUpdates();

    }

);

ipcMain.handle(

    "updates:download",

    async (

        event,
        grant

    ) => {

        try {

            requireSecurityGrant(grant, "INSTALL_UPDATE");
            return await updatePipeline.downloadAcceptedUpdate(event);

        }

        catch (error) {

            console.error(error);

            return {

                success: false,

                message:

                    error.message

            };

        }

    }

);

ipcMain.handle(

    "updates:install",

    async (

        event,
        grant

    ) => {

        try {

            requireSecurityGrant(grant, "INSTALL_UPDATE");

                const installResult = await updatePipeline.installAcceptedUpdate();

                try {
                    await logAdministratorAction(
                        "SYSTEM", "APPLICATION_UPDATED", installResult.version,
                        "Software update installer launched"
                    );
                }
                catch (logError) {
                    console.error("Software update activity logging failed:", logError.message);
                }

                await new Promise(

                    resolve =>

                        setTimeout(

                            resolve,

                            1000

                        )

                );

                app.quit();

            return {

                success: true

            };

        }

        

        catch (error) {

            console.error(error);

            return {

                success: false,

                message: error.message

            };

        }

    }

);

ipcMain.handle(

    "google:connect",

    async () => {

        try {

            return await connectGoogleDrive();

        }

        catch (error) {

            console.error(error);

            return {

                success: false,

                message: error.message

            };

        }

    }

);

ipcMain.handle(

    "activity:get",

    async (event, options) => {

        try {

            return await getActivityPage(options);

        }

        catch (error) {

            console.error(error);

            return {
                activities: [],
                totalCount: 0,
                page: 1,
                pageSize: 100,
                totalPages: 1
            };

        }

    }

);

/* ===========================================
   EXPORT ACTIVITY LOG
=========================================== */

ipcMain.handle(

    "activity:export",

    async (event, grant) => {

        try {

            requireSecurityGrant(grant, "ACTIVITY_EXPORT");

            const result = await exportActivityLog();
            if (!result.success) return result;

            let activityWarning = null;
            try {
                await logDataExported(
                    "ACTIVITY_LOG_EXPORTED", "ACTIVITY_LOG",
                    "Activity Log exported", "ADMINISTRATOR"
                );
            }
            catch (logError) {
                activityWarning = "Activity Log exported, but its export event could not be recorded.";
                console.error("Activity Log export activity logging failed:", logError.message);
            }
            return { ...result, activityWarning };

        }

        catch (error) {

            console.error(error);

            return {

                success: false,

                message: error.message

            };

        }

    }

);

/* ===========================================
   ARCHIVE ACTIVITY LOG
=========================================== */

ipcMain.handle("activity:archive-preview", async (event, cutoff) => {
    try {
        if (event.sender !== mainWindow?.webContents) throw new Error("Invalid Activity Log request.");
        await databaseReady;
        if (isRestoreInProgress()) throw new Error("Wait for database restore to finish.");
        return { success: true, count: await previewActivityArchive(cutoff) };
    } catch (error) {
        return { success: false, message: error.message };
    }
});

ipcMain.handle("activity:archive", async (event, grant, cutoff, expectedCount) => {
    try {
        if (event.sender !== mainWindow?.webContents) throw new Error("Invalid Activity Log request.");
        await databaseReady;
        if (isRestoreInProgress() || activityArchiveInProgress) throw new Error("An archive or restore is in progress.");
        requireSecurityGrant(grant, "ACTIVITY_ARCHIVE");
        if (!Number.isSafeInteger(expectedCount) || expectedCount < 1) throw new Error("Preview the archive first.");
        activityArchiveInProgress = true;
        try {
            const rows = await readActivityArchiveRows(cutoff);
            if (rows.length !== expectedCount) throw new Error("The matching count changed. Preview the archive again.");
            const exported = await exportActivityLog(rows, cutoff);
            if (!exported.success) return exported;
            const archived = await archiveActivities(cutoff, rows, exported.fileName);
            return { success: true, fileName: exported.fileName, archivedCount: archived.archived };
        } finally {
            activityArchiveInProgress = false;
        }
    } catch (error) {
        return { success: false, message: error.message };
    }
});

ipcMain.handle(

    "get-day-closing-summary",

    async () => {

        if (isRestoreInProgress()) {
            return {
                businessDate: null, totalBills: null, qtySold: null, grossSales: null,
                totalDiscount: null, netBilling: null, creditNoteCount: null,
                qtyReturned: null, returnCnValue: null, netSalesAfterReturns: null,
                cash: null, upi: null, card: null, storeCreditRedeemed: null,
                giftVoucherRedeemed: null, settlementTotal: null, actualMoneyCollection: null,
                storeCreditIssued: null, settlementDifference: null,
                backupStatus: "PAUSED", emailStatus: "PAUSED", restoreInProgress: true
            };
        }

        try {
            return await getDayClosingSummary();
        }
        catch (error) {
            if (isRestoreInProgress()) {
                return {
                    businessDate: null, totalBills: null, qtySold: null, grossSales: null,
                    totalDiscount: null, netBilling: null, creditNoteCount: null,
                    qtyReturned: null, returnCnValue: null, netSalesAfterReturns: null,
                    cash: null, upi: null, card: null, storeCreditRedeemed: null,
                    giftVoucherRedeemed: null, settlementTotal: null, actualMoneyCollection: null,
                    storeCreditIssued: null, settlementDifference: null,
                    backupStatus: "PAUSED", emailStatus: "PAUSED", restoreInProgress: true
                };
            }
            throw error;
        }

    }

);


ipcMain.handle(

    "get-business-day-status",

    async () => {

        try {

            return await getBusinessDayState();

        }

        catch (error) {

            console.error(error);

            return {

                closed: false,

                error: error.message

            };

        }

    }

);


ipcMain.handle("day-closing-history:list-dates", async () => dayClosingHistory.listSnapshotBusinessDates());
ipcMain.handle("day-closing-history:list-for-date", async (event, businessDate) => dayClosingHistory.listSnapshotsForDate(businessDate));
ipcMain.handle("day-closing-history:get-snapshot", async (event, snapshotId) => dayClosingHistory.getSnapshot(snapshotId));
ipcMain.handle("day-closing-history:print", async (event, snapshotId) => {
    const snapshot = await dayClosingHistory.getSnapshot(snapshotId);
    if (!snapshot || snapshot.closeStatus !== "CLOSED") return { success: false, error: "A valid closed Day Closing snapshot is required for printing." };
    const latest = await dayClosingHistory.getLatestSnapshotForDate(snapshot.businessDate);
    if (!latest || latest.snapshotId !== snapshot.snapshotId || latest.closeSequence !== snapshot.closeSequence) {
        return { success: false, error: "Only the final Day Closing sequence can be printed." };
    }
    const job = await consolidatedReportingPersistence.getByClosingId(snapshotId);
    const delivery = job ? await dayClosingDeliveryCoordinator.observeForPrint(job.id) : null;
    await printDayClosingReceipt(dayClosingReceiptWithDelivery(snapshot, delivery));
    return { success: true };
});

ipcMain.handle("legal:get-eula-text", async event => {

    if (!mainWindow || event.sender !== mainWindow.webContents) {
        return { success: false, message: "The license agreement is unavailable. Please try again later." };
    }

    return readAuthoritativeEula({
        isPackaged: app.isPackaged,
        appPath: app.getAppPath(),
        mainDirectory: __dirname
    });
});

ipcMain.handle(

    "close-business-day",

    async (_event, attemptId) => {

        if (developmentBusinessDayGateBypassActive) {
            return { success: false, error: "Day Closing is disabled while Development Bypass is active." };
        }

        if (!Number.isSafeInteger(attemptId) || attemptId <= 0) {
            return { success: false, error: "Day Closing attempt identifier is invalid." };
        }

        if (dayClosingCriticalInProgress || dayClosingPrintPending) {
            return { success: false, alreadyClosing: true, message: "Business Day closing is already in progress." };
        }
        activeDayClosingUiAttemptId = attemptId;
        dayClosingFeedback = null;
        dayClosingCriticalInProgress = true;
        try {

            const result = await closeBusinessDay();
            if (result && result.success === true) {
                try { await remoteDashboard.queueDayClosed(result); }
                catch (_) { technicalLogger.warn("REMOTE_DASHBOARD", "DAY_CLOSED event could not be queued", { classification: "OUTBOX_QUEUE_FAILED" }); }

                if (!result.consolidatedReportingJob || !result.consolidatedReportingJob.jobId) {
                    throw new Error("The durable Day Closing reporting job is unavailable.");
                }
                dayClosingFeedback = { attemptId, jobId: result.consolidatedReportingJob.jobId };
                if (result.consolidatedReportingJob && result.consolidatedReportingJob.jobId) {
                    const jobId = result.consolidatedReportingJob.jobId;
                    const sendProgress = (stage, details = {}) => {
                        if (mainWindow && !mainWindow.isDestroyed()) {
                            mainWindow.webContents.send("day-closing:progress", {
                                stage, attemptId: activeDayClosingUiAttemptId, ...details
                            });
                        }
                    };
                    let online = false;
                    try {
                        const internet = await getInternetStatus({ timeoutMs: 3000 });
                        online = Boolean(internet.online);
                    }
                    catch (_) {}

                    sendProgress("SENDING_EMAIL");
                    const email = await dayClosingDeliveryCoordinator.settle(jobId, "email", online,
                        () => sendProgress("EMAIL_RETRYING"));
                    sendProgress("EMAIL_RESULT", { status: email.status, durable: email.durable, lastError: email.lastError });
                    try {
                        const push = await remoteDashboard.deliverDayClosedNow(result);
                        const logDelivery = push.status === "ACCEPTED" ? technicalLogger.info : technicalLogger.warn;
                        logDelivery.call(technicalLogger, "REMOTE_DASHBOARD", "Day Closing notification delivery attempted during close sequence", {
                            closingId: result.snapshotId,
                            status: push.status,
                            retryScheduled: Boolean(push.retryScheduled)
                        });
                    } catch (error) {
                        technicalLogger.warn("REMOTE_DASHBOARD", "Day Closing notification delivery could not be attempted during close sequence", {
                            closingId: result.snapshotId,
                            classification: String(error && error.message || "Delivery attempt failed.").slice(0, 160)
                        });
                    }
                    sendProgress("UPDATING_DSR");
                    const dsr = await dayClosingDeliveryCoordinator.settle(jobId, "sheet", online,
                        () => sendProgress("DSR_RETRYING"));
                    sendProgress("DSR_RESULT", { status: dsr.status, durable: dsr.durable, lastError: dsr.lastError });
                    result.onlineDelivery = {
                        online,
                        dsrStatus: dsr.status,
                        emailStatus: email.status,
                        dsrError: dsr.lastError || null,
                        emailError: email.lastError || null,
                        durable: dsr.durable && email.durable
                    };
                    sendProgress("COMPLETING_DAY_CLOSING");
                    sendProgress("DAY_CLOSING_COMPLETE");
                }
                dayClosingPrintPending = {
                    attemptId,
                    snapshotId: result.snapshotId,
                    jobId: result.consolidatedReportingJob && result.consolidatedReportingJob.jobId || null,
                    printStarted: false
                };
            }
            return result;

        }

        catch (error) {

            console.error(
                "Close Business Day Error:",
                error
            );

            return {

                success: false,
                dayClosed: Boolean((await getBusinessDayState().catch(() => null))?.closed),
                error: error.message

            };

        }
        finally {
            dayClosingCriticalInProgress = false;
            activeDayClosingUiAttemptId = null;
        }

    }

);

ipcMain.handle("app:close-after-day-closing", async event => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
        throw new Error("Close KLBS request rejected.");
    }
    if (dayClosingCriticalInProgress || dayClosingPrintPending) {
        return { success: false, error: "Day Closing is still in progress." };
    }

    const state = await getBusinessDayState();
    if (!state.closed || !state.snapshot || state.snapshot.closeStatus !== "CLOSED") {
        return { success: false, error: "Business Day must be CLOSED before KLBS can exit from the closing screen." };
    }
    if (state.snapshot.backupStatus !== "SUCCESS") {
        return { success: false, error: "The mandatory Day Closing backup is not verified SUCCESS." };
    }

    isAppQuitting = true;
    stopBackupScheduler();
    stopIntegrationOutboxDrain();
    remoteDashboard.stop();

    try {
        await logApplicationClosed();
    }
    catch (error) {
        technicalLogger.warn("APPLICATION", "Application close log failed during Safe Exit", {
            classification: String(error.message || "").slice(0, 200)
        });
    }

    await closeDatabase();
    technicalLogger.info("APPLICATION", "KLBS Safe Exit completed after Day Closing");
    setImmediate(() => app.quit());
    return { success: true };
});

ipcMain.handle(
    "reopen-business-day",
    async (event, grant, reason) => {

        try {

            requireSecurityGrant(grant, "DAY_REOPEN");

            const result =
                await reopenBusinessDay(reason);

            return result;

        }

        catch (error) {

            console.error(
                "Business Day Re-open Error:",
                error
            );

            return {

                success: false,

                error:
                    error.message

            };

        }

    }
);

ipcMain.handle("day-closing:retry-dsr-sync", async (event, snapshotId) => {
    try {
        const system = await getSystemStatus();
        if (!system.internet || !system.internet.online) throw new Error("The system is offline. Retry was not started.");
        const id = Number(snapshotId);
        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new Error("A valid Day Closing snapshot is required.");
        }
        if (reportingMode === REPORTING_MODES.CONSOLIDATED_V2) {
            const emailConfiguration = integrationConfig.resolveEmailRuntime();
            const emailConfigured = Boolean(emailConfiguration.automaticEmailBackup && emailConfiguration.recipients?.length &&
                emailConfiguration.host && emailConfiguration.user && emailConfiguration.password && emailConfiguration.from);
            const [sheet, email] = await Promise.all([
                consolidatedSheetDeliveryWorker.retryForClosing(id),
                emailConfigured ? consolidatedReportingEmailWorker.retryForClosing(id) : Promise.resolve({ requeued:false, code:"EMAIL_CONFIGURATION_REQUIRED" })
            ]);
            const job = await consolidatedReportingPersistence.getByClosingId(id);
            const onlineDelivery = job ? {
                dsrStatus: job.sheet_status, emailStatus: job.email_status,
                dsrError: job.sheet_last_error, emailError: job.email_last_error, durable: true
            } : null;
            return {
                success: Boolean(sheet.requeued || email.requeued),
                onlineDelivery,
                dsrSyncStatus: sheet.requeued || email.requeued ? "PENDING" : "FAILED",
                dsrSyncWarning: sheet.requeued || email.requeued ? (!emailConfigured && job?.email_status === "FAILED" ? "Email retry was skipped because automatic email delivery is not configured." : null)
                    : !emailConfigured && job?.email_status === "FAILED" ? "Email retry was skipped because automatic email delivery is not configured."
                        : "No failed consolidated reporting job was requeued.",
                action: "CONSOLIDATED_RETRY"
            };
        }
        const result = await retryDsrSync(id);
        return {
            success: result.status === "SYNCED",
            dsrSyncStatus: result.status,
            dsrSyncWarning: result.warning || null,
            action: result.action || null
        };
    }
    catch (error) {
        return { success: false, error: error.message };
    }
});

}
