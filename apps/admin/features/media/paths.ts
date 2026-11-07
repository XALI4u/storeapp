export const mediaApi = "/api/media"
export const mediaItemPath = (id: string) =>
  `${mediaApi}/${encodeURIComponent(id)}`
