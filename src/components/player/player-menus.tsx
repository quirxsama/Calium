"use client";
import { useT } from "@/i18n";
import {
  DefaultMenuRadioGroup,
  DefaultMenuSection,
} from "@vidstack/react/player/layouts/default";

type QualityOption = { label: string; value: string };

export function QualityMenuItem({
  options,
  value,
  onChange,
  disabled,
}: {
  options: QualityOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  if (options.length <= 1 || disabled) return null;
  return (
    <DefaultMenuSection label={t("watch.quality")}>
      <DefaultMenuRadioGroup value={value} options={options} onChange={onChange} />
    </DefaultMenuSection>
  );
}

export function AudioTrackMenuItem({
  options,
  value,
  onChange,
  disabled,
}: {
  options: QualityOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  if (options.length <= 1 || disabled) return null;
  return (
    <DefaultMenuSection label={t("watch.audioDub")}>
      <DefaultMenuRadioGroup value={value} options={options} onChange={onChange} />
    </DefaultMenuSection>
  );
}

export { CaptionStyleSubmenu } from "./caption-style-submenu";
