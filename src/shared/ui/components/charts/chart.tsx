import type { Child } from "../../tribute/types";
import { Empty } from "../feedback/empty";
import { Accordion } from "../layout/accordion";
import { Table } from "../layout/table";
import { Icon } from "../primitives/icon";
import {
  fullNumber,
  isAlone,
  isTight,
  linePath,
  scaleOf,
  shortNumber,
  shownLabels,
  showsZero,
  type ChartFormat,
  type ChartPoint,
  type Mark,
} from "./chart-scale";

export interface ChartProps {
  type?: "line" | "bars";
  points: ChartPoint[];
  label?: string;
  format?: ChartFormat;
  empty?: Child;
  class?: string;
  "aria-label"?: string;
}

const CHART_CLASS = "degoog-chart";

const _Line = ({ marks }: { marks: Mark[] }): JSX.Element => (
  <svg
    viewBox={`0 0 ${marks.length} 100`}
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <path d={linePath(marks)} />
  </svg>
);

const _AxisLabels = ({ marks }: { marks: Mark[] }): JSX.Element => {
  return (
    <div
      class={
        isTight(marks)
          ? "degoog-chart-labels degoog-chart-labels--tight"
          : "degoog-chart-labels"
      }
      aria-hidden="true"
    >
      {shownLabels(marks).map((i) => (
        <span
          style={`--x: ${(i + 0.5) / marks.length}`}
          data-last={i === marks.length - 1}
        >
          {marks[i].label}
        </span>
      ))}
    </div>
  );
};

export const Chart = ({
  type = "line",
  points,
  label,
  format,
  empty,
  class: extra,
  "aria-label": spoken = label,
}: ChartProps): JSX.Element | null => {
  const isBars = type === "bars";
  const scale = scaleOf(points, isBars);
  if (!scale) return empty ? <Empty>{empty}</Empty> : null;
  const { marks, low, high, zero } = scale;
  const say = format ?? fullNumber;
  const axis = format ?? shortNumber;
  const base = `${CHART_CLASS} ${CHART_CLASS}--${isBars ? "bars" : "line"}`;
  const first = marks.findIndex(({ value }) => value !== null);
  return (
    <figure class={extra ? `${base} ${extra}` : base} aria-label={spoken}>
      {label ? (
        <figcaption key="label" aria-hidden="true">
          {label}
        </figcaption>
      ) : null}
      <div
        key="plot"
        class="degoog-chart-plot"
        dir="ltr"
        style={`--count: ${marks.length}; --zero: ${zero / 100}`}
      >
        <div class="degoog-chart-ends" aria-hidden="true">
          <span>{axis(high)}</span>
          {low === high ? null : <span key="low">{axis(low)}</span>}
          {showsZero(scale) ? (
            <span key="zero" class="degoog-chart-zero">
              {axis(0)}
            </span>
          ) : null}
        </div>
        <div class="degoog-chart-area">
          {isBars ? null : <_Line key="line" marks={marks} />}
          <ol key="points">
            {marks.map(({ label: name, value, y }, i) =>
              value === null ? (
                <li class="degoog-chart-gap" aria-hidden="true"></li>
              ) : (
                <li
                  tabindex={i === first ? "0" : "-1"}
                  style={`--x: ${(i + 0.5) / marks.length}; --y: ${y}%`}
                  data-alone={!isBars && isAlone(marks, i)}
                  data-below={isBars && value < 0}
                >
                  <span>
                    <b>{say(value)}</b> {name}
                  </span>
                </li>
              ),
            )}
          </ol>
        </div>
        <_AxisLabels marks={marks} />
      </div>
      <noscript key="numbers">
        <Accordion
          title={
            <span>
              <Icon name="table" hidden={true} /> {spoken}
            </span>
          }
        >
          <Table
            label={spoken}
            columns={["", { label: spoken, align: "end" }]}
            rows={marks.flatMap(({ label: name, value }) =>
              value === null ? [] : [[name, say(value)]],
            )}
          />
        </Accordion>
      </noscript>
    </figure>
  );
};
