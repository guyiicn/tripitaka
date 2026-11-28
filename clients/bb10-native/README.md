# 大藏經 · BlackBerry 10 客户端

原生 Qt 4.8 / Cascades 客户端，面向 BlackBerry Passport（`armle-v7`，已在 BB10 `10.3.3.3216` 上验收 `0.1.0.7`）。与 Android / Web 共用 CBETA 数据格式和刻本样式；不依赖联网。

- 首页直接显示最近阅读的 10 部经，底栏提供搜索和总目录。点击记录，从上次的卷和正文位置继续。超过 10 部只会移出首页列表，并不会删除进度。
- 阅读保留右至左固定字格、句读和双行夹注。字体、每列字数、夹注和卷内目录使用独立的原生界面。
- `Q` / `P` 前后翻页，`M` 目录，`B` 回首页；音量键也可翻页。底栏进入全屏，轻点正文中间或按 `F` 唤回操作栏，可从溢出菜单退出全屏。

## 经藏库与安装

经藏库必须在已挂载的 microSD 卡上，路径为 `tripitaka-bb10/tripitaka.db`（相对于 SD 卡根目录）。它不在 BAR 内，也不会回退到手机内置存储。可使用本地准备步骤提取的 SQLite 文件，或使用项目 `pipeline/` 生成兼容的库。阅读进度与设置保存在应用私有数据中，不写入经藏库。

安装前先把库复制到 SD 卡。`tools/install-guarded.sh` 会在调用用户提供的已认证 BAR 安装器前，验证包名、包完整性、SD 卡确实已挂载且库存在。需已有获授权的设备 SSH 连接和固定主机密钥；安装器必须指向同一台设备。例如：

```sh
BB10_SSH_TARGET=passport bash tools/install-guarded.sh \
  build/tripitaka-bb10-0.1.0.7.bar your-bb10-installer [options]
```

## 本地构建

需要 Python 3（`fonttools`、`brotli`）、`git`、`unzip`、Docker 和 BlackBerry 10 NDK 容器 `yamsergey/bb10-ndk:0.6`。从此目录运行：

```sh
python3 -m venv build/venv
build/venv/bin/pip install fonttools brotli
PYTHON=build/venv/bin/python bash tools/prepare-local-build.sh /path/to/tripitaka-1.0.1.apk
python3 verify-resources.py # 可选，需要 zstd CLI；只读检查数据库和版式资源

docker run --rm --network none --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD:/src" -w /src yamsergey/bb10-ndk:0.6 bash tools/build-inside.sh
```

准备脚本会校验 [上游 Android v1.0.1 APK](https://github.com/guyiicn/tripitaka/releases/tag/v1.0.1)，提取所需的资源，并准备固定版本的 zstd 解码器。字体仅在本地由 WOFF2 转为 BB10 可用的 WOFF，逐个比对字符映射。生成的 BAR 位于 `build/tripitaka-bb10-0.1.0.7.bar`。没有设备签名或侧载环境时，可用 `tools/build-inside.sh compile` 只验证 ARM 编译。

可选回归：用 `python3 tools/reader-fixtures.py` 生成实际经卷样本，通过 stdin 传给 `node tools/test-reader-host.cjs`（需 `jsdom`），或 `node tools/test-reader-layout.cjs`（需 `playwright-core`，以 `CHROMIUM` 指定本地 Chromium）。浏览器测试不替代 Passport 实际显示。

## 许可

客户端源代码随本项目按 MIT 发布。经文、字体许可分别见根目录 [NOTICE](../../NOTICE.md)。GitHub 的 BB10 Release 发布源代码，不附经文数据库或含转换字体的 BAR；本地编译和再分发请遵守相应的资源许可。
