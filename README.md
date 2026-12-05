# 深度学习课程作业 · 2026 年秋季

## 期末作品《雨线·卓越楼》

下载 Windows 试玩版，双击启动，在浏览器中探索卓越楼。可以从广场进入楼内，开关房门，也可以在巡检车旁与它互动。试玩时请保持启动器窗口打开。

[下载 Windows 互动试玩版（EXE）](https://github.com/tamifuture/deep-learning/releases/download/campus-tour-v1/Rainline-Zhuoyue-Campus-Tour.exe) · [查看本版完整源码与构建说明](https://github.com/tamifuture/deep-learning/tree/campus-tour-v1/project) · [观看 V4 实景讲解](https://github.com/tamifuture/deep-learning/releases/download/coursework-2026/rainline-zhuoyue-demo-v4.mp4)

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
