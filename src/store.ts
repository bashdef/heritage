import { createClient } from "@supabase/supabase-js";
import { id, validate, type Row } from "./domain";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const db = url && key ? createClient(url, key) : null;
export const local = !db && import.meta.env.DEV;
export type Change = {
  id: string;
  title: string;
  author: string;
  at: string;
  prev: Row[];
  next: Row[];
};
export type State = { rows: Row[]; log: Change[]; version: number };
export const empty: State = { rows: [], log: [], version: 0 };
export function localData(data?: State): Promise<State> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open("heritage", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("family");
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction(
        "family",
        data ? "readwrite" : "readonly",
      );
      const store = tx.objectStore("family");
      const read = store.get("state");
      read.onsuccess = () => {
        if (data) {
          if ((read.result?.version || 0) !== data.version - 1) tx.abort();
          else store.put(data, "state");
        }
      };
      tx.oncomplete = () => {
        ok(data || read.result || empty);
        req.result.close();
      };
      tx.onabort = () =>
        fail(
          Error(
            "Не удалось сохранить. Проверьте место на диске и обновите вкладку.",
          ),
        );
    };
  });
}
export async function load() {
  if (local) return localData();
  if (!db) throw Error("Сервис не настроен");
  const { data, error } = await db.rpc("read_archive");
  if (error || !data) throw Error("Нет доступа к архиву");
  return data as State;
}
export async function save(s: State, rows: Row[], title: string) {
  validate(rows);
  const changed = (a: Row[], b: Row[]) =>
    a.filter(
      (r) =>
        !b.some(
          (t) => t.id === r.id && JSON.stringify(t) === JSON.stringify(r),
        ),
    );
  const item = {
    id: id(),
    title,
    author: "Администратор",
    at: new Date().toISOString(),
    prev: changed(s.rows, rows),
    next: changed(rows, s.rows),
  };
  if (local)
    return localData({ rows, log: [item, ...s.log], version: s.version + 1 });
  const { error } = await db!.rpc("commit_archive", {
    expected: s.version,
    items: rows,
    caption: title,
  });
  if (error)
    throw Error(
      error.code === "40001"
        ? "Данные изменились. Обновите страницу перед повторной правкой."
        : error.message,
    );
  return load();
}
export async function upload(f: Blob) {
  if (
    !["image/jpeg", "image/webp", "image/png", "application/pdf"].includes(
      f.type,
    ) ||
    f.size > 12 * 1024 * 1024
  )
    throw Error("Допустимы JPG, PNG, WebP и PDF до 12 МБ");
  if (local)
    return new Promise<string>((ok, fail) => {
      const reader = new FileReader();
      reader.onload = () => ok(reader.result as string);
      reader.onerror = fail;
      reader.readAsDataURL(f);
    });
  const path = id();
  const { error } = await db!.storage.from("archive").upload(path, f);
  if (error) throw Error(error.message);
  return path;
}
export async function blob(path: string) {
  if (/^data:(image\/(png|jpeg|webp)|application\/pdf);base64,/.test(path))
    return (await fetch(path)).blob();
  if (!db || !/^[-a-f0-9]{36}$/.test(path)) throw Error("Файл недоступен");
  const { data, error } = await db.storage.from("archive").download(path);
  if (error) throw Error(error.message);
  return data;
}
export function download(data: Blob, filename: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
