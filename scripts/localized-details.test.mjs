import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith("@/")) specifier = new URL("../src/" + specifier.slice(2), import.meta.url).href;
    try { return nextResolve(specifier, context); } catch (error) {
      if (!specifier.startsWith(".") && !specifier.startsWith("file:")) throw error;
      for (const suffix of [".ts", "/index.ts"]) {
        try { return nextResolve(specifier + suffix, context); } catch {}
      }
      throw error;
    }
  },
});

// Isolated test process. All upstream calls below use the mocked fetch.
process.env.ANIZIUM_WORKER_URL = "";
process.env.ANIZIUM_USER_SESSION = "fixture";
process.env.ANIZIUM_CF_CONTROL = "fixture";
process.env.TMDB_API_KEY = "fixture";
const { detailLocale } = await import("../src/lib/anizium/localized-details.ts");
const { GET: anime } = await import("../src/app/api/anizium/anime/[id]/route.ts");
const { GET: credits } = await import("../src/app/api/anizium/tmdb-credits/route.ts");
const original = {
  ID: "99", type: "series", name: "Kaynak", overview: "Özet", tmdb_id: "42",
  name_jp: "旅", genre: [{ ID: "62263", name: "Aksiyon" }],
  seasons: [
    { ID: "2", name: "Sezon 2", number: "2", episodes: [
      { ID: "a", number: 4, name: "Dört", overview: "Dördüncü", is_filler: 1 },
      { ID: "b", number: "1", name: "Bir", overview: "Birinci" },
      { ID: "c", number: 3, name: "Üç" },
      { ID: "d", name: "Ek" },
    ] },
    { ID: "1", name: "Sezon 1", number: 1, episodes: [] },
    { ID: "s", name: "Ekler", episodes: [] },
  ],
};

function fixture(t, details, responses = {}) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { hostname, pathname, searchParams } = new URL(url);
    if (hostname === "api.anizium.co") return Response.json({ success: true, data: details });
    calls.push([hostname, pathname, searchParams.get("language"), options.next.revalidate]);
    const response = responses[pathname];
    if (response instanceof Error) throw response;
    return response ? Response.json(response) : new Response(null, { status: 404 });
  });
  return calls;
}

const req = (query) => ({ nextUrl: new URL("https://example.org/?" + query) });
async function load(query) {
  const result = await anime(req(query), { params: Promise.resolve({ id: "99" }) });
  assert.equal(result.status, 200);
  return (await result.json()).data;
}

test("all mobile languages are bounded and regional variants remain distinct", () => {
  const codes = "ar bn bg hr cs nl en fr de el he hu id it pl pt-BR pt ro ru sk es ta tr uk ur nb ja vi zh zh-Hant".split(" ");
  const locales = codes.map(detailLocale);
  assert.ok(locales.every(Boolean));
  assert.equal(new Set(locales).size, codes.length);
  assert.equal(detailLocale("zh-Hant"), "zh-TW");
  assert.equal(detailLocale("pt_BR"), "pt-BR");
  assert.equal(detailLocale("pt"), "pt-PT");
  assert.equal(detailLocale("fr&key=bad"), undefined);
});

test("legacy, Turkish and unsupported requests preserve original fields and skip translation", async (t) => {
  const calls = fixture(t, original);
  const legacy = await load("");
  assert.deepEqual(await load("language=tr"), legacy);
  assert.deepEqual(await load("language=bogus"), legacy);
  assert.equal(legacy.name, "Kaynak");
  assert.deepEqual(calls, []);
});

