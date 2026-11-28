"use client";
import { useMemo } from "react";
import { Menu } from "@vidstack/react";
import {
  DefaultMenuButton,
  DefaultMenuRadioGroup,
  DefaultMenuSection,
} from "@vidstack/react/player/layouts/default";
import {
  FONT_FAMILY_LABELS,
  type CaptionBackground,
  type CaptionFontFamily,
  type CaptionOutline,
  type CaptionSettings,
} from "@/lib/storage/caption-settings";
import { useT, type TFunction } from "@/i18n";

const FONT_OPTIONS: { label: string; value: CaptionFontFamily }[] = [
  { label: FONT_FAMILY_LABELS.archia, value: "archia" },
  { label: FONT_FAMILY_LABELS["noto-sans"], value: "noto-sans" },
  { label: FONT_FAMILY_LABELS.inter, value: "inter" },
  { label: FONT_FAMILY_LABELS.nunito, value: "nunito" },
  { label: FONT_FAMILY_LABELS.system, value: "system" },
];

const buildOutlineOptions = (t: TFunction): { label: string; value: CaptionOutline }[] => [
  { label: t("captions.none"), value: "none" },
  { label: t("captions.thin"), value: "thin" },
  { label: t("captions.medium"), value: "medium" },
  { label: t("captions.thick"), value: "thick" },
];

const buildBackgroundOptions = (t: TFunction): { label: string; value: CaptionBackground }[] => [
  { label: t("captions.none"), value: "none" },
  { label: t("captions.lighter"), value: "dim" },
  { label: t("captions.solid"), value: "solid" },
];

const buildColorOptions = (t: TFunction): { label: string; value: string }[] => [
  { label: t("captions.white"), value: "#ffffff" },
  { label: t("captions.yellow"), value: "#ffe14d" },
  { label: t("captions.orange"), value: "#ffa94d" },
  { label: t("captions.red"), value: "#ff6b6b" },
  { label: t("captions.green"), value: "#7bd88f" },
  { label: t("captions.cyan"), value: "#7ad6ff" },
];

export function CaptionStyleSubmenu({
  settings,
  onUpdate,
  onReset,
}: {
  settings: CaptionSettings;
  onUpdate: (patch: Partial<CaptionSettings>) => void;
  onReset: () => void;
}) {
  const t = useT();
  const sizePct = Math.round(settings.fontSizeScale * 100);
  const currentFontLabel = settings.fontFamily === "system" ? t("captions.systemFont") : FONT_FAMILY_LABELS[settings.fontFamily];
  const fontOptions = useMemo(() => FONT_OPTIONS.map((option) => option.value === "system" ? { ...option, label: t("captions.systemFont") } : option), [t]);
  const outlineOptions = useMemo(() => buildOutlineOptions(t), [t]);
  const backgroundOptions = useMemo(() => buildBackgroundOptions(t), [t]);
  const colorOptions = useMemo(() => buildColorOptions(t), [t]);

  return (
    <Menu.Root className="vds-caption-style-menu vds-menu">
      <DefaultMenuButton label={t("captions.styleButton")} hint={currentFontLabel} />
      <Menu.Items className="vds-menu-items">
        <DefaultMenuSection label={t("captions.font")}>
          <DefaultMenuRadioGroup
            value={settings.fontFamily}
            options={fontOptions}
            onChange={(v: string) => onUpdate({ fontFamily: v as CaptionFontFamily })}
          />
        </DefaultMenuSection>

        <DefaultMenuSection label={t("captions.sizeCompact", { percent: sizePct })}>
          <div className="anizium-player-settings-row">
            <input
              type="range"
              min={0.8}
              max={2}
              step={0.05}
              value={settings.fontSizeScale}
              onChange={(e) => onUpdate({ fontSizeScale: Number(e.target.value) })}
              aria-label={t("captions.sizeAria")}
            />
          </div>
        </DefaultMenuSection>

        <DefaultMenuSection label={t("captions.color")}>
          <DefaultMenuRadioGroup
            value={settings.textColor}
            options={colorOptions}
            onChange={(v: string) => onUpdate({ textColor: v })}
          />
        </DefaultMenuSection>

        <DefaultMenuSection label={t("captions.outline")}>
          <DefaultMenuRadioGroup
            value={settings.outline}
            options={outlineOptions}
            onChange={(v: string) => onUpdate({ outline: v as CaptionOutline })}
          />
        </DefaultMenuSection>

        <DefaultMenuSection label={t("captions.background")}>
          <DefaultMenuRadioGroup
            value={settings.background}
            options={backgroundOptions}
            onChange={(v: string) => onUpdate({ background: v as CaptionBackground })}
          />
        </DefaultMenuSection>

        <DefaultMenuSection>
          <label className="anizium-player-settings-row cursor-pointer">
            <span>{t("captions.shadow")}</span>
            <input
              type="checkbox"
              checked={settings.shadow}
              onChange={(e) => onUpdate({ shadow: e.target.checked })}
              aria-label={t("captions.shadow")}
            />
          </label>
        </DefaultMenuSection>

        <DefaultMenuSection>
          <button
            type="button"
            onClick={onReset}
            className="w-full rounded-md px-3 py-2 text-xs font-medium bg-white/10 hover:bg-white/20 text-white transition"
          >
            {t("captions.reset")}
          </button>
        </DefaultMenuSection>
      </Menu.Items>
    </Menu.Root>
  );
}
