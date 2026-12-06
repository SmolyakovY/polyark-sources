const origin = "https://guya.cubari.moe"
const manifests = new Map()

const source = {
  specVersion: 1,
  id: "guya",
  name: "Guya",
  langs: ["en"],
  hosts: ["guya.cubari.moe"],

  async search(query) {
    const needle = normalize(query)
    return (await catalog()).filter((item) =>
      [item.title, item.id].some((value) => normalize(value).includes(needle)),
    )
  },

  async listPopular(offset) {
    const first = Math.max(0, Math.floor(Number(offset) || 0))
    return (await catalog()).slice(first, first + 20)
  },

  async getMangaDetails(id) {
    const data = await series(id)
    return { title: data.title, description: data.description, coverUrl: mediaUrl(data.cover) }
  },

  async listChapters(mangaId) {
    const data = await series(mangaId)
    return Object.entries(data.chapters ?? {}).flatMap(([number, chapter]) => {
      const group = preferredGroup(chapter)
      if (!group || !chapter.folder) return []
      const date = Number(chapter.release_date?.[group])
      return [{
        id: `${mangaId}~${number}`,
        mangaId,
        number,
        volume: chapter.volume || undefined,
        title: chapter.title || undefined,
        lang: "en",
        publishedAt: Number.isFinite(date) && date > 0 ? new Date(date * 1000).toISOString() : undefined,
      }]
    })
  },

  async listPages(chapterId) {
    const [slug, number] = String(chapterId).split("~")
    const data = await series(slug)
    const chapter = data.chapters?.[number]
    const group = preferredGroup(chapter)
    if (!group || !chapter.folder) return []
    const path = [slug, "chapters", chapter.folder, group].map(encodeURIComponent).join("/")
    return chapter.groups[group].flatMap((file, index) => {
      const match = /^([\w.-]+)(\?[\w=&.-]+)?$/.exec(file)
      if (!match || match[1] === "." || match[1] === "..") return []
      return [{ index, url: `${origin}/media/manga/${path}/${encodeURIComponent(match[1])}${match[2] ?? ""}` }]
    })
  },
}

function preferredGroup(chapter) {
  return Object.entries(chapter?.groups ?? {})
    .filter(([, pages]) => Array.isArray(pages) && pages.length)
    .sort((left, right) => right[1].length - left[1].length)[0]?.[0]
}

function mediaUrl(path) {
  return typeof path === "string" && path.startsWith("/media/manga/") ? new URL(path, origin).href : undefined
}

function normalize(text) {
  return String(text ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
}

async function catalog() {
  const data = await read("/api/get_all_series/")
  return Object.entries(data).flatMap(([title, item]) =>
    typeof item.slug === "string" ? [{ id: item.slug, title, coverUrl: mediaUrl(item.cover) }] : [],
  )
}

async function series(slug) {
  if (!/^[\w-]+$/.test(slug)) throw new Error("Invalid Guya series ID")
  const known = manifests.get(slug)
  if (known && known.expires > Date.now()) return known.promise
  const promise = read(`/api/series/${encodeURIComponent(slug)}/`).catch((error) => {
    manifests.delete(slug)
    throw error
  })
  manifests.set(slug, { promise, expires: Date.now() + 60_000 })
  return promise
}

async function read(path) {
  const response = await fetch(origin + path)
  if (!response.ok) throw new Error(`Guya ${response.status}`)
  return response.json()
}

export default source
