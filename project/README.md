# 雨线·卓越楼

## 下载建筑与巡检车互动试玩版

[下载 Windows 试玩版（EXE）](https://github.com/tamifuture/deep-learning/releases/download/campus-tour-v1/Rainline-Zhuoyue-Campus-Tour.exe) · [发行说明](https://github.com/tamifuture/deep-learning/releases/tag/campus-tour-v1) · [本版完整源码](https://github.com/tamifuture/deep-learning/tree/campus-tour-v1/project)

1. 在 Windows 上双击下载的 `Rainline-Zhuoyue-Campus-Tour.exe`。启动器会在默认浏览器打开本机试玩页面。若页面没有自动打开，可复制启动器显示的本机地址到 Edge 或 Chrome。浏览器需支持 WebGL 2。
2. 在“参观起点”选择 **南广场 · 巡检车** 或 **西附走廊 · 讲授教室**。进入后用 **WASD** 移动，鼠标环视，也可以用 **← / →** 转向。在巡检车旁按 **E** 可让它停下检查，再按一次恢复巡逻。在门旁按 **E** 可开关房门。按 **Esc** 暂停。
3. 游玩时保持启动器窗口打开，体验结束后关闭启动器。场景和模型已随 EXE 打包，试玩无需安装 Node.js。

![互动试玩实机画面：南广场上的两辆巡检车与卓越楼入口](screenshots/campus-tour-plaza.png)

## 建筑和巡检车

项目参考内蒙古大学玉泉校区东院卓越楼的校园影像，用 Blender 和 Three.js 重建楼体、风洞、门廊和室内空间。室内平面、家具和部分道路细节采用创作推定。巡检车沿广场路线行驶，到检查点停靠，行进方向被占用时让行。

| 材料 | 内容 |
| --- | --- |
| [可编辑建筑母档](assets/blender/zhuoyue-white.blend) | 七个集合组织主楼、附楼、门廊、屋顶等建筑构件，可用 Blender 打开。 |
| [建筑](web/src/campus/building.ts)、[室内](web/src/campus/interior.ts)与[场地](web/src/campus/site.ts) | 浏览器中使用的几何、空间布局和通行条件。 |
| [巡检车行为](web/src/campus/service-robots.ts) | 路线、停靠、让行与每帧的状态更新。 |
| [Windows 启动器与打包脚本](release/) | 将网页及其资源嵌入 EXE，启动时在本机提供试玩页面。 |

## 从源码运行与打包

可以下载[此发行标签的源码 ZIP](https://github.com/tamifuture/deep-learning/archive/refs/tags/campus-tour-v1.zip)。解压后进入 `project` 目录。使用 Node.js 24 和 pnpm 11.25.0，运行以下命令。

```powershell
pnpm --dir web install --frozen-lockfile
pnpm --dir web dev
```

打开终端显示的本机地址即可进入校园。原项目的独立步行校准场也保留在 `/yard.html`。运行自动化测试与网页构建可使用以下命令。

```powershell
pnpm --dir web test
pnpm --dir web build
```

在 Windows PowerShell 中运行下列脚本，可以从当前源码重新构建网页并生成独立的启动程序。

```powershell
.\release\build-player.ps1
```

生成文件位于 `release/out/Rainline-Zhuoyue-Campus-Tour.exe`。

## 早期作品画面与讲解

[原版 V4 制作讲解（MP4）](https://github.com/tamifuture/deep-learning/releases/download/coursework-2026/rainline-zhuoyue-demo-v4.mp4) 记录了建筑、材质和光照的制作。早期互动原型还保留了[南广场](screenshots/01-boss-612-720.png)和[西附走廊](screenshots/02-west-xf-corridor.png)两张实机图，以及 [R–24 道具母档](assets/blender/forge-viewmodel.blend)。

## 素材与署名

项目中的游戏道具、机械模型和部分程序化素材由项目制作。校园建筑根据参考影像重建，场地坐标采用 OpenStreetMap 数据，公开的派生坐标同样采用 ODbL 1.0。校方标识仅作为原作品中的建筑细节展示，未获公开再许可。此作由课程项目制作，与学校官方发布无关。许可说明与来源见[原作完整署名](web/public/credits.txt)、[OSM 版权说明](https://www.openstreetmap.org/copyright)、[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)、[Poly Haven 许可](https://polyhaven.com/license)、[ambientCG 许可](https://docs.ambientcg.com/license/)和[Innerscene 轿车来源](https://www.innerscene.com/tools/library/3d-parts/white-four-door-sedan-1f271353)。
