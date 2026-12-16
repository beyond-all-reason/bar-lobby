import { Configuration } from "electron-builder";
import { chmod, readdir } from "fs/promises";
import path from "path";

// Only the Steam edition loads these, but they ship in every build so an edition is a repackaging, not a
// different set of files. Koffi keeps its native binary in a sibling @koromix package, which must be
// unpacked with it.
const steamworksModules = ["node_modules/steamworks-ffi-node", "node_modules/koffi", "node_modules/@koromix"];

// Set in the release workflow; local builds stay unsigned.
const { WIN_CODESIGN_ENDPOINT, WIN_CODESIGN_ACCOUNT, WIN_CODESIGN_PROFILE, WIN_FORCE_CODESIGN } = process.env;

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
    // Only ship this platform's Steam prebuilds (foreign binaries fail Windows code signing).
    files: ["./.vite/**", "!node_modules", "./node_modules/7zip-bin/**", ...steamworksModules.map((dir) => `./${dir}/**`), "!node_modules/steamworks-ffi-node/prebuilds/!(${os}*)/**"],
    directories: { buildResources: "buildResources" },
    asarUnpack: ["resources/**", "node_modules/7zip-bin/**", ...steamworksModules.map((dir) => `${dir}/**`)],
    afterPack: async ({ electronPlatformName, appOutDir }) => {
        if (electronPlatformName === "win32") {
            return;
        }
        if (electronPlatformName !== "linux") {
            // ${os} above might need adjustment for any other future platform.
            throw new Error(`Unsupported platform: ${electronPlatformName}`);
        }
        // electron-builder unpacks the 7za binary from the asar but doesn't preserve its executable bit on Linux, so restore it here.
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
        // Fails the build if any file isn't signed, e.g. when the WIN_CODESIGN_* variables are missing.
        forceCodeSigning: WIN_FORCE_CODESIGN === "true",
        azureSignOptions:
            WIN_CODESIGN_ENDPOINT && WIN_CODESIGN_ACCOUNT && WIN_CODESIGN_PROFILE
                ? {
                      endpoint: WIN_CODESIGN_ENDPOINT,
                      codeSigningAccountName: WIN_CODESIGN_ACCOUNT,
                      certificateProfileName: WIN_CODESIGN_PROFILE,
                      publisherName: "", // Required by the schema, unused: see verifyUpdateCodeSignature.
                  }
                : null,
        // .exe files are signed by default.
        signExts: [".dll", ".node"],
        // TODO: Enable with publisherName once the production cert is final, as changing certs breaks auto-updates.
        // https://www.electron.build/docs/features/code-signing/code-signing-win#publisher-name-and-update-verification
        verifyUpdateCodeSignature: false,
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
