export type RitualType = "profile" | "session" | "review" | "draw" | "source";
export type RitualRecord = {
  id: string;
  type: RitualType;
  data: Record<string, any>;
};
export type StoredRecord = RitualRecord & {
  revision: number;
  updatedAt: string;
};
export const PROFILE_IDS = ["p1", "p2"];
const id = (value: unknown) =>
  typeof value === "string" && /^[\w:-]{1,140}$/.test(value);
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.length <= max;
const date = (value: unknown) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + "T12:00:00Z")) &&
  new Date(value + "T12:00:00Z").toISOString().slice(0, 10) === value;
const instant = (value: unknown) =>
  value === null ||
  (typeof value === "string" &&
    value.length <= 40 &&
    Number.isFinite(Date.parse(value)));
const validHttps = (value: unknown) => {
  try {
    const url = new URL(String(value));
    return (
      typeof value === "string" &&
      value.length <= 2000 &&
      url.protocol === "https:" &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
};
export function validateRecord(
  input: any,
  movies: Set<number>,
  actor: string,
): RitualRecord {
  if (!PROFILE_IDS.includes(actor) || !input || !id(input.id) || !input.data)
    throw Error("Registro inválido.");
  const d = input.data;
  switch (input.type) {
    case "profile":
      if (
        input.id !== "profile:" + d.profileId ||
        !PROFILE_IDS.includes(d.profileId) ||
        !text(d.name, 32) ||
        !d.name.trim()
      )
        throw Error("Nome inválido.");
      return {
        id: input.id,
        type: input.type,
        data: { profileId: d.profileId, name: d.name.trim() },
      };
    case "session":
      if (
        !movies.has(d.movieId) ||
        !["planned", "watched", "archived"].includes(d.status) ||
        !instant(d.createdAt) ||
        !d.createdAt ||
        !(d.watchedOn === null || date(d.watchedOn)) ||
        !instant(d.revealedAt) ||
        !text(d.legacyNotes || "", 12000) ||
        (d.status === "watched" && !d.watchedOn)
      )
        throw Error("Sessão inválida.");
      return {
        id: input.id,
        type: input.type,
        data: {
          movieId: d.movieId,
          status: d.status,
          createdAt: d.createdAt,
          watchedOn: d.watchedOn,
          revealedAt: d.revealedAt,
          legacyNotes: d.legacyNotes || "",
        },
      };
    case "review":
      if (
        d.profileId !== actor ||
        !id(d.sessionId) ||
        input.id !== "review:" + d.sessionId + ":" + actor ||
        !text(d.text, 12000) ||
        !(
          d.rating === null ||
          (typeof d.rating === "number" &&
            d.rating >= 0 &&
            d.rating <= 5 &&
            Number.isInteger(d.rating * 2))
        ) ||
        !["draft", "submitted", "skipped"].includes(d.status) ||
        !instant(d.submittedAt) ||
        (d.comparisons !== undefined &&
          (!Array.isArray(d.comparisons) ||
            d.comparisons.length > 20 ||
            d.comparisons.some(
              (c: any) =>
                !validHttps(c.url) ||
                !["", "agree", "disagree", "adds"].includes(c.stance) ||
                !text(c.note, 800),
            ) ||
            new Set(d.comparisons.map((c: any) => c.url)).size !==
              d.comparisons.length)) ||
        (d.status === "submitted" && !d.text.trim() && d.rating === null)
      )
        throw Error("Resenha inválida.");
      return {
        id: input.id,
        type: input.type,
        data: {
          sessionId: d.sessionId,
          profileId: actor,
          text: d.text,
          rating: d.rating,
          status: d.status,
          submittedAt: d.submittedAt,
          comparisons: (d.comparisons || []).map((c: any) => ({
            url: c.url,
            stance: c.stance,
            note: c.note,
          })),
        },
      };
    case "draw":
      if (
        !movies.has(d.movieId) ||
        !["pending", "accepted", "rejected"].includes(d.decision) ||
        !instant(d.createdAt) ||
        !d.createdAt ||
        !Array.isArray(d.candidates) ||
        !d.candidates.length ||
        d.candidates.length > movies.size ||
        !d.candidates.every((n: number) => movies.has(n)) ||
        !d.candidates.includes(d.movieId)
      )
        throw Error("Sorteio inválido.");
      return {
        id: input.id,
        type: input.type,
        data: {
          movieId: d.movieId,
          decision: d.decision,
          roundId:
            typeof d.roundId === "string" && id(d.roundId)
              ? d.roundId
              : "legacy",
          createdAt: d.createdAt,
          candidates: [...new Set(d.candidates)],
          filters: {
            genre: String(d.filters?.genre || "").slice(0, 100),
            duration: String(d.filters?.duration || "").slice(0, 10),
            providers: Array.isArray(d.filters?.providers)
              ? d.filters.providers
                  .filter((x: unknown) => typeof x === "string")
                  .slice(0, 20)
              : [],
            rewatch: !!d.filters?.rewatch,
          },
        },
      };
    case "source": {
      let url: URL;
      try {
        url = new URL(d.url);
      } catch {
        throw Error("Link inválido.");
      }
      if (
        !movies.has(d.movieId) ||
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        d.url.length > 2000 ||
        !text(d.author, 120) ||
        !text(d.publication, 120) ||
        !d.author.trim() ||
        !d.publication.trim() ||
        !text(d.argument, 1600) ||
        !text(d.theme, 80) ||
        !(d.date === "" || date(d.date)) ||
        !text(d.language, 40)
      )
        throw Error("Fonte inválida.");
      return {
        id: input.id,
        type: input.type,
        data: {
          movieId: d.movieId,
          url: url.href,
          author: d.author.trim(),
          publication: d.publication.trim(),
          argument: d.argument,
          theme: d.theme,
          date: d.date,
          language: d.language,
        },
      };
    }
    default:
      throw Error("Tipo de registro inválido.");
  }
}

export function visibleRecords(
  records: StoredRecord[],
  actor: string,
): StoredRecord[] {
  const revealed = new Set(
    records
      .filter((r) => r.type === "session" && r.data.revealedAt)
      .map((r) => r.id),
  );
  return records.map((r) =>
    r.type === "review" &&
    r.data.profileId !== actor &&
    !revealed.has(r.data.sessionId)
      ? {
          ...r,
          data: {
            sessionId: r.data.sessionId,
            profileId: r.data.profileId,
            status: r.data.status,
            hidden: true,
          },
        }
      : r,
  );
}

export function migrateLegacy(legacy: any): RitualRecord[] {
  const sessions: RitualRecord[] = (
    Array.isArray(legacy?.sessions) ? legacy.sessions : []
  ).map((s: any) => ({
    id: "legacy:" + s.id,
    type: "session",
    data: {
      movieId: s.movieId,
      status: s.undoneAt ? "archived" : "watched",
      createdAt: s.createdAt,
      watchedOn: s.watchedOn,
      revealedAt: null,
      legacyNotes: s.notes || "",
    },
  }));
  const draws: RitualRecord[] = (
    Array.isArray(legacy?.draws) ? legacy.draws : []
  ).map((d: any) => ({
    id: "legacy-draw:" + d.id,
    type: "draw",
    data: {
      movieId: d.movieId,
      decision: d.decision,
      createdAt: d.createdAt,
      candidates: d.eligibleMovieIds,
      filters: {
        ...d.filters,
        providers:
          d.filters?.providers ||
          (d.filters?.provider ? [d.filters.provider] : []),
      },
    },
  }));
  if (legacy?.nextMovieId)
    sessions.push({
      id: "legacy:next:" + legacy.nextMovieId,
      type: "session",
      data: {
        movieId: legacy.nextMovieId,
        status: "planned",
        createdAt: new Date().toISOString(),
        watchedOn: null,
        revealedAt: null,
        legacyNotes: "",
      },
    });
  return [...sessions, ...draws];
}
