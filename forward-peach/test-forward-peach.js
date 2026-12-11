const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, 'forward-peach.js'), 'utf8');
const origin = 'http://10.10.10.7:8900';
const pointer = 'http://files.test/demo.strm';
const signed = 'https://media.test/demo.mp4?sig=A%2FB%3D&exp=123';
const token = 'demo-only';
const row = { id: 42, name: 'Demo.strm', display_title: 'Demo', has_thumb: true, performers: ['Actor'], tags: ['Test'] };
const calls = [];
let pointerReply = { data: '\ufeff#EXTM3U\r\n' + signed + '\r\n' };
let externalUrl = '/external-stream/42?ticket=test&origin=http%3A%2F%2F10.10.10.7%3A8900';
const http = {
    async get(url, opts) {
        calls.push({ url, opts });
        if (url === pointer || url === 'http://files.test/root/A%20B/test.strm') return pointerReply;
        if (opts.headers['X-Token'] !== token) return { status: 401, data: { error: 'unauthorized' } };
        if (url === origin + '/api/media-directory') return { data: { root: 'r1', state: 'ready', relative: 'A B', focus_name: 'test.strm', files: [{ asset_id: 42, name: 'test.strm' }] } };
        if (url === origin + '/api/items') return { data: { items: [row] } };
        if (url === origin + '/api/item') return { data: { ...row, entity_refs: { performer: [{ id: 1, name: 'Actor' }] } } };
        throw new Error('unexpected GET');
    },
    async post(url, body, opts) {
        calls.push({ url, opts });
        assert.equal(url, origin + '/api/external-playback?id=42');
        assert.equal(opts.headers['X-Token'], token);
        return { data: { url: externalUrl } };
    }
};
const c = vm.createContext({ Widget: { http } });
vm.runInContext(source, c);
(async () => {
    await assert.rejects(c.loadList({}), /拒绝访问/);
    const [card] = await c.loadList({ token, page: 2 });
    assert.equal(calls.at(-1).opts.params.offset, 24);
    assert.equal(card.link, 'peach:asset:42');
    assert.equal(card.coverUrl, origin + '/poster?id=42&c=4');
    assert.equal(card.headers['X-Token'], token);
    assert.ok(!card.link.includes(token) && !card.coverUrl.includes(token));
    const detail = await c.loadDetail(card.link);
    assert.equal(calls.at(-1).opts.params.id, '42');
    assert.equal(detail.title, 'Demo');
    await c.loadList({ token, peopleId: detail.peoples[0].id });
    assert.equal(calls.at(-1).opts.params.scope_name, 'Actor');
    await c.search({ token, keyword: 'Demo' });
    assert.equal(calls.at(-1).opts.params.q, 'Demo');
    const [proxy] = await c.loadResource({ token, link: card.link });
    assert.equal(proxy.url, origin + externalUrl);
    assert.equal(proxy.customHeaders, undefined);
    const paired = { token, directId: 42, strmUrl: pointer, link: card.link };
    const start = calls.length;
    const [direct] = await c.loadResource(paired);
    assert.equal(calls.length, start + 1);
    assert.equal(calls.at(-1).url, pointer);
    assert.equal(calls.at(-1).opts.headers['X-Token'], undefined);
    assert.equal(direct.url, signed);
    assert.equal(direct.customHeaders, undefined);
    const mapping = { token, pointerRoot: 'r1', pointerBase: 'http://files.test/root', link: card.link };
    const [mapped] = await c.loadResource(mapping);
    assert.equal(mapped.url, signed);
    assert.equal(calls.at(-1).url, 'http://files.test/root/A%20B/test.strm');
    assert.equal(calls.at(-1).opts.headers['X-Token'], undefined);
    assert.equal((await c.loadResource({ ...mapping, pointerRoot: 'other' }))[0].url, proxy.url);
    assert.throws(() => c.mappedPointer({ root: 'r1', state: 'ready', relative: '..', focus_name: 'a.strm', files: [{name:'a.strm',asset_id:42}] }, 'r1', mapping.pointerBase, '42'));
    for (const body of ['# comment only', 'file:///data/private', 'https://a.test/v\nhttps://b.test/v', 'http://user:pass@host/v', '<html>login</html>']) {
        pointerReply = { data: body };
        await assert.rejects(c.loadResource(paired));
    }
    pointerReply = { status: 302, data: signed };
    await assert.rejects(c.loadResource(paired), /重定向/);
    const before = calls.length;
    for (const link of ['video:42', '42', 'peach:asset:-1', 'peach:asset:42/../43']) {
        assert.equal((await c.loadResource({ link, id: card.id, token })).length, 0);
        assert.equal(await c.loadDetail(link), null);
    }
    assert.equal(calls.length, before);
    externalUrl = '//other.test/external-stream/42?ticket=test';
    await assert.rejects(c.loadResource({ link: card.link, token }), /不匹配/);
    console.log('Peach: catalog/search, detail, scoped resources, direct/proxy separation and failure cases passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
