export function StoreHeading({ name }: { name: string }) {
  return (
    <h1 className="border-s-4 border-[var(--theme-accent)] ps-6 text-5xl leading-tight font-semibold tracking-tight break-words md:text-7xl">
      {name}
    </h1>
  )
}
