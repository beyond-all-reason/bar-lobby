import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import path from "path";
import VueRouter from "unplugin-vue-router/vite";
import vueDevTools from "vite-plugin-vue-devtools";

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
        sourcemap: true,
    },
    server: {
        watch: {
            // The app's dev state lives in state*/ at the repo root. Watching Electron's locked temp files there throws EBUSY on Windows.
            // Its assets*/ hold tens of thousands of content files the renderer never imports, which stalls the initial scan.
            ignored: (file) => /^(state|assets)[^/]*(\/|$)/.test(path.relative(__dirname, file).replaceAll("\\", "/")),
        },
    },
    optimizeDeps: {
        // force: true,
        entries: ["src/renderer/**/*.vue", "src/renderer/**/*.ts", "src/renderer/**/*.js"],
        esbuildOptions: {
            target: "esnext",
        },
    },
    css: {
        modules: false,
        preprocessorOptions: {
            scss: {
                additionalData: `@use "@renderer/styles/_utils.scss";`,
            },
        },
    },
    plugins: [
        vueDevTools(),
        VueRouter({
            routesFolder: "src/renderer/views",
            dts: "src/renderer/typed-router.d.ts",
        }),
        vue(),
    ],
});
