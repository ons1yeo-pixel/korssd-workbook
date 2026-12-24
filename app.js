const initial = {
  title: "독일 문학기행 (예시)",
  lessons: [
    {
      title: "사전학습 · 문학과 사회",
      body: "문학은 사회의 가치와 갈등을 보여 주는 창입니다.",
      question: "문학을 통해 다른 문화를 이해하는 방법은?",
    },
    {
      title: "현장 탐구 · 괴테",
      body: "괴테의 작품과 시대적 배경을 연결해 생각합니다.",
      question: "작가의 삶과 작품은 어떻게 연결될까요?",
    },
    {
      title: "성찰 · 세계시민",
      body: "서로 다른 관점을 존중하는 태도를 생각합니다.",
      question: "이번 배움을 일상에서 어떻게 실천할까요?",
    },
  ],
};
const $ = (id) => document.getElementById(id);
const key = "korssd17demo";
const fresh = (project) => ({
  project,
  notes: ["", "", ""],
  done: [false, false, false],
  reflection: "",
  rows: {},
});
const triple = (a, test) => Array.isArray(a) && a.length === 3 && a.every(test);
const string = (x) => typeof x === "string";
const filled = (x) => string(x) && x.trim();
const validProject = (p) =>
  filled(p?.title) &&
  triple(p.lessons, (l) =>
    ["title", "body", "question"].every((k) => filled(l?.[k])),
  );
function validRecord(r) {
  return (
    validProject(r?.project) &&
    triple(r.notes, string) &&
    triple(r.done, (x) => typeof x === "boolean") &&
    string(r.reflection) &&
    r.rows &&
    typeof r.rows === "object" &&
    !Array.isArray(r.rows) &&
    Object.entries(r.rows).every(
      ([id, x]) =>
        /^(local|demo([0-9]|1[0-9]|2[0-8]))$/.test(id) &&
        [1, 2, 3].includes(x?.team) &&
        [1, 2, 3, 4, 5].includes(x.score),
    ) &&
    [r.saved, r.answered].every(
      (t) =>
        t === undefined ||
        (Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000),
    )
  );
}
function validate(data) {
  if (
    data?.version !== 17 ||
    !Array.isArray(data.books) ||
    !data.books.every(validRecord) ||
    !Number.isInteger(data.active) ||
    !data.books[data.active]
  )
    throw Error();
  return data;
}
let db = { version: 17, books: [fresh(initial)], active: 0 },
  snapshot = null,
  blocked = false,
  dirty = false;
const book = () => db.books[db.active];
const time = (t) => new Date(t).toLocaleString("ko-KR");
function message(text, error = false) {
  $("status").textContent = text;
  $("status").className = error ? "error" : "";
}
function commit(next, label) {
  try {
    if (blocked || localStorage.getItem(key) !== snapshot) {
      message(
        "저장 실패 · " +
          time(Date.now()) +
          " · 원본 확인 필요. 입력을 백업한 뒤 새로고침하세요.",
        true,
      );
      return false;
    }
    const raw = JSON.stringify(next);
    localStorage.setItem(key, raw);
    snapshot = raw;
    db = next;
    dirty = false;
    message(label + " 저장 성공 · " + time(Date.now()));
    return true;
  } catch {
    message(
      label +
        " 저장 실패 · " +
        time(Date.now()) +
        " · 저장 공간과 권한을 확인하고 백업하세요.",
      true,
    );
    return false;
  }
}
function load() {
  try {
    snapshot = localStorage.getItem(key);
    if (snapshot !== null) {
      db = validate(JSON.parse(snapshot));
      message(
        book().saved
          ? "학습 저장 시각 · " + time(book().saved)
          : "보관함 불러오기 완료",
      );
    } else {
      const old = localStorage.getItem("korssd16demo");
      if (old !== null) {
        db = validate({ ...db, books: [JSON.parse(old)] });
        commit(db, "V1.6 기록 승계");
      } else message("학습 저장 전");
    }
  } catch {
    blocked = true;
    message(
      "저장소 읽기 실패 · 원본 보호 중. 브라우저 설정 또는 백업을 확인하세요.",
      true,
    );
  }
  render();
}
// Keep unsaved learning input available for export. Survey changes are staged separately.
function update(changes, label) {
  const books = db.books.slice();
  books[db.active] = { ...book(), ...changes };
  return commit({ ...db, books }, label);
}
function save(label) {
  dirty = true;
  return update({ saved: Date.now() }, label);
}
function progress() {
  const n = book().done.filter(Boolean).length;
  $("progress").value = n;
  $("count").textContent = n + " / 3";
}
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function render() {
  const r = book();
  $("title").textContent = r.project.title;
  $("projects").replaceChildren(
    ...db.books.map((b, i) => new Option(i + 1 + " · " + b.project.title, i)),
  );
  $("projects").value = db.active;
  $("config").value = JSON.stringify(r.project, null, 2);
  $("lessons").replaceChildren();
  r.project.lessons.forEach((l, i) => {
    const section = document.createElement("section"),
      label = element("label", l.question),
      note = document.createElement("textarea"),
      check = document.createElement("input"),
      done = element("label", "");
    note.value = r.notes[i];
    note.oninput = () => {
      r.notes[i] = note.value;
      save("학습 자동");
    };
    check.type = "checkbox";
    check.checked = r.done[i];
    check.onchange = () => {
      r.done[i] = check.checked;
      progress();
      save("학습 자동");
    };
    label.append(note);
    done.append(check, " 학습 완료");
    const speak = element("button", "기기 음성 해설");
    speak.type = "button";
    speak.onclick = () => {
      const voice = window.speechSynthesis
        ?.getVoices()
        .find((v) => v.localService && v.lang.startsWith("ko"));
      if (!voice) return message("기기에 설치된 한국어 음성이 없습니다.", true);
      const utterance = new SpeechSynthesisUtterance(l.body);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      speechSynthesis.cancel();
      speechSynthesis.speak(utterance);
    };
    section.append(
      element("h3", "0" + (i + 1) + "　" + l.title),
      element("p", l.body),
      speak,
      label,
      done,
    );
    $("lessons").append(section);
  });
  $("reflection").value = r.reflection;
  progress();
  survey();
}
$("reflection").oninput = (e) => {
  book().reflection = e.target.value;
  save("학습 자동");
};
$("save").onclick = () => save("학습 수동");
function summary() {
  const rows = Object.values(book().rows),
    n = rows.length;
  return {
    n,
    rate: ((n / 30) * 100).toFixed(1),
    avg: n ? (rows.reduce((s, x) => s + x.score, 0) / n).toFixed(2) : "—",
    teams: [1, 2, 3].map((t) => rows.filter((x) => x.team === t).length),
  };
}
function survey() {
  const r = book(),
    local = r.rows.local;
  $("team").value = local?.team ?? 1;
  $("score").value = local?.score ?? "";
  $("response").textContent = local
    ? "저장된 응답 · " +
      local.team +
      "팀 " +
      local.score +
      "점" +
      (r.answered ? " · " + time(r.answered) : "")
    : "사업별로 이 브라우저의 응답 1건만 반영합니다.";
  const { n, rate, avg, teams } = summary();
  $("total").value = n;
  $("rate").textContent = "응답 " + n + "/30 · " + rate + "%";
  $("stats").textContent =
    "목표 95%까지 " +
    Math.max(0, 29 - n) +
    "명 · 팀별 " +
    teams.join(" / ") +
    " · 평균 " +
    avg +
    "/5";
}
$("submit").onclick = () => {
  const score = Number($("score").value),
    team = Number($("team").value);
  if (![1, 2, 3, 4, 5].includes(score) || ![1, 2, 3].includes(team))
    return message("팀과 점수를 선택하세요.", true);
  if (dirty && !save("학습")) return;
  if (
    update(
      {
        rows: { ...book().rows, local: { score, team } },
        answered: Date.now(),
      },
      "만족도",
    )
  )
    survey();
};
function simulate(count) {
  if (dirty && !save("학습")) return;
  const rows = book().rows.local ? { local: book().rows.local } : {};
  for (let i = 0; i < count; i++)
    rows["demo" + i] = { team: 1 + Math.floor(i / 10), score: 3 + (i % 3) };
  if (update({ rows }, "가상 응답")) survey();
}
$("seed").onclick = () => simulate(29);
$("reset").onclick = () => simulate(0);
function openBook(build) {
  if (dirty && !save("학습")) return;
  if (commit(build(), "사업")) render();
}
$("switch").onclick = () =>
  openBook(() => ({ ...db, active: Number($("projects").value) }));
