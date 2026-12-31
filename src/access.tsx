import { useEffect, useState } from "react";
import { TreeDeciduous, ArrowRight, LockKeyhole } from "lucide-react";
import { db, local } from "./store";
import type { Row } from "./domain";
export const brand = (
  <span className="brand">
    <TreeDeciduous size={31} strokeWidth={1.5} />
    Наследие
  </span>
);
function Oak() {
  let seed = 812;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const ink: string[] = [];
  function twig(
    x: number,
    y: number,
    a: number,
    len: number,
    w: number,
    n: number,
  ) {
    const u = x + len * Math.sin(a),
      v = y - len * Math.cos(a);
    ink.push(
      '<path d="M' +
        x +
        " " +
        y +
        " Q" +
        (x + (Math.sin(a + 0.17) * len) / 2) +
        " " +
        (y - (Math.cos(a + 0.17) * len) / 2) +
        " " +
        u +
        " " +
        v +
        '" stroke="#514832" stroke-width="' +
        w +
        '" fill="none" stroke-linecap="round"/>',
    );
    if (n > 0) {
      for (let i = 0; i < 2; i++)
        twig(
          u,
          v,
          a + (i ? 1 : -1) * (0.18 + random() * 0.54),
          len * (0.65 + random() * 0.22),
          w * 0.69,
          n - 1,
        );
    } else
      for (let j = 0; j < 10; j++) {
        const cx = u + random() * 32 - 16,
          cy = v + random() * 24 - 12;
        ink.push(
          '<ellipse cx="' +
            cx +
            '" cy="' +
            cy +
            '" rx="' +
            (2 + random() * 6) +
            '" ry="3" transform="rotate(' +
            random() * 180 +
            " " +
            cx +
            " " +
            cy +
            ')" fill="' +
            ["#45533d", "#717b4f", "#9a8b56", "#535e38"][j % 4] +
            '" opacity=".72"/>',
        );
      }
  }
  for (let i = 0; i < 5; i++) twig(360, 469, (i - 2) * 0.07, 88, 14, 9);
  return (
    <svg viewBox="0 0 720 510" aria-hidden="true">
      <ellipse cx="360" cy="472" rx="181" ry="7" fill="#746842" opacity=".22" />
      <g dangerouslySetInnerHTML={{ __html: ink.join("") }} />
    </svg>
  );
}
const oak = <Oak />;
type Mode = "login" | "request" | "invite" | "recovery" | "forgot" | "change";
const titles: Record<Mode, string> = {
  login: "Добро пожаловать",
  request: "Запрос доступа",
  invite: "Первый вход",
  recovery: "Восстановление",
  forgot: "Забыли пароль?",
  change: "Новый пароль",
};
const buttons: Record<Mode, string> = {
  login: "Войти",
  request: "Отправить заявку",
  invite: "Подтвердить пароль",
  recovery: "Подтвердить пароль",
  forgot: "Запросить письмо",
  change: "Сохранить пароль",
};
export function Gate({
  enter,
  setup = false,
  complete,
}: {
  enter: () => void;
  setup?: boolean;
  complete?: () => void;
}) {
  const [mode, choose] = useState<Mode>("login"),
    [msg, set] = useState(""),
    [email, emailSet] = useState(""),
    [busy, wait] = useState(false);
  const current = setup ? "change" : mode;
  const code = current === "invite" || current === "recovery";
  function switchTo(m: Mode) {
    set("");
    choose(m);
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!db || busy) return;
    const fields = new FormData(e.currentTarget);
    const address = email.trim().toLowerCase();
    const password = String(fields.get("password") || "");
    wait(true);
    set("");
    try {
      if (current === "change") {
        if (password !== fields.get("repeat"))
          throw Error("Пароли не совпадают.");
        const { error } = await db.auth.updateUser({ password });
        if (error)
          throw Error("Используйте новый пароль не короче 12 символов.");
        complete?.();
      } else if (current === "request") {
        const { error } = await db.functions.invoke("members", {
          body: { action: "request", email: address },
        });
        if (error) throw Error("Не удалось отправить заявку. Повторите позже.");
        set(
          "Заявка принята. Дождитесь письма от администратора и выберите «Первый вход».",
        );
      } else if (current === "forgot") {
        const { error } = await db.auth.resetPasswordForEmail(address, {
          redirectTo: location.origin + location.pathname,
        });
        if (error) throw Error("Отправка недоступна. Повторите позже.");
        choose("recovery");
        set("Если адрес зарегистрирован, проверьте почту.");
      } else if (code) {
        const { error } = await db.auth.verifyOtp({
          email: address,
          token: password.trim(),
          type: current,
        });
        if (error)
          throw Error(
            "Одноразовый пароль неверный или устарел. Проверьте тип письма и адрес.",
          );
      } else {
        const { error } = await db.auth.signInWithPassword({
          email: address,
          password,
        });
        if (error) throw Error("Не удалось войти. Проверьте почту и пароль.");
      }
    } catch (err) {
      set(err instanceof Error ? err.message : "Повторите попытку позже.");
    } finally {
      wait(false);
    }
  }
  return (
    <main className="gate">
      <section>
        <div className="stamp">СЕМЕЙНЫЙ АРХИВ</div>
        {oak}
        <h2>История нашей семьи</h2>
        <i>От поколения к поколению</i>
      </section>
      <div className="login">
        {brand}
        <h1>{titles[current]}</h1>
        {local ? (
          <>
            <p>
              Локальный архив хранится в этом браузере. Для первого импорта
              выберите файл дерева из закрытой папки проекта.
            </p>
            <button className="primary" onClick={enter}>
              Открыть архив <ArrowRight />
            </button>
          </>
        ) : db ? (
          <form key={current} onSubmit={submit}>
            {current === "request" && (
              <p>
                Оставьте почту. Администратор проверит заявку и отправит
                одноразовый пароль.
              </p>
            )}
            {code && (
              <p>
                Введите одноразовый пароль из письма. Затем придумайте свой
                постоянный пароль.
              </p>
            )}
            {current === "forgot" && (
              <p>Введите адрес, с которым вы входите в семейный архив.</p>
            )}
            {current === "change" && (
              <p>Выберите постоянный пароль из 12 или более символов.</p>
            )}
            {current !== "change" && (
              <label>
                Электронная почта
                <input
                  type="email"
                  name="email"
                  value={email}
                  onChange={(e) => emailSet(e.target.value)}
                  maxLength={254}
                  autoComplete="username"
                  required
                  placeholder="name@example.com"
                />
              </label>
            )}
            {current !== "request" && current !== "forgot" && (
              <label>
                {code
                  ? "Одноразовый пароль"
                  : setup
                    ? "Новый пароль"
                    : "Пароль"}
                <input
                  name="password"
                  type={code ? "text" : "password"}
                  inputMode={code ? "numeric" : undefined}
                  autoComplete={
                    code
                      ? "one-time-code"
                      : setup
                        ? "new-password"
                        : "current-password"
                  }
                  required
                  minLength={setup ? 12 : 1}
                />
              </label>
            )}
            {setup && (
              <label>
                Повторите пароль
                <input
                  name="repeat"
                  type="password"
                  minLength={12}
                  required
                  autoComplete="new-password"
                />
              </label>
            )}
            <button type="submit" className="primary" disabled={busy}>
              {busy ? "Подождите…" : buttons[current]}
              <ArrowRight size={18} />
            </button>
            {msg && <p role="status">{msg}</p>}
            <div className="auth-links">
              {current === "login" ? (
                <>
                  <button type="button" onClick={() => switchTo("request")}>
                    Запросить доступ
                  </button>
                  <button type="button" onClick={() => switchTo("invite")}>
                    Первый вход
                  </button>
                  <button type="button" onClick={() => switchTo("forgot")}>
                    Забыли пароль?
                  </button>
                </>
              ) : (
                <>
                  {current === "request" && (
                    <button type="button" onClick={() => switchTo("invite")}>
                      Первый вход
                    </button>
                  )}
                  {current === "invite" && (
                    <button type="button" onClick={() => switchTo("recovery")}>
                      У меня код восстановления
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setup ? void db!.auth.signOut() : switchTo("login")
                    }
                  >
                    Вернуться ко входу
                  </button>
                </>
              )}
            </div>
          </form>
        ) : (
          <p>Вход временно закрыт.</p>
        )}
        <small>
          <LockKeyhole size={15} /> Частный доступ
        </small>
      </div>
    </main>
  );
}

