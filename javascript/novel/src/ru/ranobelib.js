const mangayomiSources = [{
    "name": "RanobeLib",
    "lang": "ru",
    "baseUrl": "https://ranobelib.me/ru?section=home-updates",
    "apiUrl": "https://api.cdnlibs.org/api/",
    "iconUrl": "https://ranobelib.me/static/images/logo/rl/favicon.ico",
    "typeSource": "single",
    "itemType": 2,
    "isNsfw": true,
    "version": "0.0.2",
    "pkgPath": "novel/src/ru/ranobelib.js",
    "notes": ""
}];

class DefaultExtension extends MProvider {
    constructor () {
        super();
        this.client = new Client();
        this.api = "https://api.cdnlibs.org/api"
        this.apiHeaders = {
            'accept': '*/*',
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            "Site-Id": "3",
            "Referer": "https://ranobelib.me/"};
        this.getFilterUrl = this.api + '/constants?fields[]=genres&fields[]=tags&fields[]=types&fields[]=scanlateStatus&fields[]=status&fields[]=format&fields[]=ageRestriction';
    }
parseStatus(status) {
        return {
            "Онгоинг": 0,
            "Завершён": 1,
            "Приостановлен": 2,
            "Выпуск прекращён": 3,
            "Анонс": 4
        }[status] ?? 5;
    }
    async parseRanobeList(url) {
        const res = await this.client.get(url, this.apiHeaders);
        const json = JSON.parse(res.body);
        let mangas = json.data.map(manga => ({
            name: manga.rus_name,
            imageUrl: manga.cover.default,
            link: manga.slug_url
        }));
        return { "list": mangas, "hasNextPage": json.meta.has_next_page };
    }
    async getPopular(page) {
        return await this.parseRanobeList(this.api + `/manga?site_id%5B0%5D=3&page=${page}`);
    }
    async getLatestUpdates(page) {
        return await this.parseRanobeList(this.api + `/manga?site_id%5B0%5D=3&page=${page}&sort_by=last_chapter_at`);
    }
    async getDetail(url) {
        const infoRes = await this.client.get(`${this.api}/manga/${url}?fields%5B0%5D=background&fields%5B1%5D=eng_name&fields%5B2%5D=otherNames&fields%5B3%5D=summary&fields%5B4%5D=releaseDate&fields%5B5%5D=country&fields%5B6%5D=type_id&fields%5B7%5D=caution&fields%5B8%5D=views&fields%5B9%5D=close_view&fields%5B10%5D=rate_avg&fields%5B11%5D=rate&fields%5B12%5D=genres&fields%5B13%5D=tags&fields%5B14%5D=teams&fields%5B15%5D=user&fields%5B16%5D=franchise&fields%5B17%5D=authors&fields%5B18%5D=publisher&fields%5B19%5D=userRating&fields%5B20%5D=moderated&fields%5B21%5D=metadata&fields%5B22%5D=metadata.count&fields%5B23%5D=metadata.close_comments&fields%5B24%5D=translation_quality_rating&fields%5B25%5D=manga_status_id&fields%5B26%5D=chap_count&fields%5B27%5D=status_id&fields%5B28%5D=extra_release_status&fields%5B29%5D=artists&fields%5B30%5D=format`, this.apiHeaders);
        const chapterRes = await this.client.get(`${this.api}/manga/${url}/chapters`, this.apiHeaders);
        
        const info = JSON.parse(infoRes.body).data;
        const chapters = JSON.parse(chapterRes.body).data;
        const chapterBaseUrl = `${this.api}/manga/${url}/chapter`;
        return {
            name: info.name,
            imageUrl: info.cover.default,
            author: info.authors.map(x => x.name).join(', '),
            artist: info.artists.map(x => x.name).join(', '),
            status: this.parseStatus(info.status.label),
            description: info.summary.content[0].content[0].text,
            genre: info.genres.map(x => x.name),
            chapters: chapters.map(c => ({
                name: `Том ${c.volume} Глава ${c.number}` + (c.name ? `: ${c.name}` : ''),
                url: `${chapterBaseUrl}?number=${c.number}&volume=${c.volume}`,
                dateUpload: new Date(c.branches[0].created_at).valueOf().toString(),
                scanlator: c.branches[0].teams.map(x => x.name).join(', ')
            })).reverse()
        };
    }