test("route merges by number, keeps playback IDs, filler and existing text during partial failures", async (t) => {
  const calls = fixture(t, original, {
    "/3/tv/42": { id: 42, name: "Le voyage", overview: "Voyage", status: "Ended", genres: [{ name: "Drame" }] },
    "/3/tv/42/external_ids": { imdb_id: "tt1234567" },
    "/3/tv/42/season/1": new Error("timeout"),
    "/3/tv/42/season/2": { season_number: 2, name: "Saison 2", episodes: [
      { episode_number: 1, season_number: 2, name: "Épisode 1", overview: "Départ" },
      { episode_number: 3, season_number: 1, name: "Wrong season" },
      null,
      { episode_number: 4, season_number: 2, name: "Quatre", overview: "  " },
    ] },
  });
  const data = await load("externalIds=1&language=fr");
  assert.equal(data.imdb_id, "tt1234567");
  assert.equal(data.name, "Le voyage");
  assert.equal(data.localized_title, true);
  assert.equal(data.overview, "Voyage");
  assert.equal(data.status, "Ended");
  assert.deepEqual(data.genre, original.genre);
  assert.deepEqual(data.localized_genres, ["Drame"]);
  assert.deepEqual(data.seasons.map(s => s.name), ["Saison 2", "Sezon 1", "Ekler"]);
  const episodes = data.seasons[0].episodes;
  assert.deepEqual(episodes.map(e => e.ID), ["a", "b", "c", "d"]);
  assert.deepEqual(episodes.map(e => e.name), ["Quatre", "Bir", "Üç", "Ek"]);
  assert.equal(episodes[0].overview, "Dördüncü");
  assert.equal(episodes[0].filler, true);
  assert.equal(episodes[1].overview, "Départ");
  assert.equal(calls.length, 4);
  assert.ok(calls.every(([host, path, lang, ttl]) => host === "api.themoviedb.org" &&
    (path.endsWith("external_ids") || lang === "fr-FR") && ttl > 0));
});

test("summary loads no seasons and English genres use the Calium dictionary", async (t) => {
  const calls = fixture(t, original, { "/3/tv/42": { id: 42, name: "Journey", overview: null } });
  const data = await load("language=en&summary=1");
  assert.equal(data.name, "Journey");
  assert.equal(data.overview, "Özet");
  assert.deepEqual(data.localized_genres, ["Action"]);
  assert.deepEqual(data.seasons, []);
  assert.equal(calls.length, 1);
});

test("missing TMDB id uses native Japanese title and preserves descriptions", async (t) => {
  const calls = fixture(t, { ...original, tmdb_id: null });
  const data = await load("language=ja");
  assert.equal(data.name, "旅");
  assert.equal(data.overview, "Özet");
  assert.deepEqual(calls, []);
});

test("film and its single playback item use movie translations and movie credits", async (t) => {
  const calls = fixture(t, { ...original, type: "film", seasons: [
    { ID: "1", name: "Film", episodes: [{ ID: "play", name: "Film" }] },
  ] }, {
    "/3/movie/42": { id: 42, title: "Viagem", overview: "Um filme" },
    "/3/movie/42/credits": { cast: [] },
  });
  const movie = await load("language=pt-BR");
  assert.equal(movie.name, "Viagem");
  assert.equal(movie.seasons[0].episodes[0].name, "Viagem");
  assert.equal(movie.seasons[0].episodes[0].overview, "Um filme");
  assert.equal((await credits(req("tmdb_id=42&language=pt-BR&type=movie"))).status, 200);
  assert.deepEqual(calls.map(c => c.slice(1, 3)), [["/3/movie/42", "pt-BR"], ["/3/movie/42/credits", "pt-BR"]]);
});

test("numbered source labels can match specials without using the list position", async (t) => {
  const calls = fixture(t, { ...original, seasons: [
    { ID: "specials", name: "0. Sezon", episodes: [
      { ID: "x", name: "Özel" }, { ID: "y", name: "7. Bölüm" }, { ID: "z", name: "Bölüm 2" },
    ] },
  ] }, {
    "/3/tv/42/season/0": { season_number: 0, episodes: [
      { episode_number: 1, season_number: 0, name: "Wrong" },
      { episode_number: 2, season_number: 0, name: "Deux" },
      { episode_number: 7, season_number: 0, name: "Sept" },
    ] },
  });
  const data = await load("language=fr");
  assert.equal(data.name, original.name);
  assert.deepEqual(data.seasons[0].episodes.map(e => e.name), ["Özel", "Sept", "Deux"]);
  assert.equal(calls.length, 2);
});

test("no TMDB key leaves source details available", async (t) => {
  delete process.env.TMDB_API_KEY;
  t.after(() => { process.env.TMDB_API_KEY = "fixture"; });
  const calls = fixture(t, original);
  assert.deepEqual(await load("language=de"), await load(""));
  assert.deepEqual(calls, []);
});
