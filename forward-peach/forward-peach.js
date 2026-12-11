WidgetMetadata = {
    id: "forward.peach.library", title: "Peach 馆藏", version: "0.1.0", requiredVersion: "0.0.1",
    description: "Peach 0.65 馆藏、搜索、演员/标签筛选与 STRM 播放原型", author: "genanalucy",
    detailCacheDuration: 0,
    globalParams: [
        { name: "token", title: "Peach 访问口令", type: "input", description: "仅在本机填写，不是网页密码。不要分享参数或导出。" },
        { name: "directId", title: "直连测试：Peach 资产 ID", type: "input", description: "可选；与下面的一份 STRM 一一对应" },
        { name: "strmUrl", title: "直连测试：STRM 文本的 HTTP(S) 地址", type: "input", description: "仅用于指定资产；不是 Peach /stream，也不是容器路径" },
        { name: "pointerRoot", title: "可选：STRM 根 ID", type: "input", description: "Peach 中与现有只读 HTTP 文件源对应的 root，不是 library ID" },
        { name: "pointerBase", title: "可选：该根对应的 HTTP(S) 文件源", type: "input", description: "已存在且手机可访问，目录结构完全相同；不要为此公开媒体目录" }
    ],
    modules: [
        { id: "library", title: "馆藏海报墙", functionName: "loadList", cacheDuration: 0, params: [
            { name: "sort", title: "排序", type: "enumeration", value: "new", enumOptions: [{ title: "最近入库", value: "new" }, { title: "每日轮换", value: "daily" }] },
            { name: "page", title: "页码", type: "page" }
        ] },
        { id: "loadResource", title: "播放", functionName: "loadResource", type: "stream", cacheDuration: 0, params: [] }
    ],
    search: { title: "搜索馆藏", functionName: "search", params: [{ name: "keyword", title: "关键词", type: "input" }, { name: "page", title: "页码", type: "page" }] }
};

// 不接受条目或搜索参数提供的服务器地址。访问口令只发给此固定来源。
const SERVER = "http://10.10.10.7:8900";
const PAGE = 24;
let sessionToken = "";
let haveListContext = false;

function assetId(link) {
    const m = /^peach:asset:([1-9]\d*)$/.exec(String(link || ""));
    return m && Number.isSafeInteger(Number(m[1])) ? m[1] : "";
}
function credential(params) {
    const token = String(params.token || "").trim();
    if (/[\r\n]/.test(token)) throw new Error("访问口令格式不正确");
    return token;
}
async function jsonApi(method, path, query, token) {
    const headers = { Accept: "application/json" };
    if (token) headers["X-Token"] = token;
    const options = { params: query, headers, allow_redirects: false };
    let res;
    try {
        res = method === "POST" ? await Widget.http.post(SERVER + path, {}, options) : await Widget.http.get(SERVER + path, options);
    } catch (_) { throw new Error("Peach 请求失败：请检查局域网连接、访问口令及客户端 HTTP 权限"); }
    const status = Number(res && (res.status || res.statusCode));
    const data = res && res.data;
    if (status === 401 || status === 403 || data && data.error === "unauthorized") throw new Error("Peach 拒绝访问：请在组件设置填写有效的 Peach 访问口令");
    if (status >= 300 || !data || typeof data !== "object" || data.error) throw new Error("Peach 接口未返回有效数据" + (status ? "（HTTP " + status + "）" : ""));
    return data;
}
function names(values) {
    return Array.isArray(values) ? values.map(v => typeof v === "string" ? v : v && (v.name || v.k)).filter(v => typeof v === "string" && v.trim()) : [];
}
function movie(row) {
    const link = "peach:asset:" + row.id;
    if (!assetId(link)) return null;
    const people = names((row.entity_refs || {}).performer || row.performers);
    const tags = names(row.tags);
    const cover = row.has_cover && (row.cover_key || row.code)
        ? SERVER + "/cover?thumb=2&code=" + encodeURIComponent(row.cover_key || row.code)
        : row.has_thumb || row.has_local_poster ? SERVER + "/poster?id=" + row.id + "&c=4" : "";
    return { id: link, type: "url", link, title: row.display_title || row.title || row.catalog_title || row.name || row.code || "资产 " + row.id,
        coverUrl: cover, duration: Number(row.duration) || undefined, releaseDate: row.release_date || "",
        description: [row.code, row.studio, tags.join(" · "), "Peach ID: " + row.id].filter(Boolean).join("\n"),
        peoples: people.map(title => ({ id: "peach:performer:" + title, title, role: "演员" })),
        genreItems: tags.map(title => ({ id: "peach:tag:" + title, title })), playerType: "app" };
}
function withArt(item, token) {
    return item.coverUrl && token ? Object.assign({}, item, { headers: { "X-Token": token } }) : item;
}
async function browse(params, searching) {
    const token = credential(params);
    sessionToken = token;
    haveListContext = true;
    const page = Number(params.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger((page - 1) * PAGE)) return [];
    const query = { limit: PAGE, offset: (page - 1) * PAGE, count: 0, sort: params.sort === "daily" ? "daily" : "new" };
    if (params.peopleId != null || params.genreId != null) {
        const who = params.peopleId != null;
        const prefix = who ? "peach:performer:" : "peach:tag:";
        const raw = String(who ? params.peopleId : params.genreId);
        if (!raw.startsWith(prefix) || !raw.slice(prefix.length)) return [];
        query.scope_kind = who ? "performer" : "tag";
        query.scope_name = raw.slice(prefix.length);
    } else if (searching) {
        query.q = String(params.keyword || "").trim();
        if (!query.q) return [];
    }
    const data = await jsonApi("GET", "/api/items", query, token);
    if (!Array.isArray(data.items)) throw new Error("无法识别 Peach 馆藏列表");
    return data.items.map(movie).filter(Boolean).map(item => withArt(item, token));
}
async function loadList(params = {}) { return browse(params, false); }
async function search(params = {}) { return browse(params, true); }
async function loadDetail(link) {
    const id = assetId(link);
    if (!id) return null;
    // 部分客户端重新创建 JS 上下文，不将长期口令写进 link、storage 或日志。
    if (!haveListContext) return { id: link, link, type: "url", playerType: "app" };
    const row = await jsonApi("GET", "/api/item", { id }, sessionToken);
    if (String(row.id) !== id) throw new Error("Peach 详情身份不匹配");
    return withArt(movie(row), sessionToken);
}

