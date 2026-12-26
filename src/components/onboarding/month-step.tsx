import type { Ref } from "react";
import { NativeSelect } from "@/components/planning/form/native-select";
import { ChoiceChips } from "@/components/planning/form/pickers";
import { Label } from "@/components/ui/label";
import { monthStrip, periodExample, periodRange } from "./model";
import { PlumbWeight } from "./plumb-line";
import { StepTitle } from "./step-title";

export const START_DAYS = ["1", "5", "10", "15", "20"] as const;
export const OTHER_DAY = "outro";

/** 1–28: later days would not exist in every month. */
const ALL_DAYS = Array.from({ length: 28 }, (_, index) => index + 1);

const percent = (share: number) => `${share * 100}%`;

/** Two months side by side; the financial month painted from the chosen day. */
export function MonthStage({
  month,
  startDay,
}: {
  month: string;
  startDay: number;
}) {
  const strip = monthStrip(month, startDay);
  const move =
    "transition-transform duration-(--onb-strip-ms) ease-standard motion-reduce:transition-none";
  return (
    <div className="flex w-full flex-1 flex-col items-center justify-center lg:-mt-8">
      <div className="flex w-full max-w-[22rem] flex-col gap-2 px-2 lg:max-w-[26rem] lg:flex-1">
        {/* From lg the weight hangs from the top of the stage, on the day. */}
        <div className="relative h-14 lg:h-auto lg:flex-1">
          <div
            className={`absolute inset-0 ${move}`}
            style={{ transform: `translateX(${percent(strip.offset)})` }}
          >
            <span className="absolute inset-y-0 left-0 flex -translate-x-1/2 flex-col items-center justify-end">
              <span className="hidden w-0.5 flex-1 bg-primary lg:mb-1 lg:block" />
              <span className="text-title-3 text-fg tabular-nums">
                {startDay}
              </span>
              <PlumbWeight className="h-7.5 w-6" />
            </span>
          </div>
        </div>
        <div className="relative h-3 overflow-hidden rounded-full bg-surface-3">
          <div
            className={`h-full w-full origin-left bg-primary ${move}`}
            style={{
              transform: `translateX(${percent(strip.offset)}) scaleX(${strip.length})`,
            }}
          />
          <span
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-surface"
            style={{ left: percent(strip.firstDays) }}
          />
        </div>
        <div className="relative flex justify-between whitespace-nowrap text-caption font-semibold text-fg-2">
          <span
            className="@max-tight:w-auto!"
            style={{ width: percent(strip.firstDays) }}
          >
            {strip.firstLabel}
          </span>
          <span className="min-w-0 flex-1 pl-1 @max-tight:flex-none">
            {strip.secondLabel}
          </span>
        </div>
        <p className="hidden flex-1 pt-10 text-center text-title-1 text-fg tabular-nums lg:block">
          {periodRange(month, startDay)}
        </p>
      </div>
    </div>
  );
}

export function MonthContent({
  ids,
  choice,
  otherDay,
  startDay,
  month,
  onChoice,
  onOtherDay,
  titleRef,
}: {
  ids: { start: string; other: string };
  choice: string;
  otherDay: number;
  startDay: number;
  month: string;
  onChoice: (choice: string) => void;
  onOtherDay: (day: number) => void;
  titleRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <>
      <StepTitle
        titleRef={titleRef}
        title="Seu mês"
        text="Use o dia em que costuma receber o salário: orçamentos e relatórios contam o mês a partir dele."
      />
      <div className="@container flex flex-col gap-3">
        <span id={ids.start} className="text-callout font-semibold text-fg">
          Seu mês financeiro começa no dia
        </span>
        <ChoiceChips
          options={[
            ...START_DAYS.map((day) => ({ value: day, label: day })),
            { value: OTHER_DAY, label: "Outro" },
          ]}
          value={choice}
          onChange={onChoice}
          label="Dia de início do mês"
          labelledBy={ids.start}
          layout="grid"
          className="@max-tight:grid-flow-row @max-tight:grid-cols-3"
        />
        {choice === OTHER_DAY ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={ids.other}>Dia</Label>
            <NativeSelect
              id={ids.other}
              value={String(otherDay)}
              onChange={(event) => onOtherDay(Number(event.target.value))}
            >
              {ALL_DAYS.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <p className="text-caption text-fg-3">
          {periodExample(month, startDay)}
        </p>
      </div>
    </>
  );
}
