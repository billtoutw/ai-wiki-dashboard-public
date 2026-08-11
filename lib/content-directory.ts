import { promises as fs } from "node:fs";
import path from "node:path";

const DEFAULT_CONTENT_DIRECTORY = "publish-content";

export function getContentDirectory(): string {
  const configuredDirectory = process.env.CONTENT_DIR?.trim();

  if (configuredDirectory) {
    return path.isAbsolute(configuredDirectory)
      ? path.normalize(configuredDirectory)
      : path.resolve(process.cwd(), configuredDirectory);
  }

  return path.join(process.cwd(), DEFAULT_CONTENT_DIRECTORY);
}

export function getContentFilePath(...segments: string[]): string {
  return path.join(getContentDirectory(), ...segments);
}

export async function ensureContentDirectory(): Promise<string> {
  const contentDirectory = getContentDirectory();

  try {
    const stat = await fs.stat(contentDirectory);

    if (!stat.isDirectory()) {
      throw new Error("Content path is not a directory.");
    }

    return contentDirectory;
  } catch {
    throw new Error(
      [
        `找不到內容資料夾：${contentDirectory}`,
        "請確認 CONTENT_DIR 是否指向有效內容資料夾，或保留預設的 ./publish-content。",
      ].join(" "),
    );
  }
}

export async function readRequiredContentFile(filePath: string, label: string): Promise<string> {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    throw new Error(`找不到必要的內容檔案：${label}（${filePath}）。`);
  }
}
