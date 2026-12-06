const origin = "https://mangabuff.ru"

function validSlug(value) {
  return typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,159}$/i.test(value)
}

function siteUrl(value) {
  if (typeof value !== "string" || !value.trim()) return undefined
  try {
    const url = new URL(value, origin)
    if (url.protocol === "https:" && !url.port && !url.username && !url.password &&
        (url.hostname === "mangabuff.ru" || url.hostname.endsWith(".mangabuff.ru"))) return url
  } catch {
    return undefined
  }
}

function parse(html) {
  const template = document.createElement("template")
  template.innerHTML = html
  return template.content
}

function text(root, selector) {
  return root.querySelector(selector)?.textContent.trim()
}

function credits(root, role) {
  return Array.from(root.querySelectorAll(`.manga-details__row--${role} .manga-details__name`),
    (node) => node.textContent.trim()).filter(Boolean)
}

async function request(path) {
  const response = await fetch(origin + path)
  if (!response.ok) throw new Error("MangaBuff " + response.status)
  return response
}

async function documentAt(path) {
  return parse(await (await request(path)).text())
}

function itemPath(value) {
  const url = siteUrl(value)
  if (url?.origin !== origin) return []
  const [section, ...parts] = url.pathname.split("/").filter(Boolean)
  return section === "manga" ? parts : []
}

export default {
  specVersion: 1,
  id: "mangabuff",
  name: "MangaBuff",
  langs: ["ru"],
  hosts: ["mangabuff.ru", ".mangabuff.ru"],

  async search(query) {
    const keyword = String(query ?? "").trim()
    if (keyword && keyword.length < 3) return []
    const params = new URLSearchParams({ type: "manga", q: keyword })
    const root = await documentAt(keyword ? "/search?" + params : "/manga?sort=real_views")
    const hits = new Map()
    for (const card of root.querySelectorAll("a.cards__item")) {
      const [id] = itemPath(card.getAttribute("href"))
      const title = text(card, ".cards__name")
      if (!validSlug(id) || !title) continue
      const coverUrl = origin + "/img/manga/posters/" + id + ".jpg"
      hits.set(id, { id, title, coverUrl, lang: "ru" })
    }
    return [...hits.values()]
  },

  async getMangaDetails(id) {
    if (!validSlug(id)) return null
    const root = await documentAt("/manga/" + id)
    return {
      title: text(root, ".manga__name, .manga-mobile__name"),
      format: text(root, ".manga__middle-links a:first-child, .manga-mobile__info a:first-child"),
      authors: credits(root, "author"),
      artists: credits(root, "artist"),
      altTitles: Array.from(root.querySelectorAll(".manga__name-alt span, .manga-mobile__name-alt span"),
        (node) => node.textContent.trim()).filter(Boolean),
      description: text(root, ".manga__description, .manga-mobile__description"),
      coverUrl: siteUrl(root.querySelector(".manga__img img, img.manga-mobile__image")?.getAttribute("src"))?.href,
    }
  },

  async listChapters(mangaId) {
    if (!validSlug(mangaId)) return []
    const payload = await (await request(`/manga/${mangaId}/reader-chapters`)).json()
    if (typeof payload.content !== "string") throw new Error("Invalid MangaBuff chapter list")
    const chapters = new Map()
    for (const link of parse(payload.content).querySelectorAll("a.reader-chapters__item")) {
      const [slug, volume, number, extra] = itemPath(link.getAttribute("href"))
      if (slug !== mangaId || extra || !validSlug(volume) || !/^\d+(?:\.\d+)?$/.test(number ?? "")) continue
      const id = `${slug}~${volume}~${number}`
      chapters.set(id, { id, mangaId, volume, number, lang: "ru" })
    }
    return [...chapters.values()]
  },

  async listPages(chapterId) {
    const [slug, volume, number, extra] = String(chapterId).split("~")
    if (extra || !validSlug(slug) || !validSlug(volume) || !/^\d+(?:\.\d+)?$/.test(number ?? "")) return []
    const root = await documentAt(`/manga/${slug}/${volume}/${number}`)
    return Array.from(root.querySelectorAll(".reader__pages .reader__item img")).flatMap((image, index) => {
      const url = siteUrl(image.getAttribute("data-src") ?? image.getAttribute("src"))
      if (!url) return []
      return [{
        index,
        url: url.href,
        width: Number(image.getAttribute("width")) || undefined,
        height: Number(image.getAttribute("height")) || undefined,
      }]
    })
  },
}
