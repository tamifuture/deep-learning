# 雨线·卓越楼

[下载 Windows 最终版（EXE）](https://github.com/tamifuture/deep-learning/releases/download/rainline-final-v1/Rainline-Zhuoyue-Final.exe) · [发行说明](https://github.com/tamifuture/deep-learning/releases/tag/rainline-final-v1) · [在线观看 V4 Demo（1 分 42 秒）](https://tamifuture.github.io/deep-learning/) · [下载 V4 视频](https://github.com/tamifuture/deep-learning/releases/download/coursework-2026/rainline-zhuoyue-demo-v4.mp4)

在 Windows 双击 `Rainline-Zhuoyue-Final.exe`，保持启动器窗口打开。在浏览器点击「开始探索」，从南广场进入卓越楼。WASD 移动，鼠标环视，E 开关门，左键发射，右键瞄准，R 换弹，Esc 暂停。浏览器需支持 WebGL 2，游戏资源已包含在 EXE 内。

## 最终版场景

用 Blender 和 Three.js 重建内蒙古大学玉泉校区东院卓越楼。东附 DF 和西附 XF 的一楼包含成组线性照明、展板、门牌和抛光水磨石。灯带与窗格的柔反光只在对应翼的走廊地坪上绘制。室内布置、部分楼体细节和场地尺寸有创作推定。

[西附 XF 一楼四机位实机对照](screenshots/xf-floor1-comparison.png)，左列为改造前，右列为最终版。V4 视频记录建筑、材质和照明的制作过程。

| 材料 | 位置 |
| --- | --- |
| 可编辑模型 | [卓越楼 Blender 母档](assets/blender/zhuoyue-white.blend) · [R–24 Blender 母档](assets/blender/forge-viewmodel.blend) |
| 校园场景 | [建筑](web/src/campus/building.ts) · [室内](web/src/campus/interior.ts) · [走廊反射](web/src/campus/df-corridor.ts) |
| Windows 启动器 | [源码和打包脚本](release/) |

## 从源码运行与打包

下载[包含许可证的最终版源码 ZIP](https://github.com/tamifuture/deep-learning/releases/download/rainline-final-v1/Rainline-Zhuoyue-Source.zip)，解压后进入 `Rainline-Zhuoyue-Source`。使用 Node.js 24 和 pnpm 11.25.0。

```powershell
pnpm --dir web install --frozen-lockfile
pnpm --dir web dev
```

打开终端显示的本机地址。另开 PowerShell，在 `project` 目录运行以下命令，使用 Windows .NET Framework 编译器生成启动程序。

```powershell
pnpm --dir web test
pnpm --dir web build
New-Item -ItemType Directory -Path '.\release\out' -Force | Out-Null
& '.\release\build-player.ps1' -Output (Join-Path (Get-Location).Path 'release\out\Rainline-Zhuoyue-Final.exe')
```

## 素材与署名

场地数据来源和可再分发条款见[资产来源与许可](docs/evidence/assets.md)及[完整署名](web/public/credits.txt)。校园标识作为楼体细节展示。此作为课程项目，与校方官方发布无关。

## 代码许可证

《雨线·卓越楼》由项目作者有权授权的原创程序源码采用 [MIT 许可证](LICENSE)。课程实验、V4 视频、校徽和美术资产各按其原有权利说明处理。第三方代码、贴图、模型和地图数据沿用各自的许可与署名。
