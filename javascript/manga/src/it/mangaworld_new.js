const mangayomiSources = [{
    "name": "MangaWorld New",
    "lang": "it",
    "baseUrl": "https://www.mangaworld.me",
    "apiUrl": "",
    "iconUrl": "https://www.mangaworld.me/public/assets/images/MangaWorldSquareLogo.png",
    "typeSource": "single",
    "isManga": true,
    "version": "0.0.1",
    "dateFormat": "",
    "dateFormatLocale": "",
    "pkgPath": "manga/src/it/mangaworld_new.js"
}];

class DefaultExtension extends MProvider {
    constructor () {
        super();
        this.client = new Client();
    }
    parseStatus(status) {
        return {
            'In corso': 0,
            'Finito': 1,
            'In pausa': 2,
            'Droppato': 3,
            'Cancellato': 3
        }[status] ?? 5;
    }
    // Nuovo sito: l'archivio e' HTML server-side (article.archive-card)
    async parseMangaList(url) {
        const res = await this.client.get(url);
        const doc = new Document(res.body);
        const list = [];
        for (const el of doc.select("article.archive-card")) {
            const a = el.selectFirst("h3.card-title a");
            if (!a) continue;
            const img = el.selectFirst("a.card-cover img");
            list.push({
                name: a.text.trim(),
                link: a.attr("href"),
                imageUrl: img ? img.attr("src") : ""
            });
        }
        const hasNextPage = doc.selectFirst("nav.pager a[rel=next]") != null;
        return { list, hasNextPage };
    }
    async getPopular(page) {
        return await this.parseMangaList(this.source.baseUrl + `/archive?sort=most_read&page=${page}`);
    }
    async getLatestUpdates(page) {
        return await this.parseMangaList(this.source.baseUrl + `/archive?sort=newest&page=${page}`);
    }
    async search(query, page, filters) {
        let url = `${this.source.baseUrl}/archive?keyword=${encodeURIComponent(query)}`;
        if (!filters || filters.length == 0) {
            return await this.parseMangaList(url + `&page=${page}`);
        }
        for (const filter of filters[0].state) {
            if (filter.state == true) url += `&type=${filter.value}`;
        }
        for (const filter of filters[1].state) {
            if (filter.state == true) url += `&genre=${filter.value}`;
        }
        for (const filter of filters[2].state) {
            if (filter.state == true) url += `&status=${filter.value}`;
        }
        for (const filter of filters[3].state) {
            if (filter.state == true) url += `&year=${filter.value}`;
        }
        url += `&sort=${filters[4].values[filters[4].state].value}`;
        return await this.parseMangaList(url + `&page=${page}`);
    }
    parseItalianDate(text) {
        const months = {gennaio:0, febbraio:1, marzo:2, aprile:3, maggio:4, giugno:5,
                        luglio:6, agosto:7, settembre:8, ottobre:9, novembre:10, dicembre:11};
        const m = /(\d{1,2})\s+([A-Za-z\u00C0-\u00FF]+)\s+(\d{4})/.exec(text || "");
        if (!m) return new Date().valueOf().toString();
        const mon = months[m[2].toLowerCase()];
        if (mon === undefined) return new Date().valueOf().toString();
        return new Date(parseInt(m[3]), mon, parseInt(m[1])).valueOf().toString();
    }
    async getDetail(url) {
        const res = await this.client.get(url);
        const doc = new Document(res.body);

        const titleEl = doc.selectFirst("h1.manga-title");
        const imgEl = doc.selectFirst(".manga-cover img");
        const plotEl = doc.selectFirst("p.manga-plot");

        let author = "", artist = "", status = 5;
        for (const f of doc.select("dl.manga-facts > div")) {
            const dt = f.selectFirst("dt");
            if (!dt) continue;
            const label = dt.text.trim().toLowerCase();
            const values = f.select("dd a").map(a => a.text.trim()).join(", ");
            if (label.startsWith("autor")) author = values;
            else if (label.startsWith("artist")) artist = values;
            else if (label.startsWith("stato")) status = this.parseStatus(values);
        }

        const genre = doc.select("ul.hero-chips li a").map(a => a.text.trim());

        const chapters = [];
        for (const row of doc.select(".volume-list li.ch-row")) {
            const a = row.selectFirst("a.ch");
            if (!a) continue;
            const nameEl = row.selectFirst(".ch-name");
            const dateEl = row.selectFirst(".ch-date");
            chapters.push({
                name: nameEl ? nameEl.text.trim() : a.text.trim(),
                url: a.attr("href"),
                dateUpload: this.parseItalianDate(dateEl ? dateEl.text : ""),
            });
        }

        return {
            name: titleEl ? titleEl.text.trim() : "",
            imageUrl: imgEl ? imgEl.attr("src") : "",
            author: author,
            artist: artist,
            status: status,
            description: plotEl ? plotEl.text.trim() : "",
            genre: genre,
            chapters: chapters
        };
    }
    async getPageList(url) {
        const res = await this.client.get(url);
        const doc = new Document(res.body);
        const pages = [];
        for (const img of doc.select(".reader-stage img[data-reader-image], .reader-stage img.reader-page")) {
            const src = (img.attr("src") || img.attr("data-src") || "").trim();
            if (src) {
                pages.push({ url: src });
            }
        }
        return pages;
    }

