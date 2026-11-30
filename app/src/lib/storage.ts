import "server-only";
import { mkdir, writeFile, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { newId } from "./crypto";

// Les fichiers vivent hors du dossier public : ils ne sortent que par la route /fichiers, après contrôle des droits.
const ROOT = path.resolve(process.env.UPLOAD_DIR ?? path.join(process.cwd(), ".uploads"));
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

const ALLOWED: Record<string, string> = {
  "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls", "application/msword": "doc", "application/zip": "zip", "application/x-zip-compressed": "zip",
  "image/vnd.dwg": "dwg", "application/acad": "dwg", "application/octet-stream": "bin",
};
// Extensions acceptées quand le navigateur n'annonce qu'un type générique (plans DWG notamment).
const GENERIC_EXT = ["dwg", "dxf", "zip", "rar", "7z", "xlsx", "xls", "docx", "doc", "pdf", "mpp"];

export type StoredFile = { storagePath: string; fileName: string; mimeType: string; sizeBytes: number };

export class UploadError extends Error {}

/** Enregistre un fichier envoyé par formulaire sous <site>/<identifiant>.<ext>. Le nom d'origine n'entre jamais dans le chemin. */
export async function storeFile(projectId: string, file: File): Promise<StoredFile> {
  if (!file.size) throw new UploadError("vide");
  if (file.size > MAX_FILE_BYTES) throw new UploadError("taille");
  const nameExt = (file.name.split(".").pop() ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  let ext = ALLOWED[file.type];
  if (!ext || ext === "bin") {
    if (!GENERIC_EXT.includes(nameExt)) throw new UploadError("type");
    ext = nameExt;
  }
  const storagePath = `${projectId}/${newId()}.${ext}`;
  const full = path.join(ROOT, storagePath);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, Buffer.from(await file.arrayBuffer()));
  return { storagePath, fileName: file.name.slice(0, 250), mimeType: file.type || "application/octet-stream", sizeBytes: file.size };
}

/** Chemin absolu d'un fichier stocké ; refuse tout chemin qui sortirait du dossier de stockage. */
export function resolveStored(storagePath: string): string {
  const full = path.resolve(ROOT, storagePath);
  if (!full.startsWith(ROOT + path.sep)) throw new Error("Chemin invalide");
  return full;
}

export async function openStored(storagePath: string) {
  const full = resolveStored(storagePath);
  const info = await stat(full);
  return { stream: createReadStream(full), size: info.size };
}

export const formFiles = (fd: FormData, name: string): File[] =>
  fd.getAll(name).filter((f): f is File => typeof f !== "string" && f.size > 0);
