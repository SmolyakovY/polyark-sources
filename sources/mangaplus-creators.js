const origin = "https://mangaplus-creators.jp"
const assets = "https://assets.mangaplus-creators.jp"

function validId(id) {
  return typeof id === "string" && /^[a-z0-9]{1,80}$/i.test(id)
}

function urlAt(value, expectedOrigin) {
  try {
    const url = new URL(value)
    return url.origin === expectedOrigin && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

function cover(value) {
  return urlAt(value, assets)?.href
}

async function documentAt(path) {
  const response = await fetch(origin + path)
  if (!response.ok) throw new Error("MANGA Plus Creators " + response.status)
  const template = document.createElement("template")
  template.innerHTML = await response.text()
  return template.content
}

function text(root, selector) {
  return root.querySelector(selector)?.textContent.trim()
}

function mangaCards(root) {
  const hits = new Map()
  for (const card of root.querySelectorAll(".item-recent, .item-search")) {
    const coverUrl = cover(card.querySelector(".image-area img")?.getAttribute("src"))
    const id = coverUrl && new URL(coverUrl).pathname.match(/^\/u\/title\/([^/]+)\//)?.[1]
    const title = text(card, ".title-area .title")
    if (validId(id) && title) hits.set(id, { id, title, coverUrl, lang: "en" })
  }
  return [...hits.values()]
}

export default {
  specVersion: 1,
  id: "mangaplus-creators",
  name: "MANGA Plus Creators",
  langs: ["en"],
  hosts: ["mangaplus-creators.jp", "assets.mangaplus-creators.jp"],

  async search(query) {
    const keyword = String(query ?? "").trim()
    if (!keyword) return []
    const params = new URLSearchParams({ q: keyword, s: "date", lang: "en" })
    return mangaCards(await documentAt("/keywords?" + params))
  },

  async listPopular(offset) {
    const cards = mangaCards(await documentAt("/titles/popular/?p=m&l=en"))
    return cards.slice(offset, offset + 20)
  },

  async getMangaDetails(id) {
    if (!validId(id)) return null
    const root = await documentAt(`/titles/${id}/?page=1`)
    return {
      title: text(root, ".book-box .title"),
      format: { Series: "Серия", "One-shot": "Ваншот" }[text(root, ".book-submit-type")],
      originalLanguage: text(root, ".book-locale")?.toLowerCase(),
      description: text(root, "[data-description-area]"),
      coverUrl: cover(root.querySelector(".book-box .cover img")?.getAttribute("data-src")),
    }
  },

  async listChapters(mangaId) {
    if (!validId(mangaId)) return []
    const chapters = new Map()
    const visited = new Set()
    let path = `/titles/${mangaId}/?page=1`
    while (path && !visited.has(path)) {
      visited.add(path)
      const root = await documentAt(path)
      for (const row of root.querySelectorAll("a.mod-item-series")) {
        const url = urlAt(row.getAttribute("href"), origin)
        const id = url?.pathname.match(/^\/episodes\/([^/]+)\/?$/)?.[1]
        if (!validId(id)) continue
        const title = text(row, ".number")
        const number = title?.match(/#\s*(\d+(?:\.\d+)?)/)?.[1]
        chapters.set(id, { id, mangaId, title, number, lang: "en" })
      }
      const next = root.querySelector(".mod-pagination a.next, .mod-pagination .next a")
      const nextUrl = next && urlAt(new URL(next.getAttribute("href"), origin).href, origin)
      path = nextUrl && nextUrl.pathname.replace(/\/$/, "") === `/titles/${mangaId}`
        ? nextUrl.pathname + nextUrl.search
        : null
    }
    return [...chapters.values()]
  },

  async listPages(chapterId) {
    if (!validId(chapterId)) return []
    const root = await documentAt(`/episodes/${chapterId}/`)
    const encoded = root.querySelector('[react="viewer"]')?.getAttribute("data-pages")
    if (!encoded) return []
    const pages = JSON.parse(encoded).pc
    if (!Array.isArray(pages)) return []
    return pages.flatMap((page, index) => {
      const url = cover(page.image_url)
      return url ? [{ index, url, width: page.image_width, height: page.image_height }] : []
    })
  },
}
