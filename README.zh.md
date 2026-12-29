# 卡提希娅语音包 · Cartethyia Voice

[English](README.md) | 中文

一个给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）Web 界面用的非官方同人语音包：用**卡提希娅的中配声线**（云鹤追）朗读助手的最终回复。

- 每条已经完成的助手回复旁会出现「朗读 / 停止」按钮。
- 输入框左侧的扬声器按钮打开语音包面板：引擎状态、自动朗读开关、语速、试听、刷新状态。
- 可开启「自动朗读新回复」，默认关闭；只朗读开启之后到达的新回复，不会补读历史消息。
- 语音完全在本机生成。对话文本只发给 `127.0.0.1` 上的 DSH 插件路由，不上传云端。
- 朗读前会去掉 Markdown 标记、代码块和网址；长回复按句切块合成，边生成边播放。
- 生成的 WAV 会缓存；相同文本与语速第二次朗读直接命中缓存。

> 这是非官方同人项目，与库洛游戏、配音演员、DeepSeek 均无关联。详见 [第三方声明](THIRD_PARTY_NOTICES.md)。

## 效果

语音包使用 GPT-SoVITS 的中配参考音（「获得补给·三」：*这一章，就叫《骑士的大丰收》吧？*）做零样本音色参考，再由本地 Mini-GPT-SoVITS 引擎（v2ProPlus）合成任意文本。

- 单句示例「漂泊者，欢迎回来。今天，也让我陪你一起走下去吧。」约 4.5 秒音频。
- 首次朗读会启动引擎；随后同一进程内的短句通常约 1 秒合成完成。
- 引擎空闲 10 分钟后自动关闭并释放显存，下次朗读时按需启动。

## 环境要求

- Windows 10/11（Mini-GPT-SoVITS 的集成包是 Windows x64）。
- 建议 NVIDIA 显卡（本机验证环境为 RTX 4070 Laptop 8GB）；CPU 也能运行，但会明显更慢。
- 约 10 GB 可用磁盘空间：引擎压缩包约 3.8 GB，解压后约 5.8 GB，首次朗读还会下载约 326 MB 的 v2ProPlus 权重。
- 已安装并可运行的 DSH Web 配置（`web` profile）。
- 安装引擎时使用 Node.js 20+ 和 7-Zip。

## 安装

以下命令在仓库根目录执行。

### 1. 下载并准备引擎

```powershell
npm run setup
```

`setup` 会：

1. 从 ModelScope 下载固定的 Mini-GPT-SoVITS Windows 集成包（带 Python、PyTorch、FFmpeg 和 GPT-SoVITS 基础组件）。
2. 校验 SHA-256，解压到 `$DSH_HOME/cartethyia-voice/engine`（通常是 `C:\Users\<你>\.dsh\cartethyia-voice\engine`）。
3. 写入 `$DSH_HOME/cartethyia-voice/engine.json`，告诉插件引擎在哪里。

已有解压好的 Mini-GPT-SoVITS 时，可跳过下载：

```powershell
node scripts/setup.mjs --engine-root "D:\AI\Mini-GPT-SoVITS-20261219-354bb5e-windows-x64"
```

检查安装状态：

```powershell
npm run doctor
```

> 安装脚本只接受 Mini-GPT-SoVITS 集成包（目录内有 `python\python.exe` 和 `mini_gpt_sovits`）。上游原版 GPT-SoVITS 仓库的目录结构不同，不能直接作为 `--engine-root`。

### 2. 把语音包安装到 DSH profile

在 DSH 源码检出目录中执行（把路径换成你的仓库位置）：

```powershell
pnpm dsh plugin --profile web add "E:\dsh_projects\work_place\cartethyia-voice"
```

或者，若 `dsh` 已经在 `PATH` 中：

```powershell
dsh plugin --profile web add "E:\dsh_projects\work_place\cartethyia-voice"
```

也可以在 DSH Web 侧栏的「插件」页里用「安装插件 / Install from path」选择这个目录。

安装完成后，`web` profile 的 `package.json` 会多出 `cartethyia-voice` 依赖，并把它加入 `dsh.profile.bundles`。DSH 重新加载插件后，输入框工具行会出现扬声器按钮。

### 3. 开始使用

- 鼠标移到一条**已经完成**的助手回复上，点击动作行里的扬声器图标「朗读这条回复」。
- 点击输入框左侧的扬声器按钮打开语音包面板，点击「试听」。
- 首次朗读会等待引擎启动，通常需要几十秒；之后短句合成很快。
- 面板里的「自动朗读新回复」打开后，下一条新的最终回复会自动播放。浏览器要求先有一次用户交互，所以请在打开开关（或点击任意位置）后再让助手回复。

## 配置

运行时数据放在 `$DSH_HOME/cartethyia-voice`：

