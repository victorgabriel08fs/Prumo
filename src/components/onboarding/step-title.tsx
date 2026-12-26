import type { Ref } from "react";

/** The step's heading; it takes the focus when the step changes. */
export function StepTitle({
  title,
  text,
  titleRef,
}: {
  title: string;
  text: string;
  titleRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h1
        ref={titleRef}
        tabIndex={-1}
        className="text-title-1 text-fg text-balance outline-none"
      >
        {title}
      </h1>
      <p className="text-body text-fg-2 text-pretty">{text}</p>
    </div>
  );
}
