/**
 * Parça sözlükler — her alan kendi dosyasında yaşar.
 *
 * Neden: büyük sözlüğü tek dosyada büyütmek çakışma ve okunabilirlik sorunu
 * yaratıyor. Her parça `*Tr` + `*En` çifti olarak yazılır; `*En` tipi `*Tr`'den
 * türetildiği için eksik anahtar derleme zamanında yakalanır.
 *
 * Yeni metin eklerken: ilgili parça dosyasına TR ve EN anahtarını birlikte ekle.
 * Çeviri anahtarı çözümlemesi `t("namespace.key")` biçiminde düz çalışır.
 */
import { libraryTr, libraryEn } from "./library";
import { playerTr, playerEn } from "./player";
import { roomsTr, roomsEn } from "./rooms";
import type { PartShape } from "./shape";
import { publicTr, publicEn } from "./public";

/** Türkçe parça sözlükleri (üst düzey namespace'ler). */
export const partsTr = {
  ...libraryTr,
  ...playerTr,
  ...roomsTr,
  ...publicTr,
};

/** İngilizce parça sözlükleri — anahtar ağacı `partsTr` ile birebir aynı olmalı. */
export const partsEn: PartShape<typeof partsTr> = {
  ...libraryEn,
  ...playerEn,
  ...roomsEn,
  ...publicEn,
};
