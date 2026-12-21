import { resolve } from "node:path";

import { containedFolder } from "../contained-writes.ts";
import { isFStarFile } from "./unit.ts";

/**
 * The F* files directly in the rewrite folder `folder` (relative to `project`, or absolute), interfaces first, by name;
 * none when it isn't there. Read through a folder handle bound once from the project, so no link committed on the way
 * can hand it another folder's files.
 */
export async function rewriteFiles(project: string, folder: string): Promise<string[]> {
    const handles = await containedFolder(project);
    try {
        const names = ((await handles.list(resolve(project, folder)).catch(() => undefined)) ?? []).filter(entry => entry.kind === "file" && isFStarFile(entry.name)).map(entry => entry.name).sort();
        return [...names.filter(name => name.endsWith(".fsti")), ...names.filter(name => name.endsWith(".fst"))];
    } finally {
        handles.close();
    }
}
