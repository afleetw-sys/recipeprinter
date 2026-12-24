"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import { ProBadge } from "@/components/ProBadge";
import { MenuSelect } from "@/components/MenuSelect";
import {
  DEFAULT_FONT_SCALE,
  FONT_SCALES,
  FONT_SCALE_LABELS,
  type FontScale,
} from "@/lib/fontScale";

/**
 * The cook's text size for every recipe page, picked from a list of words
 * (Smallest … Largest), never a percentage: nobody knows what 92% looks like.
 *
 * Normal is free; every other size is Pro on recipe cards. Like a Pro theme or
 * the 4×6 size, a free account can still pick and preview one: a crown by the
 * name marks it once picked, and only Print asks for Pro (`fontScaleLocked`).
 *
 * The settings panel's text size: a slider over the five steps, with the
 * step's name across from the heading. Steps, never a free value: every one
 * is measured by the layout harness.
 */
export function TextSizeControl({
  fontScale,
  setFontScale,
  crowned,
  compact,
}: {
  /** A name and a menu on one row, for the Sizes panel (see StepSizeControl). */
  compact?: boolean;
  fontScale: FontScale;
  setFontScale: (value: FontScale) => void;
  /** The size picked is Pro here. */
  crowned: boolean;
}) {
  return (
    <StepSizeControl
      label="Text size"
      steps={FONT_SCALES}
      labels={FONT_SCALE_LABELS}
      value={fontScale}
      defaultValue={DEFAULT_FONT_SCALE}
      onChange={setFontScale}
      crowned={crowned}
      proTooltip="This text size is Pro"
      compact={compact}
    />
  );
}

/**
 * A size picked from a few named steps: a slider over them, the step's name
 * across from the heading, and a crown by the heading when `crowned`. Text size and photo size share it, so the two read as one kind
 * of setting (Amelia, 2026-11-04: photo size was a dropdown).
 */
export function StepSizeControl<T extends number>({
  label,
  steps,
  labels,
  value,
  defaultValue,
  onChange,
  crowned,
  proTooltip,
  action,
  compact = false,
}: {
  label: string;
  /** A name and a menu of the steps on one row, like the part rows under it in
      the Sizes panel, rather than a slider across the panel. */
  compact?: boolean;
  /** A small control at the end of the label's row (Scale's "each
      part on its own" switch). */
  action?: ReactNode;
  steps: readonly T[];
  labels: Record<T, string>;
  value: T;
  defaultValue: T;
  onChange: (value: T) => void;
  /** What is picked is Pro here: a crown by the name. */
  crowned: boolean;
  proTooltip: string;
}) {
  const labelId = useId();
  const index = steps.indexOf(value);
  const position = index < 0 ? steps.indexOf(defaultValue) : index;
  const crown = crowned && <ProBadge variant="inline" tooltip={proTooltip} />;
  if (compact) {
    return (
      <div className="recipe-customize__part-row recipe-customize__step-row">
        <span className="recipe-setting-name">
          <span className="recipe-customize__part-label">{label}</span>
          {crown}
        </span>
        <MenuSelect<string>
          label={label}
          labelHidden
          placeholder={labels[defaultValue]}
          value={String(position)}
          options={steps.map((step, i) => ({
            value: String(i),
            label: labels[step],
          }))}
          onChange={(next) => onChange(steps[Number(next)] ?? defaultValue)}
        />
      </div>
    );
  }
  return (
    <div className="recipe-config-section recipe-config-section--text-size">
      <div className="recipe-text-size__head">
        <span className="recipe-setting-name">
          <span className="recipe-config-label" id={labelId}>
            {label}
          </span>
          {crown}
        </span>
        <span className="recipe-text-size__name">{labels[value]}</span>
        {action}
      </div>
      <div
        className="recipe-text-size__slider"
        style={{ "--fill": `${(position / (steps.length - 1)) * 100}%` } as CSSProperties}
      >
        <input
          type="range"
          min={0}
          max={steps.length - 1}
          step={1}
          value={position}
          aria-labelledby={labelId}
          aria-valuetext={labels[value]}
          onChange={(event) => onChange(steps[Number(event.target.value)] ?? defaultValue)}
        />
        <span className="recipe-text-size__ticks" aria-hidden>
          {steps.map((step, i) => (
            <span key={step} className={i === position ? "is-selected" : undefined} />
          ))}
        </span>
      </div>
    </div>
  );
}