```text
engine.json        引擎与模型位置
cache/             合成后的 WAV 缓存
downloads/         setup 下载的引擎压缩包（安装后可删）
```

`engine.json` 常用字段：

```json
{
  "engineRoot": "C:\\Users\\you\\.dsh\\cartethyia-voice\\engine",
  "python": "C:\\Users\\you\\.dsh\\cartethyia-voice\\engine\\python\\python.exe",
  "model": "XXXXRT/GPT-SoVITS-v2ProPlus",
  "hub": "modelscope",
  "disableTriton": true
}
```

- `model`：Mini-GPT-SoVITS 的模型名或本地 checkpoint 目录。默认使用带音色相似度增强的 `v2ProPlus`。
- `hub`：`modelscope` 或 `huggingface`。ModelScope 对国内网络更友好。
- `disableTriton`：默认 `true`。当前固定版本的 Mini 包自带 Python 3.15，Triton 的 tcc 编译器无法针对这套头文件编译 CUDA 辅助模块；关闭后走纯 PyTorch 的 GPU 路径，语音合成正常。只有确认你的环境能编译 Triton 时才改为 `false`。
- `idleTimeoutMs`：可选，空闲关闭引擎的毫秒数，默认 600000（10 分钟）。
- `port`：可选，固定端口；默认自动选择空闲回环端口。

也可以用环境变量覆盖：`CARTETHYIA_VOICE_HOME`、`CARTETHYIA_VOICE_ENGINE`、`CARTETHYIA_VOICE_PYTHON`。修改 `engine.json` 后点击面板的「刷新状态」即可生效，不必重启 DSH。

## 工作原理

```text
DSH Web (client.js)
  ├─ 助手回复动作行：朗读 / 停止
  ├─ 输入框左侧：语音包开关
  ├─ 输入框浮层：语音包面板
  └─ Web Audio 播放
        │ 同源 POST /dsh-cartethyia-voice/tts
        ▼
DSH Host (index.js)
  ├─ 校验 gate header、文本长度、语速
  ├─ 查询 / 生成 cache/*.wav
  ├─ 按需启动 Mini-GPT-SoVITS 子进程
  └─ 调用本机 /v1/audio/speech
        ▼
Mini-GPT-SoVITS（Python + PyTorch + v2ProPlus）
```

- Host 只注册两条回环路由：`GET /dsh-cartethyia-voice/status` 与 `POST /dsh-cartethyia-voice/tts`。两者都要求请求头 `x-dsh-cartethyia-voice: speak`。
- 浏览器端只用 Web Audio，不接触模型文件；朗读按钮在合成中显示旋转图标，点击即可停止。
- 自动朗读只在消息最终完成时触发一次；同一会话同一条消息不会重复播放。
- 声音参考、模型和生成音频都在本机；仓库不包含模型权重。

更细的接口、缓存键和生命周期见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 已知限制

- 只有「中配」一个声线；目前参考文本与合成语言为简体中文。中英混排里的英文片段会按中文模式处理。
- 真实流式（边合成边返回音频块）尚未实现；当前是按句分块，生成完一块播放一块，长文本第一块仍要等待一次合成。
- 自动朗读的音频需要浏览器允许自动播放。页面刷新后若自动朗读没有声音，点击一次朗读按钮或页面任意位置即可重新武装音频上下文。
- 第一次启动引擎/首次下载 v2ProPlus 需要网络；之后可离线使用。
- 只支持 Mini-GPT-SoVITS 集成包；不支持直接把原版 GPT-SoVITS 目录或其它 TTS 引擎接进来。
- 参考音是游戏内角色台词，不含背景音乐，但不代表配音演员或版权方授权了 AI 克隆。请勿商用、冒充真人或冒充官方内容。

## 卸载

```powershell
pnpm dsh plugin --profile web remove cartethyia-voice
```

如要腾出磁盘，可再删除 `$DSH_HOME/cartethyia-voice` 和仓库内的 `.local`（如果存在）。

## 开发与验证

```powershell
npm run check   # Node 语法检查
npm test        # 包结构、路由、WAV 参考音等 smoke tests
npm run doctor  # 检查引擎与参考音
```

本仓库的验证记录见 [docs/VERIFICATION.md](docs/VERIFICATION.md)。参考音来源与授权说明见 `voices/cartethyia-cn/voice.json`、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 参考与致谢

- [GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS) — RVC-Boss，MIT。
- [Mini-GPT-SoVITS](https://modelscope.cn/models/XXXXRT/GPT-SoVITS-Packages) — 由 `XXXXRT` 发布的推理重写与 Windows 集成包。
- [鸣潮百科（灰机wiki）](https://wuwa.huijiwiki.com/wiki/%E5%8D%A1%E6%8F%90%E5%B8%8C%E5%A8%85/%E6%A1%A3%E6%A1%88) — 官方语音台词与社区语音文件来源。
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — 插件槽位、配置与 Web UI。
