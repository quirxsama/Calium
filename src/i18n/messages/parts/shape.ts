/**
 * Sözlük şekli yardımcı tipi.
 *
 * `as const` ile yazılmış Türkçe sözlüğün birebir aynı anahtar ağacına sahip,
 * ama değerleri serbest `string` olan İngilizce karşılığını türetir. Böylece
 * eksik anahtar derlemede hata verir, çeviri metni ise literal tipe takılmaz.
 */
export type PartShape<T> = {
  [K in keyof T]: T[K] extends string ? string : PartShape<T[K]>;
};