$("apply").onclick = () => {
  let p;
  try {
    p = JSON.parse($("config").value);
  } catch {}
  if (!validProject(p))
    return message("사업명과 활동 3개의 제목·본문·질문을 확인하세요.", true);
  openBook(() => ({
    ...db,
    active: db.books.length,
    books: [...db.books, fresh(p)],
  }));
};
function download(name, data) {
  const a = document.createElement("a"),
    csv = name.endsWith(".csv");
  a.href = URL.createObjectURL(
    new Blob([csv ? data : JSON.stringify(data, null, 2)], {
      type: csv ? "text/csv" : "application/json",
    }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("csv").onclick = () => {
  const { n, avg, teams, rate } = summary();
  download(
    "survey.csv",
    "\ufeff응답수,대상수,평균,1팀,2팀,3팀,응답률\n" +
      [n, 30, avg, ...teams, rate + "%"].join(","),
  );
};
$("export").onclick = () => {
  const { project, notes, reflection, done } = book();
  download("activity.json", {
    project: project.title,
    notes,
    reflection,
    done,
  });
};
$("project").onclick = () => download("project.json", book().project);
$("backup").onclick = () => download("korssd17.json", db);
$("restore").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = validate(JSON.parse(await file.text()));
    if (
      confirm("전체 보관함을 백업 내용으로 교체할까요? 현재 기록은 사라집니다.")
    ) {
      const previous = blocked;
      blocked = false;
      if (commit(data, "복원")) render();
      else blocked = previous;
    }
  } catch {
    message("복원 실패 · 올바른 V1.7 백업 파일을 선택하세요.", true);
  }
};
function qr() {
  const url = location.origin + location.pathname;
  $("url").textContent = url;
  const code = qrcode(0, "M");
  code.addData(url);
  code.make();
  const canvas = $("qr"),
    size = code.getModuleCount(),
    ctx = canvas.getContext("2d");
  canvas.width = canvas.height = (size + 8) * 8;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "black";
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (code.isDark(y, x)) ctx.fillRect((x + 4) * 8, (y + 4) * 8, 8, 8);
  $("png").href = canvas.toDataURL();
}
const tabs = document.querySelectorAll("nav button");
function show(id) {
  for (const tab of tabs) {
    const active = tab.dataset.page === id;
    tab.setAttribute("aria-pressed", active);
    $(tab.dataset.page).hidden = !active;
  }
  if (id === "leader") qr();
}
tabs.forEach((tab) => (tab.onclick = () => show(tab.dataset.page)));
load();
show("student");
