"use client";

import type { MouseEvent } from "react";
import { savedProjectHref } from "@/lib/projectLibrary";

/** A saved project another one was made from. */
export interface MadeFrom {
  id: string;
  name: string;
}

/**
 * "From Family Cookbook": which project these recipes came from, under this
 * project's name on a computer and in the phone's "⋯" (`menuItem`). The name
 * opens it (Amelia, 2026-12-23). A real link, so it can open in a new tab; an
 * ordinary press goes through `onOpen`, which saves this project first.
 */
export function MadeFromLine({
  madeFrom,
  onOpen,
  menuItem = false,
}: {
  madeFrom: MadeFrom;
  onOpen: (id: string) => void;
  menuItem?: boolean;
}) {
  const link = {
    href: savedProjectHref(madeFrom.id),
    // The whole name, when the line cuts it short.
    title: madeFrom.name,
    onClick: (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onOpen(madeFrom.id);
    },
  };
  if (menuItem) {
    return (
      <a role="menuitem" className="cp-menu__item rp-made-from rp-made-from--menu" {...link}>
        <span className="rp-made-from__text">
          From <span className="rp-made-from__name">{madeFrom.name}</span>
        </span>
      </a>
    );
  }
  return (
    <p className="rp-made-from">
      From{" "}
      <a className="rp-made-from__name" {...link}>
        {madeFrom.name}
      </a>
    </p>
  );
}
