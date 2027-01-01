import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import { displayDate, displayField } from "./dates";
import { createRoot } from "react-dom/client";
import {
  Album,
  Archive,
  ArrowLeft,
  Bell,
  BookOpen,
  CalendarDays,
  ChartColumn,
  ChevronRight,
  Clock,
  Download,
  FileText,
  GitFork,
  House,
  LogOut,
  MapPinned,
  Network,
  Plus,
  Search,
  Users,
  X,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Link2,
  History,
} from "lucide-react";
import "@fontsource/pt-serif/400.css";
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/700.css";
import { Gate, brand, Members, useRequests } from "./access";
import { Tree, Photo, Avatar, Portrait } from "./tree";
import { Stats } from "./album";
import { World } from "./world";
import { Form, Info } from "./form";
import { branch, id, kin, reverse, route, years, type Row } from "./domain";
import {
  blob,
  db,
  download,
  empty,
  load,
  local,
  save,
  type State,
} from "./store";
import { backup, restore, exportData, importPDF } from "./files";
import "./style.css";
const tabs = [
  "Дерево",
  "Люди",
  "Хронология",
  "Фотоальбом",
  "Летопись",
  "Карта",
  "Календарь",
  "Статистика",
  "Активность",
  "Участники",
  "Экспорт и копии",
  "Уведомления",
];
const icons = [
  Network,
  Users,
  Clock,
  Album,
  BookOpen,
  MapPinned,
  CalendarDays,
  ChartColumn,
  History,
  House,
  Archive,
  Bell,
];
const draft = (kind: string, owner = ""): Row => ({ id: "", kind, owner });
const safe = (x: string) => x.toLowerCase().replaceAll("ё", "е");
const date = (v: string) => new Date(v).toLocaleString("ru-RU");
function useCollapsed(key: string) {
  const storageKey = "heritage.collapsed." + key;
  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  function toggle() {
    setClosed(!closed);
    try {
      localStorage.setItem(storageKey, closed ? "0" : "1");
    } catch {
      /* Storage can be disabled. */
    }
  }
  return [closed, toggle] as const;
}

function ProfileSection({
  name,
  title,
  children,
}: {
  name: string;
  title: string;
  children: ReactNode;
}) {
  const [closed, toggle] = useCollapsed(name);
  return (
    <section className="profile-section">
      <h3>
        <button
          type="button"
          aria-expanded={!closed}
          aria-controls={"profile-" + name}
          onClick={toggle}
        >
          {title}
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </h3>
      <div id={"profile-" + name} hidden={closed}>
        {children}
      </div>
    </section>
  );
}

