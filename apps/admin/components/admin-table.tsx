import "server-only"

import type { ReactNode } from "react"
import { Empty, EmptyHeader, EmptyTitle } from "@workspace/ui/components/empty"
import { Skeleton } from "@workspace/ui/components/skeleton"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

type Column<Row> = {
  key: string
  heading: string
  cell: (row: Row) => ReactNode
}

export function AdminTable<Row>({
  caption,
  rows,
  columns,
  getKey,
  empty,
}: {
  caption: string
  rows: readonly Row[]
  columns: readonly Column<Row>[]
  getKey: (row: Row) => string
  empty: string
}) {
  if (rows.length === 0)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{empty}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )

  return (
    <div className="min-w-0 rounded-xl border bg-card">
      <Table tabIndex={0}>
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader>
          <TableRow>
            {columns.map(({ key, heading }) => (
              <TableHead key={key} scope="col">
                {heading}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={getKey(row)}>
              {columns.map(({ key, cell }) => (
                <TableCell key={key}>{cell(row)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function AdminTableSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="grid gap-3 rounded-xl border p-4"
    >
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
    </div>
  )
}