export type RequestRow = {
  id: string;
  email: string;
  created_at: string;
  state: string;
  sent_at: string | null;
  access: string;
  label: string | null;
};
export function useRequests(enabled: boolean) {
  const [rows, set] = useState<RequestRow[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!enabled || !db) {
      set([]);
      return;
    }
    let active = true;
    async function poll() {
      const { data, error } = await db!
        .from("access_requests")
        .select("id,email,created_at,state,sent_at,access,label")
        .order("created_at", { ascending: false });
      if (!active) return;
      setError(!!error);
      if (data) set(data);
    }
    void poll();
    const timer = setInterval(poll, 20000);
    window.addEventListener("family-requests", poll);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("family-requests", poll);
    };
  }, [enabled]);
  return { rows, error };
}
export function Members({
  people,
  admin,
  uid,
  linked,
  requests,
}: {
  people: Row[];
  admin: boolean;
  uid: string;
  linked: (k: string) => void;
  requests: ReturnType<typeof useRequests>;
}) {
  const [list, set] = useState<Row[]>([]),
    [msg, status] = useState(""),
    [busy, wait] = useState(false);
  async function refresh() {
    if (db) {
      const { data, error } = await db.from("members").select("*");
      set(data || []);
      if (error) status("Не удалось обновить список участников.");
    }
  }
  useEffect(() => {
    void refresh();
  }, [requests.rows]);
  async function update(body: Record<string, string | boolean>) {
    if (busy) return;
    wait(true);
    status("Обработка…");
    try {
      const { error, data } = await db!.functions.invoke("members", { body });
      if (!error && typeof body.person === "string" && body.uid === uid)
        linked(body.person);
      status(
        error
          ? body.action === "send"
            ? "Не удалось отправить письмо. Проверьте настройки почты и повторите через две минуты."
            : "Не удалось изменить доступ."
          : body.action === "send"
            ? data.kind === "recovery"
              ? "Отправлено письмо для восстановления пароля."
              : "Отправлено письмо для первого входа."
            : "Готово",
      );
      window.dispatchEvent(new Event("family-requests"));
      await refresh();
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {admin && db && (
        <>
          <h2>Заявки на доступ</h2>
          {requests.error ? (
            <p role="alert">Не удалось загрузить заявки.</p>
          ) : (
            !requests.rows.length && <p>Новых заявок нет.</p>
          )}
          {requests.rows.map((r) => {
            const locked =
              r.state === "sending" &&
              Date.now() - Date.parse(r.sent_at || "") < 120000;
            return (
              <article key={r.id}>
                <h3>{r.email}</h3>
                <small>
                  {new Date(r.created_at).toLocaleString("ru-RU")} ·{" "}
                  {r.state === "sent"
                    ? "Письмо отправлено, ожидается первый вход"
                    : locked
                      ? "Отправляется"
                      : "Ожидает решения"}
                </small>
                <form
                  className="request-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void update({
                      action: "send",
                      id: r.id,
                      label: String(f.get("label")),
                      access: String(f.get("access")),
                    });
                  }}
                >
                  <label>
                    Имя
                    <input
                      name="label"
                      maxLength={100}
                      defaultValue={r.label || r.email.split("@")[0]}
                      required
                    />
                  </label>
                  <label>
                    Роль
                    <select name="access" defaultValue={r.access}>
                      {r.access === "admin" ? (
                        <option value="admin">Администратор</option>
                      ) : (
                        <>
                          <option value="viewer">Наблюдатель</option>
                          <option value="editor">Редактор</option>
                        </>
                      )}
                    </select>
                  </label>
                  <div className="row">
                    <button disabled={busy || locked} className="primary">
                      {r.state === "sent"
                        ? "Отправить повторно"
                        : "Отправить пароль"}
                    </button>
                    <button
                      type="button"
                      disabled={busy || locked}
                      onClick={() =>
                        confirm("Отменить заявку " + r.email + "?") &&
                        update({ action: "reject", id: r.id })
                      }
                    >
                      {r.state === "sent" ? "Отозвать" : "Отклонить"}
                    </button>
                  </div>
                </form>
              </article>
            );
          })}
          <h2>Участники семьи</h2>
        </>
      )}
      {msg && (
        <p className="member-status" role="status">
          {msg}
        </p>
      )}
      {list.map((m) => (
        <article className="member" key={m.uid}>
          <h3>{m.label}</h3>
          {admin && m.uid !== uid && (
            <>
              <select
                aria-label="Роль"
                value={m.access}
                onChange={(e) => update({ uid: m.uid, access: e.target.value })}
              >
                <option value="viewer">Наблюдатель</option>
                <option value="editor">Редактор</option>
                <option value="admin">Администратор</option>
              </select>
              <button
                onClick={() =>
                  confirm("Отозвать доступ?") &&
                  update({ uid: m.uid, remove: true })
                }
              >
                Отозвать доступ
              </button>
            </>
          )}
          <label>
            Карточка
            <select
              value={m.person || ""}
              onChange={(e) => update({ uid: m.uid, person: e.target.value })}
            >
              <option value="">Не выбрана</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </article>
      ))}
    </>
  );
}
