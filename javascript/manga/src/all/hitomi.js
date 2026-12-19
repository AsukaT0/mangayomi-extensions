const mangayomiSources = [{
    "name": "Hitomi.la",
    "lang": "all",
    "baseUrl": "https://hitomi.la/",
    "apiUrl": "",
    "iconUrl": "https://www.google.com/s2/favicons?domain=hitomi.la&sz=64",
    "typeSource": "multi",
    "itemType": 0,
    "isNsfw": true,
    "version": "0.0.1",
    "pkgPath": "manga/src/all/hitomi.js",
    "notes": ""
}];
class DefaultExtension extends MProvider {
    constructor() {
        super();
        this.client = new Client();
        this.domain = "https://ltn.gold-usergeneratedcontent.net";
        this.perPage = 25;
    }
    HITOMI_DOMAIN = "gold-usergeneratedcontent.net";
    hitomiGG = null;
    hitomiGGPromise = null;

    async loadHitomiGG(client) {
        if (this.hitomiGG) return this.hitomiGG;

        // Не допускаем одновременных запросов
        if (this.hitomiGGPromise) return this.hitomiGGPromise;

        this.hitomiGGPromise = (async () => {
            const url = "https://ltn.gold-usergeneratedcontent.net/gg.js";

            const response = await client.get(url, {});
            const source = response.body;

            if (typeof source !== "string" || !source.length) {
                throw new Error("Не удалось загрузить gg.js");
            }

            // Извлекаем номера case
            const cases = new Set();

            const switchMatch = source.match(
                /switch\s*\(g\)\s*\{([\s\S]*?)\n\s*\}/
            );

            if (!switchMatch) {
                throw new Error("Не удалось найти switch(g) в gg.js");
            }

            const regex = /case\s+(\d+)\s*:/g;
            let match;

            while ((match = regex.exec(switchMatch[1])) !== null) {
                cases.add(Number(match[1]));
            }

            if (cases.size === 0) {
                throw new Error("Список case пуст");
            }

            // Извлекаем b
            const bMatch = source.match(/\bb\s*:\s*['"]([^'"]+)['"]/);

            if (!bMatch) {
                throw new Error("Не удалось найти параметр b");
            }

            this.hitomiGG = {
                m: function (g) {
                    return cases.has(Number(g)) ? 0 : 1;
                },

                s: function (h) {
                    var m = /(..)(.)$/.exec(h);
                    return parseInt(m[2] + m[1], 16).toString(10);
                },

                b: bMatch[1]
            };

            return this.hitomiGG;
        })();

        try {
            return await this.hitomiGGPromise;
        } catch (e) {
            this.hitomiGGPromise = null;
            throw e;
        }
    }


    get supportsLatest() {
        return true;
    }

    getHeaders() {
        return {
            "Referer": "https://hitomi.la/",
            "Accept": "*/*"
        };
    }

    // --------------------------------------------------
    // HTTP
    // --------------------------------------------------

    async request(url, headers = {}) {
        const response = await this.client.get(
            url,
            Object.assign(this.getHeaders(), headers)
        );

        if (!response || response.status >= 400) {
            throw new Error(
                "HTTP error: " + (response ? response.status : "unknown")
            );
        }

        return response;
    }

    async getText(url) {
        const response = await this.request(url);
        return response.body;
    }

    // --------------------------------------------------
    // NOZOMI: получение ID
    // --------------------------------------------------

