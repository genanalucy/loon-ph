const assert = require("assert/strict");
const fs = require("fs");
const vm = require("vm");

const clip = 'https://kw.phncdn.com/sample/abc123.webm?sig=a%2Fb&validto=4102444800';
const homeCard = `
<img id="getAvatar" src="//img.example/avatar.jpg">
<div class="positionRelative videoWrapper js-video-element">
  <a class="imageLink" href="/view_video.php?viewkey=abc123" data-poster="https://img.example/home.jpg"><img class="videoThumb" src="https://img.example/home.jpg" data-mediabook="${clip.replace('&', '&amp;')}"></a>
  <div class="duration"><span class="bgEffect time">12:34</span></div>
  <div class="videoUploaderBlock"><a class="uploaderLink" href="/pornstar/alice">Alice</a></div>
  <div class="videoViews"><i></i>123K</div>
  <a class="thumbnailTitle" href="/view_video.php?viewkey=abc123">Example Video</a>
</div>`;

const relatedRows = [[
  "https://img.example/related.jpg", "Related Video", "02:00", 90,
  "https://www.pornhub.com/view_video.php?viewkey=related1", 100,
  "", "Alice", "https://www.pornhub.com/pornstar/alice", "", { highResThumb: "https://img.example/related-hd.jpg" }
]];

const detail = `
<script type="application/ld+json">{"@type":"VideoObject","uploadDate":"2025-06-09T12:00:00Z","interactionStatistic":[{"interactionType":"https://schema.org/WatchAction","userInteractionCount":123456}]}</script>
<script>var VIDEO_SHOW = {"videoTitle":"Example Video","videoImage":"https://img.example/detail.jpg"};</script>
<script>var flashvars_1 = {"video_duration":754,"mediaDefinitions":[{"quality":"720","height":720,"format":"hls","videoUrl":"https://media.example/720.m3u8"},{"quality":"1080","height":1080,"format":"hls","videoUrl":"https://media.example/1080.m3u8"},{"format":"mp4","remote":true,"videoUrl":"https://www.pornhub.com/video/get_media?token=example"}]};</script>
<script>var MODEL_PROFILE = {"username":"Alice","modelProfileLink":"/pornstar/alice"};</script>
<script>var relatedVideosData = ${JSON.stringify(relatedRows)}; var x = 1;</script>`;

const calls = [];
const sandbox = {
  console,
  Widget: {
    storage: { _data: {}, get(key) { return this._data[key]; }, set(key, value) { this._data[key] = value; } },
    http: {
      get: async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith("/view_video.php")) return { data: detail };
        if (url.includes("/video/get_media")) return { data: [{ quality: "1080", height: 1080, format: "mp4", videoUrl: "https://cdn.example/1080.mp4" }] };
        if (url.endsWith('/model/first-fail/videos')) throw new Error('first works page failed');
        if (url.endsWith("/model/failing/videos") && options.params.page > 1) throw new Error("page failed");
        if (url.endsWith("/model/fifty/videos")) {
          const start = (Number(options.params.page || 1) - 1) * 20;
          return { data: Array.from({ length: 20 }, (_, i) => homeCard.replace(/abc123/g, "clip" + (start + i))).join("") };
        }
        if (url.endsWith("/model/seasons/videos")) {
          const page = Number(options.params.page || 1);
          const start = (page - 1) * 20;
          return { data: Array.from({ length: Math.max(0, Math.min(20, 45 - start)) }, (_, index) =>
            homeCard.replace(/abc123/g, "seasonVideo" + (start + index + 1))).join("") };
        }
        if (url.endsWith('/model/series/videos')) return { data: homeCard + homeCard.replace(/abc123/g, 'episode2') };
        if (url.endsWith('/model/fifty')) return { data: Array.from({ length: 21 }, (_, i) => homeCard.replace(/abc123/g, 'preview' + i)).join('') };
        if (url.endsWith("/model/target/videos")) {
          const page = Number(options.params.page || 1);
          return { data: page > 2 ? '<html>No more videos</html>' : '<h1>Target Creator</h1><ul id="mostRecentVideosSection">' +
            homeCard.replace(/abc123/g, page === 1 ? 'target456' : 'targetPage2') + '</ul>' };
        }
        if (url.endsWith("/model/target")) {
          return { data: Number(options.params.page || 1) > 2 ? "<html><body>No more videos</body></html>" :
            '<h1>Target Creator</h1>' + homeCard.replace(/abc123/g, "target456") };
        }
        if (url.endsWith("/pornstar/alice")) return { data: homeCard };
        return { data: homeCard };
      }
    }
  }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync("./forward-pornhub.js", "utf8"), sandbox);

