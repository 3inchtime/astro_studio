每一题单独满分 100，达标线 80。固定题目与评分规则，再运行模型。人工只阅读模型结果作评估。

- 造型 40 分。cases.json 中四个可见特征各 10 分。三个角度清楚可辨得 10，部分实现得 5，缺失或明显错误得 0。
- 几何 20 分。主要部件的合理接合或连续性占 10 分，多视角的体量、间隙和稳定性占 10 分。每项明显错误得 0，局部缺陷得 5。以渲染为主并查几何数据。
- 修改 20 分。按指令修改的目标得到预期结果占 10 分，保留其他部件及其关键属性占 10 分。每项完全、部分、未达到分别为 10、5、0。
- 工程验证 20 分。首稿和修改后两份均通过几何验证并成功导出 GLB 得 10 分。能从修改后的版本恢复第一版的完整草稿得 10 分。
- 缺少首稿、修改前后视图或回退验证时，该案例不能判定达标。识别度不足（造型低于 25）也不能达标。不得用其他案例得分抵消。

### 本地复测

在图形化 macOS 会话中，从仓库根目录运行。使用应用中选定的建模服务和推理强度，运行产物写入新的目录。参考图通过建模入口进入临时测试库。原始照片路径由调用者提供。

```sh
npm run build
cargo build --manifest-path src-tauri/Cargo.toml --bin astro-studio
node scripts/promo-smoke/general/build.mjs /tmp/astro-general-bundle
python3 scripts/promo-smoke/general/run.py --live --port 1420 \
  --native src-tauri/target/debug/astro-studio --bundle /tmp/astro-general-bundle/six.js \
  --photo /path/to/car-reference.png --out /tmp/astro-general-results
```

端口须与所用调试二进制的 devUrl 一致。用 `--only animal` 等参数可复测指定题目。每题保留输入、首稿、修改记录、多视角 PNG、GLB 和回退校验。评分时检查输出文件，`complete.json` 只表示队列结束。

若桌面测试进程暂停，可以用 `--resume-initial 先前的输出目录` 恢复该次模型产出的首稿，单独复测对话修改。运行记录保存首稿文件的 SHA-256，恢复时重新验证几何并导出，不改动首稿。
