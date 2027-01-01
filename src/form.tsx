import { formatDateInput, displayDate, displayField, parseDate } from "./dates";
import { LifePlace, PlaceFields } from "./places";
import { X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { id, type Row } from "./domain";
import { upload } from "./store";
const fields: Record<string, string> = {
  name: "Имя, отчество и фамилия",
  former: "Прежние фамилии",
  birth: "Рождение",
  birthPlace: "Место рождения",
  death: "Смерть",
  deathPlace: "Место смерти",
  country: "Страна",
  home: "Место проживания",
  burial: "Место захоронения",
  education: "Образование",
  job: "Профессия и работа",
  military: "Военная служба и награды",
  bio: "Биография и воспоминания",
  notes: "Заметки",
  source: "Источник или ссылка",
  date: "Дата",
  place: "Место",
  lat: "Широта",
  lon: "Долгота",
  album: "Название альбома",
  value: "Значение",
};
const kinds: Record<string, string> = {
  person: "Человек",
  edge: "Родственная связь",
  fact: "Факт",
  event: "Событие",
  story: "Воспоминание",
  media: "Фото или документ",
};
export function Form({
  row,
  people,
  save,
  cancel,
}: {
  row: Row;
  people: Row[];
  save: (r: Row[], title: string) => Promise<void>;
  cancel: () => void;
}) {
  const [err, setErr] = useState(""),
    [busy, wait] = useState(false),
    [link, setLink] = useState(row.rel || "parent");
  const kind = row.kind;
  const keys: Record<string, string[]> = {
    person: [
      "name",
      "former",
      "birth",
      "birthPlace",
      "death",
      "deathPlace",
      "home",
      "country",
      "burial",
      "education",
      "job",
      "military",
      "bio",
      "notes",
      "source",
    ],
    event: ["name", "date", "place", "notes", "source"],
    fact: ["name", "value", "source", "notes"],
    story: ["name", "date", "bio", "source"],
    media: ["name", "date", "album", "notes", "source"],
    edge: ["source"],
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    wait(true);
    try {
      const f = new FormData(e.currentTarget);
      const item: Row = { ...row, id: row.id || id() };
      f.forEach((v, k) => {
        if (typeof v === "string") item[k] = v.trim();
      });
      if (kind !== "edge" && !item.name)
        throw Error("Заполните название или имя");
      for (const key of ["birth", "death", "date"])
        if (item[key]) item[key] = parseDate(item[key]);
      if (kind === "event" && !!item.lat !== !!item.lon)
        throw Error("Укажите обе координаты");
      if (kind === "media") item.tags = f.getAll("tags").join(",");
      const file = f.get("attachment") as File;
      if (file?.size) {
        if (kind === "person" && !file.type.startsWith("image/"))
          throw Error("Выберите изображение");
        item[kind === "person" ? "portrait" : "file"] = await upload(file);
        if (kind === "media") item.mime = file.type;
      }
      const result = [item];
      if (kind === "edge" || (kind === "person" && row.owner && !row.id)) {
        const owner = row.owner || row.a;
        const other = kind === "person" ? item.id : String(f.get("relative"));
        const edge: Row = {
          id: kind === "person" ? id() : item.id,
          kind: "edge",
          a: link === "up" ? other : owner,
          b: link === "up" ? owner : other,
          rel: link === "partner" ? "partner" : "parent",
          status: item.status || "Подтверждено",
          source: item.source || "",
        };
        if (kind === "edge") result[0] = edge;
        else {
          delete item.owner;
          result.push(edge);
        }
      }
      await save(
        result,
        kinds[kind] + " · " + (item.name || "Изменение связи"),
      );
      cancel();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <form className="editor" onSubmit={submit}>
      <div className="editor-title">
        <h2>{kinds[kind]}</h2>
        <button
          type="button"
          className="close"
          title="Закрыть"
          onClick={cancel}
        >
          <X />
        </button>
      </div>
      <div className="editor-fields">
        {(kind === "edge" || (kind === "person" && row.owner && !row.id)) && (
          <label>
            Кем приходится выбранному человеку
            <select value={link} onChange={(e) => setLink(e.target.value)}>
              <option value="parent">Ребёнок</option>
              <option value="up">Родитель</option>
              <option value="partner">Партнёр</option>
            </select>
          </label>
        )}
        {kind === "edge" && (
          <label>
            Родственник
            <select name="relative" defaultValue={row.b} required>
              <option value="">Выберите человека</option>
              {people
                .filter((p) => p.id !== (row.owner || row.a))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {displayDate(p.birth)}
                  </option>
                ))}
            </select>
          </label>
        )}
        {kind === "person" && (
          <label>
            Пол
            <select name="sex" defaultValue={row.sex}>
              <option value="">Не указан</option>
              <option>М</option>
              <option>Ж</option>
            </select>
          </label>
        )}
        {keys[kind].map((k) =>
          k === "place" ? (
            <PlaceFields key={k} row={row} />
          ) : k === "birthPlace" || k === "deathPlace" ? (
            <LifePlace key={k} row={row} field={k} title={fields[k]} />
          ) : (
            <label key={k}>
              {k === "name" && kind !== "person" ? "Название" : fields[k]}
              {["bio", "notes"].includes(k) ? (
                <textarea rows={4} name={k} defaultValue={row[k]} />
              ) : ["birth", "death", "date"].includes(k) ? (
                <input
                  name={k}
                  type="text"
                  inputMode="numeric"
                  placeholder="ДД.ММ.ГГГГ или ГГГГ"
                  required={k === "date" && kind === "event"}
                  defaultValue={displayField(k, row[k])}
                  onChange={(e) => {
                    const input = e.currentTarget;
                    if (
                      (e.nativeEvent as InputEvent).inputType?.startsWith(
                        "delete",
                      )
                    )
                      return;
                    const value = formatDateInput(input.value);
                    if (value === input.value) return;
                    const pos = input.selectionStart ?? input.value.length;
                    const digits = input.value
                      .slice(0, pos)
                      .replaceAll(".", "").length;
                    input.value = value;
                    const caret =
                      digits + Number(digits > 2) + Number(digits > 4);
                    input.setSelectionRange(caret, caret);
                  }}
                />
              ) : (
                <input
                  name={k}
                  required={k === "name"}
                  defaultValue={displayField(k, row[k])}
                  type="text"
                />
              )}
            </label>
          ),
        )}
        {kind === "media" && (
          <label>
            Люди на снимке
            <select
              name="tags"
              multiple
              defaultValue={row.tags?.split(",") || [row.owner]}
            >
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {["person", "media"].includes(kind) && (
          <label>
            {kind === "person" ? "Портрет" : "Файл до 12 МБ"}
            <input
              type="file"
              name="attachment"
              required={kind === "media" && !row.file}
              accept={
                kind === "person"
                  ? "image/jpeg,image/png,image/webp"
                  : "image/jpeg,image/png,image/webp,application/pdf"
              }
            />
          </label>
        )}
        <label>
          Достоверность
          <select name="status" defaultValue={row.status || "Подтверждено"}>
            <option>Подтверждено</option>
            <option>Предположительно</option>
            <option>Требует проверки</option>
          </select>
        </label>
      </div>
      <div className="actions">
        {err && <p role="alert">{err}</p>}
        <button disabled={busy} className="primary">
          {busy ? "Сохранение…" : "Сохранить"}
        </button>
        <button type="button" onClick={cancel}>
          Отмена
        </button>
      </div>
    </form>
  );
}
export function Info({ p }: { p: Row }) {
  return (
    <dl>
      {Object.entries(fields)
        .filter(([k]) => p[k] && k !== "name")
        .map(([k, label]) => (
          <div key={k}>
            <dt>{label}</dt>
            <dd>{displayField(k, p[k])}</dd>
          </div>
        ))}
    </dl>
  );
}
