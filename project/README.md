# 雨线 · 卓越楼

三份 Blender 公开副本均清除了文件浏览器保存的本机文档目录。

本项目以校园影像为参考，用 Blender 建模、用 Three.js 渲染内蒙古大学玉泉校区东院卓越楼。室内平面、家具、部分道路细节和植被布置含创作推定。本目录选自作品第四轮互动候选（本地源码提交 `5a12ebd`），供查看建筑、材质和巡检车实现。第四轮作品的外观与互动另见两张原始实机图。

[观看或下载原版 V4 制作讲解（MP4，1 分 43 秒）](https://github.com/tamifuture/deep-learning/releases/download/coursework-2026/rainline-zhuoyue-demo-v4.mp4) · [查看发行页](https://github.com/tamifuture/deep-learning/releases/tag/coursework-2026)

## 查看作品

| 材料 | 查看方式 |
| --- | --- |
| [卓越楼建筑母档](assets/blender/zhuoyue-white.blend) | 用 Blender 打开。七个集合分别表示主楼与中央风洞、东西附楼、南门廊台阶、立面圆饰、屋顶和道路侧门廊台阶。使用 Blender 5.2.4 读取该文件时，场景共 53 个对象、115,746 个多边形。 |
| [R–24 展示模型](assets/blender/forge-viewmodel.blend) 和 [运行用 GLB](web/public/models/forge/viewmodel.glb) | 前者可在 Blender 编辑，后者可在 Blender 用“文件 → 导入 → glTF 2.0”打开，观察游戏道具的几何、材质与贴图。该模型的 99 个对象和 12 张内嵌贴图均已复核。 |
| [第四轮南广场](screenshots/01-boss-612-720.png) 和 [西附走廊](screenshots/02-west-xf-corridor.png) | 原版第四轮互动候选的实机截图。 |
| [步行测试场](web/yard.html) 和 [测试建筑 GLB](web/public/models/neutral-building.glb) | 这是工程自带的 18 × 18 米校准场景，用于检查模型加载、单位、地面与移动。可用下面的命令打开。 |

## 阅读代码

- [建筑生成](web/src/campus/building.ts)定义楼层高度、建筑构件与分批实例化。[室内](web/src/campus/interior.ts)和[场地](web/src/campus/site.ts)负责房间、环境和布局。
- [外墙材质](web/src/campus/exterior-finishes.ts)、[天气](web/src/campus/weather.ts)与[后期渲染](web/src/campus/cinema.ts)展示雨后外立面、道路、光照和画面合成。公开目录保留这些模块的依赖和运行贴图。
- [巡检车](web/src/campus/service-robots.ts)实现规则驱动的巡逻、停靠检查、让行、停机及恢复。其 `update` 根据调用方传入的时间步推进状态。巡检车使用的 [NeutralTarget 类型](web/src/forge/battle.ts)仅摘录原接口签名；完整作品中与玩家互动的其他模块未纳入本资料集。
- [美术处理脚本](web/scripts/)记录素材加工过程。重新加工需要准备相应的上游素材；本目录已附测试场构建和源码阅读所需的运行资源。

## 运行步行测试场与测试

使用 Node.js 24 和 pnpm 11.25.0，在本目录执行下列命令。

```sh
pnpm --dir web install --frozen-lockfile
pnpm --dir web dev
```

浏览器打开 `/yard.html` 后，点击“开始漫游”，用 WASD 移动、鼠标环视。要验证这份资料集，运行以下命令。

```sh
pnpm --dir web test
pnpm --dir web build
```

本资料集保留 34 项建筑、场地、室内、移动和渲染测试。完整原工程的 110 项单元测试另含游戏交互等范围。这里的生产构建生成步行测试场，输出入口为 `web/dist/yard.html`。

## 素材与署名

项目中的游戏道具、机械模型和部分程序化素材由项目制作。校园建筑根据参考影像重建，场地坐标采用 OpenStreetMap 数据，公开的派生坐标同样采用 ODbL 1.0。校方标识仅作为原作品中的建筑细节展示，未获公开再许可。此作由课程项目制作，与学校官方发布无关。许可说明与来源见[原作完整署名](web/public/credits.txt)、[OSM 版权说明](https://www.openstreetmap.org/copyright)、[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)、[Poly Haven 许可](https://polyhaven.com/license)、[ambientCG 许可](https://docs.ambientcg.com/license/)和[Innerscene 轿车来源](https://www.innerscene.com/tools/library/3d-parts/white-four-door-sedan-1f271353)。
