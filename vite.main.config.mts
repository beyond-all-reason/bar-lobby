import { defineConfig } from "vite";
import path from "path";

// https://vitejs.dev/config
export default defineConfig({
    resolve: {
        alias: {
            "@main": path.join(__dirname, "src/main"),
            "@renderer": path.join(__dirname, "src/renderer"),
            "@preload": path.join(__dirname, "src/preload"),
            "@shared": path.join(__dirname, "src/shared"),
            $: path.join(__dirname, "vendor"),
        },
    },
    build: {
        rollupOptions: {
            input: {
                main: path.resolve(__dirname, "src/main/main.ts"),
                "parse-replay-worker": path.resolve(__dirname, "src/main/replays/parse-replay-worker.ts"),
                "map-image-worker": path.resolve(__dirname, "src/main/content/maps/map-image-worker.ts"),
            },
            // These find their native binaries from their own folders, so bundling them would point at the build output instead.
            external: [
                "fs/promises",
                "7zip-bin",
                "steamworks-ffi-node",
                "koffi",
                // ws loads these optional addons in a try/catch. Bundled, Vite's dev-mode stub for a missing one throws on load.
                "bufferutil",
                "utf-8-validate",
            ],
        },
        lib: {
            entry: path.resolve(__dirname, "src/main/main.ts"),
            formats: ["cjs"],
            fileName(format, entryName) {
                return `${entryName}.cjs`;
            },
        },
        sourcemap: true,
    },
});