function httpUrl(input) {
    const value = String(input || "").trim();
    // 不重写目标的路径与签名；拒绝协议外的指针、URL 内账号密码及控制字符。
    if (/[\s\\\x00-\x1f\x7f]/.test(value) || !/^https?:\/\/(?:[A-Za-z0-9.-]+|\[[A-Fa-f0-9:]+\])(?::\d{1,5})?(?:[/?#]|$)/i.test(value)) throw new Error("只支持一个有效的 HTTP(S) 媒体地址");
    return value;
}
function strmTarget(text) {
    if (typeof text !== "string" || text.length > 65536) throw new Error("STRM 必须是小型文本文件");
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith("#"));
    if (lines.length !== 1) throw new Error("STRM 必须仅包含一个媒体 URL");
    return httpUrl(lines[0]);
}
function mappedPointer(position, root, base, id) {
    if (position.state !== "ready" || position.root !== root || !/\.strm$/i.test(position.focus_name || "")) return "";
    // 不猜文件名；要求定位结果中的文件与 Peach 资产 ID 再次匹配。
    if (!Array.isArray(position.files) || !position.files.some(f => f.name === position.focus_name && String(f.asset_id) === id)) return "";
    const folders = position.relative ? String(position.relative).split("/") : [];
    const segments = folders.concat(position.focus_name);
    if (segments.some(s => !s || s === "." || s === ".." || /[\/\\\x00-\x1f]/.test(s))) throw new Error("STRM 相对路径无效");
    const url = httpUrl(base);
    if (/[?#]/.test(url)) throw new Error("文件源需填写不含查询参数的根目录地址");
    return url.replace(/\/+$/, "") + "/" + segments.map(encodeURIComponent).join("/");
}
async function loadResource(params = {}) {
    const id = assetId(params.link != null ? params.link : params.id);
    if (!id) return [];
    let pointer = "";
    if (String(params.directId || "").trim() === id) pointer = httpUrl(params.strmUrl);
    else if (params.pointerRoot || params.pointerBase) {
        if (!params.pointerRoot || !params.pointerBase) throw new Error("请同时填写 STRM 根 ID 与文件源地址");
        const position = await jsonApi("GET", "/api/media-directory", { asset: id }, credential(params));
        pointer = mappedPointer(position, String(params.pointerRoot).trim(), params.pointerBase, id);
    }
    if (pointer) {
        let res;
        try { res = await Widget.http.get(pointer, { allow_redirects: false, headers: { Accept: "text/plain" } }); }
        catch (_) { throw new Error("无法读取指定的 STRM 文本；请检查文件地址和手机访问权限"); }
        if (!res || Number(res.status || res.statusCode) >= 300) throw new Error("STRM 文本不可访问或发生重定向");
        return [{ name: "STRM 上游直连", url: strmTarget(res.data), playerType: "app" }];
    }
    const data = await jsonApi("POST", "/api/external-playback?id=" + id, {}, credential(params));
    if (typeof data.url !== "string" || !data.url.startsWith("/external-stream/" + id + "?") || /[\s\\#]/.test(data.url)) throw new Error("Peach 返回的外播地址与资产不匹配");
    return [{ name: "Peach 中转（外部播放器票据）", url: SERVER + data.url, playerType: "app" }];
}
