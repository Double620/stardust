# stardust

## 手势识别

从实验室顶部的「手势识别」或操作指南进入 [测试页](./gestures/)。点击五种手势示例可查看关键点和伸展度。要测试自己的手势，请在 HTTPS 或 localhost 下点击「开启摄像头测试」，一次展示一只手。切换到示例、隐藏页面或离开时会关闭摄像头。模型在本地运行。

- `camera.js` 为星尘主页和测试页共用，负责授权、资源加载、识别线程、主线程回退与摄像头释放。
- `hands.js` 计算掌心、伸展度和指尖位置。主页的连续粒子控制见 `input.js`。
- `gestures/classifier.js` 参考 Astral Sigil 的五种手型规则，测试页接受左手或右手，连续三帧且持续至少 100 毫秒后显示名称。
- `gestures/examples.js` 提供 21 点示例，演示和摄像头共用同一套几何判断与绘图逻辑。

在仓库根目录运行 `python3 -m http.server 3000`，访问 <http://localhost:3000/gestures/>。使用 Node.js 22.12+ 运行 `node --test tests/gestures.test.mjs` 检查手型、宽高比、镜像和连续帧确认。
