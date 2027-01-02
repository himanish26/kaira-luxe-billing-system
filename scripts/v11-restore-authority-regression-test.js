const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");

const main = read("src/main/main.js");
const renderer = read("src/renderer/modules/system/restore.js");
const database = read("src/database/database.js");
const databasePath = read("src/database/databasePath.js");
const backup = read("src/services/backupService.js");
const schemaVersion = read("src/database/schemaVersion.js");

assert(
    backup.includes("liveDatabase = getAuthoritativeDatabasePath()"),
    "restore must resolve the authoritative database path"
);
assert(
    backup.includes("await assertAuthoritativeDatabaseConnection(database)"),
    "restore must reject a non-authoritative active database connection"
);
assert(
    backup.includes("fs.copyFileSync(stagedDatabase, authoritativeTemporary"),
    "restore must copy the staged database to an authoritative-path temporary file"
);
assert(
    backup.includes("await renameWithLockRetry(authoritativeTemporary, liveDatabase)"),
    "restore must establish the restored database at the authoritative path with bounded Windows lock retries"
);
assert(
    backup.includes('entry.entryName === "Database/billing.db"') &&
    backup.includes("encrypted: false") &&
    backup.includes("if (backupEncryption && backupEncryption.isEncryptedBackup(zipPath))"),
    "restore must continue accepting legacy unencrypted KLBS backups alongside encrypted backups"
);
assert(
    schemaVersion.includes("if (version !== null && version > currentVersion)"),
    "restore must accept older database schema versions and reject only databases newer than this KLBS release"
);
assert(
    backup.includes("await resolveSafePreSwapRecovery(liveDatabase, recoveryDatabase)") &&
    backup.includes("if (liveDatabase && recoveryDatabase && state && databaseClosed && fs.existsSync(recoveryDatabase))"),
    "a rejected retry must not rerun recovery, and a verified pre-swap failure must be safely resolved"
);
assert(
    main.includes('"--restore-completed"') &&
    main.includes("path.basename(zipPath)") &&
    main.includes("app.relaunch({ args: relaunchArgs })"),
    "main process must own successful restore relaunch"
);
assert(
    !renderer.includes("window.electronAPI.restartApp("),
    "renderer must not independently relaunch after restore"
);
assert(
    database.includes("await assertAuthoritativeDatabaseConnection(db);") &&
    database.includes("KLBS final startup SQLite integrity_check failed.") &&
    database.includes("KLBS final startup foreign_key_check failed."),
    "startup readiness must verify authoritative identity and SQLite integrity"
);
assert(
    databasePath.includes("return path.resolve(projectRoot, DATABASE_FILE_NAME);") &&
    databasePath.includes("return path.resolve(userDataPath, DATABASE_FILE_NAME);") &&
    databasePath.includes("if (isPackaged)") &&
    databasePath.includes("developmentOverride"),
    "database resolver must retain dev repo-root, packaged userData, and explicit development override authority"
);

console.log("V1.1 restore authority regression test: PASS");