    async getNozomi(path, page) {
        const start = (page - 1) * this.perPage * 4;
        const end = start + this.perPage * 4 - 1;

        const url = this.domain + "/" + path;

        const response = await this.request(url, {
            "Range": "bytes=" + start + "-" + end
        });

        const bytes =
            response.bodyBytes ||
            response.bytes ||
            null;

        const ids = [];

        if (bytes && bytes.length) {
            for (let i = 0; i + 3 < bytes.length; i += 4) {
                const id = (
                    ((bytes[i] & 255) * 0x1000000) +
                    ((bytes[i + 1] & 255) * 0x10000) +
                    ((bytes[i + 2] & 255) * 0x100) +
                    (bytes[i + 3] & 255)
                ) >>> 0;

                ids.push(id);
            }
        } else if (
            typeof response.body === "string" &&
            response.body.length % 4 === 0
        ) {
            // Fallback for binary strings.
            const body = response.body;

            for (let i = 0; i + 3 < body.length; i += 4) {
                const id = (
                    (body.charCodeAt(i) << 24) |
                    (body.charCodeAt(i + 1) << 16) |
                    (body.charCodeAt(i + 2) << 8) |
                    body.charCodeAt(i + 3)
                ) >>> 0;

                ids.push(id);
            }
        } else {
            throw new Error(
                "Mangayomi HTTP Client did not expose binary Nozomi data. " +
                "Check response.bodyBytes support."
            );
        }

        return ids;
    }

    // --------------------------------------------------
    // GALLERY INFO
    // --------------------------------------------------

    async getGalleryInfo(id) {
        const url = this.domain + "/galleries/" + id + ".js";

        const js = await this.getText(url);

        const match = js.match(
            /var\s+galleryinfo\s*=\s*(\{[\s\S]*?\})\s*;/
        );

        if (!match) {
            throw new Error("Cannot parse galleryinfo: " + id);
        }

        return JSON.parse(match[1]);
    }

    // --------------------------------------------------
    // IMAGE URL GENERATOR
    // --------------------------------------------------

    getImageUrl(id, file) {
        const name = file.name || "";
        const hash = file.hash || "";

        const frontend =
            String.fromCharCode(97 + (Number(id) % 3)) + "b";

        const host = "https://" + frontend + ".hitomi.la";

        if (file.haswebp) {
            return host + "/galleries/" + id + "/" + name;
        }

        if (!hash || hash.length < 3) {
            return "";
        }

        const extension = name.split(".").pop();

        const path =
            hash.slice(-1) + "/" +
            hash.slice(-3, -1) + "/" +
            hash + "." + extension;

        return host + "/images/" + path;
    }

    // --------------------------------------------------
    // LANGUAGE / TITLE
    // --------------------------------------------------

    getTitle(info) {
        return (
            info.title ||
            info.title_jpn ||
            info.id?.toString() ||
            "Untitled"
        );
    }

    getDescription(info) {
        const tags = info.tags || [];

        return tags.map(tag => {
            return tag.type + ": " + tag.name;
        }).join("\n");
    }

    getGenres(info) {
        const result = [];

        for (const tag of info.tags || []) {
            result.push(
                tag.type + ": " + tag.name
            );
        }

        return result;
    }

    getAuthors(info) {
        const result = [];

        for (const artist of info.artists || []) {
            result.push(artist.name);
        }

        for (const group of info.groups || []) {
            result.push(group.name);
        }

        return result.join(", ");
    }

    // --------------------------------------------------
    // GALLERY LIST
    // --------------------------------------------------

    decodeHtml(str) {
        return String(str || "")
            .replace(/&amp;/g, "&")
            .replace(/&quot;/g, '"')
            .replace(/&#39;|&apos;/g, "'")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&nbsp;/g, " ")
            .replace(/&#(\d+);/g, (_, n) =>
                String.fromCharCode(Number(n))
            )
            .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
                String.fromCharCode(parseInt(n, 16))
            );
    }

    absoluteUrl(url) {
        if (!url) return "";
        if (url.startsWith("//")) return "https:" + url;
        if (url.startsWith("/")) return "https://hitomi.la" + url;
        return url;
    }

    extractText(html) {
        return this.decodeHtml(
            html.replace(/<[^>]*>/g, " ")
                .replace(/\s+/g, " ")
                .trim()
        );
    }