    getHeaders(url) {
        throw new Error("getHeaders not implemented");
    }
    get supportsLatest() {
        throw new Error("supportsLatest not implemented");
    }
    async search(query, page, filters) {
        throw new Error("search not implemented");
    }
    
    async getHtmlContent(name, url) {
        const response = await this.client.get(
            url,
            this.apiHeaders
        );

        if (!response || !response.body) {
            throw new Error("RanobeLib: пустой ответ сервера");
        }

        const json = JSON.parse(response.body);

        if (!json.data) {
            throw new Error(
                "RanobeLib: отсутствует data в ответе API"
            );
        }

        const data = json.data;
        const content = data.content;

        if (!content) {
            throw new Error(
                "RanobeLib: содержимое главы отсутствует"
            );
        }

        // На случай, если API когда-нибудь вернёт готовый HTML.
        if (typeof content === "string") {
            return content;
        }

        const html = this.renderProseMirror(content);

        if (!html.trim()) {
            throw new Error(
                "RanobeLib: не удалось преобразовать содержимое главы"
            );
        }

        return html;
    }

    async cleanHtmlContent(html) {
        return html || "";
    }

    
    escapeHtml(value) {
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    absoluteUrl(url) {
        if (!url) return "";
        url = String(url);

        if (/^https?:\/\//i.test(url)) return url;
        if (url.indexOf("//") === 0) return "https:" + url;

        return "https://ranobelib.me" +
            (url.charAt(0) === "/" ? "" : "/") + url;
    }

    renderMarks(text, marks) {
        let result = this.escapeHtml(text);

        if (!Array.isArray(marks)) return result;

        for (let i = 0; i < marks.length; i++) {
            const mark = marks[i];
            const attrs = mark.attrs || {};

            switch (mark.type) {
                case "bold":
                    result = "<strong>" + result + "</strong>";
                    break;

                case "italic":
                    result = "<em>" + result + "</em>";
                    break;

                case "underline":
                    result = "<u>" + result + "</u>";
                    break;

                case "strike":
                    result = "<del>" + result + "</del>";
                    break;

                case "code":
                    result = "<code>" + result + "</code>";
                    break;

                case "link": {
                    const href = String(attrs.href || "");
                    if (/^https?:\/\//i.test(href)) {
                        result = '<a href="' +
                            this.escapeHtml(href) +
                            '">' + result + "</a>";
                    }
                    break;
                }
            }
        }

        return result;
    }

    renderProseMirror(node) {
        if (!node) return "";

        if (Array.isArray(node)) {
            return node.map(item => this.renderProseMirror(item)).join("");
        }

        if (typeof node === "string") {
            return this.escapeHtml(node);
        }

        const children = this.renderProseMirror(node.content || []);
        const attrs = node.attrs || {};

        switch (node.type) {
            case "doc":
                return children;

            case "text":
                return this.renderMarks(node.text || "", node.marks);

            case "paragraph":
                return "<p>" + children + "</p>";

            case "heading": {
                const level = Math.max(1, Math.min(6,
                    Number(attrs.level) || 2
                ));
                return "<h" + level + ">" + children +
                    "</h" + level + ">";
            }

            case "blockquote":
                return "<blockquote>" + children + "</blockquote>";

            case "horizontalRule":
                return "<hr/>";

            case "hardBreak":
                return "<br/>";

            case "bulletList":
                return "<ul>" + children + "</ul>";

            case "orderedList":
                return "<ol>" + children + "</ol>";

            case "listItem":
                return "<li>" + children + "</li>";

            case "image": {
                const src = this.absoluteUrl(attrs.src || attrs.url);
                if (!src) return "";
                return '<img src="' + this.escapeHtml(src) +
                    '" alt="' + this.escapeHtml(attrs.alt || "") +
                    '"/>';
            }

            default:
                return children;
        }
    }

    // For anime episode video list
    async getVideoList(url) {
        throw new Error("getVideoList not implemented");
    }
    // For manga chapter pages
    async getPageList(url) {
        throw new Error("getPageList not implemented");
    }
    getFilterList() {
        throw new Error("getFilterList not implemented");
    }
    getSourcePreferences() {
        throw new Error("getSourcePreferences not implemented");
    }
}
