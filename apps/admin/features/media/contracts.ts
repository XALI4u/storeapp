export type MediaItem = {
  id: string
  name: string
  width: number
  height: number
  deleting: boolean
}

export type MediaPage = { items: MediaItem[]; next: string | null }
