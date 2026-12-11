# Peach 馆藏 · Forward Widget（0.1.0 原型）

目标：让 Forward 浏览 Peach 已整理的媒体资料，并在起播时选择正确资源。不修改 Peach 镜像，不需要另起容器。**Peach 外播中转不等于 STRM 上游直连。**

## 首次测试

1. 在可访问 Peach 的可信局域网中，向 Forward 导入本目录的 `forward-peach.js`（或自行托管这个 JS 再导入）。此版只连接 `http://10.10.10.7:8900`；手机需允许本地网络访问。
2. 在 Widget 设置中填写 **Peach 访问口令**（API 的 `X-Token`，不是网页密码）。不要发送给他人。普通 Widget 参数、导出、云同步和模块调试信息不等于钥匙串。当前私网 HTTP 不加密，只在信任的网络使用。封面请求也需口令，JS 仅为固定 Peach 来源的封面设置鉴权头。不要共享原始卡片日志。
3. 添加「馆藏海报墙」，按最近入库/每日轮换浏览或使用搜索。点开资产，查看简介中的 Peach ID，先用默认「Peach 中转」验证 Forward 能否播放。遇到 401 应检查访问口令，不应关闭 Peach 的认证。
4. **真直连单片试验（可选）**：选择你确认配对的一部影片，将其 Peach 资产 ID 及对应的 `.strm` **文本文件地址**填入两个直连测试参数。这个地址需要已经能在手机直接返回文本，不是 `/stream`、分享网页、容器路径或需要传入 Peach 账号的接口。只对这个 ID 生效，配错会播放错片，清空即可取消。不要为了测试公开整个目录。
5. **批量直连（可选，不需要逐片配对）**：如果已有受控的局域网 HTTP(S) 只读文件服务，并且文件树与某个 Peach 媒体根完全一致，可以设置「STRM 根 ID」及「文件源」两个参数。根 ID 是 Peach 媒体根的稳定 ID（不是媒体库 ID 或容器路径）。起播时用 `/api/media-directory?asset=ID` 定位，仅在 `state=ready`、根匹配、`focus_name` 为 `.strm` 且 `files` 中名称与资产 ID 对应时，才使用编码后的相对路径读取对应指针。根不匹配或不是 STRM 时走明确标注的中转；定位/文本请求失败则报错。不会遍历或导出整个媒体库。此版不代管文件源认证，不转发 Peach 口令；文件源不能依赖自定义鉴权头或重定向。

**如何区分结果：**线路名「STRM 上游直连」表示播放 URL 来自 STRM 的正文；播放器不经过 Peach 媒体代理（上游本身是否再中转由该 URL 决定）。「Peach 中转」表示只把外部播放器换成了 Forward，媒体流仍经 Peach。没有现成文件源时，安装这个 Widget **不能**让 Peach 自动暴露 STRM 原文。

## 已核对的 0.65.0 接口

依据 [Peach v0.65.0 API](https://github.com/peach-mitao/peach/blob/v0.65.0/docs/zh-CN/dev/API.md)、[媒体路由](https://github.com/peach-mitao/peach/blob/v0.65.0/src/peach/routes_media.py)、[STRM 代理](https://github.com/peach-mitao/peach/blob/v0.65.0/src/peach/strm_stream.py) 及 [目录定位](https://github.com/peach-mitao/peach/blob/v0.65.0/src/peach/web_media_directory.py)。Widget 为独立实现。

| Peach 功能 | 本版 Forward 对应方式 |
| --- | --- |
| 馆藏、分页、搜索 | `/api/items`，每页 24，按 offset 翻页；搜索传 `q` |
| 作品详情、演员、标签 | `/api/item?id=…`；详情人物/标签点击回到列表，按 `scope_kind` 和 `scope_name` 请求 |
| 海报、缩略图 | 只使用本站 `/cover`、`/poster`；无图时不假造封面 |
| 外部播放器 | 起播才 `POST /api/external-playback?id=…`（签发票据，不编辑馆藏）；播放器取同资产 `/external-stream/…`，不带长期口令 |
| STRM 真直连 | 仅在用户配置的指针来源读取正文；支持 BOM、注释、单个 HTTP(S) URL，保留原始签名编码，不预探测上游 |
| 其他可移植入口 | `/api/index` 人物/厂牌/系列/标签名册，`/api/facets` 筛选，`/api/related` 相关影片，`/api/playlists` 片单、`/api/player/recent` 续播；**未在本版实现** |

## 验证和边界

运行 `node forward-peach/test-forward-peach.js`。离线覆盖分页/搜索、人物筛选、封面鉴权、资源来源隔离、单片和根映射、签名保留、无效 STRM 与错误外播地址。**不能用 mock 代替实际手机播放。**

本机匿名访问返回登录重定向，馆藏 API 返回 401；未读取用户口令、真实馆藏或 STRM，未验证用户网络中的端到端播放。请用一部已知影片测试是否为正确内容、能否起播和拖动；无需提供口令、目录列表或签名地址。

`loadDetail(link)` 没有全局参数。本版只在当前脚本上下文保留口令，不主动写 `Widget.storage`，若客户端重建上下文，详情只能返回最小条目，影片信息以原始列表卡片为准；播放需要客户端将全局参数传入 `loadResource`。在线关注资产、需专属来源头/登录的上游、ISO、字幕、收藏写回和播放进度同步不在本版验收范围内。
