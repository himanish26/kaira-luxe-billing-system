async function showUpdatesPage() {
    renderSettingsPage({
        title: "Software Updates",
        icon: "",
        subtitle: "",
        backText: "← System",
        backAction: showSystemPage,
        content: `
            <section class="updates-panel" aria-label="Application updates">
                <div class="updates-overview">
                    <div class="updates-version">
                        <span>Installed version</span>
                        <strong id="installedUpdateVersion">Loading…</strong>
                    </div>
                    <button id="checkUpdatesButton" class="integration-button integration-button-primary" type="button">Check for Updates</button>
                </div>
                <div id="updatesStatus" class="updates-status" role="status">
                    <span class="updates-status-icon" aria-hidden="true"></span>
                    <span id="updatesStatusText"></span>
                </div>
                <section id="availableUpdate" class="updates-available" aria-labelledby="availableUpdateTitle" hidden>
                    <h2 id="availableUpdateTitle"></h2>
                    <p id="availableUpdateDate"></p>
                    <ul id="availableUpdateNotes" hidden></ul>
                    <div class="updates-install">
                        <button id="installUpdateButton" class="integration-button integration-button-primary" type="button">Install Update</button>
                        <p>Administrator PIN required.</p>
                    </div>
                </section>
            </section>
        `
    });

    const installedVersion = document.getElementById("installedUpdateVersion");
    const checkButton = document.getElementById("checkUpdatesButton");
    const status = document.getElementById("updatesStatus");
    const statusText = document.getElementById("updatesStatusText");
    const availableUpdate = document.getElementById("availableUpdate");
    const releaseTitle = document.getElementById("availableUpdateTitle");
    const releaseDate = document.getElementById("availableUpdateDate");
    const releaseNotes = document.getElementById("availableUpdateNotes");
    const installButton = document.getElementById("installUpdateButton");
    let checkedVersion = null;

    function showStatus(state, message) {
        status.dataset.state = state;
        statusText.textContent = message;
    }

    checkButton.addEventListener("click", async () => {
        checkButton.disabled = true;
        availableUpdate.hidden = true;
        showStatus("checking", "Checking for updates…");

        try {
            const result = await window.electronAPI.checkForUpdates();
            if (!checkButton.isConnected) return;
            if (!result.success) {
                throw new Error(result.message || "Update check failed. Please try again.");
            }

            checkedVersion = result.currentVersion;
            installedVersion.textContent = checkedVersion;
            if (!result.updateAvailable) {
                showStatus("current", "You’re up to date.");
                return;
            }

            const { version, releaseDate: date, notes } = result.updateInfo;
            releaseTitle.textContent = "Release details";
            releaseDate.textContent = `Released ${date}`;
            releaseNotes.replaceChildren(...notes.map(note => {
                const item = document.createElement("li");
                item.textContent = note;
                return item;
            }));
            releaseNotes.hidden = notes.length === 0;
            availableUpdate.hidden = false;
            showStatus("available", `Version ${version} is available to install.`);
        } catch (error) {
            showStatus("error", error.message || "Update check failed. Please try again.");
        } finally {
            checkButton.disabled = false;
        }
    });

    installButton.addEventListener("click", async () => {
        if (availableUpdate.hidden || checkButton.disabled) return;
        checkButton.disabled = true;
        installButton.disabled = true;
        try {
            await installVerifiedUpdate();
        } finally {
            checkButton.disabled = false;
            installButton.disabled = false;
        }
    });

    try {
        const appInfo = await window.electronAPI.getAppInfo();
        if (!checkedVersion) installedVersion.textContent = appInfo.version || "Unavailable";
    } catch (error) {
        console.error("Failed to load app information:", error);
        if (!checkedVersion) installedVersion.textContent = "Unavailable";
    }
}

async function installVerifiedUpdate() {
    let applicationLocked = false;
    let installerLaunched = false;
    let errorTitle = "Download Failed";

    try {
        const downloadGrant = await requestAdminAuthorization("INSTALL_UPDATE");
        if (!downloadGrant) return;

        setAppState(APP_STATES.UPDATING);
        lockApplication("⬆️ Updating Kaira Luxe", "Downloading update…");
        applicationLocked = true;
        setLockProgress(0);

        const stopDownloadProgress = window.electronAPI.onDownloadProgress(progress => {
            updateProgress(progress, "Downloading update…");
        });
        try {
            const result = await window.electronAPI.downloadUpdate(downloadGrant);
            if (!result.success) throw new Error(result.message);
        } finally {
            stopDownloadProgress();
        }

        unlockApplication();
        applicationLocked = false;
        errorTitle = "Installation Failed";
        const response = await window.electronAPI.showMessageBox({
            type: "question",
            title: "Download Complete",
            buttons: ["Later", "Install Now"],
            defaultId: 1,
            cancelId: 0,
            message: "The verified installer is ready. Would you like to install the update now?"
        });
        if (response.response !== 1) return;

        const installGrant = await requestAdminAuthorization("INSTALL_UPDATE");
        if (!installGrant) return;

        lockApplication("⬆️ Updating Kaira Luxe", "Preparing installer…");
        applicationLocked = true;
        setLockProgress(25);
        const result = await window.electronAPI.launchInstaller(installGrant);
        if (!result.success) throw new Error(result.message);
        installerLaunched = true;
    } catch (error) {
        if (applicationLocked) {
            unlockApplication();
            applicationLocked = false;
        }
        await window.electronAPI.showMessageBox({
            type: "error",
            title: errorTitle,
            message: error.message || "The update could not be completed."
        });
    } finally {
        if (!installerLaunched) {
            if (applicationLocked) unlockApplication();
            setAppState(APP_STATES.NORMAL);
        }
    }
}
