"use client";

import { Button } from "@/components/ui/Button";
import type { EmailBlock } from "@/lib/email-templates";
import {
  EMAIL_STARTER_DESIGNS_COPY,
  type EmailStarterDesign,
} from "@/lib/email-starter-designs";

function PreviewBlock({ block }: { block: EmailBlock }) {
  if (block.type === "heading") {
    return <div data-starter-block="heading" className="h-2 w-3/4 rounded-control bg-ink/70" />;
  }
  if (block.type === "text") {
    return (
      <div data-starter-block="text" className="w-full space-y-1">
        <div className="h-1.5 w-full rounded-control bg-muted/30" />
        <div className="h-1.5 w-5/6 rounded-control bg-muted/30" />
      </div>
    );
  }
  if (block.type === "button") {
    return <div data-starter-block="button" className="h-3.5 w-20 rounded-control bg-accent" />;
  }
  if (block.type === "logo") {
    return <div data-starter-block="logo" className="h-2 w-10 rounded-control bg-muted/40" />;
  }
  if (block.type === "image") {
    return (
      <div
        data-starter-block="image"
        className="h-8 w-full rounded-control border border-hairline bg-raised"
      />
    );
  }
  if (block.type === "spacer") {
    return <div data-starter-block="spacer" className="h-2 w-full" />;
  }
  if (block.type === "divider") {
    return <div data-starter-block="divider" className="h-px w-full bg-hairline" />;
  }
  return (
    <div
      data-starter-block="footer"
      className="mx-auto h-1.5 w-1/2 rounded-control bg-muted/30"
    />
  );
}

function StarterDesignPreview({ design }: { design: EmailStarterDesign }) {
  return (
    <div
      role="img"
      aria-label={`Preview of ${design.name}`}
      className="flex min-h-28 w-full flex-col gap-1.5 rounded-control border border-hairline bg-bg p-2.5"
    >
      <div aria-hidden className="flex w-full flex-col gap-1.5">
        {design.blocks.map((block, index) => (
          <PreviewBlock key={`${block.type}-${index}`} block={block} />
        ))}
      </div>
    </div>
  );
}

export function StarterDesigns({
  designs,
  onUse,
}: {
  designs: readonly EmailStarterDesign[];
  onUse: (design: EmailStarterDesign) => void;
}) {
  return (
    <section
      aria-label={EMAIL_STARTER_DESIGNS_COPY.title}
      className="min-w-0 space-y-3 rounded-control border border-hairline p-3"
    >
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-ink">{EMAIL_STARTER_DESIGNS_COPY.title}</h3>
        <p className="mt-0.5 text-xs text-muted">{EMAIL_STARTER_DESIGNS_COPY.description}</p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {designs.map((design) => (
          <li
            key={design.id}
            className="flex min-w-0 flex-col gap-3 rounded-control border border-hairline bg-surface p-3"
          >
            <StarterDesignPreview design={design} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink wrap-anywhere">{design.name}</p>
              <p className="mt-0.5 text-xs text-muted wrap-anywhere">{design.when}</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              aria-label={`${EMAIL_STARTER_DESIGNS_COPY.use} ${design.name}`}
              onClick={() => onUse(design)}
              className="touch-target min-h-11 w-full"
            >
              {EMAIL_STARTER_DESIGNS_COPY.use}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
