const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const uid = () =>
  crypto.randomUUID?.() ||
  Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
const today = () => {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};
const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat("pt-BR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(value.slice(0, 10) + "T12:00:00"))
    : "";
const normal = (value) =>
  String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const minutes = (n) =>
  `${Math.floor(n / 60)}h${n % 60 ? String(n % 60).padStart(2, "0") : ""}`;
const poster = (m, width = 342) =>
  esc((m?.poster_url || "").replace(/\/t\/p\/[^/]+\//, `/t/p/w${width}/`));
const storage = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
};
const PENDING_KEY = "dois-ingressos:ritual-pending:v2";
let profile = storage.get("dois-ingressos:profile", "p1");
if (!["p1", "p2"].includes(profile)) profile = "p1";
let drawRound = storage.get("dois-ingressos:draw-round", uid());
storage.set("dois-ingressos:draw-round", drawRound);
let records = new Map(),
  movies = [],
  byId = new Map(),
  curated = [],
  pending = storage.get(PENDING_KEY, {}),
  conflicts = {},
  connected = false,
  flushing = false,
  polling = false,
  refreshRequested = false;
let view = "sessao",
  selectedSession = null,
  search = "",
  genre = "",
  duration = "",
  watchedFilter = "all",
  archiveFilter = "all",
  drawFilters = { genre: "", duration: "", providers: [], rewatch: false },
  rejected = new Set(),
  drawing = false,
  drawTimer = null,
  drawInterval = null,
  drawPending = null;
let toastTimer = null,
  confirmAction = null,
  sourceMovieId = null,
  previousFocus = null,
  conflictId = null,
  editorTimer = null,
  flushPromise = null;
const names = () =>
  Object.fromEntries(
    ["p1", "p2"].map((id) => [
      id,
      records.get("profile:" + id)?.data.name ||
        (id === "p1" ? "Sérgio" : "Alissa"),
    ]),
  );
const other = () => (profile === "p1" ? "p2" : "p1");
const entries = (type) => [...records.values()].filter((r) => r.type === type);
const sessionReviews = (id) =>
  ["p1", "p2"].map((p) => records.get("review:" + id + ":" + p));
const reviewFor = (id, p = profile) => records.get("review:" + id + ":" + p);
const isDone = (r) => r && ["submitted", "skipped"].includes(r.data.status);
const isWatched = (id) =>
  entries("session").some(
    (r) => r.data.movieId === id && r.data.status === "watched",
  );
const safeUrl = (url) => {
  try {
    const value = new URL(url);
    return value.protocol === "https:" && !value.username && !value.password
      ? esc(value.href)
      : "#";
  } catch {
    return "#";
  }
};
function notice(message) {
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 5000);
}
function announce(message) {
  $("#announcer").textContent = message;
}
function syncLabel(text, state = "saved") {
  $("#sync-status").textContent = text;
  $("#sync-status").dataset.state = state;
  const label = $("#editor-state");
  if (label) label.textContent = text;
}
function persistQueue() {
  if (!storage.set(PENDING_KEY, pending)) {
    syncLabel("Armazenamento local indisponível", "error");
    notice(
      "Não conseguimos manter a cópia local. Deixe esta página aberta até salvar.",
    );
  }
}
function openDialog(id) {
  previousFocus = document.activeElement;
  $(id).showModal();
}
function closeDialog(dialog) {
  dialog.close();
  previousFocus?.focus?.();
}
function confirm(title, copy, action, label = "Confirmar") {
  $("#confirm-title").textContent = title;
  $("#confirm-copy").textContent = copy;
  $("#confirm-yes").textContent = label;
  confirmAction = action;
  openDialog("#confirm-dialog");
}
function applyPending() {
  for (const item of Object.values(pending)) {
    if (item.record.type !== "review" || item.actor === profile)
      records.set(item.record.id, {
        ...item.record,
        revision: item.expectedRevision,
        updatedAt: new Date().toISOString(),
      });
  }
}
function queueRecord(type, id, data) {
  const previous = pending[id];
  pending[id] = {
    actor: previous?.actor || profile,
    mutationId: uid(),
    expectedRevision:
      previous?.expectedRevision ?? records.get(id)?.revision ?? 0,
    record: { id, type, data },
  };
  records.set(id, {
    id,
    type,
    data,
    revision: pending[id].expectedRevision,
    updatedAt: new Date().toISOString(),
  });
  persistQueue();
  syncLabel("Salvando…");
  clearTimeout(editorTimer);
  editorTimer = setTimeout(() => void flush(), 500);
}
function flush() {
  if (flushPromise) return flushPromise;
  if (!navigator.onLine) return Promise.resolve();
  flushPromise = runFlush().finally(() => {
    flushPromise = null;
  });
  return flushPromise;
}
async function runFlush() {
  flushing = true;
  try {
    for (const id of Object.keys(pending)) {
      if (conflicts[id]) continue;
      const sending = structuredClone(pending[id]);
      if (!sending) continue;
      const response = await fetch(
        "/api/ritual/record?profile=" + sending.actor,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sending),
        },
      );
      const data = await response.json();
      if (response.status === 409) {
        conflicts[id] = { local: sending, remote: data.record };
        persistQueue();
        syncLabel("Uma edição precisa da sua escolha", "error");
        showConflict(id);
        continue;
      }
      if (!response.ok) throw Error(data.error || "Falha ao salvar.");
      if (pending[id]?.mutationId === sending.mutationId) {
        delete pending[id];
        if (data.record.type !== "review" || sending.actor === profile)
          records.set(id, data.record);
      } else if (pending[id])
        pending[id].expectedRevision = data.record.revision;
      persistQueue();
    }
    if (Object.keys(pending).length && !Object.keys(conflicts).length) {
      flushing = false;
      return runFlush();
    }
    if (!Object.keys(pending).length) {
      syncLabel("Tudo salvo");
      connected = true;
    }
  } catch (error) {
    syncLabel("Salvo neste aparelho · aguardando conexão", "error");
  } finally {
    flushing = false;
  }
}
function showConflict(id) {
  if ($("#conflict-dialog").open || pending[id]?.actor !== profile) return;
  conflictId = id;
  const c = conflicts[id];
  const display = (r) => {
    const d = r?.data || {};
    if (r?.type === "review")
      return `${d.text || "Sem texto."}\n\nNota: ${d.rating ?? "Sem nota"}\n${(d.comparisons || []).map((c) => c.stance + " · " + c.note).join("\n")}`;
    if (r?.type === "profile") return d.name;
    if (r?.type === "session")
      return `${byId.get(d.movieId)?.title || "Filme"}\n${d.watchedOn ? formatDate(d.watchedOn) : "Ainda não assistido"}\n${d.revealedAt ? "Opiniões reveladas" : "Opiniões fechadas"}`;
    return d.argument || d.publication || "Registro da sessão";
  };
  $("#conflict-content").innerHTML =
    `<strong>Neste aparelho</strong><div class="conflict-version">${esc(display(c.local.record))}</div><strong>Salvo no servidor</strong><div class="conflict-version">${esc(display(c.remote))}</div>`;
  openDialog("#conflict-dialog");
}
async function refresh({ force = false, renderAfter = true } = {}) {
  if (polling) {
    if (force) refreshRequested = true;
    return;
  }
  polling = true;
  const actor = profile;
  try {
    const response = await fetch("/api/ritual?profile=" + actor, {
      cache: "no-store",
    });
    if (!response.ok) throw Error("Não foi possível abrir o arquivo.");
    const data = await response.json();
    if (actor !== profile) return;
    const before = JSON.stringify([...records]);
    records = new Map(data.records.map((r) => [r.id, r]));
    applyPending();
    connected = true;
    updateProfile();
    const editing =
      drawing ||
      (!!$("#draw-panel") && $("#draw-panel").open) ||
      document.activeElement?.matches("textarea,input,select") ||
      Object.values(pending).some((p) => p.actor === profile);
    if (
      renderAfter &&
      (force || (!editing && before !== JSON.stringify([...records])))
    )
      render();
    if (!Object.keys(pending).length) syncLabel("Tudo salvo");
  } catch (error) {
    syncLabel("Sem conexão · mostrando a última consulta", "error");
    if (!connected && !records.size)
      $("#main").innerHTML =
        '<div class="error-state"><h2>Não foi possível conectar.</h2><p>Confira a conexão e tente novamente. Se o Sites pedir, entre na conta dona do Dev.</p><button class="button primary" data-action="retry">Tentar novamente</button></div>';
  } finally {
    polling = false;
    if (refreshRequested) {
      refreshRequested = false;
      void refresh({ force: true });
    }
  }
}
function updateProfile() {
  const name = names()[profile];
  $("#profile-name").textContent = name;
  $("#profile-initial").textContent = name.slice(0, 1);
  $("#profile-initial").classList.toggle("alissa", profile === "p2");
}
function currentSession() {
  if (selectedSession && records.get(selectedSession)?.type === "session")
    return records.get(selectedSession);
  const sorted = entries("session")
    .filter((s) => s.data.status !== "archived")
    .sort((a, b) => b.data.createdAt.localeCompare(a.data.createdAt));
  return (
    sorted.find((s) => s.data.status === "planned") ||
    sorted.find((s) => !s.data.revealedAt) ||
    sorted[0]
  );
}
function progress(session) {
  return `<div class="profile-progress">${["p1", "p2"]
    .map((p) => {
      const r = reviewFor(session.id, p);
      return `<div class="progress-person"><span class="progress-dot ${isDone(r) ? "done" : ""}"></span>${esc(names()[p])} · ${r?.data.status === "submitted" ? "pronta" : r?.data.status === "skipped" ? "depois" : "pendente"}</div>`;
    })
    .join("")}</div>`;
}
function render() {
  const [route, id] = location.hash.slice(1).split("/");
  view = ["sessao", "filmes", "arquivo"].includes(route) ? route : "sessao";
  selectedSession = id || null;
  $$("[data-tab]").forEach((a) => {
    a.classList.toggle("active", a.dataset.tab === view);
    if (a.dataset.tab === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (!movies.length) return;
  $("#main").innerHTML =
    view === "filmes"
      ? catalogPage()
      : view === "arquivo"
        ? archivePage()
        : sessionPage();
  $("#main").classList.remove("fade-in");
  requestAnimationFrame(() => $("#main").classList.add("fade-in"));
  bindPage();
}
function sessionPage() {
  const s = currentSession();
  if (!s)
    return `<section class="empty-session"><div class="empty-copy"><p class="eyebrow">A SESSÃO DE HOJE</p><h1>O que vamos<br>assistir?</h1><p>Escolham na lista ou deixem o sorteio decidir.</p><div class="actions"><button class="button primary" data-action="open-draw">Sortear filme</button><a class="button secondary" href="#filmes">Escolher na lista</a></div></div><div class="poster-collage" aria-hidden="true">${movies
      .filter((m) => [31, 106].includes(m.id))
      .concat(movies.slice(0, 2))
      .slice(0, 2)
      .map((m) => `<img src="${poster(m)}" alt="">`)
      .join("")}</div></section>${drawPanel()}`;
  const m = byId.get(s.data.movieId);
  if (!m) return "<p>Filme não encontrado no catálogo.</p>";
  const both = sessionReviews(s.id).every(isDone),
    mine = reviewFor(s.id),
    partner = reviewFor(s.id, other());
  const planned =
    s.data.status === "planned" ||
    (s.data.status === "archived" && !s.data.watchedOn);
  return `<section class="session-stage"><img class="session-poster" src="${poster(m)}" alt="Pôster de ${esc(m.title)}"><div class="session-info"><span class="status-chip">${planned ? "FILME ESCOLHIDO" : s.data.status === "archived" ? "SESSÃO ARQUIVADA" : s.data.revealedAt ? "OPINIÕES REVELADAS" : "JÁ ASSISTIMOS"}</span><h1>${esc(m.title)}</h1><div class="meta"><span>${m.release_year}</span><span>${minutes(m.runtime_minutes)}</span><span>${esc(m.genres.slice(0, 2).join(" · "))}</span></div>${!planned ? `<p class="fine" style="color:#c7cec1">${formatDate(s.data.watchedOn)}</p>` : ""}<div class="session-actions">${planned ? `<div class="actions"><button class="button primary" data-action="watched" data-session="${s.id}">Já assistimos</button><button class="button secondary" data-action="detail" data-movie="${m.id}">Onde assistir</button><button class="quiet" style="color:white" data-action="change-film" data-session="${s.id}">Escolher outro</button></div>` : `<div class="actions"><button class="button secondary" data-action="detail" data-movie="${m.id}">Ficha do filme</button><button class="quiet" style="color:white" data-action="new-choice">Próxima sessão</button>${s.data.status === "archived" ? `<button class="quiet" style="color:white" data-action="restore-session" data-session="${s.id}">Restaurar sessão</button>` : `<button class="quiet" style="color:white" data-action="archive-session" data-session="${s.id}">Arquivar sessão</button>`}</div><div class="stage-date"><label for="session-date">Assistimos em<input id="session-date" type="date" value="${esc(s.data.watchedOn)}" data-session="${s.id}"></label></div>`}</div></div></section>
 ${
   planned
     ? `<div class="next-step"><div><h2>Primeiro, o filme.</h2><p>Depois de assistir, cada um escreve sua resenha antes de revelar.</p></div></div>${drawPanel()}`
     : `${s.data.legacyNotes ? `<div class="legacy-note"><p class="eyebrow">ANOTAÇÃO CONJUNTA ANTERIOR</p><p>${esc(s.data.legacyNotes)}</p></div>` : ""}<div class="next-step"><div><h2>${s.data.revealedAt ? "As duas leituras." : mine?.data.status === "submitted" ? "Sua resenha está pronta." : "O que ficou do filme?"}</h2><p>${s.data.revealedAt ? "As opiniões podem mudar. As sessões anteriores ficam guardadas." : `Escreva como ${esc(names()[profile])}. A opinião de ${esc(names()[other()])} fica fechada até a revelação.`}</p></div>${!s.data.revealedAt && both ? `<button class="button primary" data-action="reveal" data-session="${s.id}">Revelar opiniões</button>` : ""}</div>
 ${s.data.revealedAt ? revealedPage(s) : `<div class="review-layout">${editor(s, mine)}<aside class="partner-card"><div class="author-line"><span class="avatar ${other() === "p2" ? "alissa" : ""}">${esc(names()[other()].slice(0, 1))}</span><div><strong>${esc(names()[other()])}</strong><p>${partner?.data.status === "submitted" ? "Resenha pronta, ainda fechada" : partner?.data.status === "skipped" ? "Vai escrever depois" : "Ainda não concluiu a resenha"}</p></div></div><div class="envelope" aria-hidden="true">▱</div><h3>Cada um com sua leitura.</h3><p>Primeiro, escrevam o que acharam. Depois, abram as duas opiniões.</p>${progress(s)}<button class="quiet" data-action="reveal" data-session="${s.id}">${both ? "Revelar opiniões" : "Revelar antes de concluir"}</button></aside></div>`}`
 }`;
}
function editor(s, r) {
  const d = r?.data || { text: "", rating: null, status: "draft" };
  return `<section class="review-editor" aria-label="Sua resenha"><div class="author-line"><span class="avatar ${profile === "p2" ? "alissa" : ""}">${esc(names()[profile].slice(0, 1))}</span><div><strong>${esc(names()[profile])}</strong><p>Escrevendo como você</p></div></div><label class="sr-only" for="review-text">Minha resenha</label><textarea id="review-text" maxlength="12000" placeholder="O que você achou? Uma cena, uma sensação, o que funcionou ou não…" data-session="${s.id}">${esc(d.text)}</textarea><div class="review-helper"><details><summary>Uma ajuda para começar</summary><p>O que continuou com você depois dos créditos? Qual cena explica sua opinião? Onde o filme perdeu ou ganhou sua atenção?</p></details></div><div class="editor-footer"><label class="rating">Sua nota <select id="review-rating" aria-label="Nota opcional de zero a cinco">${[null, 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((n) => `<option value="${n === null ? "" : n}" ${d.rating === n ? "selected" : ""}>${n === null ? "Sem nota" : String(n).replace(".", ",") + " / 5"}</option>`).join("")}</select></label><span id="editor-state" class="editor-state">${pending["review:" + s.id + ":" + profile] ? "Salvando…" : "Tudo salvo"}</span></div><div class="actions"><button class="button primary" data-action="submit-review" data-session="${s.id}">${d.status === "submitted" ? "Atualizar resenha pronta" : "Minha resenha está pronta"}</button><button class="quiet" data-action="skip-review" data-session="${s.id}">Escrever depois</button></div><p class="fine">Rascunho é salvo automaticamente. ${s.data.revealedAt ? "Esta sessão já foi revelada. Edições ficam visíveis para os dois." : "Salvar não revela sua opinião."}</p></section>`;
}
function revealedPage(s) {
  return `<div class="review-pair">${["p1", "p2"]
    .map((p) => {
      const r = reviewFor(s.id, p),
        d = r?.data;
      return `<article class="review-card"><div class="author-line"><span class="avatar ${p === "p2" ? "alissa" : ""}">${esc(names()[p].slice(0, 1))}</span><div><strong>${esc(names()[p])}</strong><p>${d?.status === "submitted" ? "Resenha concluída" : d?.status === "skipped" ? "Vai escrever depois" : "Rascunho"}</p></div>${d?.rating != null ? `<span class="rating-badge">${String(d.rating).replace(".", ",")}<small> / 5</small></span>` : ""}</div><p class="review-text">${d?.text ? esc(d.text) : "Ainda sem texto."}</p>${p === profile ? `<button class="quiet" data-action="edit-review" data-session="${s.id}">Editar minha resenha</button>` : ""}</article>`;
    })
    .join(
      "",
    )}</div><section id="inline-editor" hidden>${editor(s, reviewFor(s.id))}</section>${comparison(s)}`;
}
function comparison(s) {
  const m = byId.get(s.data.movieId);
  const sources = [
    ...curated.filter((c) => c.movieId === m.id),
    ...entries("source")
      .filter((r) => r.data.movieId === m.id)
      .map((r) => ({ ...r.data, personal: true })),
  ];
  return `<section class="comparison"><div class="section-head"><div><p class="eyebrow">DEPOIS DAS SUAS OPINIÕES</p><h2>Outras leituras.</h2></div><button class="button secondary" data-action="add-source" data-movie="${m.id}">Adicionar uma crítica</button></div><p class="lede">Compare os argumentos. Uma nota de público e uma crítica assinada não dizem a mesma coisa.</p>${sources.length ? `<div class="source-grid">${sources.map((c) => sourceCard(c, s)).join("")}</div>` : `<div class="empty-box"><h3>Este filme ainda não tem uma seleção de críticas.</h3><p>Vocês podem guardar uma resenha assinada pelo link. Nenhuma análise será inventada para preencher este espaço.</p></div>`}<div class="comparison-prompt"><p><strong>Para conversar:</strong> qual argumento acrescentou uma leitura que não apareceu nas suas resenhas? Onde vocês continuam discordando?</p></div><details><summary>Recepção do público · TMDB</summary><p class="fine">${m.ratings?.[0] ? `${String(m.ratings[0].score).replace(".", ",")} / ${m.ratings[0].scale} · ${Number(m.ratings[0].vote_count).toLocaleString("pt-BR")} votos. Avaliação de usuários, não crítica profissional.` : "Sem nota de público disponível."}</p></details></section>`;
}
function sourceCard(c, s) {
  const response = reviewFor(s.id)?.data.comparisons?.find(
    (item) => item.url === c.url,
  ) || { stance: "", note: "" };
  return `<article class="source-card"><span class="source-theme">${esc(c.theme || "CRÍTICA")}</span><h3>${esc(c.publication)}</h3><p class="source-credit">${esc(c.author)}${c.date ? " · " + formatDate(c.date) : ""}${c.language ? " · " + esc(c.language) : ""}</p>${c.argument ? `<p>${esc(c.argument)}</p><p class="fine">${c.personal ? "Anotação de vocês sobre a fonte." : "Síntese editorial. Leia a crítica completa na fonte."}</p>` : ""}<a href="${safeUrl(c.url)}" target="_blank" rel="noopener noreferrer">Ler crítica original</a><hr><label>Minha leitura · ${esc(names()[profile])}<select data-comparison="stance" data-source="${esc(c.url)}" data-session="${s.id}">${[
    ["", "Ainda não comparei"],
    ["agree", "Concordo com essa leitura"],
    ["disagree", "Vejo de outro jeito"],
    ["adds", "Acrescentou algo à minha leitura"],
  ]
    .map(
      ([value, label]) =>
        `<option value="${value}" ${response.stance === value ? "selected" : ""}>${label}</option>`,
    )
    .join(
      "",
    )}</select></label><details class="comparison-note" ${response.note ? "open" : ""}><summary>Registrar o porquê</summary><label class="sr-only" for="note-${esc(encodeURIComponent(c.url))}">Minha anotação sobre ${esc(c.publication)}</label><textarea id="note-${esc(encodeURIComponent(c.url))}" rows="3" maxlength="800" data-comparison="note" data-source="${esc(c.url)}" data-session="${s.id}" placeholder="Onde essa crítica encontra ou contraria sua opinião?">${esc(response.note)}</textarea></details></article>`;
}
function saveComparison(element) {
  const sessionId = element.dataset.session;
  const previous = reviewFor(sessionId)?.data || {
    sessionId,
    profileId: profile,
    text: "",
    rating: null,
    status: "draft",
    submittedAt: null,
  };
  const comparisons = [...(previous.comparisons || [])];
  let entry = comparisons.find((c) => c.url === element.dataset.source);
  if (!entry) {
    entry = { url: element.dataset.source, stance: "", note: "" };
    comparisons.push(entry);
  }
  entry[element.dataset.comparison] = element.value;
  queueRecord("review", "review:" + sessionId + ":" + profile, {
    ...previous,
    comparisons,
  });
}
function catalogPage() {
  const list = movies.filter(
    (m) =>
      (!search ||
        normal(
          [m.title, m.original_title, ...m.directors, ...m.cast].join(" "),
        ).includes(normal(search))) &&
      (!genre || m.genres.includes(genre)) &&
      (!duration || m.runtime_minutes <= Number(duration)) &&
      (watchedFilter === "all" ||
        isWatched(m.id) === (watchedFilter === "watched")),
  );
  const genres = [...new Set(movies.flatMap((m) => m.genres))].sort();
  return `<div class="section-head"><div><p class="eyebrow">A LISTA DE VOCÊS</p><h1>Filmes.</h1></div><button class="button primary" data-action="open-draw">Sortear filme</button></div><div class="catalog-tools"><label class="sr-only" for="search">Buscar filme, direção ou elenco</label><input class="search" id="search" type="search" placeholder="Filme, direção ou elenco" value="${esc(search)}"><label class="sr-only" for="genre">Gênero</label><select id="genre"><option value="">Todos os gêneros</option>${genres.map((g) => `<option ${genre === g ? "selected" : ""}>${esc(g)}</option>`).join("")}</select><label class="sr-only" for="watched-filter">Estado</label><select id="watched-filter"><option value="all">Todos</option><option value="unwatched" ${watchedFilter === "unwatched" ? "selected" : ""}>Para assistir</option><option value="watched" ${watchedFilter === "watched" ? "selected" : ""}>Já assistimos</option></select></div><p class="catalog-count" role="status">${list.length} ${list.length === 1 ? "filme" : "filmes"}${search || genre ? " nesta seleção" : " no catálogo"} · notas externas ficam para depois das resenhas</p><div class="movie-grid">${list.map((m) => `<button class="movie-tile" data-action="detail" data-movie="${m.id}" aria-label="Ver ${esc(m.title)}"><img src="${poster(m)}" alt="" loading="lazy" width="342" height="513">${isWatched(m.id) ? '<span class="watched-pill">Assistido</span>' : ""}<strong>${esc(m.title)}</strong><small>${m.release_year} · ${minutes(m.runtime_minutes)}</small></button>`).join("")}</div>${!list.length ? '<div class="empty-box"><h3>Nenhum filme nesta seleção.</h3><button class="quiet" data-action="clear-search">Limpar filtros</button></div>' : ""}${drawPanel()}`;
}
function archivePage() {
  const sessions = entries("session")
    .filter((s) => s.data.status !== "planned")
    .sort((a, b) =>
      (b.data.watchedOn || b.data.createdAt).localeCompare(
        a.data.watchedOn || a.data.createdAt,
      ),
    );
  const list = sessions.filter(
    (s) =>
      archiveFilter === "all" ||
      (archiveFilter === "pending" &&
        !s.data.revealedAt &&
        s.data.status !== "archived"),
  );
  return `<div class="section-head"><div><p class="eyebrow">AS NOITES E AS LEITURAS</p><h1>Nosso arquivo.</h1></div><p class="fine">${sessions.filter((s) => s.data.status === "watched").length} sessões registradas</p></div><div class="filter-chips"><button class="filter-chip ${archiveFilter === "all" ? "selected" : ""}" data-archive="all">Todas</button><button class="filter-chip ${archiveFilter === "pending" ? "selected" : ""}" data-archive="pending">Para continuar</button></div>${list
    .map((s) => {
      const m = byId.get(s.data.movieId);
      if (!m) return "";
      return `<article class="archive-row"><img src="${poster(m, 154)}" alt="" loading="lazy"><div><h3>${esc(m.title)}</h3><p>${formatDate(s.data.watchedOn)}${s.data.status === "archived" ? " · Arquivada" : s.data.revealedAt ? " · Opiniões reveladas" : " · Resenhas em andamento"}</p>${progress(s)}</div><a class="quiet" href="#sessao/${s.id}">Abrir esta sessão</a></article>`;
    })
    .join(
      "",
    )}${!list.length ? '<div class="empty-box"><h3>Ainda não há sessões aqui.</h3><p>Depois de assistir, cada noite ganha seu registro.</p><a class="button secondary" href="#sessao">Ir para a sessão</a></div>' : ""}`;
}
const providers = () =>
  [
    ...new Set(
      movies.flatMap((m) =>
        m.watch_providers
          .filter((p) => p.offer_type === "subscription")
          .map((p) => p.service),
      ),
    ),
  ].sort();
function drawPool() {
  return movies.filter(
    (m) =>
      (drawFilters.rewatch || !isWatched(m.id)) &&
      !rejected.has(m.id) &&
      (!drawFilters.genre || m.genres.includes(drawFilters.genre)) &&
      (!drawFilters.duration ||
        m.runtime_minutes <= Number(drawFilters.duration)) &&
      (!drawFilters.providers.length ||
        m.watch_providers.some(
          (p) =>
            p.offer_type === "subscription" &&
            drawFilters.providers.includes(p.service),
        )),
  );
}
function drawPanel() {
  return `<dialog id="draw-panel" class="cinema" aria-labelledby="draw-title"><header class="cinema-header"><span class="cinema-brand"><i aria-hidden="true"></i> DOIS INGRESSOS</span><span class="cinema-step" id="cinema-step">01 / PREPARAR A SESSÃO</span><div><button class="cinema-icon" data-action="cinema-fullscreen" aria-label="Expandir para tela cheia" ${document.fullscreenEnabled ? "" : "hidden"}>⛶</button><button class="cinema-icon" data-action="close-draw" aria-label="Sair do sorteio">✕</button></div></header><div class="cinema-setup" id="cinema-setup"><div class="cinema-intro"><p class="eyebrow">${esc(names().p1.toUpperCase())} + ${esc(names().p2.toUpperCase())} · SESSÃO PARTICULAR</p><h2 id="draw-title">Qual vai ser<br>o filme de hoje<span>?</span></h2><p>Escolham o que cabe na noite.<br>O próximo filme fica por conta da sorte.</p><div class="cinema-preview" id="cinema-preview" aria-hidden="true"></div></div><div class="cinema-console"><p class="eyebrow">ANTES DE APAGAR AS LUZES</p><div class="draw-filters"><label>Tempo disponível<select id="draw-duration"><option value="">A noite está livre</option>${[100, 120, 150].map((n) => `<option value="${n}" ${drawFilters.duration === String(n) ? "selected" : ""}>Até ${minutes(n)}</option>`).join("")}</select></label><label>Gênero<select id="draw-genre"><option value="">Deixar em aberto</option>${[
    ...new Set(movies.flatMap((m) => m.genres)),
  ]
    .sort()
    .map(
      (g) =>
        `<option ${drawFilters.genre === g ? "selected" : ""}>${esc(g)}</option>`,
    )
    .join(
      "",
    )}</select></label></div><details class="cinema-services"><summary>Onde vocês assinam <span>opcional</span></summary><div class="cinema-provider-list">${providers()
    .map(
      (p) =>
        `<label class="checkbox"><input type="checkbox" name="draw-provider" value="${esc(p)}" ${drawFilters.providers.includes(p) ? "checked" : ""}>${esc(p)}</label>`,
    )
    .join(
      "",
    )}</div><p class="fine">Catálogo Brasil. Confiram a disponibilidade no serviço.</p></details><label class="checkbox cinema-rewatch"><input id="draw-rewatch" type="checkbox" ${drawFilters.rewatch ? "checked" : ""}> Pode ser um filme que já vimos</label><div class="cinema-pool"><strong id="pool-number">${drawPool().length}</strong><p id="pool-count" role="status">filmes nesta seleção</p></div><button class="button primary cinema-launch" id="draw-button" data-action="draw">Sortear nosso filme <span aria-hidden="true">▶</span></button><button class="quiet" data-action="reset-draw">Limpar filtros e recomeçar</button></div></div><div id="draw-result-area" class="cinema-screen"></div><footer class="cinema-footer"><span>DOIS INGRESSOS / SORTEADOR</span><button class="quiet cinema-sound" data-action="cinema-sound" aria-pressed="${storage.get("dois-ingressos:cinema-sound", false)}">${storage.get("dois-ingressos:cinema-sound", false) ? "Som ligado" : "Som desligado"}</button></footer></dialog>`;
}
let drawReturnFocus = null;
function updateCinemaPool() {
  const pool = drawPool();
  if (!$("#pool-count")) return;
  $("#pool-count").textContent =
    pool.length === 0
      ? "Nenhum filme. Retirem um filtro ou recomecem."
      : pool.length === 1
        ? "filme nesta seleção"
        : "filmes nesta seleção";
  $("#pool-number").textContent = pool.length;
  $("#draw-button").disabled = !pool.length;
  $("#cinema-preview").innerHTML = pool
    .slice(0, 7)
    .map((m) => `<img src="${poster(m, 185)}" alt="">`)
    .join("");
}
function openDraw() {
  const panel = $("#draw-panel");
  if (!panel) return;
  drawReturnFocus = document.activeElement;
  if (!panel.open) panel.showModal();
  document.body.classList.add("cinema-open");
  storage.set("dois-ingressos:cinema-open", true);
  panel.oncancel = (event) => {
    event.preventDefault();
    exitDraw();
  };
  updateCinemaPool();
  if (drawPending) drawResult(drawPending);
}
function exitDraw() {
  if (drawing) finishDraw();
  const panel = $("#draw-panel");
  if (document.fullscreenElement === panel)
    void document.exitFullscreen().catch(() => {});
  panel?.close();
  document.body.classList.remove("cinema-open");
  storage.set("dois-ingressos:cinema-open", false);
  drawReturnFocus?.focus?.();
}
const reduced = () =>
  storage.get("dois-ingressos:reduced", false) ||
  matchMedia("(prefers-reduced-motion: reduce)").matches;
function randomIndex(n) {
  const a = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  do {
    crypto.getRandomValues(a);
  } while (a[0] >= limit);
  return a[0] % n;
}
let cinemaAudio = null;
function cinemaTone(reveal = false) {
  if (!storage.get("dois-ingressos:cinema-sound", false) || document.hidden)
    return;
  try {
    cinemaAudio ||= new (window.AudioContext || window.webkitAudioContext)();
    void cinemaAudio.resume();
    const t = cinemaAudio.currentTime;
    for (const [i, f] of (reveal ? [220, 330] : [110]).entries()) {
      const o = cinemaAudio.createOscillator(),
        g = cinemaAudio.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.12);
      g.gain.linearRampToValueAtTime(0.025, t + i * 0.12 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.5);
      o.connect(g);
      g.connect(cinemaAudio.destination);
      o.start(t + i * 0.12);
      o.stop(t + i * 0.12 + 0.55);
    }
  } catch {}
}
function startDraw() {
  if (drawing) return;
  if (drawPending) {
    rejected.add(drawPending.data.movieId);
    queueRecord("draw", drawPending.id, {
      ...drawPending.data,
      decision: "rejected",
    });
    drawPending = null;
  }
  const pool = drawPool();
  if (!pool.length) {
    $("#cinema-setup").hidden = false;
    $("#draw-panel").dataset.scene = "setup";
    $("#draw-result-area").innerHTML = "";
    updateCinemaPool();
    notice("Nenhum candidato. Retire um filtro ou reinicie a rodada.");
    return;
  }
  if (drawing) return;
  drawing = true;
  cinemaTone();
  $("#draw-button").disabled = true;
  const m = pool[randomIndex(pool.length)];
  const record = {
    id: "draw:" + uid(),
    type: "draw",
    data: {
      movieId: m.id,
      decision: "pending",
      createdAt: new Date().toISOString(),
      candidates: pool.map((m) => m.id),
      filters: structuredClone(drawFilters),
      roundId: drawRound,
    },
  };
  queueRecord("draw", record.id, record.data);
  drawPending = record;
  $("#cinema-setup").hidden = true;
  $("#draw-panel").dataset.scene = "drawing";
  $("#cinema-step").textContent = "02 / LUZES APAGADAS";
  const cards = Array.from({ length: 19 }, (_, i) =>
    i === 17 ? m : pool[(i + 3) % pool.length],
  );
  $("#draw-result-area").innerHTML =
    `<div class="projection" aria-label="Sorteio em andamento"><div class="projector-beam" aria-hidden="true"></div><p class="eyebrow">ENTRE ${pool.length} FILMES, UM PARA ESTA NOITE</p><div class="film-window" aria-hidden="true"><div class="film-track">${cards.map((f) => `<div class="film-frame"><img src="${poster(f)}" alt=""></div>`).join("")}</div></div><div class="projection-bottom"><span role="status">Preparando a sessão…</span><button class="button secondary" data-action="skip-draw">Ver resultado agora</button></div></div>`;
  if (reduced()) {
    finishDraw();
    return;
  }
  const track = $(".film-track");
  const frame = $(".film-frame");
  const step = frame.getBoundingClientRect().width + 20;
  const offset = 17 * step;
  track.animate(
    [{ transform: "translateX(0)" }, { transform: `translateX(-${offset}px)` }],
    { duration: 2800, easing: "cubic-bezier(.12,.65,.16,1)", fill: "forwards" },
  );
  drawTimer = setTimeout(finishDraw, 2900);
}
function finishDraw() {
  clearTimeout(drawTimer);
  clearInterval(drawInterval);
  drawing = false;
  if ($("#draw-button")) $("#draw-button").disabled = false;
  if (drawPending) {
    drawResult(drawPending);
    cinemaTone(true);
  }
}
function drawResult(d) {
  const m = byId.get(d.data.movieId);
  if (!m || !$("#draw-result-area")) return;
  $("#cinema-setup").hidden = true;
  $("#draw-panel").dataset.scene = "result";
  $("#cinema-step").textContent = "03 / O FILME DA NOITE";
  const background = safeUrl(m.backdrop_url || m.poster_url);
  $("#draw-result-area").innerHTML =
    `<div class="cinema-reveal"><img class="reveal-backdrop" src="${background}" alt=""><div class="reveal-shade"></div><div class="reveal-poster"><img src="${poster(m, 500)}" alt="Pôster de ${esc(m.title)}"></div><div class="reveal-copy"><p class="eyebrow">O ACASO ESCOLHEU</p><h2 tabindex="-1" id="revealed-title">${esc(m.title)}</h2><div class="reveal-meta"><span>${m.release_year}</span><span>${minutes(m.runtime_minutes)}</span><span>${esc(m.genres.slice(0, 2).join(" / "))}</span></div><p class="reveal-synopsis">${esc(m.synopsis)}</p><div class="reveal-actions"><button class="button primary" data-action="accept-draw">É esse. Vamos assistir.</button><button class="button secondary" data-action="detail" data-movie="${m.id}">Ficha e onde assistir</button></div><div class="reveal-alternatives"><button class="quiet" data-action="reject-draw">Tentar outro filme</button><button class="quiet" data-action="cinema-adjust">Ajustar a seleção</button></div><p class="reveal-note">${d.data.candidates.length} candidatos · filmes recusados saem desta rodada</p></div></div>`;
  announce("Filme sorteado: " + m.title);
  if ($("#draw-panel").open)
    $("#revealed-title").focus({ preventScroll: true });
}

function planFilm(movieId, onChosen = () => {}) {
  const active = entries("session").find((s) => s.data.status === "planned");
  const create = () => {
    onChosen();
    document.body.classList.remove("cinema-open");
    storage.set("dois-ingressos:cinema-open", false);
    if (active)
      queueRecord("session", active.id, { ...active.data, status: "archived" });
    const id = "session:" + uid();
    queueRecord("session", id, {
      movieId,
      status: "planned",
      createdAt: new Date().toISOString(),
      watchedOn: null,
      revealedAt: null,
      legacyNotes: "",
    });
    $$("dialog[open]").forEach((d) => closeDialog(d));
    location.hash = "sessao/" + id;
    render();
  };
  if (active && active.data.movieId !== movieId)
    confirm(
      "Trocar o filme escolhido?",
      "A escolha anterior fica no arquivo. Nenhuma resenha será apagada.",
      create,
      "Trocar filme",
    );
  else if (active && active.data.movieId === movieId) {
    location.hash = "sessao/" + active.id;
    $$("dialog[open]").forEach((d) => closeDialog(d));
    render();
  } else create();
}
function showMovie(id) {
  const m = byId.get(id);
  if (!m) return;
  const offers = m.watch_providers || [];
  const fetched =
    offers
      .map((p) => p.fetched_at)
      .filter(Boolean)
      .sort()
      .reverse()[0] ||
    m.availability?.checked_at ||
    m.availability?.fetched_at;
  $("#movie-content").innerHTML =
    `<div class="movie-detail-top"><img src="${poster(m)}" alt="Pôster de ${esc(m.title)}"><div><p class="eyebrow">FICHA DO FILME</p><h2>${esc(m.title)}</h2><div class="meta"><span>${m.release_year}</span><span>${minutes(m.runtime_minutes)}</span><span>${esc(m.genres.join(" · "))}</span></div><p class="fine">Direção: ${esc(m.directors.join(", "))}</p></div></div><p class="synopsis">${esc(m.synopsis)}</p><div class="actions"><button class="button primary" data-action="choose-movie" data-movie="${id}">${isWatched(id) ? "Assistir novamente" : "Escolher para a sessão"}</button>${m.trailer_url ? `<a class="button secondary" href="${safeUrl(m.trailer_url)}" target="_blank" rel="noopener noreferrer">Ver trailer</a>` : ""}</div><hr><h3>Onde assistir · Brasil</h3><p class="fine">${fetched ? "Consulta do catálogo em " + formatDate(fetched) + "." : "Data da consulta não informada."} Preços e disponibilidade podem ter mudado.</p><div class="offers">${[...new Map(offers.map((p) => [p.service + ":" + p.offer_type, p])).values()].map((p) => `<a href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.service)} · ${esc({ subscription: "assinatura", rent: "aluguel", buy: "compra", free: "grátis", ads: "com anúncios" }[p.offer_type] || p.offer_type)}</a>`).join("")}</div>${!offers.length ? '<p class="fine">Não há ofertas registradas. Isso não confirma indisponibilidade.</p>' : ""}`;
  openDialog("#movie-dialog");
}
function captureReview(sessionId, status) {
  const previous = reviewFor(sessionId)?.data;
  const input = $("#review-text");
  const rating = $("#review-rating");
  const data = {
    sessionId,
    comparisons: previous?.comparisons || [],
    profileId: profile,
    text: input?.value ?? previous?.text ?? "",
    rating: rating
      ? rating.value === ""
        ? null
        : Number(rating.value)
      : (previous?.rating ?? null),
    status: status || "draft",
    submittedAt: status === "submitted" ? new Date().toISOString() : null,
  };
  queueRecord("review", "review:" + sessionId + ":" + profile, data);
  return data;
}
function bindPage() {
  $$("[data-comparison]").forEach((element) =>
    element.addEventListener(
      element.tagName === "SELECT" ? "change" : "input",
      () => saveComparison(element),
    ),
  );
  $("#search")?.addEventListener("input", (event) => {
    search = event.target.value;
    const start = event.target.selectionStart;
    render();
    $("#search").focus();
    $("#search").setSelectionRange(start, start);
  });
  $("#genre")?.addEventListener("change", (e) => {
    genre = e.target.value;
    render();
  });
  $("#watched-filter")?.addEventListener("change", (e) => {
    watchedFilter = e.target.value;
    render();
  });
  $("#review-text")?.addEventListener("input", () => {
    const id = $("#review-text").dataset.session;
    captureReview(id, "draft");
  });
  $("#review-rating")?.addEventListener("change", () =>
    captureReview($("#review-text").dataset.session, "draft"),
  );
  $("#session-date")?.addEventListener("change", (e) => {
    const s = records.get(e.target.dataset.session);
    if (!e.target.value) return;
    queueRecord("session", s.id, { ...s.data, watchedOn: e.target.value });
  });
  const drawChange = () => {
    drawFilters = {
      duration: $("#draw-duration").value,
      genre: $("#draw-genre").value,
      rewatch: $("#draw-rewatch").checked,
      providers: $$("[name=draw-provider]:checked").map((e) => e.value),
    };
    updateCinemaPool();
  };
  for (const selector of [
    "#draw-duration",
    "#draw-genre",
    "#draw-rewatch",
    "[name=draw-provider]",
  ])
    $$(selector).forEach((e) => e.addEventListener("change", drawChange));
}
function reveal(id) {
  const s = records.get(id);
  const both = sessionReviews(id).every(isDone);
  confirm(
    "Revelar as opiniões?",
    both
      ? "As duas resenhas estão prontas. Vocês poderão ler e comparar agora."
      : "Uma das resenhas ainda não foi concluída. Ao continuar, os textos já escritos ficarão visíveis para os dois.",
    async () => {
      queueRecord("session", s.id, {
        ...s.data,
        revealedAt: new Date().toISOString(),
      });
      await flush();
      await refresh({ force: true });
      render();
    },
    "Revelar",
  );
}
const actions = {
  reload: () => location.reload(),
  retry: () => void refresh({ force: true }),
  "open-draw": openDraw,
  "close-draw": exitDraw,
  "cinema-sound": (el) => {
    const on = !storage.get("dois-ingressos:cinema-sound", false);
    storage.set("dois-ingressos:cinema-sound", on);
    el.textContent = on ? "Som ligado" : "Som desligado";
    el.setAttribute("aria-pressed", String(on));
    if (on) cinemaTone();
  },
  "cinema-fullscreen": () => {
    const p = $("#draw-panel");
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    else
      void p
        .requestFullscreen?.()
        .catch(() =>
          notice("Use a tela expandida do sorteio neste navegador."),
        );
  },
  "cinema-adjust": () => {
    finishDraw();
    $("#draw-panel").dataset.scene = "setup";
    $("#cinema-setup").hidden = false;
    $("#draw-result-area").innerHTML = "";
    $("#cinema-step").textContent = "01 / PREPARAR A SESSÃO";
    updateCinemaPool();
    $("#draw-duration").focus();
  },
  draw: startDraw,
  "skip-draw": finishDraw,
  "reset-draw": () => {
    finishDraw();
    if (drawPending)
      queueRecord("draw", drawPending.id, {
        ...drawPending.data,
        decision: "rejected",
      });
    rejected.clear();
    drawRound = uid();
    storage.set("dois-ingressos:draw-round", drawRound);
    drawFilters = { genre: "", duration: "", providers: [], rewatch: false };
    drawPending = null;
    exitDraw();
    render();
    openDraw();
  },
  "accept-draw": () => {
    if (!drawPending) return;
    const d = drawPending;
    planFilm(d.data.movieId, () => {
      queueRecord("draw", d.id, { ...d.data, decision: "accepted" });
      drawPending = null;
    });
  },
  "reject-draw": () => {
    if (drawPending) {
      rejected.add(drawPending.data.movieId);
      queueRecord("draw", drawPending.id, {
        ...drawPending.data,
        decision: "rejected",
      });
      drawPending = null;
      updateCinemaPool();
      $("#draw-result-area").innerHTML = "";
      startDraw();
    }
  },
  detail: (el) => showMovie(Number(el.dataset.movie)),
  "choose-movie": (el) => planFilm(Number(el.dataset.movie)),
  watched: (el) => {
    const s = records.get(el.dataset.session);
    queueRecord("session", s.id, {
      ...s.data,
      status: "watched",
      watchedOn: today(),
    });
    render();
  },
  "change-film": () => {
    location.hash = "filmes";
  },
  "new-choice": () => {
    location.hash = "filmes";
  },
  "restore-session": (el) => {
    const s = records.get(el.dataset.session);
    queueRecord("session", s.id, {
      ...s.data,
      status: s.data.watchedOn ? "watched" : "planned",
    });
    render();
  },
  "archive-session": (el) => {
    const s = records.get(el.dataset.session);
    confirm(
      "Arquivar esta sessão?",
      "Ela continuará no Nosso arquivo. Resenhas e anotações serão preservadas.",
      () => {
        queueRecord("session", s.id, { ...s.data, status: "archived" });
        location.hash = "arquivo";
        render();
      },
      "Arquivar",
    );
  },
  "submit-review": (el) => {
    if (!$("#review-text").value.trim() && $("#review-rating").value === "") {
      notice("Escreva algo ou escolha uma nota antes de concluir.");
      return;
    }
    captureReview(el.dataset.session, "submitted");
    void flush().then(() => render());
  },
  "skip-review": (el) => {
    captureReview(el.dataset.session, "skipped");
    render();
  },
  reveal: (el) => reveal(el.dataset.session),
  "edit-review": () => {
    $("#inline-editor").hidden = false;
    $("#inline-editor").scrollIntoView({
      behavior: reduced() ? "instant" : "smooth",
    });
    $("#review-text").focus();
  },
  "add-source": (el) => {
    sourceMovieId = Number(el.dataset.movie);
    $("#source-form").reset();
    openDialog("#source-dialog");
  },
  "clear-search": () => {
    search = "";
    genre = "";
    duration = "";
    watchedFilter = "all";
    render();
  },
};
document.addEventListener("click", (event) => {
  const close = event.target.closest("[data-close]");
  if (close) {
    closeDialog(close.closest("dialog"));
    return;
  }
  const button = event.target.closest("[data-action]");
  if (button) actions[button.dataset.action]?.(button);
  const filter = event.target.closest("[data-archive]");
  if (filter) {
    archiveFilter = filter.dataset.archive;
    render();
  }
});
$("#confirm-yes").addEventListener("click", () => {
  closeDialog($("#confirm-dialog"));
  confirmAction?.();
  confirmAction = null;
});
$("#profile-button").addEventListener("click", () => {
  const n = names();
  $("#profile-options").innerHTML = ["p1", "p2"]
    .map(
      (p) =>
        `<button class="profile-option ${p === profile ? "selected" : ""}" data-profile="${p}"><span class="avatar ${p === "p2" ? "alissa" : ""}">${esc(n[p].slice(0, 1))}</span><strong>${esc(n[p])}</strong>${p === profile ? '<span style="margin-left:auto">✓</span>' : ""}</button>`,
    )
    .join("");
  openDialog("#profile-dialog");
});
$("#profile-options").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-profile]");
  if (!button) return;
  profile = button.dataset.profile;
  storage.set("dois-ingressos:profile", profile);
  records = new Map();
  closeDialog($("#profile-dialog"));
  updateProfile();
  $("#main").innerHTML = '<div class="loading-state">Abrindo sua sessão…</div>';
  await refresh({ force: true });
  Object.keys(conflicts).forEach(showConflict);
});
$("#settings-button").addEventListener("click", () => {
  const form = $("#settings-form");
  form.elements.p1.value = names().p1;
  form.elements.p2.value = names().p2;
  form.elements.reduced.checked = storage.get("dois-ingressos:reduced", false);
  openDialog("#settings-dialog");
});
$("#settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.elements.p1.value.trim() || !form.elements.p2.value.trim()) {
    notice("Preencha os dois nomes.");
    return;
  }
  for (const p of ["p1", "p2"])
    queueRecord("profile", "profile:" + p, {
      profileId: p,
      name: form.elements[p].value.trim(),
    });
  storage.set("dois-ingressos:reduced", form.elements.reduced.checked);
  document.body.classList.toggle(
    "reduce-motion",
    form.elements.reduced.checked,
  );
  closeDialog($("#settings-dialog"));
  updateProfile();
  render();
});
$("#source-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  if (!String(data.url).startsWith("https://")) {
    notice("Use um endereço HTTPS da crítica.");
    return;
  }
  queueRecord("source", "source:" + uid(), { ...data, movieId: sourceMovieId });
  closeDialog($("#source-dialog"));
  render();
});
$("#export-button").addEventListener("click", () => {
  const blob = new Blob(
    [
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          profile,
          records: [...records.values()],
          pending,
        },
        null,
        2,
      ),
    ],
    { type: "application/json" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "dois-ingressos-dev-" + today() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  notice(
    "Cópia baixada. Rascunhos fechados do outro perfil não entram na exportação.",
  );
});
function resolveConflict(useLocal) {
  const c = conflicts[conflictId];
  if (!c) return;
  if (useLocal) {
    pending[conflictId] = {
      ...pending[conflictId],
      expectedRevision: c.remote?.revision || 0,
      mutationId: uid(),
    };
  } else {
    delete pending[conflictId];
    if (c.remote) records.set(conflictId, c.remote);
  }
  delete conflicts[conflictId];
  persistQueue();
  closeDialog($("#conflict-dialog"));
  conflictId = null;
  applyPending();
  render();
  void flush();
}
$("#conflict-dialog").addEventListener("cancel", (event) =>
  event.preventDefault(),
);
$("#conflict-local").addEventListener("click", () => resolveConflict(true));
$("#conflict-remote").addEventListener("click", () => resolveConflict(false));
window.addEventListener("hashchange", () => {
  if ($("#draw-panel")?.open) exitDraw();
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
});
window.addEventListener("online", () => {
  void flush();
  void refresh();
});
window.addEventListener("focus", () => void refresh());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    void flush();
    void refresh();
  }
});
window.addEventListener("beforeunload", (event) => {
  if (Object.keys(pending).length) {
    event.preventDefault();
    event.returnValue = "";
  }
});
setInterval(() => {
  if (!document.hidden) {
    void flush();
    void refresh();
  }
}, 8000);
async function boot() {
  document.body.classList.toggle(
    "reduce-motion",
    storage.get("dois-ingressos:reduced", false),
  );
  try {
    const response = await fetch("/api/catalog", { cache: "no-store" });
    if (!response.ok) throw Error("Catálogo indisponível.");
    movies = await response.json();
    if (!Array.isArray(movies) || !movies.length)
      throw Error("Catálogo vazio.");
    byId = new Map(movies.map((m) => [m.id, m]));
    try {
      const response = await fetch("/critic-sources.json");
      if (response.ok) curated = await response.json();
    } catch {}
    await refresh({ force: true });
    const recent = entries("draw")
      .filter((d) => d.data.decision === "pending")
      .sort((a, b) => b.data.createdAt.localeCompare(a.data.createdAt))[0];
    if (recent) {
      drawPending = recent;
      drawRound = recent.data.roundId || drawRound;
      storage.set("dois-ingressos:draw-round", drawRound);
    }
    rejected = new Set(
      entries("draw")
        .filter(
          (d) => d.data.roundId === drawRound && d.data.decision === "rejected",
        )
        .map((d) => d.data.movieId),
    );
    if (storage.get("dois-ingressos:cinema-open", false)) openDraw();
    void flush();
  } catch {
    syncLabel("Não foi possível carregar", "error");
    $("#main").innerHTML =
      '<div class="error-state"><h2>O catálogo não abriu.</h2><p>Confira a conexão e recarregue a página.</p><button class="button primary" data-action="reload">Tentar novamente</button></div>';
  }
}
boot();