function App() {
  const [navHidden, toggleNav] = useCollapsed("navigation");
  const sessionUser = useRef<string | null>(null);
  const [setup, setSetup] = useState(false);
  const [checking, setChecking] = useState(Boolean(db));
  const [member, setMember] = useState<Row>(),
    [s, set] = useState<State>(empty),
    [msg, note] = useState(""),
    [busy, wait] = useState("");
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => note(""), 5500);
    return () => clearTimeout(t);
  }, [msg]);
  const [tab, go] = useState(0),
    [chosen, select] = useState(""),
    [full, expand] = useState(false),
    [focus, filter] = useState(""),
    [jump, center] = useState({ id: "" }),
    [query, search] = useState(""),
    [mapPoint, setMapPoint] = useState<{ lat: string; lon: string }>(),
    [modal, show] = useState(""),
    [edit, editing] = useState<Row>(),
    [menu, toggle] = useState(false),
    [pair, pick] = useState(["", ""]),
    [file, view] = useState(""),
    [album, setAlbum] = useState(""),
    [only, limit] = useState("");
  const people = useMemo(() => s.rows.filter((r) => r.kind === "person"), [s]),
    edges = useMemo(() => s.rows.filter((r) => r.kind === "edge"), [s]);
  const path = useMemo(
    () => (pair[0] && pair[1] ? route(pair[0], pair[1], edges) : []),
    [pair, edges],
  );
  const find = (k: string) => s.rows.find((r) => r.id === k),
    person = find(chosen),
    media = find(file);
  const admin = member?.access === "admin",
    canEdit = admin || member?.access === "editor";
  const requests = useRequests(admin);
  const waiting = requests.rows.filter((r) => r.state === "pending").length;
  const matches = people.filter((p) =>
    safe([p.name, p.former, displayDate(p.birth)].join(" ")).includes(
      safe(query),
    ),
  );
  async function run(
    fn: () => Promise<unknown>,
    message = "Сохранение изменений…",
  ) {
    wait(message);
    note("");
    try {
      await fn();
    } catch (err) {
      note((err as Error).message || "Ошибка операции");
    } finally {
      wait("");
    }
  }
  async function enter() {
    let m: Row = {
      id: "local",
      uid: "local",
      kind: "member",
      label: "Администратор",
      access: "admin",
      person: localStorage.getItem("self") || "",
    };
    if (db) {
      await db.rpc("claim_owner");
      const user = (await db.auth.getUser()).data.user;
      if (!user) throw Error("Не удалось подтвердить вход. Войдите снова.");
      if (sessionUser.current !== user.id) return;
      const { data } = await db
        .from("members")
        .select("*")
        .eq("uid", user.id)
        .maybeSingle();
      if (!data && (await db.rpc("awaiting_family_password")).data === true) {
        if (sessionUser.current === user.id) setSetup(true);
        return;
      }
      if (!data)
        throw Error("Для этой учётной записи нет активного приглашения.");
      m = data;
    }
    const archive = await load();
    if (db && sessionUser.current !== m.uid) return;
    set(archive);
    setMember(m);
  }
  useEffect(() => {
    if (!db) return;
    let timer: ReturnType<typeof setTimeout>;
    const listener = db.auth.onAuthStateChange((event, session) => {
      if (!session) {
        clearTimeout(timer);
        sessionUser.current = null;
        setChecking(false);
        setSetup(false);
        setMember(undefined);
        set(empty);
      } else if (event === "PASSWORD_RECOVERY") {
        clearTimeout(timer);
        sessionUser.current = session.user.id;
        setChecking(false);
        setSetup(true);
      } else if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
        // Supabase also emits SIGNED_IN when the tab regains focus.
        const uid = session.user.id;
        if (sessionUser.current === uid) return;
        clearTimeout(timer);
        sessionUser.current = uid;
        setChecking(true);
        setSetup(false);
        setMember(undefined);
        set(empty);
        timer = setTimeout(
          () =>
            void enter()
              .catch((err) => {
                if (sessionUser.current !== uid) return;
                sessionUser.current = null;
                setChecking(false);
                note(
                  err instanceof Error
                    ? err.message
                    : "Не удалось открыть архив",
                );
              })
              .finally(() => {
                if (sessionUser.current === uid) setChecking(false);
              }),
          0,
        );
      }
    });
    return () => {
      clearTimeout(timer);
      listener.data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (!member || local) return;
    let active = true;
    const t = setInterval(async () => {
      try {
        const next = await load();
        if (active && next.version !== s.version && !edit && !busy) set(next);
      } catch {
        if (!active) return;
        sessionUser.current = null;
        setMember(undefined);
        set(empty);
        note("Не удалось подтвердить доступ. Войдите снова.");
      }
    }, 30000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [member, s.version, edit, busy]);
  function navigate(n: number) {
    if (tab !== n) document.querySelector(".page")?.scrollTo(0, 0);
    go(n);
    select("");
    expand(false);
    toggle(false);
    search("");
    show("");
    view("");
  }
  function open(k: string) {
    select(k);
    search("");
    view("");
    show("");
    expand(tab !== 0);
  }
  function locate(k: string) {
    navigate(0);
    filter("");
    select(k);
    center({ id: k });
  }
  function close() {
    if (edit) editing(undefined);
    else if (file) view("");
    else if (modal) show("");
    else if (full) expand(false);
    else {
      select("");
      toggle(false);
      search("");
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function commit(rows: Row[], title: string) {
    const updated = await save(s, rows, title);
    set(updated);
    note("Изменения сохранены");
  }
  async function put(items: Row[], title: string) {
    const changed = items.filter((r) => find(r.id)),
      added = items.filter((r) => !find(r.id));
    await commit(
      [...s.rows.map((r) => changed.find((t) => t.id === r.id) || r), ...added],
      title,
    );
    if (added[0]?.kind === "person") locate(added[0].id);
  }
  function remove(r: Row) {
    if (!confirm("Убрать запись из архива?")) return;
    void run(async () => {
      await commit(
        s.rows
          .filter(
            (t) =>
              t.id !== r.id && t.a !== r.id && t.b !== r.id && t.owner !== r.id,
          )
          .map((t) =>
            t.tags
              ? {
                  ...t,
                  tags: t.tags
                    .split(",")
                    .filter((x) => x !== r.id)
                    .join(","),
                }
              : t,
          ),
        "Удаление · " + (r.name || r.kind),
      );
      view("");
      if (chosen === r.id) select("");
    });
  }
  const toast = msg && (
    <button className="toast" onClick={() => note("")}>
      {msg}
      <X size={15} />
    </button>
  );
  if (checking)
    return (
      <main className="session-check" role="status">
        {brand}
        <span>Проверяем доступ…</span>
      </main>
    );
  if (!member || setup)
    return (
      <>
        <Gate
          enter={() => run(enter, "Открытие архива…")}
          setup={setup}
          complete={() => {
            setSetup(false);
            setChecking(true);
            void run(enter, "Открытие архива…").finally(() =>
              setChecking(false),
            );
          }}
        />
        {toast}
      </>
    );
  const options = people.map((p) => (
    <option key={p.id} value={p.id}>
      {p.name} {displayDate(p.birth)}
    </option>
  ));
  const chooser = (
    val: string,
    change: (k: string) => void,
    placeholder: string,
  ) => (
    <select value={val} onChange={(e) => change(e.target.value)}>
      <option value="">{placeholder}</option>
      {options}
    </select>
  );
  const personButton = (p: Row, action = open) => (
    <div className="person-entry" key={p.id}>
      {p.portrait && <Portrait p={p} />}
      <button className="person" onClick={() => action(p.id)}>
        {!p.portrait && <Avatar p={p} />}
        <span>
          {p.name}
          {years(p) && <small>{years(p)}</small>}
        </span>
        <ChevronRight size={16} />
      </button>
    </div>
  );
  const photos = s.rows.filter((r) => r.kind === "media");
  const events = s.rows.filter((r) => r.kind === "event");
  const timeline = [
    ...events,
    ...people.flatMap((p) =>
      ["birth", "death"]
        .filter((k) => p[k])
        .map(
          (k) =>
            ({
              id: p.id + k,
              kind: "event",
              name: k === "birth" ? "Рождение" : "Смерть",
              owner: p.id,
              date: p[k],
              place: p[k + "Place"],
            }) as Row,
        ),
    ),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const calendar = timeline
    .filter((e) => e.date.length === 10)
    .sort((a, b) => a.date.slice(5).localeCompare(b.date.slice(5)));
  const branches = only
    ? branch(only, edges)
    : new Set(people.map((p) => p.id));
  const tag = (r: Row) => <small>{r.status}</small>;
  function comments(r: Row) {
    return (
      <details>
        <summary>
          Комментарии ·{" "}
          {
            s.rows.filter((c) => c.kind === "comment" && c.owner === r.id)
              .length
          }
        </summary>
        {s.rows
          .filter((c) => c.kind === "comment" && c.owner === r.id)
          .map((c) => (
            <p key={c.id}>
              <b>{c.author}</b> {c.text}
            </p>
          ))}
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              text = String(new FormData(form).get("text")).trim();
            if (text)
              run(async () => {
                await put(
                  [
                    {
                      kind: "comment",
                      id: id(),
                      owner: r.id,
                      author: member!.label,
                      text,
                    },
                  ],
                  "Комментарий",
                );
                form.reset();
              });
          }}
        >
          <input required name="text" placeholder="Написать комментарий" />
          <button>Отправить</button>
        </form>
      </details>
    );
  }
  const actions = (r: Row) => (
    <div className="row">
      {canEdit && <button onClick={() => editing(r)}>Изменить</button>}
      {admin && <button onClick={() => remove(r)}>Удалить</button>}
    </div>
  );
  function record(r: Row) {
    return (
      <article key={r.id}>
        <h3>{r.name}</h3>
        {tag(r)}
        <Info p={r} />
        {find(r.owner) && (
          <button onClick={() => open(r.owner)}>{find(r.owner)?.name}</button>
        )}
        {actions(r)}
        {comments(r)}
      </article>
    );
  }
  const gallery = (items: Row[]) => (
    <div className="gallery">
      {items.map((r) => (
        <button key={r.id} onClick={() => view(r.id)}>
          {r.mime === "application/pdf" ? (
            <FileText />
          ) : (
            <Photo path={r.file} alt={r.name} />
          )}
          {r.name}
          <small>
            {[r.album, displayDate(r.date)].filter(Boolean).join(" · ")}
          </small>
        </button>
      ))}
    </div>
  );
  function overlay(content: ReactNode, wide = false) {
    return (
      <div
        className="overlay"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <section
          className={"dialog " + (wide ? "wide" : "")}
          role="dialog"
          aria-modal="true"
        >
          {!edit && (
            <button className="close" title="Закрыть" onClick={close}>
              <X />
            </button>
          )}
          {content}
        </section>
      </div>
    );
  }
  function profile(p: Row) {
    const links = edges.filter((e) => e.a === p.id || e.b === p.id);
    const parents = links
      .filter((e) => e.b === p.id && e.rel === "parent")
      .map((e) => e.a);
    const siblings = people.filter(
      (t) =>
        t.id !== p.id &&
        edges.some(
          (e) => e.b === t.id && parents.includes(e.a) && e.rel === "parent",
        ),
    );
    return (
      <>
        <div className="hero">
          {p.portrait ? <Portrait p={p} /> : <Avatar p={p} />}
          <h2>{p.name}</h2>
          <p>{years(p)}</p>
          {tag(p)}
        </div>
        <div className="row">
          {!full ? (
            <button className="primary" onClick={() => expand(true)}>
              Полный профиль <ChevronRight size={16} />
            </button>
          ) : (
            <button onClick={() => locate(p.id)}>Показать в дереве</button>
          )}
          {canEdit && <button onClick={() => editing(p)}>Изменить</button>}
        </div>
        <div className="row">
          <button
            onClick={() => {
              navigate(0);
              filter(p.id);
              center({ id: p.id });
            }}
          >
            Ветка семьи
          </button>
          <button
            onClick={() => {
              pick([p.id, ""]);
              show("kin");
            }}
          >
            Родство
          </button>
        </div>
        {(full || p.birthPlace || p.bio) && (
          <ProfileSection title="О человеке" name="info">
            {full ? (
              <Info p={p} />
            ) : (
              <p>
                {p.birthPlace} {p.bio?.slice(0, 160)}
              </p>
            )}
          </ProfileSection>
        )}
        <ProfileSection title="Родственники" name="relatives">
          {!links.length && !siblings.length && (
            <p>Родственники пока не указаны.</p>
          )}
          {links.map((e) => {
            const t = find(e.a === p.id ? e.b : e.a);
            return (
              t && (
                <div key={e.id}>
                  <small>
                    {e.rel === "partner"
                      ? "Партнёр"
                      : e.a === p.id
                        ? "Ребёнок"
                        : "Родитель"}{" "}
                    {e.status && "· " + e.status}
                  </small>
                  {personButton(t)}
                  {full && actions(e)}
                </div>
              )
            );
          })}
          {siblings.length > 0 && (
            <>
              <small>Братья и сёстры</small>
              {siblings.map((t) => personButton(t))}
            </>
          )}
          {canEdit && (
            <div className="row">
              <button onClick={() => editing(draft("person", p.id))}>
                <Plus size={16} />
                Родственник
              </button>
              <button onClick={() => editing(draft("edge", p.id))}>
                <Link2 size={16} />
                Связать
              </button>
            </div>
          )}
        </ProfileSection>
        {full && (
          <>
            <ProfileSection title="Семейный архив" name="archive">
              {canEdit && (
                <div className="row">
                  {Object.entries({
                    media: "Фото или документ",
                    event: "Событие",
                    fact: "Факт",
                    story: "История",
                  }).map(([k, t]) => (
                    <button key={k} onClick={() => editing(draft(k, p.id))}>
                      + {t}
                    </button>
                  ))}
                </div>
              )}
              {gallery(
                photos.filter(
                  (r) => r.owner === p.id || r.tags?.split(",").includes(p.id),
                ),
              )}
              {s.rows
                .filter(
                  (r) =>
                    r.owner === p.id &&
                    ["story", "event", "fact"].includes(r.kind),
                )
                .map(record)}
            </ProfileSection>
            {comments(p)}
            {admin && (
              <button onClick={() => remove(p)}>Удалить профиль</button>
            )}
          </>
        )}
      </>
    );
  }
  function importButton() {
    return (
      admin && (
        <label className="upload">
          Импорт из PDF · tree.json
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f)
                run(async () => {
                  if (
                    !confirm(
                      "Перенести подготовленные данные в " +
                        (local
                          ? "этот браузер"
                          : "закрытое хранилище Supabase") +
                        "?",
                    )
                  )
                    return;
                  const rows = await importPDF(f, s.rows);
                  const added = rows.filter((r) => !find(r.id));
                  if (!added.length) throw Error("Все записи уже загружены");
                  if (added.length) {
                    await commit([...s.rows, ...added], "Перенос из PDF");
                    navigate(0);
                    center({ id: added[0].id });
                  }
                });
            }}
          />
        </label>
      )
    );
  }
  function content() {
    switch (tab) {
      case 1:
        return (
          <div className="grid">{matches.map((p) => personButton(p))}</div>
        );
      case 2:
      case 6:
      case 11: {
        const now = new Date();
        const dates = Array.from({ length: 8 }, (_, i) => {
          const d = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() + i,
          );
          return (
            ("0" + (d.getMonth() + 1)).slice(-2) +
            "-" +
            ("0" + d.getDate()).slice(-2)
          );
        });
        const list =
          tab === 2
            ? timeline
            : tab === 6
              ? calendar
              : dates.flatMap((d) =>
                  calendar.filter((e) => e.date.slice(5) === d),
                );
        return (
          <>
            {tab === 11 && (
              <>
                {admin && waiting > 0 && (
                  <button className="primary" onClick={() => navigate(9)}>
                    Заявки на доступ · {waiting}
                  </button>
                )}
                <h3>Последние обновления</h3>
                {s.log.slice(0, 6).map((c) => (
                  <p key={c.id}>
                    {c.title} · {date(c.at)}
                  </p>
                ))}
                <h3>Сегодня и в ближайшие семь дней</h3>
              </>
            )}
            {!list.length && <p>Пока нет событий с подходящей датой.</p>}
            {list.map((e) => (
              <button className="line" key={e.id} onClick={() => open(e.owner)}>
                <b>{displayDate(e.date)}</b>
                <span>
                  {[e.name, find(e.owner)?.name, e.place]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
            ))}
          </>
        );
      }
      case 3:
        return (
          <>
            <select value={album} onChange={(e) => setAlbum(e.target.value)}>
              <option value="">Все альбомы и годы</option>
              {[
                ...new Set(
                  photos
                    .flatMap((r) => [r.album, r.date?.slice(0, 4)])
                    .filter(Boolean),
                ),
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {gallery(
              photos.filter(
                (r) => !album || r.album === album || r.date?.startsWith(album),
              ),
            )}
          </>
        );
      case 4:
        return s.rows.filter((r) => r.kind === "story").map(record);
      case 5:
        return (
          <World
            people={people}
            events={events}
            open={open}
            add={
              canEdit && people.length
                ? (lat, lon) => {
                    setMapPoint({ lat, lon });
                    show("choose");
                  }
                : undefined
            }
          />
        );
      case 7:
        return <Stats people={people} edges={edges} open={open} />;
      case 8:
        return s.log.length ? (
          s.log.map((c) => (
            <article key={c.id}>
              <small>
                {date(c.at)} · {c.author}
              </small>
              <h3>{c.title}</h3>
              {admin && (
                <details>
                  <summary>Посмотреть изменения</summary>
                  {Array.from(
                    new Set([...c.prev, ...c.next].map((r) => r.id)),
                  ).map((k) => {
                    const before = c.prev.find((t) => t.id === k),
                      after = c.next.find((t) => t.id === k);
                    return (
                      <div key={k}>
                        <b>{after?.name || before?.name || k}</b>
                        {Object.keys({ ...before, ...after })
                          .filter((f) => before?.[f] !== after?.[f])
                          .map((f) => (
                            <p key={f}>
                              {f} ·{" "}
                              {displayField(f, before?.[f]).slice(0, 65) || "—"}{" "}
                              →{" "}
                              {displayField(f, after?.[f]).slice(0, 65) || "—"}
                            </p>
                          ))}
                      </div>
                    );
                  })}
                  <button
                    onClick={() =>
                      confirm("Отменить выбранное изменение?") &&
                      run(() =>
                        commit(
                          reverse(s.rows, c.prev, c.next),
                          "Отмена · " + c.title,
                        ),
                      )
                    }
                  >
                    Отменить правку
                  </button>
                </details>
              )}
            </article>
          ))
        ) : (
          <p>История пока пуста</p>
        );
      case 9:
        return (
          <>
            {local && (
              <>
                <p>Локальный режим · только этот браузер</p>
                {chooser(
                  member!.person,
                  (k) => {
                    localStorage.setItem("self", k);
                    setMember({ ...member!, person: k });
                  },
                  "Моя карточка",
                )}
              </>
            )}
            <Members
              requests={requests}
              linked={(k) => setMember({ ...member!, person: k })}
              uid={member!.uid}
              people={people}
              admin={admin}
            />
          </>
        );
      case 10:
        return (
          <>
            <article>
              <h3>Экспорт дерева</h3>
              {chooser(only, limit, "Всё дерево")}
              <p>
                {branches.size} чел. · Файл содержит личные сведения. После
                скачивания доступ к копии нельзя отозвать.
              </p>
              <p>
                PDF и PNG содержат схему с именами и годами. GEDCOM включает
                имена, даты, места и связи. Вложения, история правок, статусы и
                дополнительные поля в него не входят.
              </p>
              <div className="row">
                {["PDF", "PNG", "GEDCOM"].map((f) => (
                  <button
                    key={f}
                    onClick={() =>
                      run(
                        () =>
                          exportData(
                            f,
                            people.filter((p) => branches.has(p.id)),
                            edges.filter(
                              (e) => branches.has(e.a) && branches.has(e.b),
                            ),
                          ),
                        "Подготовка файла…",
                      )
                    }
                  >
                    <Download size={15} />
                    {f}
                  </button>
                ))}
              </div>
            </article>
            {admin && (
              <>
                <article>
                  <h3>Зашифрованная копия</h3>
                  <p>
                    Текущие записи и файлы. Учётные записи и журнал изменений
                    сохраняются отдельно. Без пароля копию открыть нельзя.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const pw = String(
                        new FormData(e.currentTarget).get("password"),
                      );
                      run(() => backup(s, pw), "Подготовка копии…");
                    }}
                  >
                    <input
                      autoComplete="new-password"
                      type="password"
                      name="password"
                      placeholder="Пароль · от 12 символов"
                      required
                      minLength={12}
                    />
                    <button className="primary">Скачать копию</button>
                    <label className="upload">
                      Восстановить из копии
                      <input
                        type="file"
                        accept=".family"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (
                            f &&
                            confirm(
                              "Заменить текущие записи данными из этой копии?",
                            )
                          ) {
                            const pw = String(
                              new FormData(e.target.form!).get("password"),
                            );
                            run(async () =>
                              commit(
                                await restore(f, pw),
                                "Восстановление архива",
                              ),
                            );
                          }
                        }}
                      />
                    </label>
                  </form>
                </article>
                {importButton()}
              </>
            )}
          </>
        );
    }
  }
  const shortcuts = (
    <div className="row">
      {[2, 3, 4, 5, 6].includes(tab) && canEdit && (
        <button
          className="primary"
          onClick={() => {
            if (!people.length) {
              editing(draft("person"));
              return;
            }
            setMapPoint(undefined);
            show("choose");
          }}
        >
          <Plus size={16} />
          Добавить
        </button>
      )}
    </div>
  );
  return (
    <main className={navHidden ? "app nav-hidden" : "app"}>
      <header>
        <button
          className="nav-switch"
          aria-expanded={!navHidden}
          aria-controls="navigation"
          title={navHidden ? "Развернуть меню" : "Свернуть меню"}
          onClick={toggleNav}
        >
          {navHidden ? (
            <PanelLeftOpen size={21} />
          ) : (
            <PanelLeftClose size={21} />
          )}
        </button>
        <button
          className="mobile"
          aria-controls="navigation"
          aria-expanded={menu}
          title={menu ? "Свернуть меню" : "Развернуть меню"}
          onClick={() => toggle(!menu)}
        >
          <Menu />
        </button>
        {brand}
        <div className="search">
          <Search size={18} />
          <input
            placeholder="Поиск по имени или году"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && tab !== 1 && (
            <div className="results">
              {matches.length
                ? matches.slice(0, 30).map((p) => personButton(p, locate))
                : "Никого не нашли"}
            </div>
          )}
        </div>
        <button
          className="bell"
          title="Уведомления"
          onClick={() => navigate(11)}
        >
          <Bell size={20} />
          {admin && waiting > 0 && <b>{waiting > 99 ? "99+" : waiting}</b>}
        </button>
        <button
          title="Выйти"
          onClick={async () => {
            if (db) await db.auth.signOut();
            location.reload();
          }}
        >
          <LogOut size={18} />
        </button>
      </header>
      <nav id="navigation" className={menu ? "visible" : ""}>
        {tabs.slice(0, 11).map((t, i) => {
          const Icon = icons[i];
          return (
            <button
              key={t}
              className={tab === i ? "current" : ""}
              onClick={() => navigate(i)}
            >
              <Icon size={18} />
              {t}
              {i === 9 && admin && waiting > 0 && (
                <b className="count">{waiting}</b>
              )}
            </button>
          );
        })}
        <small>
          {local ? "Локальный архив" : member.label}
          <br />
          {people.length} чел.
        </small>
      </nav>
      <section
        className="canvas"
        style={{ visibility: tab ? "hidden" : "visible" }}
      >
        <div className="toolbar">
          {canEdit && (
            <button
              className="primary"
              onClick={() => editing(draft("person"))}
            >
              <Plus size={17} />
              Добавить
            </button>
          )}
          <button
            onClick={() => {
              pick(["", ""]);
              show("kin");
            }}
          >
            <GitFork size={16} />
            Родство
          </button>
          <button
            onClick={() =>
              member.person && find(member.person)
                ? locate(member.person)
                : navigate(9)
            }
          >
            <House size={16} />
            Моя семья
          </button>
          {(focus || pair[1]) && (
            <button
              onClick={() => {
                filter("");
                pick(["", ""]);
                center({ id: chosen || focus });
              }}
            >
              Всё дерево
            </button>
          )}
        </div>
        {people.length ? (
          <Tree
            people={people}
            edges={edges}
            open={open}
            focus={focus}
            chosen={chosen}
            path={path}
            jump={jump}
          />
        ) : (
          <div className="blank">
            <Network size={44} />
            <h1>Семейное дерево</h1>
            <p>
              Начните с первого человека или загрузите подготовленный архив.
            </p>
            {admin && importButton()}
          </div>
        )}
        {pair[1] && (
          <div className="path">
            {kin(path, edges)} · {path.map((k) => find(k)?.name).join(" → ")}
            {edges.some(
              (e) =>
                path.includes(e.a) &&
                path.includes(e.b) &&
                e.status !== "Подтверждено",
            )
              ? " · Требует проверки"
              : ""}
          </div>
        )}
      </section>
      {tab !== 0 && (
        <section className="page">
          <div className="pageHead">
            <h1>{tabs[tab]}</h1>
            {shortcuts}
          </div>
          {content()}
        </section>
      )}
      {person && person.kind === "person" && (!tab || full) && (
        <aside key={person.id + String(full)} className={full ? "full" : ""}>
          <div className="panel-actions">
            <button
              className="close"
              title="Закрыть"
              onClick={() => {
                if (tab) select("");
                expand(false);
                if (!full) select("");
              }}
            >
              <X />
            </button>
            {full && (
              <button
                onClick={() => {
                  if (tab) select("");
                  expand(false);
                }}
              >
                <ArrowLeft size={16} />
                Назад
              </button>
            )}
          </div>
          {profile(person)}
        </aside>
      )}
      {modal === "kin" &&
        overlay(
          <>
            <h2>Как связаны родственники?</h2>
            {[0, 1].map((i) => (
              <label key={i}>
                {i ? "Второй" : "Первый"} человек
                {chooser(
                  pair[i],
                  (k) => pick(i ? [pair[0], k] : [k, pair[1]]),
                  "Выберите из списка",
                )}
              </label>
            ))}
            <button
              className="primary"
              disabled={!pair[0] || !pair[1] || pair[0] === pair[1]}
              onClick={() => {
                filter("");
                navigate(0);
                center({ id: pair[0] });
              }}
            >
              Показать связь
            </button>
          </>,
        )}
      {modal === "choose" &&
        overlay(
          <>
            <h2>К чьей карточке добавить?</h2>
            {chooser(
              "",
              (k) => {
                show("");
                editing({
                  ...draft(
                    tab === 3 ? "media" : tab === 4 ? "story" : "event",
                    k,
                  ),
                  ...mapPoint,
                });
              },
              "Выберите человека",
            )}
          </>,
        )}
      {media &&
        overlay(
          <>
            {media.mime !== "application/pdf" && <Photo path={media.file} />}
            <button
              onClick={() =>
                run(
                  async () =>
                    download(
                      await blob(media.file),
                      media.name + "." + media.mime.split("/")[1],
                    ),
                  "Загрузка файла…",
                )
              }
            >
              Скачать файл
            </button>
            {record(media)}
            {people
              .filter((p) => media.tags?.split(",").includes(p.id))
              .map((p) => personButton(p))}
          </>,
          true,
        )}
      {edit &&
        overlay(
          <Form
            row={edit}
            people={people}
            save={put}
            cancel={() => editing(undefined)}
          />,
          true,
        )}
      {busy && (
        <div className="loading" role="status">
          {busy}
        </div>
      )}
      {toast}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