(async () => {
  const list = await sandbox.loadList({ page: 1 });
  assert.equal(calls.length, 1, '列表不额外请求片段');
  assert.equal(list[0].previewUrl, clip);
  assert.equal(list[0].trailers[0].url, clip);
  assert.equal(list[0].videoUrl, undefined);
  assert.equal(sandbox.cardPreview('<a href="/view_video.php?viewkey=other"><img data-mediabook="'+clip+'"></a>', 'abc123'), '');
  assert.equal(sandbox.cardPreview('<a href="/view_video.php?viewkey=abc123"><video src="'+clip+'"></video></a>', 'abc123'), '');
  assert.equal(sandbox.cardPreview('<a href="/view_video.php?viewkey=abc123" data-webm="//ew.phncdn.com/p.mp4"></a>', 'abc123'), 'https://ew.phncdn.com/p.mp4');
  for (const url of ['https://kw.phncdn.com.evil.test/x.mp4', 'https://kw.phncdn.com/x.jpg', 'https://kw.phncdn.com/x.webm?hdnea=st=1~exp=2~hmac=a']) {
    assert.equal(sandbox.validPreview(url), '');
  }
  assert.equal((await sandbox.loadDetail('video:unrelated')).trailers, undefined);
  assert.equal(list.length, 1);
  assert.equal(list[0].type, "url");
  assert.equal(list[0].link, "video:abc123");
  assert.equal(list[0].peoples[0].id, "creator:pornstar/alice");
  assert.equal(list[0].posterPath, undefined);

  const detailItem = await sandbox.loadDetail("video:abc123");
  assert.equal(detailItem.title, "Example Video");
  assert.equal(detailItem.trailers[0].url, clip);
  assert.equal(detailItem.trailers[0].coverUrl, detailItem.coverUrl);
  assert.equal(detailItem.duration, 754);
  assert.equal(detailItem.peoples[0].id, "creator:pornstar/alice");
  assert.equal(detailItem.relatedItems[0].link, "video:related1");
  assert.equal(detailItem.relatedItems[0].coverUrl, "https://img.example/related-hd.jpg");

  const resources = await sandbox.loadResource({ link: "video:abc123" });
  assert.equal(resources[0].url, "https://cdn.example/1080.mp4");
  assert.equal(resources[0].name, "MP4 · 1080P");
  assert.equal(resources[0].customHeaders.Referer, "https://www.pornhub.com/");
  assert.ok(resources.some(resource => resource.url === "https://media.example/1080.m3u8"));

  const creatorWorks = await sandbox.loadList({ peopleId: "creator:pornstar/alice" });
  assert.equal(creatorWorks[0].link, "video:abc123");

  const creatorDetail = await sandbox.loadDetail("creator:pornstar/alice");
  assert.equal(creatorDetail.link, "creator:pornstar/alice");
  assert.equal(creatorDetail.mediaType, "tv");
  assert.equal(creatorDetail.posterPath, "https://img.example/avatar.jpg");
  assert.equal(creatorDetail.relatedItems, undefined);
  const firstSeason = creatorDetail;
  assert.equal(firstSeason.episodeItems.length, 1);
  assert.equal(firstSeason.episodeItems[0].link, "video:abc123");
  assert.equal(firstSeason.episodeItems[0].episode, 1);
  assert.equal(firstSeason.episodeItems[0].previewUrl, clip);
  assert.equal(firstSeason.episodeItems[0].playerType, "app");
  const episodeResources = await sandbox.loadResource(firstSeason.episodeItems[0]);
  assert.equal(episodeResources[0].url, "https://cdn.example/1080.mp4");
  assert.equal(calls[calls.length - 2].options.params.viewkey, "abc123");

  sandbox.Widget.storage.set("creator-page:model/creator-cache", homeCard);
  const callsBeforeCachedDetail = calls.length;
  const cachedCreatorDetail = await sandbox.loadDetail("creator:model/creator-cache");
  assert.equal(cachedCreatorDetail.episodeItems[0].link, "video:abc123");
  assert.equal(calls.length, callsBeforeCachedDetail + 2);

  const favorites = await sandbox.loadManualFavorites({ favoriteCreators: "https://www.pornhub.com/pornstar/alice\n/model/bob\ninvalid" });
  assert.equal(favorites.length, 2);
  assert.equal(favorites[0].link, "creator:pornstar/alice");
  assert.equal(favorites[1].link, "creator:model/bob");

  assert.equal(sandbox.WidgetMetadata.version, "1.2.12");
  const creatorWallModule = sandbox.WidgetMetadata.modules.find(module => module.id === "loadCreatorWall");
  assert.equal(sandbox.WidgetMetadata.modules.length, 8);
  assert.equal(creatorWallModule.cacheDuration, 0);
  assert.equal(creatorWallModule.params[0].type, "enumeration");
  assert.equal(creatorWallModule.params[0].enumOptions.length, 12);
  assert.equal(creatorWallModule.params[1].name, "sortOrder");
  assert.equal(creatorWallModule.params[1].enumOptions[1].value, "random");

  const creatorWall = await sandbox.loadCreatorWall({ creatorPath: "/pornstar/alice" });
  assert.equal(creatorWall.length, 1);
  assert.equal(creatorWall[0].link, "video:abc123");
  assert.equal(creatorWall[0].peoples[0].id, "creator:pornstar/alice");

  const updates = await sandbox.loadManualFavoriteUpdates({ favoriteCreators: "/pornstar/alice\n/model/bob" });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].peoples[0].id, "creator:pornstar/alice");
  assert.ok(calls.some(call => call.url.endsWith("/pornstar/alice")));
  assert.ok(calls.some(call => call.url.endsWith("/view_video.php") && call.options.params.viewkey === "abc123"));
  // 每个所属模块都应优先响应 peopleId，不能回到首页、收藏或预选演员。
  for (const name of ["loadList", "loadFavorites", "loadFavoriteUpdates", "loadRecommended", "loadManualFavorites", "loadManualFavoriteUpdates", "loadCreatorWall", "loadPopularPeople", "search"]) {
    const before = calls.length;
    const works = await sandbox[name]({
      peopleId: "creator:model/target", page: 1,
      creatorPath: "/pornstar/alice", favoriteCreators: "/model/bob", keyword: "unrelated"
    });
    assert.equal(calls.length, before + 1, name + " 只请求目标作品页");
    assert.equal(calls[before].url, "https://www.pornhub.com/model/target/videos");
    assert.equal(calls[before].options.params.page, 1);
    assert.equal(calls[before].options.params.o, 'mr');
    assert.equal(works.length, 1);
    assert.equal(works[0].link, "video:target456");
    const nextPage = await sandbox[name]({ peopleId: "creator:model/target", page: 2 });
    assert.equal(nextPage[0].link, 'video:targetPage2');
    assert.equal(calls[calls.length - 1].options.params.page, 2);
    for (const peopleId of ["", "creator:../admin", "creator:model/target?x=1",
      "creator:https://evil.test/model/target", "other:model/target"]) {
      const count = calls.length;
      assert.equal((await sandbox[name]({ peopleId })).length, 0);
      assert.equal(calls.length, count, name + " 非法演员不应发起请求");
    }
    assert.equal((await sandbox[name]({ peopleId: "creator:model/target", page: 3 })).length, 0);
  }
  const wallPage = await sandbox.loadCreatorWall({ creatorPath: "/model/target", page: 2 });
  assert.equal(wallPage[0].link, "video:targetPage2");
  assert.equal(calls[calls.length - 1].options.params.page, 2);
  for (const id of ["loadList", "loadFavorites", "loadFavoriteUpdates", "loadCreatorWall"]) {
    assert.ok(sandbox.WidgetMetadata.modules.find(module => module.id === id)
      .params.some(param => param.name === "page" && param.type === "page"));
  }
  const beforeExhausted = calls.length;
  assert.equal((await sandbox.loadManualFavorites({ page: 2 })).length, 0);
  assert.equal((await sandbox.loadManualFavoriteUpdates({ page: 2 })).length, 0);
  assert.equal(calls.length, beforeExhausted, "普通收藏列表不能重复加载第一页");
  sandbox.Widget.storage.set("creator-page:model/target", "first-page-cache");
  await sandbox.loadCreatorWall({ creatorPath: "/model/target", page: 2 });
  assert.equal(sandbox.Widget.storage.get("creator-page:model/target"), "first-page-cache");
  const hubList = await sandbox.loadPopularPeople({ favoriteCreators: "/model/target\n/pornstar/alice" });
  assert.equal(hubList.length, 1);
  assert.equal(hubList[0].type, "url");
  const hubDetail = await sandbox.loadDetail(hubList[0].link);
  assert.equal(hubDetail.link, hubList[0].link);
  assert.equal(hubDetail.peoples.length, 2);
  assert.equal(hubDetail.peoples[0].id, "creator:model/target");
  assert.equal(hubDetail.peoples[0].title, "Target Creator");
  assert.equal(hubDetail.peoples[0].avatar, "https://img.example/avatar.jpg");
  assert.equal(hubDetail.childItems, undefined);
  const hubWorks = await sandbox.loadPopularPeople({ peopleId: hubDetail.peoples[0].id });
  assert.equal(hubWorks[0].link, "video:target456");
  sandbox.Widget.storage.set("creator-page:model/series", homeCard + homeCard.replace(/abc123/g, "episode2"));
  const series = await sandbox.loadDetail("ph-season:1:model/series");
  assert.equal(series.episodeItems.length, 2);
  assert.equal(series.episodeItems[1].episode, 2);
  assert.equal(series.episodeItems[1].link, "video:episode2");
  const episodeCount = calls.length;
  await sandbox.loadResource(series.episodeItems[1]);
  assert.equal(calls[episodeCount].options.params.viewkey, "episode2");
  const season1 = await sandbox.loadDetail("ph-season:1:model/seasons");
  assert.equal(season1.episodeItems.length, 45);
  assert.equal(season1.episodeItems[44].link, "video:seasonVideo45");
  assert.equal(season1.episodeItems[44].episode, 45);
  assert.equal(season1.episodeItems[44].season, 1);
  assert.equal(season1.relatedItems, undefined);
  const seasonCalls = calls.length;
  await sandbox.loadResource(season1.episodeItems[20]);
  assert.equal(calls[seasonCalls].options.params.viewkey, "seasonVideo21");
  for (const invalid of ["ph-season:0:model/test", "ph-season:101:model/test", "ph-season:2:../test"]) {
    const before = calls.length;
    assert.equal(await sandbox.loadDetail(invalid), null);
    assert.equal(calls.length, before);
  }
  assert.equal(sandbox.creatorItem("model/no-avatar", '<img src="https://img.test/video.jpg">').coverUrl, "");
  const fiftyCalls = calls.length;
  const fifty = await sandbox.loadDetail("creator:model/fifty");
  assert.equal(fifty.episodeItems.length, 50);
  assert.equal(fifty.episodeItems[49].link, "video:clip49");
  assert.equal(calls.length - fiftyCalls, 4);
  const fiftyRequests = calls.slice(fiftyCalls).filter(call => call.url.endsWith('/model/fifty/videos'));
  assert.deepEqual(fiftyRequests.map(call => call.options.params.page), [1, 2, 3]);
  assert.ok(fiftyRequests.every(call => call.options.params.o === 'mr'));
  assert.ok(fifty.episodeItems.every(item => !item.link.includes('preview')));
  assert.equal(fifty.episodeItems[20].link, 'video:clip20');
  assert.equal(fifty.episodeItems[20].episode, 21);
  const partial = await sandbox.loadDetail("creator:model/failing");
  assert.equal(partial.episodeItems.length, 1);
  await assert.rejects(sandbox.loadDetail('creator:model/first-fail'), /first works page failed/);
  assert.equal(sandbox.Widget.storage.get('ph-episode-map:v1:model/first-fail'), undefined);
  const desktop = homeCard.replace('<div class="positionRelative videoWrapper js-video-element">', '<li class="pcVideoListItem videoblock">').replace(/<\/div>\s*$/, '</li>');
  assert.equal(sandbox.parseVideoCards(desktop)[0].link, "video:abc123");
  const scoped = '<li class="pcVideoListItem">' + homeCard.replace(/abc123/g, "navVideo") + '</li>' +
    '<ul id="modelMostRecentVideosSection">' + desktop + '</ul>';
  const scopedWorks = sandbox.creatorPageVideos(scoped);
  assert.equal(scopedWorks.length, 1);
  assert.equal(scopedWorks[0].link, "video:abc123");
  const beforeBadHub = calls.length;
  for (const link of ["ph-people:%", "ph-people:", "ph-people:" + encodeURIComponent("../bad")]) {
    assert.equal(await sandbox.loadDetail(link), null);
  }
  assert.equal((await sandbox.loadPopularPeople({ page: 2 })).length, 0);
  assert.equal(calls.length, beforeBadHub);
  const coverCard = '<img src="https://img.test/avatar.jpg"><a href="/view_video.php?viewkey=pic1"><img src="/placeholder.jpg" data-src="/fallback.jpg" data-image="//img.test/large.jpg"></a>';
  assert.equal(sandbox.videoCoverFromCard(coverCard), 'https://img.test/large.jpg');
  assert.equal(sandbox.videoCoverFromCard('<img data-image="/preview.webm" data-src="/valid.jpg" src="data:image/png;base64,x">'), 'https://www.pornhub.com/valid.jpg');
  assert.equal(sandbox.videoCoverFromCard('<img src="/blank.gif">'), '');
  assert.equal(sandbox.resourceQuality({ quality: [240, '720', 1080] }), 1080);
  assert.equal(sandbox.resourceQuality({ quality: '720p' }), 720);
  assert.equal(sandbox.resourceQuality({ quality: ['bad', null] }), 0);
  const originalGet = sandbox.Widget.http.get;
  sandbox.Widget.http.get = async (url, options) => url.endsWith('/view_video.php')
    ? { data: detail.replace('"quality":"720","height":720', '"quality":[240,720,2160]') }
    : originalGet(url, options);
  const adaptiveResources = await sandbox.loadResource({ link: 'video:abc123' });
  assert.equal(adaptiveResources[0].url, 'https://media.example/720.m3u8');
  assert.equal(adaptiveResources[0].name, 'HLS · 自适应（最高 2160P）');
  sandbox.Widget.http.get = originalGet;
  for (const data of ['<title>Just a moment...</title>', '<script src="/cdn-cgi/challenge-platform/test"></script>']) {
    assert.throws(() => sandbox.checkPageResponse({ data }), /访问验证/);
  }
  assert.throws(() => sandbox.checkPageResponse({ data: ' ', status: 200 }), /为空/);
  assert.throws(() => sandbox.checkPageResponse({ data: '<html>Unavailable</html>', status: 503 }), /HTTP 503/);
  assert.equal(sandbox.checkPageResponse({ data: '<p>Cloudflare discussion</p>' }), '<p>Cloudflare discussion</p>');
  assert.equal(sandbox.attrValue('<img data-src="/lazy.jpg" src="/real.jpg">', 'src'), '/real.jpg');
  assert.equal(sandbox.attrValue('<img data-id="wrong" id="getAvatar">', 'id'), 'getAvatar');
  assert.equal(sandbox.attrValue('<img data-src="/lazy.jpg">', 'src'), '');
  assert.equal(sandbox.attrValue('<img SRC=/plain.jpg>', 'src'), '/plain.jpg');
  const signedCover = 'https://pix-fl.phncdn.com/c6371/original_123.mp4/plain/ex:1:no/rs:fit:480:270/vts:310?hdnea=st=1~exp=2~hmac=abc';
  assert.equal(sandbox.videoCoverFromCard('<a href="/view_video.php?viewkey=pic1" data-poster="' + signedCover + '"><img src="/blank.gif"></a>'), signedCover);
  assert.equal(sandbox.videoCoverFromCard('<div data-poster="//img.test/vertical.jpg"><a href="/view_video.php?viewkey=pic1"><img src="data:image/gif;base64,x"></a></div>'), 'https://img.test/vertical.jpg');
  assert.equal(list[0].headers.Referer, 'https://www.pornhub.com/');
  assert.equal(firstSeason.episodeItems[0].headers.Referer, 'https://www.pornhub.com/');
  assert.equal(detailItem.relatedItems[0].headers.Cookie, undefined);
  assert.equal(detailItem.headers.Cookie, undefined);
  assert.equal(series.episodeItems[1].id, 'video:episode2');
  const switchStart = calls.length;
  await sandbox.loadResource({ id: series.episodeItems[1].id });
  assert.equal(calls[switchStart].options.params.viewkey, 'episode2');
  const parentStart = calls.length;
  await sandbox.loadResource({ link: 'creator:model/series', season: 1, episode: 2 });
  assert.equal(calls[parentStart].options.params.viewkey, 'episode2');
  const restarted = { console, Widget: sandbox.Widget };
  vm.createContext(restarted);
  vm.runInContext(fs.readFileSync('./forward-pornhub.js', 'utf8'), restarted);
  const restartStart = calls.length;
  await restarted.loadResource({ id: 'creator:model/series', episode: 2 });
  assert.equal(calls[restartStart].options.params.viewkey, 'episode2');
  for (const params of [{id:550}, {id:'episode2'}, {link:'other:episode2',id:'video:episode2'},
    {link:'creator:model/series',episode:0}, {link:'creator:model/series',episode:51},
    {link:'creator:model/series',episode:1.5}, {link:'creator:model/series',season:2,episode:1},
    {link:'creator:model/missing',episode:1}, {link:'creator:model/series',episode:3}]) {
    const count = calls.length;
    assert.equal((await sandbox.loadResource(params)).length, 0);
    assert.equal(calls.length, count, '无效分集不能请求或猜测影片');
  }
  assert.ok(detailItem.description.includes('观看：123456'));
  assert.ok(detailItem.description.includes('时长：12:34'));
  assert.equal(detailItem.releaseDate, '2025-06-09');
  const biographyHtml = '<section class="aboutMeSection"><div class="title">About Actor</div><div>Public biography &amp; interests</div></section>';
  assert.equal(sandbox.creatorBiography(biographyHtml), 'Public biography & interests');
  sandbox.Widget.storage.set('creator-page:model/bio', biographyHtml + homeCard);
  const bioDetail = await sandbox.loadDetail('creator:model/bio');
  assert.ok(bioDetail.description.includes('Public biography & interests'));
  assert.ok(bioDetail.description.includes('单季'));
  const desktopMeta = homeCard.replace('<div class="videoViews"><i></i>123K</div>', '<span class="views"><var>456K</var> views</span><time datetime="2025-01-02"></time>');
  const metaItem = sandbox.parseVideoCards(desktopMeta)[0];
  assert.ok(metaItem.description.includes('观看：456K'));
  assert.equal(metaItem.releaseDate, '2025-01-02');
  const recHtml = '<header>' + homeCard.replace(/abc123/g, 'navWrong') + '</header><ul id="relatedVideosListing">' + homeCard + '</ul>';
  assert.equal(sandbox.relatedItemsFromPage(recHtml).length, 1);
  assert.equal(sandbox.relatedItemsFromPage(recHtml)[0].link, 'video:abc123');
  assert.equal(sandbox.relatedItemsFromPage('<header>' + homeCard + '</header>').length, 0);
  assert.equal(sandbox.relatedItemsFromPage('var relatedVideosData = [broken]; var x=1;' + recHtml)[0].link, 'video:abc123');
  console.log("✅ Forward Pornhub mock test passed", { calls: calls.length });
})().catch(error => { console.error("❌", error); process.exit(1); });
