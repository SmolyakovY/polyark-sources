const origin = "https://dynasty-scans.com"
const manifests = new Map()

const source = {
  specVersion: 1,
  id: "dynasty",
  name: "Dynasty Scans",
  langs: ["en"],
  hosts: ["dynasty-scans.com"],

  async search(query) {
    if (!String(query ?? "").trim()) return []
    const html = await read("/search?" + new URLSearchParams({ q: String(query).trim() }))
    const document = parse(html)
    const result = new Map()
    for (const link of document.querySelectorAll('.chapter-list a.name[href^="/series/"]')) {
      const id = readSlug(link.getAttribute("href"), "series")
      const title = link.textContent.trim()
      if (id && title) result.set(id, { id, title })
    }
    return [...result.values()]
  },

  async getMangaDetails(id) {
    const document = await series(id)
    return {
      title: text(document, ".tag-title b"),
      altTitles: Array.from(document.querySelectorAll(".aliases b"), (item) => item.textContent.trim()),
      description: text(document, ".description"),
      coverUrl: media(document.querySelector(".cover img")?.getAttribute("src")),
    }
  },

  async listChapters(mangaId) {
    const document = await series(mangaId)
    if (removed(document)) return []
    const chapters = new Map()
    let volume
    for (const node of document.querySelectorAll(".chapter-list dt, .chapter-list dd")) {
      if (node.tagName === "DT") {
        volume = /^Volume\s+([\d.]+)/i.exec(node.textContent.trim())?.[1]
        continue
      }
      const link = node.querySelector("a.name")
      const chapter = readSlug(link?.getAttribute("href"), "chapters")
      if (!chapter) continue
      const title = link.textContent.trim()
      const number = /^Chapter\s+(\d+(?:\.\d+)?)/i.exec(title)?.[1]
      const id = `${mangaId}~${chapter}`
      chapters.set(id, { id, mangaId, number, title, volume, lang: "en" })
    }
    return [...chapters.values()]
  },

  async listPages(id) {
    const [seriesId, chapter] = String(id).split("~")
    const document = await series(seriesId)
    if (removed(document) || !validSlug(chapter)) return []
    const listed = Array.from(document.querySelectorAll(".chapter-list a.name"), (link) => readSlug(link.getAttribute("href"), "chapters"))
    if (!listed.includes(chapter)) return []
    const html = await read(`/chapters/${encodeURIComponent(chapter)}`)
    const encoded = /^\s*var\s+pages\s*=\s*(\[.*\]);?\s*$/m.exec(html)?.[1]
    if (!encoded) return []
    const pages = JSON.parse(encoded)
    return pages.flatMap((page, index) => {
      const url = media(page.image)
      return url ? [{ index, url, width: page.width, height: page.height }] : []
    })
  },
}

function parse(html) {
  // Template contents are inert. Scripts in provider HTML are never executed.
  const template = document.createElement("template")
  template.innerHTML = html
  return template.content
}

function removed(document) {
  const notice = text(document, ".cover-chapters .alert-error") ?? ""
  return /(?:removed from the reader|has been licensed)/i.test(notice)
}

function text(document, selector) {
  return document.querySelector(selector)?.textContent.trim()
}

function validSlug(value) {
  return typeof value === "string" && /^[\w-]+$/.test(value)
}

function readSlug(path, section) {
  const prefix = `/${section}/`
  const slug = typeof path === "string" && path.startsWith(prefix) ? path.slice(prefix.length) : ""
  return validSlug(slug) ? slug : undefined
}

function media(path) {
  if (typeof path !== "string" || !path.startsWith("/system/")) return undefined
  const url = new URL(path, origin)
  return url.origin === origin && url.pathname.startsWith("/system/") ? url.href : undefined
}

async function series(slug) {
  if (!validSlug(slug)) throw new Error("Invalid Dynasty series ID")
  const known = manifests.get(slug)
  if (known && known.expires > Date.now()) return known.promise
  const promise = read(`/series/${encodeURIComponent(slug)}`).then(parse).catch((error) => {
    manifests.delete(slug)
    throw error
  })
  manifests.set(slug, { promise, expires: Date.now() + 60_000 })
  return promise
}

async function read(path) {
  const response = await fetch(origin + path)
  if (!response.ok) throw new Error(`Dynasty Scans ${response.status}`)
  return response.text()
}

export default source
