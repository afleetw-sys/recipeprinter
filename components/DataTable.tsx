"use client";

import { useEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { REPLAY_PRIVATE } from "@/lib/replayPrivacy";

export interface DataTableColumn<T> {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Extra classes for this column's cells, header included. */
  className?: string;
  /** A fixed width ("140px"); a column without one takes the room left. */
  width?: string;
  /** Its width on a phone, when that should be narrower than `width`. */
  phoneWidth?: string;
  /** Left out on a phone, where the first columns need the room. */
  hideOnPhone?: boolean;
  /** Stays put, beside the checkboxes, while a phone scrolls the table
      sideways. For the first column only. */
  pinned?: boolean;
}

export interface DataTableSelection<T> {
  selected: Set<string>;
  onToggle: (key: string) => void;
  /** The header checkbox: clears the selection while there is one, otherwise
      selects every row. */
  onToggleAll: () => void;
  /** Names a row's checkbox for screen readers ("Select Tomato Soup"). */
  rowLabel: (row: T) => string;
}

/**
 * The app's table: hairline rules, a quiet header, rows that tint when
 * chosen. With `selection`, a column of quiet checkboxes leads, the header's
 * one is Select all (part-ticked while some are), and clicking anywhere in a
 * row that isn't a link or control ticks it. While anything is ticked, the
 * header row stops naming columns and holds "N selected" and
 * `selectionActions` instead, so what to do with the selection is where the
 * selection is. `stickyHeader` keeps that row in view down a long table.
 */
export function DataTable<T>({
  label,
  rows,
  rowKey,
  columns,
  selection,
  selectionActions,
  stickyHeader = false,
  minWidth,
  bleedOnPhone = false,
}: {
  /** Names the table for screen readers. */
  label: string;
  rows: T[];
  rowKey: (row: T) => string;
  columns: Array<DataTableColumn<T>>;
  selection?: DataTableSelection<T>;
  /** Buttons for the selection, shown in the header row while it has any. */
  selectionActions?: ReactNode;
  /** The header row stays in view while the page scrolls (under the site
      header, see `.data-table--sticky`). */
  stickyHeader?: boolean;
  /** The narrowest the table gets ("600px"); a phone scrolls it sideways
      rather than squeezing every column. */
  minWidth?: string;
  /** On a phone the table runs to the screen's edges, past the page's 16px
      side padding, with no side borders or corners. */
  bleedOnPhone?: boolean;
}) {
  const selectedCount = selection?.selected.size ?? 0;
  const bulk = selectedCount > 0;
  const allChosen = Boolean(selection) && rows.length > 0 && rows.every((row) => selection!.selected.has(rowKey(row)));
  const someChosen = Boolean(selection) && !allChosen && rows.some((row) => selection!.selected.has(rowKey(row)));

  function onRowClick(event: MouseEvent<HTMLTableRowElement>, key: string) {
    if (!selection) return;
    // A link, button or the checkbox itself does its own thing.
    if ((event.target as HTMLElement).closest("a, button, input, label")) return;
    selection.onToggle(key);
  }

  const columnClass = (column: DataTableColumn<T>) =>
    [
      column.className,
      column.hideOnPhone ? "data-table__col--hide-phone" : "",
      column.pinned ? "data-table__pinned" : "",
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className={`data-table-wrap${bleedOnPhone ? " data-table-wrap--bleed" : ""}`}>
      <table
        className={`data-table${stickyHeader ? " data-table--sticky" : ""}`}
        aria-label={label}
        style={minWidth ? { minWidth } : undefined}
      >
        {/* Widths live on the columns, not the cells: the header row turns into
            one wide cell while rows are ticked, and a phone drops columns. */}
        <colgroup>
          {selection && <col className="data-table__check-col" />}
          {columns.map((column) => (
            <col
              key={column.id}
              className={column.hideOnPhone ? "data-table__col--hide-phone" : undefined}
              style={
                column.width || column.phoneWidth
                  ? ({
                      ...(column.width ? { "--data-table-col-width": column.width } : {}),
                      ...(column.phoneWidth ? { "--data-table-col-width-phone": column.phoneWidth } : {}),
                    } as CSSProperties)
                  : undefined
              }
            />
          ))}
        </colgroup>
        <thead>
          <tr>
            {selection && (
              <th className="data-table__check-cell" scope="col">
                <TableCheckbox
                  checked={allChosen}
                  indeterminate={someChosen || (bulk && !allChosen)}
                  onChange={selection.onToggleAll}
                  label={bulk ? "Clear selection" : "Select all"}
                />
              </th>
            )}
            {bulk ? (
              <th colSpan={columns.length} className="data-table__bulk">
                <div className="data-table__bulk-row">
                  <span className="data-table__bulk-count" role="status">{selectedCount} selected</span>
                  <div className="data-table__bulk-actions">{selectionActions}</div>
                </div>
              </th>
            ) : (
              columns.map((column) => (
                <th key={column.id} scope="col" className={columnClass(column)}>
                  {column.header}
                </th>
              ))
            )}
          </tr>
        </thead>
        <tbody {...REPLAY_PRIVATE}>
          {rows.map((row) => {
            const key = rowKey(row);
            const chosen = Boolean(selection?.selected.has(key));
            return (
              <tr
                key={key}
                className={chosen ? "is-selected" : undefined}
                onClick={(event) => onRowClick(event, key)}
              >
                {selection && (
                  <td className="data-table__check-cell">
                    <TableCheckbox
                      checked={chosen}
                      onChange={() => selection.onToggle(key)}
                      label={selection.rowLabel(row)}
                    />
                  </td>
                )}
                {columns.map((column) => (
                  <td key={column.id} className={columnClass(column)}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {/* On a phone the buttons float at the foot of the screen instead, and
          the header row keeps only the count (Amelia, 2026-12-03). Outside the
          table, so the frozen column's stacking never draws over it. CSS shows
          one copy or the other, never both. */}
      {bulk && selectionActions && (
        <div className="data-table__float" role="toolbar" aria-label={`${selectedCount} selected`}>
          {selectionActions}
        </div>
      )}
    </div>
  );
}

/** A small, quiet checkbox for tables: a hairline square until it's ticked. */
export function TableCheckbox({
  checked,
  indeterminate = false,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="table-check"
      checked={checked}
      onChange={onChange}
      aria-label={label}
    />
  );
}
