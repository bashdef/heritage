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
export function Gate({ enter }: { enter: () => void }) {
  const [msg, set] = useState("");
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
        <h1>Добро пожаловать</h1>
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
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const email = String(new FormData(e.currentTarget).get("email"));
              set("Отправка…");
              const { error } = await db!.auth.signInWithOtp({
                email,
                options: {
                  shouldCreateUser: new FormData(e.currentTarget).has(
                    "activate",
                  ),
                  emailRedirectTo: location.origin + location.pathname,
                },
              });
              set(
                error
                  ? "Не удалось отправить ссылку. Проверьте приглашение или повторите позже."
                  : "Проверьте почту и откройте ссылку из письма.",
              );
            }}
          >
            <p>
              Укажите адрес, на который пришло приглашение в семейный архив.
            </p>
            <label>
              Электронная почта
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                placeholder="name@example.com"
              />
            </label>
            <label className="check">
              <input type="checkbox" name="activate" />
              Первый вход владельца
            </label>
            <button className="primary">
              Получить ссылку для входа <ArrowRight size={19} />
            </button>
            <p role="status">{msg}</p>
          </form>
        ) : (
          <p>Архив готовится к открытию. Вход для родственников пока закрыт.</p>
        )}
        <small>
          <LockKeyhole size={15} /> Частный доступ
        </small>
      </div>
    </main>
  );
}
export function Members({
  people,
  admin,
  uid,
  linked,
}: {
  people: Row[];
  admin: boolean;
  uid: string;
  linked: (k: string) => void;
}) {
  const [list, set] = useState<any[]>([]),
    [msg, status] = useState("");
  async function refresh() {
    if (db) {
      const { data, error } = await db.from("members").select("*");
      set(data || []);
      if (error) status(error.message);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function update(body: object) {
    status("Сохранение…");
    const { error } = await db!.functions.invoke("members", { body });
    if (!error && "person" in body && "uid" in body && body.uid === uid)
      linked(String(body.person));
    status(
      error
        ? "Не удалось изменить доступ. Проверьте роль и настройки почты."
        : "Готово",
    );
    await refresh();
  }
  return (
    <>
      {admin && db && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void update(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <input name="label" placeholder="Имя" required />
          <input name="email" required type="email" placeholder="Email" />
          <select name="access">
            <option value="viewer">Наблюдатель</option>
            <option value="editor">Редактор</option>
            <option value="admin">Администратор</option>
          </select>
          <button className="primary">Пригласить</button>
        </form>
      )}
      <p>{msg}</p>
      {list.map((m) => (
        <article key={m.uid}>
          <h3>{m.label}</h3>
          {admin && m.uid !== uid && (
            <>
              <select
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
