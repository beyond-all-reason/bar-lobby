import { Configuration } from "electron-builder";
import { chmod, readdir } from "fs/promises";
import path from "path";

// Only the Steam edition loads these, but they ship in every build so an edition is a repackaging, not a
// different set of files. Koffi keeps its native binary in a sibling @koromix package, which must be
// unpacked with it.
const steamworksModules = ["node_modules/steamworks-ffi-node", "node_modules/koffi", "node_modules/@koromix"];

/**
 * @see https://www.electron.build/configuration
 */
const config: Configuration = {
    appId: "info.beyondallreason.lobby",
    // Should be the same as APP_NAME in src/main/config/app.ts and in
    // workaround in installer.nsh.
    productName: "BeyondAllReason",

    asar: true,
    disableDefaultIgnoredFiles: true,
    files: ["./.vite/**", "!node_modules", "./node_modules/7zip-bin/**", ...steamworksModules.map((dir) => `./${dir}/**`)],
    directories: { buildResources: "buildResources" },
    asarUnpack: ["resources/**", "node_modules/7zip-bin/**", ...steamworksModules.map((dir) => `${dir}/**`)],
    // electron-builder unpacks the 7za binary from the asar but doesn't preserve its executable bit on Linux, so restore it here.
    afterPack: async ({ electronPlatformName, appOutDir }) => {
        if (electronPlatformName !== "linux") {
            return;
        }
        const binDir = path.join(appOutDir, "resources", "app.asar.unpacked", "node_modules", "7zip-bin", "linux");
        for (const arch of await readdir(binDir)) {
            await chmod(path.join(binDir, arch, "7za"), 0o755);
        }
    },

    publish: { provider: "github" },
    fileAssociations: [
        {
            ext: "barreplay",
            description: "BAR Replay File",
            role: "Viewer",
            icon: "icon.ico",
            name: "BAR Replay",
        },
    ],

    // Windows
    win: {
        target: ["nsis"],
        extraResources: [
            {
                from: "buildResources/cacert.pem",
                to: "cacert.pem",
            },
        ],
    },
    nsis: {
        artifactName: "${productName}-${version}-setup.${ext}",
        uninstallDisplayName: "Beyond All Reason",
        shortcutName: "Beyond All Reason",
        oneClick: true,
        perMachine: false,
        allowToChangeInstallationDirectory: false,
        include: "build/installer.nsh",
    },

    // Linux
    linux: {
        target: ["AppImage"],
        category: "Game",
        mimeTypes: ["application/x-barreplay"],
        // Name the embedded .desktop file and its StartupWMClass after desktopName in package.json, which
        // Electron uses as the window's app_id.
        syncDesktopName: true,
    },
    appImage: {},
};

export default config;
