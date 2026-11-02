import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

type MetricCardProps = {
  id: string
  title: string
  description: string
  value: string | null
  emptyValue: string
  unavailableLabel: string
}

export function MetricCard({
  id,
  title,
  description,
  value,
  emptyValue,
  unavailableLabel,
}: MetricCardProps) {
  return (
    <Card id={id} className="scroll-mt-6">
      <CardHeader>
        <CardTitle>
          <h3>{title}</h3>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-3xl font-semibold tabular-nums">
          {value ?? emptyValue}
        </p>
        {value === null && (
          <p className="mt-2 text-xs text-muted-foreground">
            {unavailableLabel}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