    getAttribute(html, attribute) {
        const regex = new RegExp(
            attribute + "\\s*=\\s*(['\"])(.*?)\\1",
            "i"
        );

        const match = html.match(regex);

        return match ? this.decodeHtml(match[2]) : "";
    }

    parseGalleryBlock(html) {
        const titleMatch = html.match(/<h1[^>]*class=["'][^"']*lillie[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i);

        const titleHtml = titleMatch ? titleMatch[1] : "";

        const linkMatch = titleHtml.match(
            /<a[^>]*href=["']([^"']+)["']/i
        );

        const title = this.extractText(titleHtml);

        const galleryLink = linkMatch
            ? this.decodeHtml(linkMatch[1])
            : "";

        const idMatch = galleryLink.match(/(\d+)\.html/);

        const id = idMatch ? idMatch[1] : "";

        const imageMatch = html.match(
            /<div[^>]*class=["']dj-img1["'][^>]*>[\s\S]*?<img[^>]*>/i
        );

        let image = "";

        if (imageMatch) {
            image =
                this.getAttribute(imageMatch[0], "data-src") ||
                this.getAttribute(imageMatch[0], "src");
        }

        const artistMatch = html.match(
            /<div[^>]*class=["']artist-list["'][^>]*>([\s\S]*?)<\/div>/i
        );

        const artists = [];

        if (artistMatch) {
            const regex = /<a[^>]*>([\s\S]*?)<\/a>/gi;
            let match;

            while ((match = regex.exec(artistMatch[1])) !== null) {
                artists.push(this.extractText(match[1]));
            }
        }

        const tagMatch = html.match(
            /<td[^>]*class=["']relatedtags["'][^>]*>([\s\S]*?)<\/td>/i
        );

        const tags = [];

        if (tagMatch) {
            const regex = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
            let match;

            while ((match = regex.exec(tagMatch[1])) !== null) {
                tags.push({
                    name: this.extractText(match[2]),
                    url: this.decodeHtml(match[1])
                });
            }
        }

        const dateMatch = html.match(
            /class=["'][^"']*manga-date[^"']*["'][^>]*data-posted=["']([^"']+)["']/i
        );

        const seriesMatch = html.match(
            /class=["']series-list["'][^>]*>([\s\S]*?)<\/td>/i
        );

        const typeMatch = html.match(
            /<tr[^>]*>\s*<td>\s*Type\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i
        );

        const languageMatch = html.match(
            /<tr[^>]*>\s*<td>\s*Language\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i
        );

        return {
            id,
            name: title,
            link: id,
            galleryUrl: galleryLink,
            imageUrl: this.absoluteUrl(image),
            author: artists.join(", "),
            genre: tags.map(tag => tag.name),
            tags,
            series: seriesMatch
                ? this.extractText(seriesMatch[1])
                : "",
            type: typeMatch
                ? this.extractText(typeMatch[1])
                : "",
            language: languageMatch
                ? this.extractText(languageMatch[1])
                : "",
            date: dateMatch ? dateMatch[1] : ""
        };
    }

    async createManga(id) {
        const url =
            this.domain + "/galleryblock/" + id + ".html";

        const html = await this.getText(url);

        const manga = this.parseGalleryBlock(html);

        if (!manga.id) {
            throw new Error("Cannot parse gallery " + id);
        }

        return manga;
    }

    async createList(ids) {
        const list = [];
        const batchSize = 5;

        for (let i = 0; i < ids.length; i += batchSize) {
            const batch = ids.slice(i, i + batchSize);

            const results = await Promise.all(
                batch.map(async id => {
                    try {
                        return await this.createManga(id);
                    } catch (e) {
                        console.log("Gallery " + id + ": " + e);
                        return null;
                    }
                })
            );

            list.push(...results.filter(Boolean));
        }

        return list;
    }

    async getList(path, page) {
        const ids = await this.getNozomi(path, page);

        const list = await this.createList(ids);

        return {
            list: list,
            hasNextPage: ids.length === this.perPage
        };
    }

    // --------------------------------------------------
    // POPULAR / LATEST
    // --------------------------------------------------

    async getPopular(page) {
        return await this.getList(
            "index-all.nozomi",
            page
        );
    }

    async getLatestUpdates(page) {
        return await this.getList(
            "index-all.nozomi",
            page
        );
    }

    // --------------------------------------------------
    // SEARCH
    // --------------------------------------------------

    parseSearch(query) {
        query = (query || "").trim();

        if (!query) {
            return {
                path: "index-all.nozomi"
            };
        }

        /*
         * Supported examples:
         *
         * female:schoolgirl
         * male:yaoi
         * artist:artist_name
         * group:circle_name
         * parody:series_name
         * character:character_name
         * language:japanese
         *
         */

        const match = query.match(
            /^([a-z_]+)\s*:\s*(.+)$/i
        );

        if (!match) {
            throw new Error(
                "Use a Hitomi namespace search, e.g. female:schoolgirl"
            );
        }

        const namespace = match[1].toLowerCase();

        const value = match[2]
            .trim()
            .replace(/\s+/g, "_");

        const allowed = [
            "female",
            "male",
            "artist",
            "group",
            "parody",
            "character",
            "language",
            "tag"
        ];

        if (!allowed.includes(namespace)) {
            throw new Error(
                "Unsupported namespace: " + namespace
            );
        }

        const encoded = encodeURIComponent(
            namespace + ":" + value
        ).replace(/%3A/gi, ":");

        return {
            path: "tag/" + encoded + "-all.nozomi"
        };
    }

    async search(query, page, filters) {
        const parsed = this.parseSearch(query);

        return await this.getList(
            parsed.path,
            page
        );
    }

    // --------------------------------------------------
    // DETAILS
    // --------------------------------------------------
    async getMangaDetail(url) {
    
        const id = String(url).match(/\d+/)?.[0];
        if (!id) {
            throw new Error("Invalid gallery ID");
        }

        const html = await this.getText(
            this.domain + "/galleryblock/" + id + ".html"
        );

        const manga = this.parseGalleryBlock(html);

        return {
            name: manga.name,
            link: manga.link,
            imageUrl: manga.imageUrl,
            description:
                "Series: " + manga.series +
                "\nType: " + manga.type +
                "\nLanguage: " + manga.language +
                "\nDate: " + manga.date,
            author: manga.author,
            genre: manga.genre,
            status: 1,
            chapters: [{
                name: "Read gallery",
                url: manga.link,
                scanlator: "",
                dateUpload: null
            }]
        };
    }

    async getDetail(url) {
        this.hitomiGG = await this.loadHitomiGG(this.client);
        return await this.getMangaDetail(url);
    }
    // --------------------------------------------------
    // READER
    // --------------------------------------------------

    async getGalleryInfo(id) {
        const url = `https://ltn.gold-usergeneratedcontent.net/galleries/${id}.js`;

        const response = await this.client.get(url);
        const body = response.body;

        const json = body
            .replace(/^\s*var\s+galleryinfo\s*=\s*/, "")
            .replace(/;\s*$/, "");

        return JSON.parse(json);
    }

    getImageUrl(galleryId, file) {
        if (!file || !file.hash || !file.name) {
            return "";
        }

        const hash = file.hash;

        const path =
            hash.slice(-1) + "/" +
            hash.slice(-3, -1) + "/" +
            hash;

        if (Number(file.hasavif) === 1) {
            return `https://a.hitomi.la/avif/${path}.avif`;
        }

        const ext = file.name.split(".").pop();

        return `https://a.hitomi.la/images/${path}.${ext}`;
    }


    binaryStringToBytes(binary) {
        const bytes = new Uint8Array(binary.length);

        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i) & 0xFF;
        }

        return bytes;
    }


    async getPageList(id) {
        this.hitomiGG = await this.loadHitomiGG(this.client);
        const gallery = await this.getGalleryInfo(id);

        if (!gallery || !Array.isArray(gallery.files)) {
            return [];
        }

        const pages = await Promise.all(
            gallery.files.map(async (file, index) => {
                const url = this.hitomiImageUrl(file);
                const dataUrl = await this.getImageDataUrl(url);
                return {
                    "url": dataUrl,
                };
            })
        );
        return pages;
    }

    // --------------------------------------------------
    // FILTERS
    // --------------------------------------------------

    getFilterList() {
        return [];
    }

    // --------------------------------------------------
    // VIDEO
    // --------------------------------------------------

    async getVideoList(url) {
        return [];
    }
    hitomiFullPath(hash) {
        return this.hitomiGG.b + this.hitomiGG.s(hash) + "/" + hash;
    }

    hitomiSubdomain(url, base = "", dir = "") {
        let result = "";

        if (!base) {
            if (dir === "webp") {
                result = "w";
            } else if (dir === "avif") {
                result = "a";
            }
        }

        const match = /\/[0-9a-f]{61}([0-9a-f]{2})([0-9a-f])/i.exec(url);

        if (!match) return result;

        const g = parseInt(match[2] + match[1], 16);

        if (!Number.isNaN(g)) {
            if (base) {
                result = String.fromCharCode(97 + this.hitomiGG.m(g)) + base;
            } else {
                result += 1 + this.hitomiGG.m(g);

            }
        }

        return result;
    }

    hitomiRewriteUrl(url, base = "", dir = "") {
        const subdomain = this.hitomiSubdomain(url, base, dir);

        if (!subdomain) return url;

        return url.replace(
            /\/\/..?\.(?:gold-usergeneratedcontent\.net|hitomi\.la)\//i,
            `//${subdomain}.${this.HITOMI_DOMAIN}/`
        );
    }

    hitomiImageUrl(file) {
        if (!file || !file.hash || !file.name) {
            return "";
        }

        const hash = file.hash.toLowerCase();

        let dir = "images";
        let ext = file.name.split(".").pop().toLowerCase();

        if (Number(file.hasavif) === 1) {
            dir = "avif";
            ext = "avif";
        } else if (Number(file.haswebp) === 1) {
            dir = "webp";
            ext = "webp";
        }

        const originalUrl =
            `https://a.${this.HITOMI_DOMAIN}/${this.hitomiFullPath(hash)}.${ext}`;

        return this.hitomiRewriteUrl(originalUrl, "", dir);
    }


    async getImageDataUrl(url) {


        const response = await this.request(url, {
            "Accept": "image/avif,image/webp,image/*,*/*;q=0.8",
            "User-Agent": "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
            "Accept-Language": "en-US,en;q=0.5",
        });

        const body = response.body;

        let bytes;

        if (typeof body === "string") {
            bytes = this.binaryStringToBytes(body);
        } else if (body instanceof Uint8Array) {
            bytes = body;
        } else if (body && typeof body.length === "number") {
            bytes = body;
        } else {
            throw new Error("Unsupported response body type");
        }

        const base64 = this.bytesToBase64(bytes);

        return `data:image/avif;base64,${base64}`;
    }
    bytesToBase64(bytes) {
        if (!bytes || typeof bytes.length !== "number") {
            throw new Error("Image response has no binary body");
        }

        const alphabet =
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

        let result = "";

        for (let i = 0; i < bytes.length; i += 3) {
            const a = bytes[i] & 255;
            const hasB = i + 1 < bytes.length;
            const hasC = i + 2 < bytes.length;

            const b = hasB ? bytes[i + 1] & 255 : 0;
            const c = hasC ? bytes[i + 2] & 255 : 0;

            result += alphabet[a >> 2];
            result += alphabet[((a & 3) << 4) | (b >> 4)];
            result += hasB
                ? alphabet[((b & 15) << 2) | (c >> 6)]
                : "=";
            result += hasC ? alphabet[c & 63] : "=";
        }

        return result;
    }
}

