# 深度学习课程作业 · 2026 年秋季

## 期末作品《雨线·卓越楼》

项目以 Blender 和 Three.js 重建卓越楼的建筑、材质和雨后场景。第四轮互动候选的画面见原始截图。仓库收录可编辑建筑母档、建模与渲染源码、巡检车行为和独立可运行的步行测试场。

[查看工程与运行说明](project/) · [打开建筑母档](project/assets/blender/zhuoyue-white.blend) · [浏览实机截图](project/screenshots/) · [下载 V4 实景讲解视频](https://github.com/tamifuture/deep-learning/releases/download/coursework-2026/rainline-zhuoyue-demo-v4.mp4)

## 四次课程实验

四次课程实验共包含 16 组训练。每个实验目录均提供 Python 源码、运行命令、逐轮记录、测试指标和结果图。

| 实验 | 内容 | 结果组数 |
| --- | --- | ---: |
| [实验 01](labs/lab01) | PyTorch 基础与梯度下降 | 3 |
| [实验 02](labs/lab02) | 多元线性回归与逻辑回归 | 6 |
| [实验 03](labs/lab03) | 全连接网络与卷积网络分类 | 4 |
| [实验 04](labs/lab04) | RNN 与 LSTM 字符级文本生成 | 3 |

归档结果使用 Python 3.12.6 和 PyTorch 2.14.1 CPU 版。原实验环境还安装了 torchvision 0.29.2、NumPy 2.5.4、Matplotlib 3.10.1 和 scikit-learn 1.9.1。随机种子和每次训练使用的参数见各结果目录下的 `config.json`。

实验 03 的 MNIST 与 CIFAR-10 数据可通过训练命令下载，实验 04 的字符语料位于该实验的代码目录。
