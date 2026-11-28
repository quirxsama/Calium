import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); } catch (error) {
      if (!specifier.startsWith(".")) throw error;
      for (const suffix of [".ts", "/index.ts"]) {
        try { return nextResolve(`${specifier}${suffix}`, context); } catch {}
      }
      throw error;
    }
  },
});

const { readLocaleCookie, writeLocaleCookie, subscribeLocale } = await import("../src/i18n/locale-store.ts");
const { createTranslator, createTypeFormatter, interpolate } = await import("../src/i18n/translate.ts");
const { messages } = await import("../src/i18n/messages/index.ts");
const { genreKey, translateGenre } = await import("../src/i18n/genres.ts");
const { GENRES } = await import("../src/lib/anizium/constants.ts");

test("locale cookie tolerates missing, unsupported and malformed values", (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  const document = { cookie: "" };
  Object.defineProperty(globalThis, "document", { configurable: true, value: document });
  t.after(() => descriptor ? Object.defineProperty(globalThis, "document", descriptor) : delete globalThis.document);
  for (const cookie of ["", "other=en", "calium_locale=fr", "calium_locale=%E0%A4%A"]) {
    document.cookie = cookie;
    assert.equal(readLocaleCookie(), null);
  }
  document.cookie = "other=x;calium_locale=en";
  assert.equal(readLocaleCookie(), "en");
  document.cookie = "calium_locale=tr; other=x";
  assert.equal(readLocaleCookie(), "tr");
});

test("locale updates notify subscribers and unsubscribe cleanly", (t) => {
  const saved = ["document", "window"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  const document = { cookie: "" };
  Object.defineProperty(globalThis, "document", { configurable: true, value: document });
  Object.defineProperty(globalThis, "window", { configurable: true, value: new EventTarget() });
  t.after(() => saved.forEach(([key, descriptor]) => descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key]));
  const observed = [];
  const unsubscribe = subscribeLocale(() => observed.push(readLocaleCookie()));
  writeLocaleCookie("en");
  assert.deepEqual(observed, ["en"]);
  assert.match(document.cookie, /path=\//i);
  assert.match(document.cookie, /samesite=lax/i);
  unsubscribe();
  writeLocaleCookie("tr");
  assert.deepEqual(observed, ["en"]);
});

test("translations format values, unknown keys and anime types", () => {
  const en = createTranslator("en");
  const tr = createTranslator("tr");
  assert.equal(en("common.save"), "Save");
  assert.equal(tr("common.save"), "Kaydet");
  assert.equal(en("common.pageOf", { page: 2, total: 5 }), "Page 2 of 5");
  assert.equal(en("missing.test.key"), "missing.test.key");
  assert.equal(interpolate("Hello {name} {missing}", { name: "Ada" }), "Hello Ada {missing}");
  const format = createTypeFormatter(en);
  assert.equal(format(" TV "), "Series");
  assert.equal(format("movie"), "Movie");
  assert.equal(format("custom"), "custom");
});

test("genre names follow the active locale and keep unknown genres", () => {
  const en = createTranslator("en");
  const tr = createTranslator("tr");
  const action = GENRES.find((genre) => genre.slug === "aksiyon");
  assert.equal(translateGenre(en, action), "Action");
  assert.equal(translateGenre(tr, action), "Aksiyon");
  assert.equal(genreKey("aksiyon"), "genres.aksiyon");
  assert.equal(translateGenre(en, { slug: "custom-genre", name: "Özel Tür" }), "Özel Tür");
  for (const genre of GENRES) {
    assert.notEqual(en(genreKey(genre.slug)), genreKey(genre.slug), genre.slug);
  }
});

test("missing English entries fall back to Turkish", () => {
  const t = createTranslator("en", { common: { save: "Save fixture" } });
  assert.equal(t("common.save"), "Save fixture");
  assert.equal(t("common.cancel"), "İptal");
});

test("TR and EN dictionaries have matching keys and interpolation variables", () => {
  function flatten(value, prefix = "", result = {}) {
    for (const [key, child] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof child === "string") result[path] = child;
      else flatten(child, path, result);
    }
    return result;
  }
  const tr = flatten(messages.tr);
  const en = flatten(messages.en);
  assert.deepEqual(Object.keys(en).sort(), Object.keys(tr).sort());
  for (const key of Object.keys(tr)) {
    const tokens = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    assert.deepEqual(tokens(en[key]), tokens(tr[key]), key);
    assert.ok(en[key].trim(), key);
  }
});
