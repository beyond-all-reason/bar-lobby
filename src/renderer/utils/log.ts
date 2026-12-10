// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { logLevels } from "@shared/log-levels";
import { logApi } from "@renderer/api/log";
import { ref } from "vue";

export class Logger {
    filename: string;
    constructor(filename: string) {
        this.filename = filename;
    }

    debug(msg: string) {
        this.write("debug", msg);
    }

    info(msg: string) {
        this.write("info", msg);
    }

    error(msg: string) {
        this.write("error", msg);
    }

    fatal(msg: string) {
        this.write("fatal", msg);
    }

    private write(level: logLevels, msg: string) {
        logApi.log(this.filename, level, msg);
    }
}

// Shared by every upload button: overlapping uploads delete each other's files while packing.
export const isUploadingLogs = ref(false);

export async function uploadLogs() {
    isUploadingLogs.value = true;
    try {
        return await logApi.upload();
    } finally {
        isUploadingLogs.value = false;
    }
}
