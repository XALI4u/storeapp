export function StoreHeading({ name }: { name: string }) {
  return (
    <h1 className="text-4xl font-semibold tracking-tight break-words md:text-6xl">
      {name}
    </h1>
  )
}