    getFilterList() {
        const checks = (arr) => arr.map(x => ({ type_name: 'CheckBox', name: x[0], value: x[1] }));
        const years = ['Sconosciuto'];
        for (let y = 2026; y >= 1970; y--) {
            if (y != 1978) years.push(String(y));
        }
        years.push('1968');
        return [
            {
                type_name: "GroupFilter",
                name: "Tipo",
                state: checks([
                    ['Doujinshi', 'doujinshi'],
                    ['Manga', 'manga'],
                    ['Manhua', 'manhua'],
                    ['Manhwa', 'manhwa'],
                    ['Oneshot', 'oneshot'],
                    ['Thai', 'thai'],
                    ['Vietnamita', 'vietnamese']
                ])
            },
            {
                type_name: "GroupFilter",
                name: "Generi",
                state: checks([
                    ['Adulti', 'adulti'],
                    ['Arti Marziali', 'arti-marziali'],
                    ['Avventura', 'avventura'],
                    ['Azione', 'azione'],
                    ['Commedia', 'commedia'],
                    ['Doujinshi', 'doujinshi'],
                    ['Drammatico', 'drammatico'],
                    ['Ecchi', 'ecchi'],
                    ['Fantasy', 'fantasy'],
                    ['Gender Bender', 'gender-bender'],
                    ['Harem', 'harem'],
                    ['Hentai', 'hentai'],
                    ['Horror', 'horror'],
                    ['Josei', 'josei'],
                    ['Lolicon', 'lolicon'],
                    ['Maturo', 'maturo'],
                    ['Mecha', 'mecha'],
                    ['Mistero', 'mistero'],
                    ['Psicologico', 'psicologico'],
                    ['Romantico', 'romantico'],
                    ['Sci-fi', 'sci-fi'],
                    ['Scolastico', 'scolastico'],
                    ['Seinen', 'seinen'],
                    ['Shotacon', 'shotacon'],
                    ['Shoujo', 'shoujo'],
                    ['Shoujo Ai', 'shoujo-ai'],
                    ['Shounen', 'shounen'],
                    ['Shounen Ai', 'shounen-ai'],
                    ['Slice of Life', 'slice-of-life'],
                    ['Smut', 'smut'],
                    ['Soprannaturale', 'soprannaturale'],
                    ['Sport', 'sport'],
                    ['Storico', 'storico'],
                    ['Tragico', 'tragico'],
                    ['Yaoi', 'yaoi'],
                    ['Yuri', 'yuri']
                ])
            },
            {
                type_name: "GroupFilter",
                name: "Stato",
                state: checks([
                    ['In corso', 'ongoing'],
                    ['Finito', 'completed'],
                    ['Droppato', 'dropped'],
                    ['In pausa', 'paused'],
                    ['Cancellato', 'canceled']
                ])
            },
            {
                type_name: "GroupFilter",
                name: "Anno",
                state: checks(years.map(y => [y, y]))
            },
            {
                type_name: "SelectFilter",
                type: "sort",
                name: "Ordina per",
                state: 0,
                values: [
                    ['Più letti', 'most_read'],
                    ['Meno letti', 'less_read'],
                    ['Più votati', 'top_rated'],
                    ['Più recenti', 'newest'],
                    ['Meno recenti', 'oldest'],
                    ['A-Z', 'a-z'],
                    ['Z-A', 'z-a']
                ].map(x => ({type_name: 'SelectOption', name: x[0], value: x[1] }))
            }
        ];
    }
    getSourcePreferences() {
        throw new Error("getSourcePreferences not implemented");
    }
}
